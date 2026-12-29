// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { findMeStillContactId } from "@/core/findmestill/discovery";
import { readPublishedFindMeStillDesk } from "@/core/findmestill/service";
import { currentBusiness } from "@/core/settings/read";
import { getT } from "../../../i18n";
import { GuestPrivateChat } from "./GuestPrivateChat";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function PublicPrivateMessagePage({
  params,
}: {
  params: Promise<{ identity: string }>;
}) {
  const parsed = findMeStillContactId.safeParse((await params).identity);
  if (!parsed.success) notFound();
  const [published, business, t] = await Promise.all([
    readPublishedFindMeStillDesk.call({ identity: parsed.data }, { kind: "anonymous" }),
    currentBusiness(),
    getT(),
  ]);
  if (!published) notFound();

  const businessName = business?.name ?? t("common.appName");
  return (
    <GuestPrivateChat
      identity={parsed.data}
      businessName={businessName}
      labels={{
        title: t("findMeStill.privateChat.title", { business: businessName }),
        subtitle: t("findMeStill.privateChat.subtitle"),
        verifiedBadge: t("findMeStill.privateChat.verifiedBadge"),
        unavailable: t("findMeStill.privateChat.unavailable"),
        placeholder: t("findMeStill.privateChat.placeholder"),
        send: t("findMeStill.privateChat.send"),
        sending: t("findMeStill.privateChat.sending"),
        sent: t("findMeStill.privateChat.sent"),
        delivered: t("findMeStill.privateChat.delivered"),
        failed: t("findMeStill.privateChat.failed"),
        you: t("findMeStill.privateChat.you"),
        desk: businessName,
        storageNotice: t("findMeStill.privateChat.storageNotice"),
        copyReturnLink: t("findMeStill.privateChat.copyReturnLink"),
        copiedReturnLink: t("findMeStill.privateChat.copiedReturnLink"),
        refreshReplies: t("findMeStill.privateChat.refreshReplies"),
        emptyPrompt: t("findMeStill.privateChat.emptyPrompt", { business: businessName }),
        verificationFailed: t("findMeStill.privateChat.verificationFailed"),
        recordVoice: t("findMeStill.privateChat.recordVoice"),
        stopVoice: t("findMeStill.privateChat.stopVoice"),
        attachFile: t("findMeStill.privateChat.attachFile"),
        attachmentsLocked: t("findMeStill.privateChat.attachmentsLocked"),
        pendingAttachment: t("findMeStill.privateChat.pendingAttachment"),
        removeAttachment: t("findMeStill.privateChat.removeAttachment"),
        loadAttachment: t("findMeStill.privateChat.loadAttachment"),
        downloadAttachment: t("findMeStill.privateChat.downloadAttachment"),
        bookingOfferHeading: t("findMeStill.privateChat.bookingOfferHeading"),
        bookingOfferOpen: t("findMeStill.privateChat.bookingOfferOpen"),
        nudgeSummary: t("findMeStill.privateChat.nudgeSummary"),
        nudgeHint: t("findMeStill.privateChat.nudgeHint"),
        nudgeEmailPlaceholder: t("findMeStill.privateChat.nudgeEmailPlaceholder"),
        nudgeEnable: t("findMeStill.privateChat.nudgeEnable"),
        nudgeDisable: t("findMeStill.privateChat.nudgeDisable"),
        nudgeSaved: t("findMeStill.privateChat.nudgeSaved"),
        vaultSummary: t("findMeStill.privateChat.vaultSummary"),
        vaultHint: t("findMeStill.privateChat.vaultHint"),
        vaultHistoryNone: t("findMeStill.privateChat.vaultHistoryNone"),
        vaultHistory30d: t("findMeStill.privateChat.vaultHistory30d"),
        vaultHistoryAll: t("findMeStill.privateChat.vaultHistoryAll"),
        vaultCreate: t("findMeStill.privateChat.vaultCreate"),
        vaultBundleLabel: t("findMeStill.privateChat.vaultBundleLabel"),
        vaultRestoreLabel: t("findMeStill.privateChat.vaultRestoreLabel"),
        vaultRestoreButton: t("findMeStill.privateChat.vaultRestoreButton"),
        vaultRestored: t("findMeStill.privateChat.vaultRestored"),
        startVoiceCall: t("findMeStill.calls.startVoice"),
        startVideoCall: t("findMeStill.calls.startVideo"),
        callInviteHeading: t("findMeStill.calls.inviteHeading"),
        joinCall: t("findMeStill.calls.joinCall"),
        ohttpToggle: t("findMeStill.ohttp.toggle"),
        ohttpActive: t("findMeStill.ohttp.active"),
        call: {
          connecting: t("findMeStill.calls.connecting"),
          liveEncrypted: t("findMeStill.calls.liveEncrypted"),
          failed: t("findMeStill.calls.failed"),
          mute: t("findMeStill.calls.mute"),
          unmute: t("findMeStill.calls.unmute"),
          cameraOff: t("findMeStill.calls.cameraOff"),
          cameraOn: t("findMeStill.calls.cameraOn"),
          leave: t("findMeStill.calls.leave"),
          relayBadge: t("findMeStill.calls.relayBadge"),
        },
      }}
    />
  );
}
