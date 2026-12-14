import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveProjectRoot, ticketsPathFor } from "../src/shared/paths";

const created: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "tickety-paths-"));
  created.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of created.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("resolveProjectRoot", () => {
  it("walks up to the nearest .git", () => {
    const root = tempDir();
    mkdirSync(join(root, ".git"));
    mkdirSync(join(root, "packages", "app"), { recursive: true });
    writeFileSync(join(root, "packages", "app", "package.json"), "{}");

    expect(resolveProjectRoot(join(root, "packages", "app"))).toBe(realpathSync.native(root));
  });

  it("falls back to the nearest package.json", () => {
    const root = tempDir();
    mkdirSync(join(root, "src", "deep"), { recursive: true });
    writeFileSync(join(root, "package.json"), "{}");

    expect(resolveProjectRoot(join(root, "src", "deep"))).toBe(realpathSync.native(root));
  });

  it("uses the current directory when nothing marks a project", () => {
    const root = tempDir();
    expect(resolveProjectRoot(root)).toBe(realpathSync.native(root));
  });

  it("places tickets in .config/tickety", () => {
    expect(ticketsPathFor("C:\\project")).toBe(join("C:\\project", ".config", "tickety", "tickets.json"));
  });
});
