import { useCallback, useEffect, useRef, useState } from "react";
import type { Snapshot, Ticket } from "../shared/types";

export type Connection = "connecting" | "live" | "reconnecting" | "stopped";

export interface TicketsState {
  snapshot: Snapshot | null;
  connection: Connection;
  changed: ReadonlySet<string>;
  pulse: number;
  error: string | null;
  stop: () => Promise<void>;
}

function signature(ticket: Ticket): string {
  return [
    ticket.status,
    ticket.priority,
    ticket.title,
    ticket.details ?? "",
    ticket.updatedAt,
    ticket.tags.join(","),
    ticket.files.join(","),
  ].join("\u0000");
}

/**
 * Initial snapshot over HTTP, then a WebSocket that pushes full snapshots on
 * every change. Reconnects with jittered backoff; while the socket is down a
 * 10s refetch keeps the board honest.
 */
export function useTickets(): TicketsState {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [changed, setChanged] = useState<ReadonlySet<string>>(() => new Set());
  const [pulse, setPulse] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const socketRef = useRef<WebSocket | null>(null);
  const manualStop = useRef(false);
  const previous = useRef<Map<string, string> | null>(null);
  const flashTimer = useRef<number | null>(null);

  const apply = useCallback((next: Snapshot) => {
    const previousSignatures = previous.current;
    const signatures = new Map(next.tickets.map((ticket) => [ticket.id, signature(ticket)]));
    previous.current = signatures;

    if (previousSignatures) {
      const changedIds = new Set<string>();
      for (const [id, value] of signatures) {
        if (previousSignatures.get(id) !== value) changedIds.add(id);
      }
      if (changedIds.size > 0) {
        setChanged(changedIds);
        setPulse((value) => value + 1);
        if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
        flashTimer.current = window.setTimeout(() => setChanged(new Set()), 1500);
      }
    }

    setSnapshot(next);
    setError(null);
  }, []);

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;
    let retry: number | null = null;
    let attempt = 0;

    const fetchSnapshot = async (): Promise<void> => {
      try {
        const response = await fetch("/api/tickets", { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const next = (await response.json()) as Snapshot;
        if (!disposed) apply(next);
      } catch (cause) {
        if (!disposed) setError(cause instanceof Error ? cause.message : String(cause));
      }
    };

    function connect(): void {
      if (disposed || manualStop.current) return;
      const scheme = location.protocol === "https:" ? "wss" : "ws";
      socket = new WebSocket(`${scheme}://${location.host}/ws`);
      socketRef.current = socket;

      socket.addEventListener("open", () => {
        if (disposed) return;
        attempt = 0;
        setConnection("live");
        setError(null);
      });

      socket.addEventListener("message", (event) => {
        if (disposed) return;
        try {
          apply(JSON.parse(String(event.data)) as Snapshot);
        } catch {
          // A malformed frame is ignored; the next snapshot will replace it.
        }
      });

      socket.addEventListener("close", () => {
        if (disposed || manualStop.current) return;
        setConnection("reconnecting");
        const delay = Math.min(5000, 500 * 2 ** attempt) * (0.85 + Math.random() * 0.3);
        attempt += 1;
        retry = window.setTimeout(connect, delay);
      });

      socket.addEventListener("error", () => socket?.close());
    }

    void fetchSnapshot();
    connect();

    const poll = window.setInterval(() => {
      if (!socket || socket.readyState !== WebSocket.OPEN) void fetchSnapshot();
    }, 10_000);

    const onVisible = (): void => {
      if (document.visibilityState !== "visible") return;
      void fetchSnapshot();
      if (!socket || socket.readyState === WebSocket.CLOSED) connect();
    };
    const onOnline = (): void => {
      void fetchSnapshot();
      if (!socket || socket.readyState === WebSocket.CLOSED) connect();
    };

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);

    return () => {
      disposed = true;
      if (retry !== null) window.clearTimeout(retry);
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      socket?.close();
    };
  }, [apply]);

  useEffect(
    () => () => {
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    },
    [],
  );

  const stop = useCallback(async () => {
    manualStop.current = true;
    socketRef.current?.close();
    setConnection("stopped");
    try {
      await fetch("/api/shutdown", { method: "POST" });
    } catch {
      // The process may exit before the response is read.
    }
  }, []);

  return { snapshot, connection, changed, pulse, error, stop };
}
