// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { defineModule } from "@/core/module";
export default defineModule({
  name: "showcase",
  version: "0.1.0",
  requires: ["core"],
  tables: () => import("./tables"),
  services: () => import("./service"),
  seo: { sitemapSources: ["showcase.publishedPaths"] },
});
