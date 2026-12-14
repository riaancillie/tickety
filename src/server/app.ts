import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import type { Health } from "../shared/types.js";
import type { TicketStore } from "./store.js";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

export interface AppContext {
  store: TicketStore;
  staticDir: string;
  health: () => Health;
  onShutdown: () => void;
}

function hostnameOf(host: string | undefined): string | null {
  if (!host) return null;
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    return end === -1 ? host : host.slice(0, end + 1);
  }
  return host.split(":")[0] ?? null;
}

export function hostAllowed(host: string | undefined): boolean {
  if (!host) return true;
  const name = hostnameOf(host);
  return name !== null && LOOPBACK.has(name.toLowerCase());
}

export function originAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  try {
    // Any loopback origin is fine: in dev the Vite proxy keeps the 5180 origin,
    // while the API listens on 4780. Remote origins stay blocked.
    return LOOPBACK.has(new URL(origin).hostname.toLowerCase());
  } catch {
    return false;
  }
}

function securityHeaders(res: ServerResponse): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; " +
      "img-src 'self' data:; connect-src 'self' ws://127.0.0.1:* ws://localhost:*; " +
      "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  );
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(payload);
}

function sendText(res: ServerResponse, status: number, body: string): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(body);
}

async function resolveAsset(staticDir: string, pathname: string): Promise<string | null> {
  let path: string;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (path.includes("\0")) return null;

  const relative = normalize(path).replace(/^([/\\])+/, "");
  const candidate = resolve(staticDir, relative);
  const root = resolve(staticDir);
  if (candidate !== root && !candidate.startsWith(root + sep)) return null;

  const target = path.endsWith("/") || path === "" ? join(candidate, "index.html") : candidate;
  try {
    const info = await stat(target);
    if (info.isFile()) return target;
    if (info.isDirectory()) {
      const index = join(target, "index.html");
      const indexInfo = await stat(index);
      return indexInfo.isFile() ? index : null;
    }
  } catch {
    // Fall through to the SPA fallback below.
  }

  if (extname(path) === "") {
    const index = join(root, "index.html");
    try {
      return (await stat(index)).isFile() ? index : null;
    } catch {
      return null;
    }
  }
  return null;
}

function streamFile(req: IncomingMessage, res: ServerResponse, file: string, pathname: string): void {
  const ext = extname(file).toLowerCase();
  const type = MIME[ext] ?? "application/octet-stream";
  const immutable = pathname.startsWith("/assets/");
  res.statusCode = 200;
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", immutable ? "public, max-age=31536000, immutable" : "no-cache");
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  const stream = createReadStream(file);
  stream.on("error", () => {
    if (!res.headersSent) sendText(res, 500, "Unable to read asset");
    else res.destroy();
  });
  stream.pipe(res);
}

export function createHandler(ctx: AppContext): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    securityHeaders(res);

    if (!hostAllowed(req.headers.host)) {
      sendText(res, 403, "Forbidden host");
      return;
    }

    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "127.0.0.1"}`);
    const { pathname } = url;

    if (pathname === "/api/health" && req.method === "GET") {
      sendJson(res, 200, ctx.health());
      return;
    }

    if (pathname === "/api/tickets" && req.method === "GET") {
      sendJson(res, 200, ctx.store.snapshot);
      return;
    }

    if (pathname === "/api/shutdown" && req.method === "POST") {
      if (!originAllowed(req.headers.origin)) {
        sendText(res, 403, "Forbidden origin");
        return;
      }
      sendJson(res, 200, { ok: true });
      setTimeout(ctx.onShutdown, 40);
      return;
    }

    if (pathname.startsWith("/api/")) {
      sendJson(res, 404, { error: "not found" });
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("Allow", "GET, HEAD");
      sendText(res, 405, "Method not allowed");
      return;
    }

    void (async () => {
      const file = await resolveAsset(ctx.staticDir, pathname);
      if (!file) {
        sendText(
          res,
          404,
          "Viewer assets are not built.\n\nRun `npm run build` in the Tickety project, then try again.",
        );
        return;
      }
      streamFile(req, res, file, pathname);
    })();
  };
}
