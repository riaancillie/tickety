import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { startViewer, type Viewer } from "../src/server/create";
import type { Snapshot } from "../src/shared/types";

const cleanups: Array<() => void | Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const cleanup = cleanups.pop();
    if (cleanup) await cleanup();
  }
});

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function ticketsFile(root: string, tickets: unknown[]): string {
  const dir = join(root, ".config", "tickety");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, "tickets.json");
  writeFileSync(
    path,
    JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), tickets }, null, 2),
    "utf8",
  );
  return path;
}

function ticket(id: string, status = "todo"): Record<string, unknown> {
  return {
    id,
    title: `Ticket ${id}`,
    status,
    priority: "normal",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
  };
}

async function boot(tickets: unknown[] | null = [ticket("T-1")]): Promise<{
  viewer: Viewer;
  root: string;
  file: string | null;
  shutdown: ReturnType<typeof vi.fn>;
}> {
  const root = tempDir("tickety-viewer-");
  const staticDir = tempDir("tickety-static-");
  writeFileSync(join(staticDir, "index.html"), "<!doctype html><title>viewer</title>", "utf8");
  const file = tickets ? ticketsFile(root, tickets) : null;
  const shutdown = vi.fn();
  const viewer = await startViewer({ projectRoot: root, port: 0, staticDir, onShutdown: shutdown });
  cleanups.push(() => viewer.close());
  return { viewer, root, file, shutdown };
}

function nextSnapshot(ws: WebSocket, predicate: (snapshot: Snapshot) => boolean): Promise<Snapshot> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off("message", onMessage);
      reject(new Error("timed out waiting for a snapshot"));
    }, 4000);
    const onMessage = (data: WebSocket.RawData): void => {
      const snapshot = JSON.parse(String(data)) as Snapshot;
      if (!predicate(snapshot)) return;
      clearTimeout(timer);
      ws.off("message", onMessage);
      resolve(snapshot);
    };
    ws.on("message", onMessage);
  });
}

async function connect(port: number): Promise<{ ws: WebSocket; first: Snapshot }> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const first = await new Promise<Snapshot>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no initial snapshot")), 4000);
    ws.once("message", (data) => {
      clearTimeout(timer);
      resolve(JSON.parse(String(data)) as Snapshot);
    });
    ws.once("error", reject);
  });
  return { ws, first };
}

describe("viewer server", () => {
  it("serves the snapshot, health and app shell", async () => {
    const { viewer } = await boot();
    const snapshot = (await (await fetch(`${viewer.url}api/tickets`)).json()) as Snapshot;
    expect(snapshot.exists).toBe(true);
    expect(snapshot.counts.open).toBe(1);
    expect(snapshot.projectName).toContain("tickety-viewer-");

    const health = (await (await fetch(`${viewer.url}api/health`)).json()) as Record<string, unknown>;
    expect(health.app).toBe("tickety");
    expect(health.port).toBe(viewer.port);
    expect(health.projectRoot).toBe(viewer.store.projectRoot);

    const page = await (await fetch(viewer.url)).text();
    expect(page).toContain("<title>viewer</title>");
  });

  it("pushes a new snapshot over the socket when the file changes", async () => {
    const { viewer, file } = await boot();
    const { ws, first } = await connect(viewer.port);
    cleanups.push(() => ws.terminate());
    expect(first.tickets).toHaveLength(1);

    const updated = nextSnapshot(ws, (snapshot) => snapshot.tickets.length === 2);
    writeFileSync(file as string, JSON.stringify({ version: 1, tickets: [ticket("T-1"), ticket("T-2", "doing")] }), "utf8");
    const snapshot = await updated;
    expect(snapshot.counts.doing).toBe(1);
    expect(ws.readyState).toBe(WebSocket.OPEN);
  });

  it("keeps the last readable board when the file breaks", async () => {
    const { viewer, file } = await boot();
    const { ws } = await connect(viewer.port);
    cleanups.push(() => ws.terminate());

    const broken = nextSnapshot(ws, (snapshot) => snapshot.parseIssue !== undefined);
    writeFileSync(file as string, '{ "version": 1, "tickets": [', "utf8");
    const snapshot = await broken;
    expect(snapshot.tickets).toHaveLength(1);
    expect(snapshot.parseIssue?.message).toBeTruthy();
  });

  it("reports a missing ticket file without failing", async () => {
    const { viewer, root } = await boot(null);
    const snapshot = (await (await fetch(`${viewer.url}api/tickets`)).json()) as Snapshot;
    expect(snapshot.exists).toBe(false);
    expect(snapshot.tickets).toHaveLength(0);
    expect(snapshot.ticketsPath).toBe(join(root, ".config", "tickety", "tickets.json"));
  });

  it("shuts down through the local endpoint", async () => {
    const { viewer, shutdown } = await boot();
    const response = await fetch(`${viewer.url}api/shutdown`, { method: "POST" });
    expect(response.status).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(shutdown).toHaveBeenCalledOnce();
  });

  it("refuses a cross-origin shutdown", async () => {
    const { viewer, shutdown } = await boot();
    const response = await fetch(`${viewer.url}api/shutdown`, {
      method: "POST",
      headers: { origin: "http://evil.example" },
    });
    expect(response.status).toBe(403);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(shutdown).not.toHaveBeenCalled();
  });

  it("accepts a loopback origin from the dev proxy", async () => {
    const { viewer, shutdown } = await boot();
    const response = await fetch(`${viewer.url}api/shutdown`, {
      method: "POST",
      headers: { origin: "http://127.0.0.1:5180" },
    });
    expect(response.status).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(shutdown).toHaveBeenCalledOnce();
  });
});
