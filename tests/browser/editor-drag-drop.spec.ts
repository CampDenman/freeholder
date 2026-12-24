// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// The flagship C2.25 slice B proof: drag a block from the top of the canvas
// to the bottom, and the published page agrees.
//
// The home page starts with a heading, intro, hero and actions.
// The journey drags the heading below the intro paragraph on the
// rendered canvas, watches the same order appear in the form panel, lets the
// debounced autosave persist it, pushes it live with the one-step "Publish
// changes" action (audit gap 8 — no unpublish-first dance), and reads the new
// order back from the real public page. A second journey reorders from the
// keyboard through the canvas grip, the path a screen-reader or keyboard
// owner actually uses.
//
// Headless Chromium cannot carry a real HTML5 drag across the preview
// iframe's boundary, so the drag runs through the frame's own shipped drag
// listeners with real DragEvents (same caveat as the 2026-09-29 editor UX
// audit); every handler under test is the exact script the frame ships.
import { eq } from "drizzle-orm";
import { expect, test, type FrameLocator, type Page } from "@playwright/test";
import { API_BASE } from "@/core/api/dispatch";
import { createSession, SESSION_COOKIE } from "@/core/auth/sessions";
import { users, totpFactors } from "@/core/auth/schema";
import { CSRF_COOKIE, CSRF_HEADER, issueCsrfToken } from "@/core/http/csrf";
import { closeDb, db } from "@/core/db";
import { pages } from "@/modules/cms/schema";
import { OWNER } from "../helpers/spine";
import { resetBrowserDatabase } from "./database";

const BASE_URL = process.env.APP_URL ?? "http://localhost:3100";

