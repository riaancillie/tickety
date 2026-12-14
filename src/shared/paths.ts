import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

function canonical(path: string): string {
  try {
    return realpathSync.native(path);
  } catch {
    return resolve(path);
  }
}

function findUp(start: string, match: (dir: string) => boolean): string | null {
  let dir = start;
  for (;;) {
    if (match(dir)) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/**
 * The project is the nearest ancestor that looks like a repository root:
 * a `.git` entry wins, otherwise the nearest `package.json`, otherwise cwd.
 */
export function resolveProjectRoot(cwd = process.cwd()): string {
  const start = resolve(cwd);
  const git = findUp(start, (dir) => existsSync(join(dir, ".git")));
  if (git) return canonical(git);
  const pkg = findUp(start, (dir) => existsSync(join(dir, "package.json")));
  if (pkg) return canonical(pkg);
  return canonical(start);
}

export function projectNameFor(projectRoot: string): string {
  return basename(projectRoot) || "project";
}

export function ticketsPathFor(projectRoot: string): string {
  return join(projectRoot, ".config", "tickety", "tickets.json");
}

export function relativeTicketsPath(projectRoot: string): string {
  return relative(projectRoot, ticketsPathFor(projectRoot)).replaceAll("\\", "/");
}

export function isGitRepo(projectRoot: string): boolean {
  return existsSync(join(projectRoot, ".git"));
}
