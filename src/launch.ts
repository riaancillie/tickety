import { spawn } from "node:child_process";
import {
  closeSync,
  mkdirSync,
  openSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import open from "open";
import { candidatePorts, portForProject, projectKey } from "./shared/port.js";
import { resolveProjectRoot } from "./shared/paths.js";
import type { Health } from "./shared/types.js";

const START_TIMEOUT_MS = 5000;
const LOCK_WAIT_MS = 6000;
const LOCK_STALE_MS = 15000;

async function fetchHealth(port: number, timeoutMs = 300): Promise<Health | null> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: "application/json" },
    });
    if (!response.ok) return null;
    const health = (await response.json()) as Health;
    return health?.app === "tickety" ? health : null;
  } catch {
    return null;
  }
}

async function findRunning(projectRoot: string): Promise<number | null> {
  const key = projectKey(projectRoot);
  for (const port of candidatePorts(portForProject(projectRoot), 32)) {
    const health = await fetchHealth(port);
    if (health?.projectKey === key) return port;
  }
  return null;
}

async function waitForServer(projectRoot: string, basePort: number): Promise<number | null> {
  const key = projectKey(projectRoot);
  const ports = candidatePorts(basePort, 32);
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    for (const port of ports) {
      const health = await fetchHealth(port, 250);
      if (health?.projectKey === key) return port;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return null;
}

async function show(port: number): Promise<void> {
  const url = `http://127.0.0.1:${port}/`;
  if (process.env.TICKETY_NO_OPEN !== "1") {
    try {
      await open(url);
    } catch {
      // The URL is printed below; opening a browser is best-effort.
    }
  }
  process.stdout.write(`${url}\n`);
}

const projectRoot = process.env.TICKETY_PROJECT
  ? resolve(process.env.TICKETY_PROJECT)
  : resolveProjectRoot();
const basePort = portForProject(projectRoot);

const alreadyRunning = await findRunning(projectRoot);
if (alreadyRunning !== null) {
  await show(alreadyRunning);
  process.exit(0);
}

const stateDir = join(tmpdir(), "tickety");
mkdirSync(stateDir, { recursive: true });
const key = projectKey(projectRoot);
const lockPath = join(stateDir, `${key}.lock`);

let lockFd: number | null = null;
const lockDeadline = Date.now() + LOCK_WAIT_MS;
while (lockFd === null && Date.now() < lockDeadline) {
  try {
    lockFd = openSync(lockPath, "wx");
    writeFileSync(lockFd, String(process.pid));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const running = await findRunning(projectRoot);
    if (running !== null) {
      await show(running);
      process.exit(0);
    }
    try {
      if (Date.now() - statSync(lockPath).mtimeMs > LOCK_STALE_MS) unlinkSync(lockPath);
    } catch {
      // The lock disappeared between checks; the loop will retry.
    }
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
}

if (lockFd === null) {
  const running = await findRunning(projectRoot);
  if (running !== null) {
    await show(running);
    process.exit(0);
  }
  process.stderr.write("Tickety could not acquire its start lock. Try again in a moment.\n");
  process.exit(1);
}

const logPath = join(stateDir, `${key}.log`);

try {
  const logFd = openSync(logPath, "a");
  const serverEntry = fileURLToPath(new URL("./server/main.js", import.meta.url));
  const child = spawn(process.execPath, [serverEntry], {
    cwd: projectRoot,
    detached: true,
    windowsHide: true,
    stdio: ["ignore", logFd, logFd],
    env: { ...process.env, TICKETY_PROJECT: projectRoot },
  });
  child.unref();
  closeSync(logFd);

  const port = await waitForServer(projectRoot, basePort);
  if (port === null) {
    process.stderr.write(`Tickety did not start in time. See ${logPath}\n`);
    process.exitCode = 1;
  } else {
    await show(port);
  }
} finally {
  try {
    closeSync(lockFd);
  } catch {
    // Already closed.
  }
  try {
    unlinkSync(lockPath);
  } catch {
    // Another launcher cleaned it up.
  }
}
