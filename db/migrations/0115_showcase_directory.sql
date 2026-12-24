-- Copyright (C) 2026 Tony Aly
-- SPDX-License-Identifier: Apache-2.0
CREATE TABLE showcase_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  owner_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  title text NOT NULL,
  tagline text NOT NULL DEFAULT '',
  url text NOT NULL,
  category text NOT NULL,
  thumbnail_url text,
  thumbnail_media_id uuid REFERENCES assets(id) ON DELETE SET NULL,
  modules_used jsonb NOT NULL DEFAULT '[]',
  summary text NOT NULL DEFAULT '',
  challenge text NOT NULL DEFAULT '',
  solution text NOT NULL DEFAULT '',
  results text NOT NULL DEFAULT '',
  metrics jsonb NOT NULL DEFAULT '[]',
  featured boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('published','draft','hidden')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX showcase_directory_idx ON showcase_sites(status,featured,created_at);
--> statement-breakpoint
CREATE INDEX showcase_owner_idx ON showcase_sites(owner_user_id);
