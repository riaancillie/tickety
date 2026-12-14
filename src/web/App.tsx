import { useEffect, useState } from "react";
import { emptyCounts, type Ticket } from "../shared/types";
import { useTickets } from "./api";
import { Board, type ColumnSpec } from "./components/Board";
import {
  EmptyState,
  ErrorBanner,
  ErrorScreen,
  Footer,
  GitignoreBanner,
  Loading,
  MissingFile,
  StoppedState,
  UnreadableState,
  WarningsBanner,
} from "./components/Chrome";
import { Header } from "./components/Header";
import { matchesPriority, matchesQuery, sortActive, sortSettled, sortTodo, type PriorityFilter } from "./filter";
import { relativePath } from "./time";
import { useNow } from "./useNow";

export default function App() {
  const { snapshot, connection, changed, pulse, error, stop } = useTickets();
  const now = useNow();
  const [query, setQuery] = useState("");
  const [priority, setPriority] = useState<PriorityFilter>("all");
  const [gitDismissed, setGitDismissed] = useState(false);
  const [stopped, setStopped] = useState(false);

  useEffect(() => {
    document.title = snapshot?.projectName ? `${snapshot.projectName} · Tickety` : "Tickety";
  }, [snapshot?.projectName]);

  const tickets = snapshot?.tickets ?? [];
  const attention = tickets.filter((ticket) => ticket.statusRaw !== undefined);
  const todo = tickets.filter((ticket) => ticket.status === "todo" && ticket.statusRaw === undefined);
  const doing = tickets.filter((ticket) => ticket.status === "doing");
  const blocked = tickets.filter((ticket) => ticket.status === "blocked");
  const done = tickets.filter((ticket) => ticket.status === "done");
  const dropped = tickets.filter((ticket) => ticket.status === "dropped");

  const visible = (ticket: Ticket): boolean => matchesQuery(ticket, query) && matchesPriority(ticket, priority);

  const columns: ColumnSpec[] = [];
  if (attention.length > 0) {
    columns.push({
      key: "attention",
      label: "Needs attention",
      tone: "attention",
      tickets: attention.filter(visible).sort(sortSettled),
      total: attention.length,
    });
  }
  columns.push(
    {
      key: "todo",
      label: "Todo",
      tone: "todo",
      tickets: todo.filter(visible).sort(sortTodo),
      total: todo.length,
    },
    {
      key: "doing",
      label: "Doing",
      tone: "doing",
      tickets: doing.filter(visible).sort(sortActive),
      total: doing.length,
    },
    {
      key: "blocked",
      label: "Blocked",
      tone: "blocked",
      tickets: blocked.filter(visible).sort(sortActive),
      total: blocked.length,
    },
    {
      key: "done",
      label: "Done",
      tone: "done",
      tickets: done.filter(visible).sort(sortSettled),
      total: done.length,
    },
  );
  if (dropped.length > 0) {
    columns.push({
      key: "dropped",
      label: "Dropped",
      tone: "dropped",
      tickets: dropped.filter(visible).sort(sortSettled),
      total: dropped.length,
    });
  }

  const path = snapshot
    ? relativePath(snapshot.projectRoot, snapshot.ticketsPath)
    : ".config/tickety/tickets.json";
  const activity = [snapshot?.fileUpdatedAt, ...tickets.map((ticket) => ticket.updatedAt)]
    .map((value) => (value ? Date.parse(value) : Number.NaN))
    .filter((value) => !Number.isNaN(value));
  const updatedAt = snapshot?.exists
    ? activity.length > 0
      ? new Date(Math.max(...activity)).toISOString()
      : snapshot.readAt
    : null;
  const counts = snapshot?.counts ?? emptyCounts();
  const parseIssue = Boolean(snapshot?.parseIssue);
  // Unknown statuses get their own column; do not repeat them in the warning list.
  const warnings = snapshot?.warnings.filter((warning) => warning.code !== "unknown-status") ?? [];

  const handleStop = (): void => {
    setStopped(true);
    void stop();
  };

  return (
    <div className="app">
      <Header
        projectName={snapshot?.projectName ?? "Tickety"}
        counts={counts}
        connection={stopped ? "stopped" : connection}
        exists={snapshot?.exists ?? false}
        parseIssue={parseIssue}
        updatedAt={updatedAt}
        pulse={pulse}
        now={now}
      />

      <main className="shell">
        {stopped ? (
          <StoppedState path={path} />
        ) : !snapshot ? (
          error ? (
            <ErrorScreen message={error} />
          ) : (
            <Loading />
          )
        ) : (
          <>
            {snapshot.parseIssue ? (
              <ErrorBanner issue={snapshot.parseIssue} path={path} stale={snapshot.tickets.length > 0} />
            ) : null}
            {!snapshot.parseIssue && warnings.length > 0 ? <WarningsBanner warnings={warnings} /> : null}
            {snapshot.gitIgnored === false && !gitDismissed ? (
              <GitignoreBanner onDismiss={() => setGitDismissed(true)} />
            ) : null}

            {!snapshot.exists ? (
              <MissingFile path={path} />
            ) : snapshot.tickets.length === 0 ? (
              snapshot.parseIssue ? (
                <UnreadableState path={path} />
              ) : (
                <EmptyState path={path} />
              )
            ) : (
              <Board
                columns={columns}
                total={tickets.length}
                query={query}
                onQuery={setQuery}
                priority={priority}
                onPriority={setPriority}
                onClear={() => {
                  setQuery("");
                  setPriority("all");
                }}
                now={now}
                changed={changed}
                stale={parseIssue}
              />
            )}
          </>
        )}
      </main>

      <Footer path={path} port={location.port || "—"} onStop={handleStop} stopped={stopped} />
    </div>
  );
}
