// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { uploadAsset } from "@/core/media/service";
import { env } from "@/core/env";
import { create, update, remove, adminModerate, available } from "@/modules/showcase/service";
import { viewer } from "../../../showcase-ui";
export async function saveSite(form: FormData) {
  const actor = await viewer();
  if (actor.kind !== "user") redirect("/portal/login");
  const field = (k: string) => {
    const value = form.get(k);
    return typeof value === "string" ? value.trim() : "";
  };
  const id = field("id"),
    intent = field("intent");
  const path = field("admin") === "1" ? "/admin/showcase" : "/portal/showcase";
  try {
    if (intent === "delete") await remove.call({ id }, actor);
    else if (intent === "moderate")
      await adminModerate.call(
        { id, status: field("status") as "draft" | "published" | "hidden", featured: form.has("featured") },
        actor,
      );
    else {
      const file = form.get("image");
      let thumbnailMediaId: string | null | undefined = form.has("clear") ? null : undefined;
      if (file instanceof File && file.size) {
        if (
          file.size > 900000 ||
          !["image/jpeg", "image/webp", "image/png"].includes(file.type) ||
          env().FREEHOLDER_PLAYGROUND === "1" ||
          !(await available.call({}, actor))
        )
          throw Error();
        const image = await uploadAsset.call(
          {
            filename: file.name,
            contentType: file.type,
            bytes: new Uint8Array(await file.arrayBuffer()),
            altText: field("title"),
          },
          actor,
        );
        thumbnailMediaId = image.id;
      }
      const data = {
        title: field("title"),
        category: field("category"),
        tagline: field("tagline"),
        url: field("url"),
        thumbnailUrl: field("thumbnailUrl") || null,
        ...(thumbnailMediaId !== undefined ? { thumbnailMediaId } : {}),
        status: field("status") === "published" ? ("published" as const) : ("draft" as const),
        modulesUsed: field("modulesUsed")
          .split(",")
          .map((m) => m.trim())
          .filter(Boolean),
        summary: field("summary"),
        challenge: field("challenge"),
        solution: field("solution"),
        results: field("results"),
        metrics: field("metrics")
          .split("\n")
          .filter(Boolean)
          .map((line) => {
            const [label, ...value] = line.split(":");
            return { label: label!, value: value.join(":") };
          }),
      };
      if (id) await update.call({ id, ...data }, actor);
      else await create.call(data, actor);
    }
  } catch {
    redirect(path + "?error=1");
  }
  revalidatePath("/showcase", "layout");
  redirect(path);
}
