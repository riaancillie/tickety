import { createHash } from "node:crypto";

export const PORT_MIN = 4700;
export const PORT_COUNT = 300;

export function canonicalProjectPath(projectRoot: string): string {
  // Windows and macOS compare paths case-insensitively; lower-casing is stable there
  // and effectively unique on Linux. Separators are normalised before hashing.
  return projectRoot.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
}

export function projectKey(projectRoot: string): string {
  return createHash("sha256")
    .update(canonicalProjectPath(projectRoot))
    .digest("hex")
    .slice(0, 16);
}

export function portForProject(projectRoot: string): number {
  const digest = createHash("sha256").update(canonicalProjectPath(projectRoot)).digest("hex");
  return PORT_MIN + (Number.parseInt(digest.slice(0, 8), 16) % PORT_COUNT);
}

export function candidatePorts(base: number, count = 12): number[] {
  const start = base >= PORT_MIN && base < PORT_MIN + PORT_COUNT ? base : PORT_MIN;
  return Array.from({ length: count }, (_, i) => PORT_MIN + (((start - PORT_MIN + i) % PORT_COUNT) + PORT_COUNT) % PORT_COUNT);
}
