// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { notFound, redirect } from "next/navigation";
import { viewer } from "../../../showcase-ui";
import { available, listMine } from "@/modules/showcase/service";
import { Manager } from "./Manager";
export default async function Mine({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const actor = await viewer();
  if (actor.kind !== "user") redirect("/portal/login?returnTo=/portal/showcase");
  if (!(await available.call({}, actor))) notFound();
  return <Manager sites={await listMine.call({}, actor)} error={(await searchParams).error} />;
}
