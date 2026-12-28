-- Copyright (C) 2026 Tony Aly
-- SPDX-License-Identifier: Apache-2.0
CREATE TABLE findmestill_desk_devices (
  id uuid PRIMARY KEY,
  identity text NOT NULL REFERENCES findmestill_desks(identity) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label text NOT NULL,
  signature_key text NOT NULL,
  authorization_jws text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX findmestill_desk_devices_identity_idx ON findmestill_desk_devices (identity) WHERE revoked_at IS NULL;
--> statement-breakpoint
CREATE TABLE findmestill_desk_key_packages (
  id uuid PRIMARY KEY,
  device_id uuid NOT NULL REFERENCES findmestill_desk_devices(id) ON DELETE CASCADE,
  key_package text NOT NULL,
  last_resort boolean NOT NULL DEFAULT false,
  claimed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX findmestill_desk_key_packages_avail_idx ON findmestill_desk_key_packages (device_id, last_resort, created_at) WHERE claimed_at IS NULL;
--> statement-breakpoint
CREATE TABLE findmestill_guest_threads (
  id uuid PRIMARY KEY,
  identity text NOT NULL REFERENCES findmestill_desks(identity) ON DELETE CASCADE,
  desk_queue_id text NOT NULL UNIQUE,
  guest_queue_id text NOT NULL UNIQUE,
  guest_write_cap_hash text NOT NULL UNIQUE,
  guest_read_cap_hash text NOT NULL UNIQUE,
  mls_epoch integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'blocked', 'closed')),
  retention_days integer NOT NULL DEFAULT 30 CHECK (retention_days >= 1 AND retention_days <= 365),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX findmestill_guest_threads_identity_idx ON findmestill_guest_threads (identity, updated_at DESC);
--> statement-breakpoint
CREATE TABLE findmestill_mailbox_envelopes (
  id uuid PRIMARY KEY,
  thread_id uuid NOT NULL REFERENCES findmestill_guest_threads(id) ON DELETE CASCADE,
  queue_id text NOT NULL,
  seq integer NOT NULL,
  client_message_id text NOT NULL,
  mls_epoch integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('welcome', 'commit', 'application', 'ack')),
  padded_ciphertext text NOT NULL,
  frank_tag text,
  expires_at timestamptz NOT NULL,
  acked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (thread_id, seq),
  UNIQUE (thread_id, queue_id, client_message_id)
);
--> statement-breakpoint
CREATE INDEX findmestill_mailbox_envelopes_queue_seq_idx ON findmestill_mailbox_envelopes (queue_id, seq);
--> statement-breakpoint
CREATE INDEX findmestill_mailbox_envelopes_expires_idx ON findmestill_mailbox_envelopes (expires_at);
