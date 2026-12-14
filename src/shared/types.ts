export const STATUSES = ["todo", "doing", "blocked", "done", "dropped"] as const;
export type Status = (typeof STATUSES)[number];

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

export interface Ticket {
  id: string;
  title: string;
  status: Status;
  priority: Priority;
  /** Raw status when it is not one of STATUSES. Such tickets are shown under "needs attention". */
  statusRaw?: string;
  /** Raw priority when it is not one of PRIORITIES. */
  priorityRaw?: string;
  details?: string;
  tags: string[];
  files: string[];
  createdAt: string;
  updatedAt: string;
  createdAtEstimated?: boolean;
  updatedAtEstimated?: boolean;
  warnings: string[];
}

export interface Warning {
  code: string;
  message: string;
  ticketId?: string;
}

export interface ParseIssue {
  message: string;
  line?: number;
  column?: number;
}

export interface Counts {
  todo: number;
  doing: number;
  blocked: number;
  done: number;
  dropped: number;
  open: number;
}

export interface Snapshot {
  type: "snapshot";
  revision: string;
  readAt: string;
  projectName: string;
  projectRoot: string;
  ticketsPath: string;
  exists: boolean;
  version: number | null;
  fileUpdatedAt: string | null;
  tickets: Ticket[];
  warnings: Warning[];
  counts: Counts;
  parseIssue?: ParseIssue;
  gitIgnored: boolean | null;
}

export interface Health {
  app: "tickety";
  protocol: 1;
  projectKey: string;
  projectName: string;
  projectRoot: string;
  ticketsPath: string;
  port: number;
  pid: number;
  startedAt: string;
}

export function emptyCounts(): Counts {
  return { todo: 0, doing: 0, blocked: 0, done: 0, dropped: 0, open: 0 };
}

export function countTickets(tickets: Ticket[]): Counts {
  const counts = emptyCounts();
  for (const ticket of tickets) {
    if (ticket.statusRaw !== undefined) continue;
    counts[ticket.status] += 1;
  }
  counts.open = counts.todo + counts.doing + counts.blocked;
  return counts;
}
