// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// The MCP endpoint (MASTER.md §11, §28.3, §28.4).
//
// MCP is JSON-RPC 2.0 over the Streamable HTTP transport. For a server that
// exposes tools and nothing else, that reduces to: accept a POST, answer with
// a single JSON object. There is no session to keep, nothing the server pushes
// unprompted, and therefore no SSE stream — the transport permits a plain
// `application/json` response and this takes it.
//
// **Written directly rather than on the official SDK.** The same reasoning that
// kept `zod-openapi` out: the SDK's transports are built around Node's http
// streams, and Next hands routes a web-standard `Request`, so adopting it here
// would mean maintaining an adapter between the two — a piece of glue with its
// own failure modes, in exchange for protocol code that is this short. What is
// *not* implemented is stated below rather than implied.
//
// Resources and prompts project the same registry (C3.05). There is still no
// second list of capabilities — `resources/read` on the service catalog is
// the registry, and prompts only name tools the caller can already list.
//
// Sessions: if a client sends `Mcp-Session-Id`, it is echoed. Nothing is
// stored against it; every request still carries its own credential.
//
// Each of those is additive under the protocol, so a client that wants them
// negotiates and finds them absent rather than breaking.
import { actorFromRequest } from "@/core/http/actor";
import { requireCsrf } from "@/core/http/csrf";
import { siteOrigin } from "@/core/seo/origin";
import { CONTRACT, PLATFORM_VERSION } from "@/core/platform";
import { ready } from "@/core/runtime";
import { logUnhandledFailure } from "@/core/safe-failure-log";
import {
  DEFAULT_JSON_BODY_LIMIT,
  readBoundedText,
  RequestBodyError,
} from "@/core/http/body";
import {
  listExternalServices,
  ServiceError,
  type Actor,
} from "@/core/service";
import { hiddenFromMcp, serviceForTool, toolsFor } from "@/mcp/tools";
import { previewCredentialRefusal } from "@/core/preview/route-gate";

/** The revision this implements. Echoed back when a client asks for it. */
export const PROTOCOL_VERSION = "2025-06-18";
const SUPPORTED = new Set([PROTOCOL_VERSION, "2025-03-26", "2024-11-05"]);

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

/** JSON-RPC's own codes. Tool *failures* are not these — see callTool. */
const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;

function result(id: JsonRpcRequest["id"], value: unknown): unknown {
  return { jsonrpc: "2.0", id: id ?? null, result: value };
}

function failure(
  id: JsonRpcRequest["id"],
  code: number,
  message: string,
): unknown {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

export interface McpServerInfo {
  name: string;
  version: string;
}

function initialize(
  request: JsonRpcRequest,
  info: McpServerInfo,
): unknown {
  const asked = (request.params?.protocolVersion as string | undefined) ?? "";
  // Answer in the client's dialect when it is one we speak, otherwise name
  // ours and let the client decide — which is what the negotiation is for.
  const version = SUPPORTED.has(asked) ? asked : PROTOCOL_VERSION;
  return result(request.id, {
    protocolVersion: version,
    capabilities: {
      // `listChanged` is false: the tool list is derived per request from the
      // registry and the caller's scopes, so there is no change to announce —
      // a client that asks again gets the current answer.
      tools: { listChanged: false },
      resources: { listChanged: false, subscribe: false },
      prompts: { listChanged: false },
    },
    serverInfo: info,
    instructions: [
      `${info.name} exposes this business's own platform as tools.`,
      "Every tool is a service call: the same validation, permissions and audit trail as the owner's admin screens.",
      "Tools whose names read as queries only read. Anything that changes data is recorded against your API key by name.",
    ].join(" "),
  });
}

/**
 * Run a tool.
 *
 * A service that refuses or fails comes back as a tool *result* with
 * `isError: true`, not as a JSON-RPC error. The protocol draws that line
 * deliberately: a JSON-RPC error means the client spoke wrongly, while a
 * failed call is information the model needs to see and reason about. Handing
 * a permission refusal back as a protocol error hides it from the agent, which
 * then has no idea why nothing happened.
 */
async function callTool(
  request: JsonRpcRequest,
  actor: Actor,
): Promise<unknown> {
  const name = request.params?.name;
  if (typeof name !== "string") {
    return failure(request.id, INVALID_PARAMS, "A tool name is required.");
  }

  const service = serviceForTool(actor, name);
  if (!service) {
    // Unknown and not-permitted answer identically, so the tool list stays the
    // only way to learn what exists — guessing names reveals nothing.
    return failure(
      request.id,
      INVALID_PARAMS,
      `No tool called "${name}" is available to you. Call tools/list to see what is.`,
    );
  }

  const args = request.params?.arguments ?? {};
  try {
    const value = await service.call(args, actor);
    return result(request.id, {
      content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
      // The same data again, structured, for clients that can use it without
      // parsing the text back out.
      structuredContent: { result: value },
      isError: false,
    });
  } catch (error) {
    const message =
      error instanceof ServiceError
        ? error.message
        : "Something went wrong running that tool.";
    if (!(error instanceof ServiceError)) {
      // Neither the untrusted error nor the requested tool name enters logs.
      logUnhandledFailure("mcp");
    }
    return result(request.id, {
      content: [{ type: "text", text: message }],
      isError: true,
    });
  }
}

async function handleOne(
  body: unknown,
  actor: Actor,
  info: McpServerInfo,
): Promise<unknown> {
  // C3.05: JSON decoding does not validate an envelope. Invalid entries must
  // produce protocol errors rather than crashing the whole HTTP/batch call.
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return failure(null, INVALID_REQUEST, "Not a JSON-RPC 2.0 request.");
  }
  const request = body as JsonRpcRequest;
  const validId = request.id === undefined || request.id === null ||
    typeof request.id === "string" || (typeof request.id === "number" && Number.isFinite(request.id));
  if (request.jsonrpc !== "2.0" || typeof request.method !== "string" || !validId) {
    return failure(validId ? request.id : null, INVALID_REQUEST, "Not a JSON-RPC 2.0 request.");
  }
  if (request.params !== undefined && (!request.params || typeof request.params !== "object" || Array.isArray(request.params))) {
    return request.id === undefined ? undefined : failure(request.id, INVALID_PARAMS, "Named parameters must be an object.");
  }

  const response = await dispatch(request, actor, info);
  return request.id === undefined ? undefined : response;
}

