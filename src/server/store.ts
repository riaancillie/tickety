import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { watch, type FSWatcher } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { promisify } from "node:util";
import { parseTicketText } from "../shared/parse.js";
import { projectNameFor, relativeTicketsPath, ticketsPathFor } from "../shared/paths.js";
import {
  countTickets,
  emptyCounts,
  type Counts,
  type Snapshot,
  type Ticket,
  type Warning,
} from "../shared/types.js";

const execFileAsync = promisify(execFile);

async function isGitIgnored(projectRoot: string, relativePath: string): Promise<boolean | null> {
  try {
    await execFileAsync("git", ["-C", projectRoot, "check-ignore", "-q", "--", relativePath], {
      timeout: 1500,
      windowsHide: true,
    });
    return true;
  } catch (error) {
    const code = (error as { code?: string | number }).code;
    // exit 1 means "not ignored"; 128 usually means "not a git repository".
    return code === 1 || code === "1" ? false : null;
  }
}

/**
 * Owns the ticket file: reads it, validates tolerantly, and pushes a fresh
 * read-only snapshot to subscribers whenever the file changes.
 */
export class TicketStore {
  readonly projectRoot: string;
  readonly projectName: string;
  readonly ticketsPath: string;

  private value: Snapshot;
  private lastGood: Ticket[] = [];
  private lastGoodWarnings: Warning[] = [];
  private lastGoodVersion: number | null = null;
  private lastRevision = "";
  private listeners = new Set<(snapshot: Snapshot) => void>();
  private watcher: FSWatcher | null = null;
  private rootWatcher: FSWatcher | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private debounceTimer: NodeJS.Timeout | null = null;
  private gitCache: { revision: string; ignored: boolean | null } | null = null;
  private closed = false;

  constructor(projectRoot: string) {
    this.projectRoot = projectRoot;
    this.projectName = projectNameFor(projectRoot);
    this.ticketsPath = ticketsPathFor(projectRoot);
    this.value = {
      type: "snapshot",
      revision: "missing",
      readAt: new Date().toISOString(),
      projectName: this.projectName,
      projectRoot: this.projectRoot,
      ticketsPath: this.ticketsPath,
      exists: false,
      version: null,
      fileUpdatedAt: null,
      tickets: [],
      warnings: [],
      counts: emptyCounts(),
      gitIgnored: null,
    };
  }

  get snapshot(): Snapshot {
    return this.value;
  }

  subscribe(listener: (snapshot: Snapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async start(): Promise<void> {
    await this.reload(true);
    this.ensureWatcher();
    this.ensureRootWatcher();
    this.pollTimer = setInterval(() => void this.tick(), 2000);
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.watcher?.close();
    this.watcher = null;
    this.rootWatcher?.close();
    this.rootWatcher = null;
    this.listeners.clear();
  }

  private async tick(): Promise<void> {
    this.ensureWatcher();
    await this.reload(false);
  }

  private ensureWatcher(): void {
    if (this.watcher || this.closed) return;
    try {
      this.watcher = watch(dirname(this.ticketsPath), { persistent: true }, (_event, filename) => {
        if (!filename || filename.toString() === "tickets.json") this.schedule();
      });
      this.watcher.on("error", () => {
        this.watcher?.close();
        this.watcher = null;
      });
    } catch {
      // The directory does not exist yet; the 2s poll retries this.
      this.watcher = null;
    }
  }

  private schedule(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.reload(false);
    }, 80);
  }

  /**
   * The git-ignore warning should clear when the user adds the pattern, without
   * waiting for the ticket file itself to change.
   */
  private ensureRootWatcher(): void {
    if (this.rootWatcher || this.closed) return;
    try {
      this.rootWatcher = watch(this.projectRoot, { persistent: true }, (_event, filename) => {
        if (!filename) return;
        const name = filename.toString();
        if (name !== ".gitignore" && name !== ".git") return;
        this.gitCache = null;
        void this.reload(true);
      });
      this.rootWatcher.on("error", () => {
        this.rootWatcher?.close();
        this.rootWatcher = null;
      });
    } catch {
      this.rootWatcher = null;
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      try {
        listener(this.value);
      } catch {
        // A broken subscriber must not stop the others.
      }
    }
  }

  private async reload(force: boolean): Promise<void> {
    if (this.closed) return;

    let raw: string | null = null;
    let modifiedIso = new Date().toISOString();
    try {
      raw = await readFile(this.ticketsPath, "utf8");
      const info = await stat(this.ticketsPath);
      modifiedIso = info.mtime.toISOString();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        // Permission problems and similar: keep the previous snapshot but do not crash.
        if (force) {
          this.value = {
            ...this.value,
            readAt: new Date().toISOString(),
            parseIssue: { message: (error as Error).message },
          };
          this.emit();
        }
        return;
      }
    }

    if (raw === null) {
      if (!force && this.lastRevision === "missing") return;
      this.lastRevision = "missing";
      this.value = {
        type: "snapshot",
        revision: "missing",
        readAt: new Date().toISOString(),
        projectName: this.projectName,
        projectRoot: this.projectRoot,
        ticketsPath: this.ticketsPath,
        exists: false,
        version: null,
        fileUpdatedAt: null,
        tickets: [],
        warnings: [],
        counts: emptyCounts(),
        gitIgnored: null,
      };
      this.emit();
      return;
    }

    const revision = createHash("sha1").update(raw).digest("hex").slice(0, 16);
    if (!force && revision === this.lastRevision) return;
    this.lastRevision = revision;

    const parsed = parseTicketText(raw, modifiedIso);
    if (!parsed.parseIssue) {
      this.lastGood = parsed.tickets;
      this.lastGoodWarnings = parsed.warnings;
      this.lastGoodVersion = parsed.version;
    }

    const gitIgnored = await this.gitIgnoredFor(revision);

    this.value = {
      type: "snapshot",
      revision,
      readAt: new Date().toISOString(),
      projectName: this.projectName,
      projectRoot: this.projectRoot,
      ticketsPath: this.ticketsPath,
      exists: true,
      version: parsed.parseIssue ? this.lastGoodVersion : parsed.version,
      fileUpdatedAt: parsed.parseIssue ? null : parsed.fileUpdatedAt,
      tickets: parsed.parseIssue ? this.lastGood : parsed.tickets,
      warnings: parsed.parseIssue ? this.lastGoodWarnings : parsed.warnings,
      counts: countTickets(parsed.parseIssue ? this.lastGood : parsed.tickets),
      ...(parsed.parseIssue ? { parseIssue: parsed.parseIssue } : {}),
      gitIgnored,
    };
    this.emit();
  }

  private async gitIgnoredFor(revision: string): Promise<boolean | null> {
    if (this.gitCache?.revision === revision) return this.gitCache.ignored;
    const ignored = await isGitIgnored(this.projectRoot, relativeTicketsPath(this.projectRoot));
    this.gitCache = { revision, ignored };
    return ignored;
  }
}
