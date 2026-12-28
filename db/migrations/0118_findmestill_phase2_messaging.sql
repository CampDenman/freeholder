-- FindMeStill Phase 2 + Phase 3 foundations:
-- encrypted attachments (voice notes and files), zero-knowledge recovery vaults,
-- Discovery v1.1 publications, shared desk thread assignment, opt-in content-free email nudges,
-- and opt-in booking offer cards.
ALTER TABLE "findmestill_desks"
  ADD COLUMN IF NOT EXISTS "booking_cards_enabled" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "findmestill_guest_threads"
  ADD COLUMN IF NOT EXISTS "assigned_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "findmestill_guest_threads"
  ADD COLUMN IF NOT EXISTS "nudge_email" text;
--> statement-breakpoint
ALTER TABLE "findmestill_guest_threads"
  ADD COLUMN IF NOT EXISTS "nudge_enabled" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "findmestill_guest_threads"
  ADD COLUMN IF NOT EXISTS "desk_replied_at" timestamp with time zone;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "findmestill_guest_threads_assigned_idx"
  ON "findmestill_guest_threads" ("identity", "assigned_user_id")
  WHERE "assigned_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "findmestill_encrypted_attachments" (
  "id" uuid PRIMARY KEY NOT NULL,
  "thread_id" uuid NOT NULL REFERENCES "findmestill_guest_threads"("id") ON DELETE CASCADE,
  "uploader_role" text NOT NULL,
  "byte_size" integer NOT NULL,
  "sha256" text NOT NULL,
  "ciphertext_b64" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "deleted_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "findmestill_encrypted_attachments_thread_idx"
  ON "findmestill_encrypted_attachments" ("thread_id", "created_at")
  WHERE "deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "findmestill_encrypted_attachments_expires_idx"
  ON "findmestill_encrypted_attachments" ("expires_at")
  WHERE "deleted_at" IS NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "findmestill_recovery_vaults" (
  "id" text PRIMARY KEY NOT NULL,
  "auth_token_hash" text NOT NULL UNIQUE,
  "ciphertext_b64" text NOT NULL,
  "byte_size" integer NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "findmestill_recovery_vaults_expires_idx"
  ON "findmestill_recovery_vaults" ("expires_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "findmestill_desk_v11_publications" (
  "identity" text PRIMARY KEY NOT NULL REFERENCES "findmestill_desks"("identity") ON DELETE CASCADE,
  "id_chain_json" text NOT NULL,
  "locator_jws" text NOT NULL,
  "loc_sequence" integer NOT NULL,
  "loc_expires_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
