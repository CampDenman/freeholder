-- Copyright (C) 2026 Tony Aly
-- SPDX-License-Identifier: Apache-2.0
ALTER TABLE agents
  ADD COLUMN IF NOT EXISTS untrusted_write_scopes text[] NOT NULL DEFAULT '{}'::text[];
--> statement-breakpoint
ALTER TABLE agents
  ADD COLUMN IF NOT EXISTS max_untrusted_writes_per_run integer NOT NULL DEFAULT 10;
--> statement-breakpoint
ALTER TABLE runs
  ADD COLUMN IF NOT EXISTS untrusted_data_seen boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE runs
  ADD COLUMN IF NOT EXISTS untrusted_write_count integer NOT NULL DEFAULT 0;
