// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Structured private cards encoded strictly inside OpenMLS application payloads so
// the server never sees appointment offers, call invites, or attachment metadata.

const STRUCTURED_PREFIX = "fms-card:v1:";

export interface BookingOfferCard {
  kind: "booking-offer";
  title: string;
  durationMin: number;
  calendarName: string;
  bookingUrl: string;
  note?: string;
}

export interface PrivateCallInviteCard {
  kind: "call-invite";
  room: string;
  mediaKey: string;
  generation: number;
  media: "voice" | "video";
}

export type StructuredPrivateCard = BookingOfferCard | PrivateCallInviteCard;

export function encodeStructuredCard(card: StructuredPrivateCard): string {
  return `${STRUCTURED_PREFIX}${JSON.stringify(card)}`;
}

export function decodeStructuredCard(body: string): StructuredPrivateCard | null {
  if (!body.startsWith(STRUCTURED_PREFIX)) return null;
  try {
    const parsed: unknown = JSON.parse(body.slice(STRUCTURED_PREFIX.length));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (
      obj.kind === "booking-offer"
      && typeof obj.title === "string"
      && typeof obj.durationMin === "number"
      && typeof obj.calendarName === "string"
      && typeof obj.bookingUrl === "string"
      && /^https?:\/\//.test(obj.bookingUrl)
    ) {
      return {
        kind: "booking-offer",
        title: obj.title.slice(0, 140),
        durationMin: obj.durationMin,
        calendarName: obj.calendarName.slice(0, 120),
        bookingUrl: obj.bookingUrl,
        note: typeof obj.note === "string" ? obj.note.slice(0, 300) : undefined,
      };
    }
    if (
      obj.kind === "call-invite"
      && typeof obj.room === "string"
      && typeof obj.mediaKey === "string"
      && typeof obj.generation === "number"
    ) {
      return {
        kind: "call-invite",
        room: obj.room,
        mediaKey: obj.mediaKey,
        generation: obj.generation,
        media: obj.media === "video" ? "video" : "voice",
      };
    }
    return null;
  } catch {
    return null;
  }
}
