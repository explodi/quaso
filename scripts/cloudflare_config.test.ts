// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import ts from "typescript";
import { expect, test } from "vitest";

function readConfig(path: string) {
  const text = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  return ts.parseConfigFileTextToJson(path, text).config;
}

/** What the Worker's code depends on; names, paths, the image and the variables may differ. */
function runtime(config: Record<string, any>) {
  return {
    compatibilityDate: config.compatibility_date,
    compatibilityFlags: config.compatibility_flags,
    alias: config.alias,
    exports: config.exports,
    objects: config.durable_objects.bindings,
    versionMetadata: config.version_metadata,
    assets: { ...config.assets, directory: "" },
    database: config.d1_databases[0].binding,
    bucket: config.r2_buckets[0].binding,
    containers: config.containers.map(({ image, image_build_context, ...rest }: any) => rest),
  };
}

test("operators' example runs the Worker as the development config does", () => {
  const development = readConfig("packages/cloudflare/wrangler.jsonc");
  const example = readConfig("deploy/cloudflare/wrangler.example.jsonc");
  expect(runtime(example)).toEqual(runtime(development));
});
