// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { notFound } from "next/navigation";
import { requireStaffActor } from "../guard";
import { available, adminList } from "@/modules/showcase/service";
import { Manager } from "../../../portal/(account)/showcase/Manager";
export default async function Moderate({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const actor = await requireStaffActor("showcase", "manage");
  if (!(await available.call({}, actor))) notFound();
  return <Manager admin sites={await adminList.call({}, actor)} error={(await searchParams).error} />;
}
