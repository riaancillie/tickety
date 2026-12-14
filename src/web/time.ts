const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "unknown";
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "unknown";
  const diff = now - then;
  if (diff < 45_000) return "just now";
  if (diff < HOUR) return `${Math.max(1, Math.round(diff / MINUTE))}m ago`;
  if (diff < DAY) return `${Math.round(diff / HOUR)}h ago`;
  if (diff < 7 * DAY) return `${Math.round(diff / DAY)}d ago`;
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(then);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function absoluteTime(iso: string): string {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return iso;
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${pad(then.getDate())} ${MONTHS[then.getMonth()]} · ${pad(then.getHours())}:${pad(then.getMinutes())}`;
}

export function twoDigits(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export function relativePath(projectRoot: string, path: string): string {
  if (!path.startsWith(projectRoot)) return path;
  return path.slice(projectRoot.length).replace(/^[\\/]+/, "").replaceAll("\\", "/");
}
