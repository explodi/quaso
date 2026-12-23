// SPDX-License-Identifier: MIT
import { expect, test } from "vitest";
import { imageProblem } from "./check_cloudflare_version.ts";

const TAGS = "v1.0.120\nv1.0.117\nv1.0.0-rc.2\n";

test("the image of the checked-out version is right, from any registry", () => {
  expect(imageProblem("docker.io/explodi/quaso:1.0.120", "v1.0.120\n", TAGS)).toBe(null);
  expect(imageProblem("localhost:5000/fork/game:1.0.120", "v1.0.120\n", TAGS)).toBe(null);
});

test("a commit with two versions accepts either image", () => {
  const tagsHere = "v1.0.120\nv1.0.0\n";
  expect(imageProblem("docker.io/explodi/quaso:1.0.120", tagsHere, TAGS)).toBe(null);
  expect(imageProblem("docker.io/explodi/quaso:1.0.0", tagsHere, TAGS)).toBe(null);
});

test("another version, or none, gets the line to write", () => {
  expect(imageProblem("docker.io/explodi/quaso:1.0.117", "v1.0.120\n", TAGS)).toBe(
    'You checked out Quaso 1.0.120, but the image is "docker.io/explodi/quaso:1.0.117". ' +
      'In deploy/cloudflare/wrangler.jsonc, write: "image": "docker.io/explodi/quaso:1.0.120"',
  );
  expect(imageProblem("docker.io/explodi/quaso:VERSION", "v1.0.120\n", TAGS)).toContain(
    'write: "image": "docker.io/explodi/quaso:1.0.120"',
  );
  expect(imageProblem("localhost:5000/fork/game", "v1.0.120\n", TAGS)).toContain(
    'write: "image": "localhost:5000/fork/game:1.0.120"',
  );
});

test("a commit that isn't a published version names the newest one", () => {
  expect(imageProblem("docker.io/explodi/quaso:1.0.120", "", TAGS)).toBe(
    "The checked-out commit is not a published version of Quaso. " +
      "Check out the newest version in this clone: git checkout v1.0.120",
  );
  expect(imageProblem("docker.io/explodi/quaso:1.0.0", "v1.0.0-rc.2\n", TAGS)).toContain(
    "git checkout v1.0.120",
  );
});

test("a clone without tags says how to get them", () => {
  expect(imageProblem("docker.io/explodi/quaso:1.0.120", "", "")).toContain("git fetch --tags");
});
