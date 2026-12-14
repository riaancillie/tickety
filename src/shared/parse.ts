import { z } from "zod";
import {
  PRIORITIES,
  STATUSES,
  countTickets,
  type Counts,
  type ParseIssue,
  type Priority,
  type Status,
  type Ticket,
  type Warning,
} from "./types.js";

export interface ParsedFile {
  tickets: Ticket[];
  warnings: Warning[];
  version: number | null;
  fileUpdatedAt: string | null;
  counts: Counts;
  parseIssue?: ParseIssue;
}

const topSchema = z.object({
  version: z.number().optional(),
  updatedAt: z.string().optional(),
  tickets: z.array(z.unknown()),
});

const ticketShape = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().min(1),
});

function isStatus(value: string): value is Status {
  return (STATUSES as readonly string[]).includes(value);
}

function isPriority(value: string): value is Priority {
  return (PRIORITIES as readonly string[]).includes(value);
}

function iso(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  return Number.isNaN(Date.parse(value)) ? null : value;
}

function stringList(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  return value.filter((item): item is string => typeof item === "string" && item.trim() !== "");
}

function parseIssueFrom(raw: string, error: unknown): ParseIssue {
  const message = error instanceof Error ? error.message : String(error);
  const explicit = /line (\d+) column (\d+)/.exec(message);
  if (explicit) {
    return { message, line: Number(explicit[1]), column: Number(explicit[2]) };
  }
  const position = /position (\d+)/.exec(message);
  if (position) {
    const offset = Number(position[1]);
    const before = raw.slice(0, offset);
    const lastBreak = before.lastIndexOf("\n");
    return {
      message,
      line: before.split("\n").length,
      column: offset - lastBreak,
    };
  }
  return { message };
}

/**
 * Parse a tickets.json file without ever throwing. Structural problems produce a
 * ParseIssue; individual malformed tickets become warnings and are skipped, so one
 * bad entry cannot blank the viewer.
 */
export function parseTicketText(raw: string, fallbackIso: string): ParsedFile {
  const empty: ParsedFile = {
    tickets: [],
    warnings: [],
    version: null,
    fileUpdatedAt: null,
    counts: countTickets([]),
  };

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (error) {
    return { ...empty, parseIssue: parseIssueFrom(raw, error) };
  }

  const top = topSchema.safeParse(json);
  if (!top.success) {
    const problem = top.error.issues[0];
    return {
      ...empty,
      parseIssue: {
        message: problem ? `${problem.path.join(".") || "file"}: ${problem.message}` : "Invalid ticket file structure",
      },
    };
  }

  const warnings: Warning[] = [];
  const tickets: Ticket[] = [];
  const seen = new Set<string>();

  const version = top.data.version ?? null;
  if (version === null) {
    warnings.push({ code: "missing-version", message: "Ticket file has no version field; expected 1." });
  } else if (version !== 1) {
    warnings.push({ code: "unknown-version", message: `Ticket file version ${version} is newer than this viewer; showing it anyway.` });
  }

  top.data.tickets.forEach((entry, index) => {
    const shape = ticketShape.safeParse(entry);
    if (!shape.success) {
      const problem = shape.error.issues[0];
      warnings.push({
        code: "unreadable-ticket",
        message: `Entry #${index + 1} is unreadable (${problem?.path.join(".") || "id/title"}: ${problem?.message ?? "missing id or title"}).`,
      });
      return;
    }

    const record = entry as Record<string, unknown>;
    const local: string[] = [];
    const id = shape.data.id;
    const title = shape.data.title;

    if (seen.has(id)) {
      local.push(`Duplicate id ${id}; both entries are shown.`);
      warnings.push({ code: "duplicate-id", message: `Duplicate ticket id ${id}.`, ticketId: id });
    }
    seen.add(id);

    let status: Status = "todo";
    let statusRaw: string | undefined;
    const rawStatus = typeof record.status === "string" ? record.status.trim() : undefined;
    if (rawStatus && isStatus(rawStatus)) {
      status = rawStatus;
    } else {
      statusRaw = rawStatus && rawStatus !== "" ? rawStatus : "(missing)";
      local.push(`Unknown status "${statusRaw}"; this ticket needs attention.`);
      warnings.push({ code: "unknown-status", message: `Ticket ${id} has unknown status "${statusRaw}".`, ticketId: id });
    }

    let priority: Priority = "normal";
    let priorityRaw: string | undefined;
    const rawPriority = typeof record.priority === "string" ? record.priority.trim() : undefined;
    if (rawPriority && isPriority(rawPriority)) {
      priority = rawPriority;
    } else if (rawPriority) {
      priorityRaw = rawPriority;
      local.push(`Unknown priority "${rawPriority}"; treated as normal.`);
      warnings.push({ code: "unknown-priority", message: `Ticket ${id} has unknown priority "${rawPriority}".`, ticketId: id });
    }

    const created = iso(record.createdAt);
    const updated = iso(record.updatedAt);
    const createdAt = created ?? fallbackIso;
    const updatedAt = updated ?? created ?? fallbackIso;
    if (!created) {
      local.push("Missing or invalid createdAt; showing the file's last-modified time.");
      warnings.push({ code: "missing-created-at", message: `Ticket ${id} has no valid createdAt.`, ticketId: id });
    }
    if (!updated) {
      local.push("Missing or invalid updatedAt; showing the creation time instead.");
      warnings.push({ code: "missing-updated-at", message: `Ticket ${id} has no valid updatedAt.`, ticketId: id });
    }

    const tags = stringList(record.tags);
    if (tags === null) {
      local.push("tags should be an array of strings; ignored.");
      warnings.push({ code: "bad-tags", message: `Ticket ${id} has an invalid tags field.`, ticketId: id });
    }

    const files = stringList(record.files);
    if (files === null) {
      local.push("files should be an array of strings; ignored.");
      warnings.push({ code: "bad-files", message: `Ticket ${id} has an invalid files field.`, ticketId: id });
    }

    const details = typeof record.details === "string" ? record.details : undefined;

    tickets.push({
      id,
      title,
      status,
      priority,
      ...(statusRaw !== undefined ? { statusRaw } : {}),
      ...(priorityRaw !== undefined ? { priorityRaw } : {}),
      details,
      tags: tags ?? [],
      files: files ?? [],
      createdAt,
      updatedAt,
      createdAtEstimated: !created,
      updatedAtEstimated: !updated,
      warnings: local,
    });
  });

  return {
    tickets,
    warnings,
    version,
    fileUpdatedAt: iso(top.data.updatedAt),
    counts: countTickets(tickets),
  };
}
