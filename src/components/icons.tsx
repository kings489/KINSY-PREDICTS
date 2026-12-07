import type { SVGProps } from "react";

/** Hand-drawn inline SVG icon set (no icon library, no emoji). */

type IconProps = SVGProps<SVGSVGElement>;

const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function BallIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3.6 15.1 8l-1.2 4.6H9.1L7.9 8z" />
      <path d="M3.3 10.4 7.9 8M20.7 10.4 16.1 8M6.4 20l2.7-4.4M17.6 20l-2.7-4.4M12 12.6V21" />
    </svg>
  );
}

export function WhistleIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M13.5 8.5h6.2a1.8 1.8 0 0 1 1.8 1.8v1.4a5.8 5.8 0 1 1-11.6 0V10a1.5 1.5 0 0 1 1.5-1.5z" />
      <circle cx="17.6" cy="11.6" r="1.7" />
      <path d="M9.6 6.2 7.4 3.5M13.4 5.6 12.6 2.6M6.3 8.1 3.3 6.6" />
    </svg>
  );
}

export function PitchIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="2.5" y="4.5" width="19" height="15" rx="1.6" />
      <path d="M12 4.5v15M9.2 12a2.8 2.8 0 0 0 5.6 0 2.8 2.8 0 0 0-5.6 0" />
      <path d="M2.5 8.6h3v6.8h-3M21.5 8.6h-3v6.8h3" />
    </svg>
  );
}

export function ChartIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3.5 20h17" />
      <path d="M6.5 20v-6.2M11 20V7.4M15.5 20v-9M20 20V4.6" />
      <circle cx="11" cy="7.4" r="1.1" />
    </svg>
  );
}

export function TicketIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3.5 8.4a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v1.3a2.3 2.3 0 0 0 0 4.6v1.3a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-1.3a2.3 2.3 0 0 0 0-4.6z" />
      <path d="M13.4 6.6v2M13.4 11v2M13.4 15.4v2" />
    </svg>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 7.2V12l3.3 2" />
    </svg>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 5.5v13M5.5 12h13" />
    </svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4.8 12.6 9.4 17 19.2 6.8" />
    </svg>
  );
}

export function CrossIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M6.4 6.4 17.6 17.6M17.6 6.4 6.4 17.6" />
    </svg>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M15 6.2V5.4A1.4 1.4 0 0 0 13.6 4H5.4A1.4 1.4 0 0 0 4 5.4v8.2A1.4 1.4 0 0 0 5.4 15h.8" />
    </svg>
  );
}

export function ExternalIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M14 4.6h5.4V10" />
      <path d="M19.4 4.6 11.6 12.4" />
      <path d="M18 14.6v3.9a1.5 1.5 0 0 1-1.5 1.5H5.9a1.5 1.5 0 0 1-1.5-1.5V7.9A1.5 1.5 0 0 1 5.9 6.4h4" />
    </svg>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 3.4 19 6v5.4c0 4-2.8 7.4-7 9.2-4.2-1.8-7-5.2-7-9.2V6z" />
      <path d="M9.2 12.1 11.4 14.3 15.2 10" />
    </svg>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4.8 12h14M13.6 6.8 18.8 12l-5.2 5.2" />
    </svg>
  );
}

export function SparkIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 3.6 13.7 9l5.4 1.7-5.4 1.7L12 17.8l-1.7-5.4L4.9 10.7 10.3 9z" />
      <path d="M18.6 16.4 19.4 19l2.2.8-2.2.8-.8 2.2" />
    </svg>
  );
}

export function FilterIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3.8 6.2h16.4M6.6 12h10.8M10 17.8h4" />
    </svg>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="3.6" y="5.2" width="16.8" height="15" rx="2" />
      <path d="M3.6 9.8h16.8M8.4 3.4v3.4M15.6 3.4v3.4" />
    </svg>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="8.8" />
      <path d="M12 11v5.2M12 7.9v.2" />
    </svg>
  );
}