async function dispatch(request: JsonRpcRequest, actor: Actor, info: McpServerInfo): Promise<unknown> {
  switch (request.method) {
    case "initialize":
      return initialize(request, info);
    case "ping":
      return result(request.id, {});
    case "tools/list":
      // No cursor: the list is short enough that paginating it would be
      // ceremony, and `nextCursor` is optional precisely for this case.
      return result(request.id, { tools: toolsFor(actor) });
    case "tools/call":
      return callTool(request, actor);
    case "resources/list":
      return result(request.id, { resources: listResources() });
    case "resources/read":
      return readResource(request, actor);
    case "prompts/list":
      return result(request.id, { prompts: listPrompts() });
    case "prompts/get":
      return getPrompt(request);
    default:
      if (request.method.startsWith("notifications/")) {
        // A notification has no id and takes no response. `initialized` is the
        // one every client sends after the handshake.
        return undefined;
      }
      return failure(
        request.id,
        METHOD_NOT_FOUND,
        `This server does not implement ${request.method}.`,
      );
  }
}

/**
 * The whole endpoint.
 *
 * Boot first, for the same reason the HTTP API does: this reaches the registry
 * before any service call would, and an unbooted registry is an empty one — an
 * agent would be told this instance can do nothing at all.
 */
function transportFailure(status: number, message: string): Response {
  return Response.json(failure(null, INVALID_REQUEST, message), { status });
}

/**
 * The checks a browser-reachable JSON-RPC endpoint owes before it reads a
 * byte of the body (C11.10).
 *
 * - **JSON only.** A form or `text/plain` POST is what a page on another site
 *   can send without a preflight; requiring `application/json` takes that
 *   door away, and the protocol never sends anything else.
 * - **Origin.** The Streamable HTTP transport requires servers to validate
 *   `Origin` against DNS rebinding. A browser that sends one must be on this
 *   site. A request carrying its own `Authorization` header is exempt: that
 *   credential is never attached by a browser on its own, so a page holding it
 *   is the key's holder, and browser-based MCP inspectors keep working.
 * - **CSRF for cookies.** Without an `Authorization` header the actor comes
 *   from the session cookie, and every other cookie-authenticated mutation on
 *   the site must echo the CSRF token. This one does too. Agents use API keys
 *   and are unaffected.
 */
function refuseUnsafeTransport(request: Request): Response | null {
  const contentType = request.headers
    .get("content-type")
    ?.split(";", 1)[0]
    ?.trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    return transportFailure(415, "Send JSON-RPC with Content-Type: application/json.");
  }
  if (request.headers.get("authorization") !== null) return null;
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== new URL(siteOrigin()).origin) {
    return transportFailure(403, "Cross-origin MCP requests must authenticate with an API key.");
  }
  try {
    requireCsrf(request);
  } catch (error) {
    if (error instanceof ServiceError) return transportFailure(403, error.message);
    throw error;
  }
  return null;
}

