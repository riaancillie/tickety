import type { Counts } from "../../shared/types";
import type { Connection } from "../api";
import { TicketIcon } from "../icons";
import { relativeTime, twoDigits } from "../time";

interface HeaderProps {
  projectName: string;
  counts: Counts;
  connection: Connection;
  exists: boolean;
  parseIssue: boolean;
  updatedAt: string | null;
  pulse: number;
  now: number;
}

type Tone = "live" | "warn" | "error" | "muted";

function statusFor(
  connection: Connection,
  exists: boolean,
  parseIssue: boolean,
): { label: string; tone: Tone } {
  if (connection === "stopped") return { label: "stopped", tone: "muted" };
  if (parseIssue) return { label: "file error", tone: "error" };
  if (!exists) return { label: "waiting for file", tone: "warn" };
  if (connection === "live") return { label: "live", tone: "live" };
  if (connection === "reconnecting") return { label: "reconnecting", tone: "warn" };
  return { label: "connecting", tone: "muted" };
}

export function Header({ projectName, counts, connection, exists, parseIssue, updatedAt, pulse, now }: HeaderProps) {
  const inFlight = counts.doing + counts.blocked;
  const settled = counts.done + counts.dropped;
  const status = statusFor(connection, exists, parseIssue);
  const updated = updatedAt ? relativeTime(updatedAt, now) : null;

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <div className="brand">
          <TicketIcon />
          TICKETY
        </div>
        <span className="topbar__divider" aria-hidden="true" />
        <div className="project">
          <h1 className="project__name">{projectName}</h1>
          <span className="project__meta">ticket board</span>
        </div>
        <div className="counts" aria-label="Ticket counts">
          <span className="counts__hot">
            <b>{twoDigits(inFlight)}</b>in flight
          </span>
          <span className="counts__open">
            <b>{twoDigits(counts.open)}</b>open
          </span>
          <span className="counts__settled">
            <b>{twoDigits(settled)}</b>settled
          </span>
        </div>
        <span className={`live live--${status.tone}`}>
          <span
            key={pulse}
            className={`live__dot${connection === "live" && pulse > 0 ? " is-pulse" : ""}`}
            aria-hidden="true"
          />
          <span className="live__label">{status.label}</span>
          {updated ? <span className="live__updated">· updated {updated}</span> : null}
        </span>
      </div>
    </header>
  );
}
