// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { test, expect } from "@playwright/test";
import { createSession, SESSION_COOKIE } from "@/core/auth/sessions";
import { users } from "@/core/auth/schema";
import { contacts } from "@/core/contacts/schema";
import { closeDb, db } from "@/core/db";
import { CUSTOMER } from "../helpers/spine";
import { C11_BASE_URL, seedC11Owner, useOwnerSession } from "./owner-session";

test("a customer publishes a screenshot and a moderator can feature the case study", async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  const owner = await seedC11Owner();
  const email = "showcase@example.test";
  await db().insert(users).values({ id: CUSTOMER.userId, email, role: "customer" });
  await db().insert(contacts).values({ userId: CUSTOMER.userId, name: "Island Artist", email });
  const session = await db().transaction((tx) => createSession(tx, CUSTOMER.userId));
  await context.addCookies([{ name: SESSION_COOKIE, value: session.token, url: C11_BASE_URL }]);
  await page.goto("/portal/showcase");
  const form = page.locator("main details[open] form");
  await form.locator('[name="title"]').fill("Island Art");
  await form.locator('[name="category"]').fill("Studio");
  await form.locator('[name="url"]').fill("https://studio.example.org/");
  await form.locator('[name="solution"]').fill("A print gallery with online orders.");
  await form.locator('[name="image"]').setInputFiles("seed/demo/photos/main-street-golden.jpg");
  await form.locator('[name="status"]').selectOption("published");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("main article h2")).toContainText("Island Art");
  await page.goto("/showcase/island-art");
  await expect(page.getByText("A print gallery with online orders.")).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator("main img")
        .first()
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBeGreaterThan(0);
  await useOwnerSession(context, owner);
  await page.goto("/admin/showcase");
  await page.locator('input[name="featured"]').check();
  await page.locator('button[value="moderate"]').click();
  await expect(page.locator('input[name="featured"]')).toHaveAttribute("checked", "");
  await context.clearCookies();
  await page.goto("/showcase");
  await expect(page.locator("main article")).toContainText("Featured");
});

test.afterAll(closeDb);
