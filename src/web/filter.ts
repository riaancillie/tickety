import type { Priority, Ticket } from "../shared/types";

const priorityWeight: Record<Priority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

export type PriorityFilter = "all" | "high";

export function matchesQuery(ticket: Ticket, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [ticket.id, ticket.title, ticket.details ?? "", ticket.tags.join(" "), ticket.files.join(" ")]
    .join("\n")
    .toLowerCase();
  return haystack.includes(needle);
}

export function matchesPriority(ticket: Ticket, filter: PriorityFilter): boolean {
  if (filter === "all") return true;
  return ticket.priority === "high" || ticket.priority === "urgent";
}

export function sortTodo(a: Ticket, b: Ticket): number {
  const priority = priorityWeight[a.priority] - priorityWeight[b.priority];
  if (priority !== 0) return priority;
  return Date.parse(a.createdAt) - Date.parse(b.createdAt);
}

export function sortActive(a: Ticket, b: Ticket): number {
  const priority = priorityWeight[a.priority] - priorityWeight[b.priority];
  if (priority !== 0) return priority;
  return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
}

export function sortSettled(a: Ticket, b: Ticket): number {
  return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
}
