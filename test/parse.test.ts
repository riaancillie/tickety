import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseTicketText } from "../src/shared/parse";

const fallback = "2026-12-10T12:00:00.000Z";

function ticket(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "T-1",
    title: "A ticket",
    status: "todo",
    priority: "normal",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
    ...overrides,
  };
}

describe("parseTicketText", () => {
  it("parses the example shipped with the skill", () => {
    const path = fileURLToPath(new URL("../skills/tickety/references/tickets.example.json", import.meta.url));
    const raw = readFileSync(path, "utf8");
    const parsed = parseTicketText(raw, fallback);
    expect(parsed.parseIssue).toBeUndefined();
    expect(parsed.tickets).toHaveLength(5);
    expect(parsed.warnings).toHaveLength(0);
    expect(parsed.counts).toEqual({ todo: 1, doing: 1, blocked: 1, done: 1, dropped: 1, open: 3 });
    expect(parsed.version).toBe(1);
  });

  it("reports a parse issue without throwing", () => {
    const parsed = parseTicketText('{ "version": 1, "tickets": [', fallback);
    expect(parsed.tickets).toHaveLength(0);
    expect(parsed.parseIssue).toBeDefined();
  });

  it("rejects a file whose tickets field is not an array", () => {
    const parsed = parseTicketText('{ "version": 1, "tickets": {} }', fallback);
    expect(parsed.parseIssue).toBeDefined();
  });

  it("keeps unknown statuses out of the counts but shows them", () => {
    const parsed = parseTicketText(JSON.stringify({ version: 1, tickets: [ticket({ status: "wip" })] }), fallback);
    expect(parsed.parseIssue).toBeUndefined();
    expect(parsed.tickets[0].statusRaw).toBe("wip");
    expect(parsed.tickets[0].warnings.join(" ")).toContain("Unknown status");
    expect(parsed.counts.open).toBe(0);
  });

  it("defaults a missing priority and records a warning", () => {
    const parsed = parseTicketText(JSON.stringify({ version: 1, tickets: [ticket({ priority: "whenever" })] }), fallback);
    expect(parsed.tickets[0].priority).toBe("normal");
    expect(parsed.tickets[0].priorityRaw).toBe("whenever");
    expect(parsed.warnings.some((warning) => warning.code === "unknown-priority")).toBe(true);
  });

  it("skips an unreadable entry instead of failing the file", () => {
    const parsed = parseTicketText(
      JSON.stringify({ version: 1, tickets: [{ title: "no id" }, ticket({ id: "T-2" })] }),
      fallback,
    );
    expect(parsed.parseIssue).toBeUndefined();
    expect(parsed.tickets).toHaveLength(1);
    expect(parsed.warnings.some((warning) => warning.code === "unreadable-ticket")).toBe(true);
  });

  it("warns on duplicate ids and keeps both", () => {
    const parsed = parseTicketText(
      JSON.stringify({ version: 1, tickets: [ticket({ id: "T-3" }), ticket({ id: "T-3" })] }),
      fallback,
    );
    expect(parsed.tickets).toHaveLength(2);
    expect(parsed.warnings.some((warning) => warning.code === "duplicate-id")).toBe(true);
  });

  it("falls back to the file time when timestamps are missing", () => {
    const parsed = parseTicketText(
      JSON.stringify({ version: 1, tickets: [{ id: "T-4", title: "No dates", status: "todo" }] }),
      fallback,
    );
    expect(parsed.tickets[0].createdAt).toBe(fallback);
    expect(parsed.tickets[0].updatedAt).toBe(fallback);
    expect(parsed.tickets[0].createdAtEstimated).toBe(true);
    expect(parsed.warnings.some((warning) => warning.code === "missing-created-at")).toBe(true);
  });

  it("tolerates missing optional fields", () => {
    const parsed = parseTicketText(
      JSON.stringify({ version: 1, tickets: [{ id: "T-5", title: "Bare", status: "todo" }] }),
      fallback,
    );
    expect(parsed.tickets[0].tags).toEqual([]);
    expect(parsed.tickets[0].files).toEqual([]);
    expect(parsed.tickets[0].details).toBeUndefined();
  });
});
