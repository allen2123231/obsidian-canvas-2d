import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it.each(["1.6.0", "1.8.0"])("records a new release with minimum Obsidian %s", (minAppVersion) => {
  const directory = mkdtempSync(join(tmpdir(), "canvas-2d-version-"));
  try {
    writeFileSync(join(directory, "manifest.json"), JSON.stringify({
      id: "obsidian-canvas-2d", version: "0.1.0-alpha.1", minAppVersion,
    }));
    writeFileSync(join(directory, "versions.json"), JSON.stringify({ "0.1.0-alpha.1": "1.6.0" }));
    execFileSync(process.execPath, [resolve("scripts/version-bump.mjs")], {
      cwd: directory, env: { ...process.env, npm_package_version: "0.3.0" },
    });
    expect(JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8"))).toEqual({
      id: "obsidian-canvas-2d", version: "0.3.0", minAppVersion,
    });
    expect(JSON.parse(readFileSync(join(directory, "versions.json"), "utf8"))).toEqual({
      "0.1.0-alpha.1": "1.6.0", "0.3.0": minAppVersion,
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
