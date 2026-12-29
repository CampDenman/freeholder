// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Always-relayed LiveKit E2EE call room for FindMeStill private messaging.
// Media keys travel strictly inside the OpenMLS group; the SFU receives opaque
// room/seat IDs, an empty display name, and encrypted frames only.
"use client";

import { useEffect, useRef, useState } from "react";
import {
  ExternalE2EEKeyProvider,
  Room,
  RoomEvent,
  Track,
  type RemoteTrack,
} from "livekit-client";
import { unb64 } from "@/modules/members/e2ee/wire";
import { Button } from "@/ui/primitives";

export interface PrivateCallLabels {
  connecting: string;
  liveEncrypted: string;
  failed: string;
  mute: string;
  unmute: string;
  cameraOff: string;
  cameraOn: string;
  leave: string;
  relayBadge: string;
}

export interface ActivePrivateCall {
  url: string;
  token: string;
  room: string;
  mediaKey: string;
  media: "voice" | "video";
}

export function PrivateCallPanel({
  call,
  labels,
  onLeave,
}: {
  call: ActivePrivateCall;
  labels: PrivateCallLabels;
  onLeave: () => void;
}) {
  const [phase, setPhase] = useState<"connecting" | "live" | "failed">("connecting");
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(call.media === "video");
  const [remoteVideoTrack, setRemoteVideoTrack] = useState<Track | null>(null);
  const roomRef = useRef<Room | null>(null);
  const audioHostRef = useRef<HTMLDivElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = remoteVideoRef.current;
    if (!el || !remoteVideoTrack) return;
    remoteVideoTrack.attach(el);
    return () => {
      remoteVideoTrack.detach(el);
    };
  }, [remoteVideoTrack]);

  useEffect(() => {
    let stopped = false;
    let room: Room | undefined;
    let worker: Worker | undefined;

    async function start() {
      const keyProvider = new ExternalE2EEKeyProvider();
      worker = new Worker(new URL("livekit-client/e2ee-worker", import.meta.url));
      room = new Room({
        encryption: { keyProvider, worker },
        adaptiveStream: true,
        dynacast: true,
      });
      roomRef.current = room;

      room
        .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
          if (stopped) return;
          if (track.kind === Track.Kind.Audio && audioHostRef.current) {
            audioHostRef.current.appendChild(track.attach());
          } else if (track.kind === Track.Kind.Video) {
            setRemoteVideoTrack(track);
          }
        })
        .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
          track.detach().forEach((el) => el.remove());
          if (track.kind === Track.Kind.Video) {
            setRemoteVideoTrack((prev) => (prev === track ? null : prev));
          }
        })
        .on(RoomEvent.Disconnected, () => {
          if (!stopped) onLeave();
        });

      await keyProvider.setKey(unb64(call.mediaKey).buffer as ArrayBuffer);
      await room.setE2EEEnabled(true);
      await room.connect(call.url, call.token, {
        rtcConfig: { iceTransportPolicy: "relay" },
      });
      if (stopped) {
        await room.disconnect();
        return;
      }
      await room.localParticipant.setMicrophoneEnabled(true);
      if (call.media === "video" && !stopped) {
        await room.localParticipant.setCameraEnabled(true);
      }
      if (!stopped) setPhase("live");
    }

    start().catch(() => {
      if (!stopped) setPhase("failed");
    });

    return () => {
      stopped = true;
      void room?.disconnect();
      worker?.terminate();
      roomRef.current = null;
    };
  }, [call.media, call.mediaKey, call.token, call.url, onLeave]);

  async function toggleMic() {
    const next = !micOn;
    setMicOn(next);
    await roomRef.current?.localParticipant.setMicrophoneEnabled(next).catch(() => undefined);
  }

  async function toggleCamera() {
    const next = !camOn;
    setCamOn(next);
    await roomRef.current?.localParticipant.setCameraEnabled(next).catch(() => undefined);
  }

  return (
    <div className="grid gap-3 rounded-xl border border-accent bg-surface-muted p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-ink">
          {phase === "live"
            ? labels.liveEncrypted
            : phase === "failed"
              ? labels.failed
              : labels.connecting}
        </span>
        <span className="rounded-full border border-rule bg-surface px-2.5 py-0.5 text-xs text-ink-muted">
          {labels.relayBadge}
        </span>
      </div>

      {remoteVideoTrack && (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className="aspect-video w-full rounded-lg bg-surface"
        />
      )}
      <div ref={audioHostRef} className="sr-only" />

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="quiet" onClick={() => { void toggleMic(); }}>
          {micOn ? labels.mute : labels.unmute}
        </Button>
        {call.media === "video" && (
          <Button type="button" variant="quiet" onClick={() => { void toggleCamera(); }}>
            {camOn ? labels.cameraOff : labels.cameraOn}
          </Button>
        )}
        <Button type="button" variant="quiet" onClick={onLeave}>
          {labels.leave}
        </Button>
      </div>
    </div>
  );
}
