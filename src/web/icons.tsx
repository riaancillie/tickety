import type { SVGProps } from "react";

export function TicketIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width="18" height="14" viewBox="0 0 18 14" fill="none" aria-hidden="true" {...props}>
      <path
        d="M1 3.5A2.5 2.5 0 0 1 3.5 1h11A2.5 2.5 0 0 1 17 3.5v1a2 2 0 0 0 0 5v1A2.5 2.5 0 0 1 14.5 13h-11A2.5 2.5 0 0 1 1 10.5v-1a2 2 0 0 0 0-5v-1Z"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <path d="M9 2v10" stroke="currentColor" strokeWidth="1.2" strokeDasharray="1.5 2" />
    </svg>
  );
}

export function SearchIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" {...props}>
      <circle cx="5.2" cy="5.2" r="3.7" stroke="currentColor" strokeWidth="1.1" />
      <path d="m8 8 2.6 2.6" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  );
}

export function ChevronIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width="9" height="9" viewBox="0 0 9 9" fill="none" aria-hidden="true" {...props}>
      <path d="m3 1.5 3 3-3 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

export function CloseIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true" {...props}>
      <path d="m2 2 6 6M8 2 2 8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}
