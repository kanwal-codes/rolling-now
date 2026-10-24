import { useId } from "react";

// One heart on a 24 x 24 grid, drawn once and reused so the three ratings are the same shape at different sizes.
const HEART = "M12 20.6C12 20.6 3 15.3 3 9.2C3 6.4 5.2 4.2 7.8 4.2C9.5 4.2 11.2 5.1 12 6.6C12.8 5.1 14.5 4.2 16.2 4.2C18.8 4.2 21 6.4 21 9.2C21 15.3 12 20.6 12 20.6Z";

type Props = { size?: number; filled?: boolean; className?: string };

const svg = (size: number, className?: string) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true, className, strokeLinejoin: "round" as const, strokeLinecap: "round" as const });

/** Liked: one heart. */
export function HeartOne({ size = 22, filled, className }: Props) {
  return (
    <svg {...svg(size, className)}>
      <path d={HEART} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.7} />
    </svg>
  );
}

/** Loved: a large heart with a small one rising from its shoulder. */
export function HeartsTwo({ size = 22, filled, className }: Props) {
  const fill = filled ? "currentColor" : "none";
  return (
    <svg {...svg(size, className)}>
      <g transform="translate(-0.4 4.6) scale(0.8)">
        <path d={HEART} fill={fill} stroke="currentColor" strokeWidth={2.1} />
      </g>
      <g transform="translate(13.2 -0.9) scale(0.46)">
        <path d={HEART} fill={fill} stroke="currentColor" strokeWidth={3.6} />
      </g>
    </svg>
  );
}

/** Not for me: a heart split down a jagged line, the two halves drawn slightly apart. */
export function HeartBroken({ size = 22, filled, className }: Props) {
  const id = useId();
  const crack = "13,0 10,6 14,10.6 10.2,14.8 13,19.6 11.6,24";
  const fill = filled ? "currentColor" : "none";
  return (
    <svg {...svg(size, className)}>
      <defs>
        <clipPath id={`${id}l`}>
          <polygon points={`0,0 ${crack} 0,24`} />
        </clipPath>
        <clipPath id={`${id}r`}>
          <polygon points={`24,0 ${crack} 24,24`} />
        </clipPath>
      </defs>
      <g transform="translate(-1.7 1.1) rotate(-7 12 12)">
        <g clipPath={`url(#${id}l)`}>
          <path d={HEART} fill={fill} stroke="currentColor" strokeWidth={1.7} />
        </g>
      </g>
      <g transform="translate(1.7 -0.9) rotate(7 12 12)">
        <g clipPath={`url(#${id}r)`}>
          <path d={HEART} fill={fill} stroke="currentColor" strokeWidth={1.7} />
        </g>
      </g>
    </svg>
  );
}
