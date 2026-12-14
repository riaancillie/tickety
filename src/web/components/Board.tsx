import { useEffect, useRef } from "react";
import type { Ticket } from "../../shared/types";
import { ChevronIcon, SearchIcon } from "../icons";
import { absoluteTime, relativeTime, twoDigits } from "../time";
import type { PriorityFilter } from "../filter";

export type ColumnTone = "attention" | "todo" | "doing" | "blocked" | "done" | "dropped";

export interface ColumnSpec {
  key: ColumnTone;
  label: string;
  tone: ColumnTone;
  tickets: Ticket[];
  total: number;
}

interface BoardProps {
  columns: ColumnSpec[];
  total: number;
  query: string;
  onQuery: (value: string) => void;
  priority: PriorityFilter;
  onPriority: (value: PriorityFilter) => void;
  onClear: () => void;
  now: number;
  changed: ReadonlySet<string>;
  stale: boolean;
}

function TicketCard({
  ticket,
  now,
  changed,
  attention,
}: {
  ticket: Ticket;
  now: number;
  changed: ReadonlySet<string>;
  attention: boolean;
}) {
  const tone = attention ? "attention" : ticket.status;

  return (
    <details className={`card card--${tone}${changed.has(ticket.id) ? " is-changed" : ""}`}>
      <summary className="card__summary">
        <span className="card__top">
          <span className="card__id">{ticket.id}</span>
          <span className="card__chevron" aria-hidden="true">
            <ChevronIcon />
          </span>
        </span>

        <span className="card__title">{ticket.title}</span>
        {ticket.details ? <span className="card__excerpt">{ticket.details}</span> : null}

        <span className="card__meta">
          {attention ? <span className="stamp stamp--warn">{ticket.statusRaw}</span> : null}
          <span className={`prio prio--${ticket.priority}`}>{ticket.priorityRaw ?? ticket.priority}</span>
          <span className="dot" aria-hidden="true" />
          <span>{relativeTime(ticket.updatedAt, now)}</span>
          {ticket.files.length > 0 ? (
            <>
              <span className="dot" aria-hidden="true" />
              <span>
                {ticket.files.length} file{ticket.files.length === 1 ? "" : "s"}
              </span>
            </>
          ) : null}
          {ticket.tags.slice(0, 2).map((tag) => (
            <span className="tag" key={tag}>
              #{tag}
            </span>
          ))}
        </span>
      </summary>

      <div className="card__body">
        {ticket.details ? (
          <p className="card__details">{ticket.details}</p>
        ) : (
          <p className="card__details card__details--empty">No notes yet.</p>
        )}
        {ticket.files.length > 0 ? (
          <div className="card__files">
            {ticket.files.map((file) => (
              <span className="file" key={file}>
                {file}
              </span>
            ))}
          </div>
        ) : null}
        <div className="card__timestamps">
          created {absoluteTime(ticket.createdAt)} · updated {absoluteTime(ticket.updatedAt)}
        </div>
      </div>
    </details>
  );
}

function Column({
  column,
  now,
  changed,
  filtering,
}: {
  column: ColumnSpec;
  now: number;
  changed: ReadonlySet<string>;
  filtering: boolean;
}) {
  const shown = column.tickets.length !== column.total;
  const emptyLabel = column.total === 0 ? "Empty" : filtering ? "No matches" : "Empty";
  const headingId = `column-${column.key}`;

  return (
    <section className={`column column--${column.tone}`} aria-labelledby={headingId}>
      <div className="column__head">
        <h3 className={`column__title column__title--${column.tone}`} id={headingId}>
          {column.label}
        </h3>
        <span className="column__count">
          {shown ? `${twoDigits(column.tickets.length)} / ${twoDigits(column.total)}` : twoDigits(column.total)}
        </span>
        <span className="column__rule" aria-hidden="true" />
      </div>

      <div className="column__cards">
        {column.tickets.length > 0 ? (
          column.tickets.map((ticket) => (
            <TicketCard
              key={ticket.id}
              ticket={ticket}
              now={now}
              changed={changed}
              attention={column.tone === "attention"}
            />
          ))
        ) : (
          <div className="column__empty">{emptyLabel}</div>
        )}
      </div>
    </section>
  );
}

export function Board({
  columns,
  total,
  query,
  onQuery,
  priority,
  onPriority,
  onClear,
  now,
  changed,
  stale,
}: BoardProps) {
  const input = useRef<HTMLInputElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const filtering = query.trim() !== "" || priority !== "all";
  const visible = columns.reduce((sum, column) => sum + column.tickets.length, 0);

  // Keep the first match in view when a filter moves it to another column.
  useEffect(() => {
    if (!filtering) return;
    const first = board.current?.querySelector<HTMLElement>(".card");
    if (!first) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frame = window.requestAnimationFrame(() => {
      first.scrollIntoView({
        inline: "start",
        block: "nearest",
        behavior: reduced ? "auto" : "smooth",
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [query, priority, filtering]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      event.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <section className="board-wrap" aria-label="Ticket board">
      <div className="board-bar">
        <h2 className="eyebrow">Board</h2>
        <span className="section-count">
          {filtering ? `${twoDigits(visible)} / ${twoDigits(total)}` : twoDigits(total)}
        </span>
        <span className="section-rule" aria-hidden="true" />
        <div className="tools">
          <label className="search">
            <SearchIcon />
            <span className="visually-hidden">Search tickets</span>
            <input
              ref={input}
              type="search"
              value={query}
              placeholder="Search tickets  /"
              onChange={(event) => onQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  if (query) onQuery("");
                  else event.currentTarget.blur();
                }
              }}
            />
          </label>
          <div className="chips" role="group" aria-label="Priority filter">
            <button
              type="button"
              className={`chip${priority === "all" ? " is-on" : ""}`}
              aria-pressed={priority === "all"}
              onClick={() => onPriority("all")}
            >
              All
            </button>
            <button
              type="button"
              className={`chip${priority === "high" ? " is-on" : ""}`}
              aria-pressed={priority === "high"}
              onClick={() => onPriority("high")}
            >
              High+
            </button>
            {filtering ? (
              <button type="button" className="chip chip--clear" onClick={onClear}>
                Clear
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <div ref={board} className={`board${stale ? " is-stale" : ""}`}>
        {columns.map((column) => (
          <Column key={column.key} column={column} now={now} changed={changed} filtering={filtering} />
        ))}
      </div>
    </section>
  );
}
