// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// @vitest-environment jsdom
// Editor-side proof for C2.25 slice B: a canvas move is the same tree
// operation as a form-panel move, and every surface agrees afterwards.
//
// A move message from the frame becomes a tree update; the draft broadcast
// carries the new order to the canvas in the same commit; the debounced
// autosave persists exactly that tree; and the form panel re-renders into
// the same order. A published page also gets its one-step "Publish changes"
// action (audit gap 8): save then publish, with the draft/live state in a
// chip beside the button.
import { act } from "react";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import {
  BlockEditor, insertAtSeam,
  type EditorBlockType,
  type EditorLabels,
  type EditorNode,
} from "../../app/(admin)/admin/BlockEditor";

const blockTypes: EditorBlockType[] = [
  {
    type: "heading",
    label: "Heading",
    container: false,
    fields: [{ name: "text", kind: "text", required: true, label: "Text" }],
    starter: { text: "A new heading", level: 2 },
  },
  {
    type: "text",
    label: "Text",
    container: false,
    fields: [{ name: "body", kind: "rich", required: true, label: "Body" }],
    starter: { body: [] },
  },
];

function labels(): EditorLabels {
  const a11y = {
    title: "Accessibility",
    ok: "OK",
    missingH1: "missingH1",
    multipleH1: "multipleH1",
    headingOrder: "headingOrder",
    imageMissing: "imageMissing",
    imageAltUnset: "imageAltUnset",
    vagueLink: "vagueLink",
    emptyHref: "emptyHref",
    htmlImage: "htmlImage",
    htmlLandmarks: "htmlLandmarks",
    videoMissing: "videoMissing",
    popupH1: "popupH1",
    popupRawHtml: "popupRawHtml",
  };
  return {
    preview: {
      region: "Preview",
      desktop: "Desktop",
      mobile: "Mobile",
      replaceImage: "Replace image",
      noImage: "No image chosen",
      noAssets: "No images yet",
      replaceCollection: "Replace collection",
      noCollection: "No collection chosen",
      noCollections: "No collections yet",
      replaceProduct: "Replace product",
      noProduct: "No product chosen",
      noProducts: "No products yet",
    },
    addBlock: "Add a block",
    cancel: "Cancel",
    remove: "Remove",
    moveUp: "Move up",
    moveDown: "Move down",
    reorder: "Reorder",
    empty: "Empty",
    addItem: "Add item",
    removeItem: "Remove item",
    saving: "Saving…",
    saved: "Saved",
    unsaved: "Unsaved changes…",
    saveFailed: "Save failed",
    retry: "Retry",
    conflict: "Conflict",
    reload: "Reload",
    keepMine: "Keep mine",
    slash: "Slash",
    undo: "Undo",
    redo: "Redo",
    history: "History",
    historyCurrent: "Current state",
    historyAdd: "Added the {label} block",
    historyRemove: "Removed the {label} block",
    historyDuplicate: "Duplicated the {label} block",
    historyMove: "Moved the {label} block",
    historyEdit: "Edited the {label} block",
    focusMode: "Focus mode",
    exitFocus: "Exit focus mode",
    showOutlines: "Show block outlines",
    hideOutlines: "Hide block outlines",
    zoom: "Zoom",
    chooseCollection: "Choose a collection",
    chooseProducts: "Choose products",
    noCollections: "No collections yet",
    noProducts: "No products yet",
    pickedProducts: "{count} picked",
    done: "Done",
    altText: "Alt text",
    altApply: "Apply",
    duplicate: "Duplicate",
    copy: "Copy",
    paste: "Paste",
    bold: "Bold",
    italic: "Italic",
    code: "Code",
    link: "Link",
    bullet: "Bullet",
    numbered: "Numbered",
    richHint: "Rich hint",
    richHtmlRefused: "HTML refused",
    live: "Live",
    draft: "Draft",
    publishChanges: "Publish changes",
    publishing: "Publishing…",
    publishFailed: "Check the live page before trying again.",
    movedTo: "Moved {label} to position {position} of {total}",
    a11y,
  };
}

