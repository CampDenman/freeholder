-- Copyright (C) 2026 Tony Aly
-- SPDX-License-Identifier: Apache-2.0
CREATE TABLE passport_spokes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id text NOT NULL UNIQUE,
  name text NOT NULL,
  origin text NOT NULL UNIQUE,
  backchannel_logout_url text NOT NULL,
  secret_hash text NOT NULL,
  signing_cipher text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','revoked')),
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE passport_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  subject text NOT NULL UNIQUE,
  revocation_epoch integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE passport_auth_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash text NOT NULL UNIQUE,
  spoke_id uuid NOT NULL REFERENCES passport_spokes(id) ON DELETE CASCADE,
  identity_id uuid NOT NULL REFERENCES passport_identities(id) ON DELETE CASCADE,
  hub_session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  redirect_uri text NOT NULL,
  state text NOT NULL,
  nonce text NOT NULL,
  code_challenge text NOT NULL,
  code_challenge_method text NOT NULL DEFAULT 'S256',
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE passport_spoke_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identity_id uuid NOT NULL REFERENCES passport_identities(id) ON DELETE CASCADE,
  spoke_id uuid NOT NULL REFERENCES passport_spokes(id) ON DELETE CASCADE,
  hub_session_id uuid NOT NULL,
  last_exchanged_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX passport_spoke_grants_idx0 ON passport_spoke_grants (identity_id, spoke_id);
--> statement-breakpoint
CREATE TABLE passport_logout_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id text NOT NULL UNIQUE,
  identity_id uuid NOT NULL REFERENCES passport_identities(id) ON DELETE CASCADE,
  subject text NOT NULL,
  revocation_epoch integer NOT NULL,
  origin_spoke_id uuid,
  initiated_by text NOT NULL CHECK (initiated_by IN ('hub','spoke','replay_defense')),
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE passport_logout_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  logout_event_id uuid NOT NULL REFERENCES passport_logout_events(id) ON DELETE CASCADE,
  spoke_id uuid NOT NULL REFERENCES passport_spokes(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','delivered','failed','skipped')),
  attempts integer NOT NULL DEFAULT 0,
  http_status integer,
  last_error text,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE passport_spoke_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hub_origin text NOT NULL,
  subject text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  min_valid_epoch integer NOT NULL DEFAULT 1,
  last_synced_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX passport_spoke_links_idx0 ON passport_spoke_links (hub_origin, subject);
--> statement-breakpoint
CREATE UNIQUE INDEX passport_spoke_links_idx1 ON passport_spoke_links (hub_origin, user_id);
--> statement-breakpoint
CREATE TABLE passport_spoke_sessions (
  session_id uuid PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  hub_origin text NOT NULL,
  subject text NOT NULL,
  hub_session_id text NOT NULL,
  epoch integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX passport_spoke_sessions_idx0 ON passport_spoke_sessions (hub_origin, subject, epoch);
--> statement-breakpoint
CREATE INDEX passport_logout_deliveries_due_idx ON passport_logout_deliveries (status, updated_at);
--> statement-breakpoint
CREATE INDEX passport_logout_deliveries_event_idx ON passport_logout_deliveries (logout_event_id, spoke_id);
--> statement-breakpoint
CREATE INDEX passport_spoke_sessions_idx1 ON passport_spoke_sessions (hub_origin, hub_session_id);
--> statement-breakpoint
CREATE TABLE passport_inbound_logout_events (
  event_id text PRIMARY KEY,
  hub_origin text NOT NULL,
  subject text NOT NULL,
  revocation_epoch integer NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);
