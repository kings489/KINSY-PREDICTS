export interface BarSegment {
  label: string;
  value: number; // 0..1
  tone: "pitch" | "gold" | "clay" | "mist";
  hint?: string;
}

const TONE_BG: Record<BarSegment["tone"], string> = {
  pitch: "bg-pitch-500",
  gold: "bg-gold-400",
  clay: "bg-clay-500",
  mist: "bg-mist-700",
};

const TONE_TEXT: Record<BarSegment["tone"], string> = {
  pitch: "text-pitch-300",
  gold: "text-gold-300",
  clay: "text-clay-400",
  mist: "text-mist-300",
};

/** Stacked probability bar used for 1X2 / Over-Under / BTTS distributions. */
export function ProbabilityBar({ segments, height = "h-2.5" }: { segments: BarSegment[]; height?: string }) {
  const total = segments.reduce((sum, segment) => sum + Math.max(segment.value, 0), 0) || 1;
  return (
    <div className={`flex w-full overflow-hidden rounded-full bg-night-800 ${height}`}>
      {segments.map((segment) => (
        <div
          key={segment.label}
          className={`${TONE_BG[segment.tone]} transition-[width] duration-500`}
          style={{ width: `${(Math.max(segment.value, 0) / total) * 100}%` }}
          title={`${segment.label}: ${(segment.value * 100).toFixed(1)}%${segment.hint ? ` · ${segment.hint}` : ""}`}
        />
      ))}
    </div>
  );
}

export function ProbabilityLegend({ segments }: { segments: BarSegment[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {segments.map((segment) => (
        <span key={segment.label} className="flex items-center gap-1.5 text-[0.72rem]">
          <span className={`h-2 w-2 rounded-full ${TONE_BG[segment.tone]}`} />
          <span className="font-semibold uppercase tracking-wider text-mist-500">{segment.label}</span>
          <span className={`num font-bold ${TONE_TEXT[segment.tone]}`}>
            {(segment.value * 100).toFixed(1)}%
          </span>
        </span>
      ))}
    </div>
  );
}

/** Confidence ring — compact trust signal on fixture cards. */
export function ConfidenceDial({ value, size = 46 }: { value: number; size?: number }) {
  const percent = Math.round(Math.min(Math.max(value, 0), 1) * 100);
  const radius = (size - 7) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = (percent / 100) * circumference;
  const tone = percent >= 60 ? "#22c46f" : percent >= 45 ? "#f2b33d" : "#e4573d";

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#173424" strokeWidth="4" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={tone}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference}`}
        />
      </svg>
      <span
        className="num absolute inset-0 flex items-center justify-center text-[0.72rem] font-bold"
        style={{ color: tone }}
      >
        {percent}
      </span>
    </div>
  );
}