const initialBlocks: EditorNode[] = [
  { id: "a", type: "heading", props: { text: "Alpha", level: 1 } },
  { id: "b", type: "heading", props: { text: "Bravo", level: 2 } },
  { id: "c", type: "text", props: { body: [] } },
];

describe("editor reorder round-trip", () => {
  let container: HTMLDivElement;
  let root: Root | undefined;
  let postMessage: ReturnType<typeof vi.fn>;
  let save: Mock<(blocks: EditorNode[]) => Promise<{ version: number }>>;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    postMessage = vi.fn();
    Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
      configurable: true,
      get() {
        return { postMessage };
      },
    });
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    act(() => root?.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function renderEditor(options?: {
    published?: boolean;
    onPublish?: (blocks: EditorNode[]) => Promise<{ error?: string; version?: number }>;
  }) {
    save = vi.fn(async (_blocks: EditorNode[]) => ({ version: 2 }));
    root = createRoot(container);
    await act(async () => {
      root!.render(
        createElement(BlockEditor, {
          initialBlocks,
          blockTypes,
          labels: labels(),
          previewSrc: "/preview/page/p1",
          published: options?.published,
          save,
          onPublish: options?.onPublish,
        }),
      );
    });
  }

  function panelOrder(): string[] {
    return Array.from(container.querySelectorAll<HTMLElement>("[data-outline-id]"), row => row.dataset.outlineId!);
  }

  it("inserts at exactly one seam, including an empty container, and refuses stale targets", () => {
    const row = { id: "row", type: "columns", props: {}, children: initialBlocks };
    const other = { ...row, id: "other", children: [] };
    const node = { id: "added", type: "text", props: {} };
    const target = { x: 0, y: 0, parentId: "row", insertAfterId: "b" };
    const next = insertAtSeam([row, other], target, node)!;
    expect(next[0]!.children!.map(item => item.id)).toEqual(["a", "b", "added", "c"]);
    expect(next[1]).toBe(other);
    expect(insertAtSeam([row], { ...target, insertAfterId: "gone" }, node)).toBeUndefined();
    expect(insertAtSeam([other], { x: 0, y: 0, parentId: "other" }, node)?.[0]?.children).toEqual([node]);
  });

  it("moves outline rows with only a private drag type and exposes modal focus mode", async () => {
    await renderEditor();
    const data = new Map<string, string>();
    const dataTransfer = {
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? "",
    };
    const drag = (selector: string, type: string) => act(async () => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY: 10 });
      Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
      container.querySelector(selector)!.dispatchEvent(event);
    });
    await drag('[data-outline-id="a"] [draggable]', "dragstart");
    expect([...data]).toEqual([["application/x-freeholder-block-id", "a"]]);
    await drag('[data-outline-id="c"]', "dragover");
    await drag('[data-outline-id="c"]', "drop");
    expect(panelOrder()).toEqual(["b", "c", "a"]);

    const focus = Array.from(container.querySelectorAll("button")).find(button => button.textContent?.includes("Focus mode"));
    await act(async () => { focus!.click(); });
    expect(container.querySelector('[data-studio][role="dialog"]')?.getAttribute("aria-modal")).toBe("true");
  });

  it("selects one inspector and routes canvas actions through history", async () => {
    await renderEditor();
    const send = (action: string) => act(async () => {
      window.dispatchEvent(new MessageEvent("message", { origin: location.origin,
        data: { source: "freeholder-preview", blockId: "b", action } }));
    });
    expect(container.querySelectorAll("li[draggable]")).toHaveLength(0);
    expect(container.querySelectorAll("[data-outline-id] input")).toHaveLength(1);
    await send("moveUp");
    expect(panelOrder()).toEqual(["b", "a", "c"]);
    await send("moveDown");
    expect(panelOrder()).toEqual(["a", "b", "c"]);
    await send("duplicate");
    expect(panelOrder()).toHaveLength(4);
    await send("remove");
    expect(panelOrder()).not.toContain("b");
    await act(async () => { container.querySelector<HTMLButtonElement>("[data-studio] button")!.click(); });
    expect(panelOrder()).toContain("b");
  });

  function latestDraft(): string[] | undefined {
    const drafts = postMessage.mock.calls
      .map((call) => call[0] as { source?: string; draft?: EditorNode[] })
      .filter((message) => Array.isArray(message?.draft));
    const latest = drafts[drafts.length - 1];
    return latest?.draft?.map((node) => node.id);
  }

  function canvasMove(blockId: string, targetId: string, position: string) {
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        data: { source: "freeholder-preview", move: { blockId, targetId, position } },
      }),
    );
  }

  it("a canvas drop reorders the tree, the draft, the autosave and the form panel", async () => {
    await renderEditor();
    expect(panelOrder()).toEqual(["a", "b", "c"]);

    await act(async () => {
      canvasMove("a", "c", "after");
      await new Promise((resolve) => setTimeout(resolve, 5));
    });

    // The canvas hears the new order in the same commit — no save round-trip.
    expect(latestDraft()).toEqual(["b", "c", "a"]);
    // The form panel lists the same tree.
    expect(panelOrder()).toEqual(["b", "c", "a"]);

    // The debounced autosave persists exactly that tree.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1_300));
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]![0].map((node) => node.id)).toEqual(["b", "c", "a"]);
  });

  it("a refused canvas drop touches nothing", async () => {
    await renderEditor();
    await act(async () => {
      canvasMove("a", "ghost", "after");
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    expect(latestDraft()).toEqual(["a", "b", "c"]);
    expect(panelOrder()).toEqual(["a", "b", "c"]);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1_300));
    });
    expect(save).not.toHaveBeenCalled();
  });

  it("editor-side moves announce their position to screen readers", async () => {
    await renderEditor();
    expect(container.querySelector('[data-outline-id="a"] [aria-expanded="true"]')).not.toBeNull();
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    const live = container.querySelector("p.sr-only");
    expect(live?.textContent).toBe("Moved Heading to position 2 of 3");
    expect(latestDraft()).toEqual(["b", "a", "c"]);
    expect(panelOrder()).toEqual(["b", "a", "c"]);
  });

  it("published pages get a one-step Publish changes action with obvious state", async () => {
    const onPublish = vi.fn(async (_blocks: EditorNode[]) => ({ version: 3 }));
    await renderEditor({ published: true, onPublish });

    const chip = Array.from(container.querySelectorAll("span")).find(
      (el) => el.textContent === "Live",
    );
    expect(chip).toBeDefined();
    expect(
      Array.from(container.querySelectorAll("button")).some(
        (el) => el.textContent === "Publish changes",
      ),
    ).toBe(true);

    await act(async () => {
      canvasMove("a", "c", "after");
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    const button = Array.from(container.querySelectorAll("button")).find(
      (el) => el.textContent === "Publish changes",
    )!;
    await act(async () => {
      button.click();
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(onPublish.mock.calls[0]![0].map((node) => node.id)).toEqual(["b", "c", "a"]);
    // Success reads as the ordinary saved state.
    expect(container.querySelector("p[role='status']")?.textContent).toBe("Saved");
  });

  it("releases the Publishing button and explains a rejected request", async () => {
    await renderEditor({
      published: true,
      onPublish: async () => { throw new Error("connection lost"); },
    });
    const button = Array.from(container.querySelectorAll("button")).find(
      (el) => el.textContent === "Publish changes",
    )!;
    await act(async () => {
      button.click();
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    expect(button.textContent).toBe("Publish changes");
    expect(button.disabled).toBe(false);
    expect(container.textContent).toContain("Check the live page before trying again.");
  });

  it("unpublished pages show the Draft chip without a publish action", async () => {
    await renderEditor({
      published: false,
      onPublish: async () => ({ version: 3 }),
    });
    const chip = Array.from(container.querySelectorAll("span")).find(
      (el) => el.textContent === "Draft",
    );
    expect(chip).toBeDefined();
    expect(
      Array.from(container.querySelectorAll("button")).some(
        (el) => el.textContent === "Publish changes",
      ),
    ).toBe(false);
  });

  it("editors without a publish prop render no publish chrome at all", async () => {
    await renderEditor();
    expect(
      Array.from(container.querySelectorAll("span")).some(
        (el) => el.textContent === "Live" || el.textContent === "Draft",
      ),
    ).toBe(false);
  });
});