async function callService(
  sessionToken: string,
  service: string,
  input: Record<string, unknown>,
): Promise<void> {
  const csrf = issueCsrfToken();
  const response = await fetch(`${BASE_URL}${API_BASE}/${service}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: `${SESSION_COOKIE}=${encodeURIComponent(sessionToken)}; ${CSRF_COOKIE}=${encodeURIComponent(csrf)}`,
      [CSRF_HEADER]: csrf,
    },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new Error(`${service} refused (${response.status}): ${await response.text()}`);
  }
}

/** The block ids in document order inside the preview frame. */
async function canvasOrder(canvas: FrameLocator): Promise<string[]> {
  return canvas
    .locator("[data-block-id]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-block-id") ?? ""));
}

function pageFrame(page: Page): FrameLocator {
  return page.frameLocator("iframe[title='Preview']");
}

test.describe("canvas drag-and-drop reordering", () => {
  let sessionToken = "";
  let homePageId = "";

  test.beforeAll(async () => {
    await resetBrowserDatabase();
    await db().insert(users).values({
      id: OWNER.userId,
      email: "owner-c225-drag@example.test",
      role: "owner",
    });
    await db().insert(totpFactors).values({
      userId: OWNER.userId,
      encryptedSecret: "c225-drag-fixture",
    });
    const session = await db().transaction((tx) =>
      createSession(tx, OWNER.userId, { twoFactorVerified: true }),
    );
    sessionToken = session.token;

    // demo.install publishes its pages, so the home page starts live: the
    // journey exercises "Publish changes" against a page that is already
    // public, exactly the flow the audit's finding 9 lacked.
    await callService(sessionToken, "demo.install", { publish: true });

    const [home] = await db()
      .select({ id: pages.id })
      .from(pages)
      .where(eq(pages.slug, ""))
      .limit(1);
    if (!home) throw new Error("The demo fixture did not create its home page.");
    homePageId = home.id;
  });

  test.afterAll(async () => {
    await resetBrowserDatabase();
    await closeDb();
  });

  test("drag the heading below the intro on the canvas → Saved → the public page shows it", async ({
    page,
    context,
  }) => {
    test.setTimeout(240_000);
    await context.addCookies([
      { name: SESSION_COOKIE, value: sessionToken, url: BASE_URL },
    ]);

    const saved = page.locator('p[role="status"]');
    const canvas = pageFrame(page);
    const canvasBlocks = canvas.locator(".fh-canvas > [data-block-id]");

    await test.step("open the editor on the live home page", async () => {
      await page.goto(`/admin/pages/${homePageId}`);
      await expect(canvas.locator(".fh-canvas h1")).toHaveText(
        "Commission pictures & videos from New Vibe City",
      );
      await expect(canvasBlocks).toHaveCount(21);
      // The gap-8 chrome: the page is live, and pushing edits live is one action.
      await expect(page.getByText("Live", { exact: true })).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Publish changes" }),
      ).toBeVisible();
    });

    await test.step("drag the heading below the intro paragraph", async () => {
      // A real DragEvent with a real DataTransfer, dispatched in the frame —
      // the same sequence a pointer drag produces.
      await canvas.locator("[data-block-id='home-h1']").evaluate((block) => {
        const grip = block.querySelector(":scope > .fh-grip");
        grip?.dispatchEvent(
          new DragEvent("dragstart", {
            bubbles: true,
            cancelable: true,
            dataTransfer: new DataTransfer(),
          }),
        );
      });
      // The drop indicator follows the pointer: below the intro's midpoint
      // it offers "after".
      await canvas.locator("[data-block-id='home-intro']").evaluate((block) => {
        const box = block.getBoundingClientRect();
        block.dispatchEvent(
          new DragEvent("dragover", {
            bubbles: true,
            cancelable: true,
            clientX: box.left + box.width / 2,
            clientY: box.bottom + 20,
          }),
        );
      });
      await expect(canvas.locator("[data-drop='after']")).toBeVisible();
      await canvas.locator("[data-block-id='home-intro']").evaluate((block) => {
        block.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true }));
      });
      await canvas
        .locator("[data-block-id='home-h1'] > .fh-grip")
        .dispatchEvent("dragend");

      // The canvas re-sorts from the draft broadcast, no save round-trip.
      await expect
        .poll(async () => (await canvasOrder(canvas)).slice(0, 3))
        .toEqual(["home-intro", "home-h1", "home-hero"]);
    });

    await test.step("the form panel lists the same order", async () => {
      const introField = page.locator('[data-outline-id="home-intro"]');
      const headingField = page.locator('[data-outline-id="home-h1"]');
      await expect(introField).toBeVisible();
      await expect(headingField).toBeVisible();
      const [introBox, headingBox] = await Promise.all([
        introField.boundingBox(),
        headingField.boundingBox(),
      ]);
      expect(introBox!.y).toBeLessThan(headingBox!.y);
    });

    await test.step("autosave persists the reorder", async () => {
      await expect(saved).toHaveText("Saved", { timeout: 15_000 });
    });

    await test.step("publish changes and read the public page", async () => {
      const publish = page.getByRole("button", { name: "Publish changes" });
      await publish.click();
      // The action saves then publishes; the button is disabled while it
      // runs, so it returning to idle is the signal both round-trips
      // resolved — navigating any earlier would abort the action.
      await expect(publish).toBeEnabled({ timeout: 15_000 });
      await expect(saved).toHaveText("Saved", { timeout: 15_000 });

      await page.goto("/");
      const intro = page.locator("p", {
        hasText: "Commission custom photography",
      });
      const headline = page.getByRole("heading", {
        level: 1,
        name: "Commission pictures & videos from New Vibe City",
      });
      await expect(intro).toBeVisible();
      await expect(headline).toBeVisible();
      const [introBox, headlineBox] = await Promise.all([
        intro.boundingBox(),
        headline.boundingBox(),
      ]);
      // The intro paragraph now renders above the heading it used to follow.
      expect(introBox!.y).toBeLessThan(headlineBox!.y);
    });
  });

  test("reorder from the keyboard through the canvas grip", async ({
    page,
    context,
  }) => {
    test.setTimeout(240_000);
    await context.addCookies([
      { name: SESSION_COOKIE, value: sessionToken, url: BASE_URL },
    ]);

    const saved = page.locator('p[role="status"]');
    const canvas = pageFrame(page);

    await test.step("open the editor on the reordered live page", async () => {
      await page.goto(`/admin/pages/${homePageId}`);
      // The previous journey's order persisted: intro, heading, image…
      await expect
        .poll(async () => (await canvasOrder(canvas)).slice(0, 2))
        .toEqual(["home-intro", "home-h1"]);
    });

    await test.step("focus the intro's grip and move it down", async () => {
      const grip = canvas.locator("[data-block-id='home-intro'] > .fh-grip");
      await grip.focus();
      await page.keyboard.press("ArrowDown");

      // The frame re-sorts from the draft broadcast and announces the move
      // where focus already is.
      await expect
        .poll(async () => (await canvasOrder(canvas)).slice(0, 3))
        .toEqual(["home-h1", "home-intro", "home-hero"]);
      await expect(canvas.locator(".fh-sr-only")).toHaveText("Block moved down");
      // The editor's form panel agrees.
      const [headingBox, introBox] = await Promise.all([
        page.locator('[data-outline-id="home-h1"]').boundingBox(),
        page.locator('[data-outline-id="home-intro"]').boundingBox(),
      ]);
      expect(headingBox!.y).toBeLessThan(introBox!.y);
    });

    await test.step("the keyboard reorder persists too", async () => {
      await expect(saved).toHaveText("Saved", { timeout: 15_000 });
      await page.reload();
      await expect
        .poll(async () => (await canvasOrder(pageFrame(page))).slice(0, 2))
        .toEqual(["home-h1", "home-intro"]);
    });
  });

  test("studio controls, rich selections and precise canvas insertion", async ({ page, context }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", entry => { if (entry.type() === "error") errors.push(entry.text()); });
    await context.addCookies([{ name: SESSION_COOKIE, value: sessionToken, url: BASE_URL }]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/admin/pages/${homePageId}`);
    const canvas = pageFrame(page);
    const frame = page.locator('iframe[title="Preview"]');
    const studio = page.locator("[data-studio]");
    const button = (name: string) => studio.getByRole("button", { name, exact: true });
    await expect(canvas.locator("[data-editorial-home]")).toHaveCount(1);
    await expect(button("Publish changes")).toBeInViewport();
    const panels = page.locator("main details").filter({ has: page.locator("summary.cursor-pointer.p-4") });
    await expect(panels).toHaveCount(5);
    for (const panel of await panels.all()) await expect(panel).toHaveJSProperty("open", false);
    await expect(canvas.locator('[data-block-id="home-h1"] h1')).toHaveCSS("font-family", /Georgia/);
    await expect(canvas.locator('[data-block-id="home-hero"] picture img')).toHaveCSS("border-top-left-radius", "0px");
    expect((await frame.boundingBox())!.width).toBeGreaterThan(750);
    await expect(page.locator("[data-outline-id] li[draggable]")).toHaveCount(0);
    await button("Focus mode").click();
    await button("Mobile").click();
    await expect(frame).toHaveCSS("width", "384px");
    await button("Tablet").click();
    await expect(frame).toHaveCSS("width", "768px");
    await button("Desktop").click();
    await button("Show block outlines").click();
    await expect(canvas.locator("html")).toHaveClass(/fh-outlines/);
    await button("Inspector").click();
    await expect(button("Add a block")).toBeVisible();
    await button("Exit focus mode").click();

    const intro = canvas.locator('[data-block-id="home-intro"]');
    const rich = intro.locator("[data-editable-rich]");
    await rich.click();
    const field = page.locator("#home-intro-body");
    await expect(field).toBeVisible();
    await expect(page.locator('label[for="home-intro-body"]')).toHaveCount(1);
    const original = await field.inputValue();
    await field.evaluate(el => (el as HTMLTextAreaElement).setSelectionRange(0, 8));
    await button("Bold").click();
    await expect(field).toHaveValue("**" + original.slice(0, 8) + "**" + original.slice(8));
    await expect(rich.locator("strong")).toHaveText(original.slice(0, 8));

    const select = async () => {
      await rich.evaluate(el => {
        (el as HTMLElement).focus();
        const range = document.createRange();
        const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!;
        range.setStart(text, 0);
        range.setEnd(text, 8);
        const selection = window.getSelection()!;
        selection.removeAllRanges();
        selection.addRange(range);
      });
      await expect(canvas.locator(".fh-format")).toBeVisible();
    };
    await select();
    await page.keyboard.press("ControlOrMeta+b");
    await expect(field).toHaveValue(original);
    await select();
    await page.keyboard.press("ControlOrMeta+b");
    await expect(field).toHaveValue("**" + original.slice(0, 8) + "**" + original.slice(8));
    await select();
    await page.keyboard.press("ControlOrMeta+i");
    await expect(rich.locator("i,em")).toContainText(original.slice(0, 8));
    await select();
    await canvas.locator('[data-command="code"]').click();
    await expect(rich.locator("code")).toContainText(original.slice(0, 8));
    await select();
    await page.keyboard.press("ControlOrMeta+k");
    const url = canvas.getByLabel("Link URL");
    await url.fill("https://example.com/prints");
    await url.press("Enter");
    await expect(rich.locator('a[href="https://example.com/prints"]')).toBeVisible();
    for (const [command, tag] of [["insertUnorderedList", "ul"], ["insertOrderedList", "ol"]] as const) {
      await select();
      await canvas.locator(`[data-command="${command}"]`).click();
      await expect(rich.locator(tag + " li").first()).toBeVisible();
    }
    await expect(field).toHaveValue(/^1\. /);
    await page.keyboard.press("Escape");
    await field.focus();
    await expect(studio.locator('[role="status"]')).toHaveText("Saved", { timeout: 15_000 });
    await expect(studio.locator('section[aria-label="Preview"]')).not.toHaveAttribute("aria-busy", "true");
    await intro.locator(':scope > [data-seam="after"]').click();
    const picker = page.getByRole("dialog", { name: "Add a block" });
    await picker.getByRole("textbox").fill("Heading");
    await picker.getByRole("button", { name: "Heading", exact: true }).click();
    const rows = studio.locator("ol > [data-outline-id]");
    await expect(rows.nth(2)).toContainText("Heading");
    await button("Undo").click();
    await expect(rows.nth(2)).toHaveAttribute("data-outline-id", "home-hero");
    await button("Redo").click();
    await expect(rows.nth(2)).toContainText("Heading");
    expect(errors).toEqual([]);
  });

  test("canvas actions and outline grip share the same history", async ({ page, context }) => {
    await context.addCookies([{ name: SESSION_COOKIE, value: sessionToken, url: BASE_URL }]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/admin/pages/${homePageId}`);
    const canvas = pageFrame(page);
    const heading = canvas.locator('[data-block-id="home-h1"]');
    const rows = page.locator("[data-studio] [data-outline-id]");
    await expect(heading).toBeVisible();
    const count = await rows.count();
    const action = async (name: string) => {
      const button = heading.locator(`:scope > .fh-actions [data-action="${name}"]`);
      await button.focus();
      await button.click();
    };
    await action("moveDown");
    await expect(rows.nth(1)).toHaveAttribute("data-outline-id", "home-h1");
    await action("moveUp");
    await expect(rows.first()).toHaveAttribute("data-outline-id", "home-h1");
    await action("duplicate");
    await expect(page.locator('[data-studio] [role="status"]')).toHaveText("Saved", { timeout: 15_000 });
    await expect(page.locator('section[aria-label="Preview"]')).not.toHaveAttribute("aria-busy", "true");
    await expect(rows).toHaveCount(count + 1);
    await action("remove");
    await expect(rows).toHaveCount(count);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(rows).toHaveCount(count + 1);
    const grip = rows.first().locator('[draggable="true"]').first();
    const target = rows.nth(1);
    await grip.dragTo(target, { targetPosition: { x: 20, y: (await target.boundingBox())!.height - 3 } });
    await expect(rows.nth(1)).toHaveAttribute("data-outline-id", "home-h1");
  });
});
