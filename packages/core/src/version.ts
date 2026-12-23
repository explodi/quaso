// SPDX-License-Identifier: MIT
import workspace from "../../../package.json" with { type: "json" };

/**
 * The version of every package and artifact (the server, the image, the CLI): the repository's
 * package.json. It ends in .0 in a build made by hand; scripts/stamp_version.ts numbers the
 * published ones.
 */
export const VERSION: string = workspace.version;
