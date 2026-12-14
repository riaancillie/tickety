import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";
import { WebSocket, WebSocketServer } from "ws";
import { PORT_COUNT, PORT_MIN, portForProject, projectKey } from "../shared/port.js";
import type { Health } from "../shared/types.js";
import { createHandler, hostAllowed, originAllowed } from "./app.js";
import { TicketStore } from "./store.js";

export interface StartOptions {
  projectRoot: string;
  /** Explicit port. 0 asks the OS for a free port (tests). Omitted uses the project hash. */
  port?: number;
  staticDir?: string;
  onShutdown?: () => void;
}

export interface Viewer {
  port: number;
  url: string;
  store: TicketStore;
  server: Server;
  close: () => Promise<void>;
}

function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error): void => {
      cleanup();
      reject(error);
    };
    const onListening = (): void => {
      cleanup();
      const address = server.address();
      resolve(typeof address === "object" && address ? address.port : port);
    };
    const cleanup = (): void => {
      server.off("error", onError);
      server.off("listening", onListening);
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, "127.0.0.1");
  });
}

export async function startViewer(options: StartOptions): Promise<Viewer> {
  const projectRoot = options.projectRoot;
  const store = new TicketStore(projectRoot);
  await store.start();

  const staticDir = options.staticDir ?? fileURLToPath(new URL("../web/", import.meta.url));
  let actualPort = 0;
  const startedAt = new Date().toISOString();

  const health = (): Health => ({
    app: "tickety",
    protocol: 1,
    projectKey: projectKey(projectRoot),
    projectName: store.projectName,
    projectRoot,
    ticketsPath: store.ticketsPath,
    port: actualPort,
    pid: process.pid,
    startedAt,
  });

  const server = createServer(
    createHandler({
      store,
      staticDir,
      health,
      onShutdown: options.onShutdown ?? (() => process.exit(0)),
    }),
  );

  const wss = new WebSocketServer({ noServer: true });
  const alive = new WeakMap<WebSocket, boolean>();

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (
      url.pathname !== "/ws" ||
      !hostAllowed(req.headers.host) ||
      !originAllowed(req.headers.origin)
    ) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });

  wss.on("connection", (ws) => {
    alive.set(ws, true);
    ws.on("pong", () => alive.set(ws, true));
    ws.on("error", () => ws.terminate());
    ws.send(JSON.stringify(store.snapshot));
  });

  const unsubscribe = store.subscribe((snapshot) => {
    const payload = JSON.stringify(snapshot);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN && client.bufferedAmount < 1_000_000) {
        client.send(payload);
      }
    }
  });

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (alive.get(client) === false) {
        client.terminate();
        continue;
      }
      alive.set(client, false);
      client.ping();
    }
  }, 20_000);
  heartbeat.unref();

  const base = options.port ?? portForProject(projectRoot);
  const candidates =
    options.port === 0
      ? [0]
      : options.port !== undefined
        ? [options.port]
        : Array.from(
            { length: PORT_COUNT },
            (_, index) => PORT_MIN + ((base - PORT_MIN + index) % PORT_COUNT),
          );

  let lastError: unknown = null;
  for (const candidate of candidates) {
    try {
      actualPort = await listen(server, candidate);
      break;
    } catch (error) {
      lastError = error;
      if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") {
        await store.close();
        throw error;
      }
    }
  }

  if (actualPort === 0) {
    await store.close();
    throw lastError instanceof Error ? lastError : new Error("No free port found for the viewer");
  }

  const close = async (): Promise<void> => {
    clearInterval(heartbeat);
    unsubscribe();
    for (const client of wss.clients) client.terminate();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await store.close();
  };

  return {
    port: actualPort,
    url: `http://127.0.0.1:${actualPort}/`,
    store,
    server,
    close,
  };
}