export async function handleMcp(
  request: Request,
  info: McpServerInfo,
): Promise<Response> {
  await ready();
  const refused = refuseUnsafeTransport(request);
  if (refused) return refused;
  const actor = await actorFromRequest(request);
  const previewRefusal = previewCredentialRefusal(request, actor);
  if (previewRefusal) return previewRefusal;

  let body: unknown;
  try {
    body = JSON.parse(await readBoundedText(request, DEFAULT_JSON_BODY_LIMIT)) as unknown;
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return Response.json(failure(null, PARSE_ERROR, error.message), {
        status: error.status,
      });
    }
    return Response.json(failure(null, PARSE_ERROR, "Body is not JSON."), {
      status: 400,
    });
  }

  // Batches were part of the protocol before the 2025-06-18 revision removed
  // them. Answering small batches lets an older client work while preventing
  // unbounded JSON-RPC amplification against the database connection pool.
  if (Array.isArray(body)) {
    if (body.length === 0) return Response.json(failure(null, INVALID_REQUEST, "An empty batch is not a request."));
    if (body.length > 10) {
      return Response.json(
        failure(null, INVALID_REQUEST, "Batch size exceeds the maximum of 10 requests."),
        { status: 400 },
      );
    }
    const responses: unknown[] = [];
    for (const entry of body) {
      const response = await handleOne(entry, actor, info);
      if (response !== undefined) responses.push(response);
    }
    // A batch of nothing but notifications gets no body, per JSON-RPC.
    return responses.length === 0
      ? new Response(null, { status: 202 })
      : Response.json(responses);
  }

  const response = await handleOne(body, actor, info);
  // A notification produces no response at all — undefined here means "say
  // nothing", which JSON-RPC requires and clients rely on when matching
  // responses back to the requests they sent.
  if (response === undefined) return new Response(null, { status: 202 });
  const session = request.headers.get("mcp-session-id");
  return Response.json(response, {
    headers: session ? { "mcp-session-id": session } : undefined,
  });
}

function listResources() {
  return [
    {
      uri: "freeholder://contract/openapi",
      name: "OpenAPI",
      mimeType: "application/json",
      description: "This instance's live OpenAPI document.",
    },
    {
      uri: "freeholder://contract/services",
      name: "Services",
      mimeType: "application/json",
      description: "External services with kind, permission and MCP visibility.",
    },
  ];
}

function readResource(request: JsonRpcRequest, actor: Actor) {
  const uri = request.params?.uri;
  if (typeof uri !== "string") {
    return failure(request.id, INVALID_PARAMS, "A resource uri is required.");
  }
  if (uri === "freeholder://contract/services") {
    const services = [...listExternalServices().values()].map((service) => ({
      name: service.def.name,
      kind: service.def.kind,
      permission: service.def.permission,
      mcp: !hiddenFromMcp(service),
      approval: service.def.stepUp ? "step_up" : "none",
    }));
    return result(request.id, {
      contents: [
        {
          uri,
          mimeType: "application/json",
          text: JSON.stringify({ actorKind: actor.kind, services }, null, 2),
        },
      ],
    });
  }
  if (uri === "freeholder://contract/openapi") {
    return result(request.id, {
      contents: [
        {
          uri,
          mimeType: "text/plain",
          text: `Live OpenAPI is at GET /api/openapi.json (platform ${PLATFORM_VERSION}, contract OpenAPI ${CONTRACT.openapi}).`,
        },
      ],
    });
  }
  return failure(request.id, INVALID_PARAMS, `No resource at ${uri}.`);
}

function listPrompts() {
  return [
    {
      name: "chase-overdue",
      description: "Find overdue invoices and draft a chase plan.",
      arguments: [],
    },
    {
      name: "today-briefing",
      description: "Summarize what needs the owner today.",
      arguments: [],
    },
  ];
}

function getPrompt(request: JsonRpcRequest) {
  const name = request.params?.name;
  if (name === "chase-overdue") {
    return result(request.id, {
      description: "Chase overdue invoices",
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: "List overdue invoices, then draft one short chase message per contact. Do not send until I approve.",
          },
        },
      ],
    });
  }
  if (name === "today-briefing") {
    return result(request.id, {
      description: "Today's briefing",
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: "What needs me today? Use the tools you can call. Skip anything you are not permitted to see.",
          },
        },
      ],
    });
  }
  return failure(request.id, INVALID_PARAMS, `No prompt called "${String(name)}".`);
}
