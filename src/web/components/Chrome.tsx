import type { ParseIssue, Warning } from "../../shared/types";
import { CloseIcon } from "../icons";

export function ErrorBanner({ issue, path, stale }: { issue: ParseIssue; path: string; stale: boolean }) {
  const location = issue.line
    ? ` · line ${issue.line}${issue.column ? `, column ${issue.column}` : ""}`
    : "";
  return (
    <div className="notice notice--error" role="alert">
      <div className="notice__body">
        <strong>tickets.json could not be read</strong>
        <span className="notice__text">
          {issue.message}
          {location}
        </span>
        <span className="notice__path">{path}</span>
        {stale ? <span className="notice__text">Showing the last readable board until the file is fixed.</span> : null}
      </div>
    </div>
  );
}

export function WarningsBanner({ warnings }: { warnings: Warning[] }) {
  return (
    <details className="notice notice--warn notice--details">
      <summary>
        {warnings.length} ticket warning{warnings.length === 1 ? "" : "s"}
      </summary>
      <ul className="notice__list">
        {warnings.map((warning, index) => (
          <li key={`${warning.code}-${warning.ticketId ?? index}`}>{warning.message}</li>
        ))}
      </ul>
    </details>
  );
}

export function GitignoreBanner({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div className="notice notice--warn" role="status">
      <div className="notice__body">
        <strong>tickets.json is not ignored by git</strong>
        <span className="notice__text">
          Ask your agent to add <code>.config/tickety/</code> to <code>.gitignore</code>. The viewer only warns; it
          never edits your repository.
        </span>
      </div>
      <button className="notice__close" type="button" onClick={onDismiss} aria-label="Dismiss git warning">
        <CloseIcon />
      </button>
    </div>
  );
}

export function Footer({
  path,
  port,
  onStop,
  stopped,
}: {
  path: string;
  port: string;
  onStop: () => void;
  stopped: boolean;
}) {
  return (
    <footer className="footer">
      <span className="footer__path">{path}</span>
      <span>read-only</span>
      <span>port {port}</span>
      <div className="footer__right">
        <span className="footer__hint">edits go through your agent</span>
        <button className="stop" type="button" onClick={onStop} disabled={stopped}>
          {stopped ? "stopped" : "stop viewer"}
        </button>
      </div>
    </footer>
  );
}

export function Loading() {
  return (
    <div className="state state--loading" aria-live="polite">
      <span className="state__label">Tickety</span>
      <div className="skeleton">
        <span />
        <span />
        <span />
      </div>
      <p className="state__body">Connecting to the ticket file…</p>
    </div>
  );
}

export function MissingFile({ path }: { path: string }) {
  return (
    <section className="state state--missing" aria-labelledby="missing-title">
      <span className="state__label">No ticket file</span>
      <h2 className="state__title" id="missing-title">
        Waiting for the first ticket
      </h2>
      <p className="state__body">
        Nothing has been written yet. Ask your agent to open a ticket — this page picks it up the moment the file
        appears.
      </p>
      <code className="pathline">{path}</code>
      <span className="state__hint">Run /tickety again later if you closed this tab.</span>
    </section>
  );
}

export function UnreadableState({ path }: { path: string }) {
  return (
    <section className="state state--error" aria-labelledby="unreadable-title">
      <span className="state__label">Unreadable file</span>
      <h2 className="state__title" id="unreadable-title">
        No readable tickets yet
      </h2>
      <p className="state__body">
        Fix the JSON and this board fills in on its own. Ask your agent to repair the file; nothing is written from
        here.
      </p>
      <code className="pathline">{path}</code>
    </section>
  );
}

export function EmptyState({ path }: { path: string }) {
  return (
    <section className="state state--empty" aria-labelledby="empty-title">
      <span className="state__label">Empty board</span>
      <h2 className="state__title" id="empty-title">
        No tickets yet
      </h2>
      <p className="state__body">The file exists but holds no tickets. Ask your agent to open one.</p>
      <code className="pathline">{path}</code>
    </section>
  );
}

export function StoppedState({ path }: { path: string }) {
  return (
    <section className="state state--stopped" aria-labelledby="stopped-title">
      <span className="state__label">Viewer stopped</span>
      <h2 className="state__title" id="stopped-title">
        Nothing left running
      </h2>
      <p className="state__body">
        The local server has shut down. Run <code>/tickety</code> in this project to start it again.
      </p>
      <code className="pathline">{path}</code>
    </section>
  );
}

export function ErrorScreen({ message }: { message: string }) {
  return (
    <section className="state state--error" aria-labelledby="error-title">
      <span className="state__label">Connection lost</span>
      <h2 className="state__title" id="error-title">
        Can't reach the viewer server
      </h2>
      <p className="state__body">
        {message}. This page retries on its own, or you can reload it.
      </p>
      <button className="stop" type="button" onClick={() => window.location.reload()}>
        reload
      </button>
    </section>
  );
}
