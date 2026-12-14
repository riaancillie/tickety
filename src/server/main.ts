import { resolve } from "node:path";
import { resolveProjectRoot } from "../shared/paths.js";
import { startViewer } from "./create.js";

const projectRoot = process.env.TICKETY_PROJECT
  ? resolve(process.env.TICKETY_PROJECT)
  : resolveProjectRoot();

const rawPort = process.env.TICKETY_PORT?.trim();
const explicitPort = rawPort ? Number(rawPort) : undefined;
if (explicitPort !== undefined && (!Number.isInteger(explicitPort) || explicitPort < 0 || explicitPort > 65535)) {
  process.stderr.write(`Invalid TICKETY_PORT: ${rawPort}\n`);
  process.exit(1);
}

const viewer = await startViewer({ projectRoot, port: explicitPort });

process.stdout.write(`Tickety · ${viewer.store.projectName} · ${viewer.url}\n`);
process.stdout.write(`  ${viewer.store.ticketsPath}\n`);

let closing = false;
const shutdown = async (): Promise<void> => {
  if (closing) return;
  closing = true;
  await viewer.close();
  process.exit(0);
};

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
