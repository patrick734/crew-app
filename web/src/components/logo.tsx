import { SITE } from "@/config/site";

/** The Crew mark: three heads (emerald) inside a ring (purple). Drawn on a 64 grid. */
export const RING = "M32 7a25 25 0 1 1 0 50a25 25 0 1 1 0-50z";
export const HEADS =
  "M32 19a6 6 0 1 1 0 12a6 6 0 1 1 0-12zM19 27a5 5 0 1 1 0 10a5 5 0 1 1 0-10zM45 27a5 5 0 1 1 0 10a5 5 0 1 1 0-10zM22 46c0-6 4.5-10 10-10s10 4 10 10zM10 47c0-5 3.5-8 8-8 2 0 3.6.5 5 1.6-1.4 1.8-2 4-2.1 6.4zM54 47c0-5-3.5-8-8-8-2 0-3.6.5-5 1.6 1.4 1.8 2 4 2.1 6.4z";

export function LogoMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" style={glow ? { filter: "drop-shadow(0 0 10px rgba(192,132,252,0.45))" } : undefined}>
      <path d={RING} stroke="#C084FC" strokeWidth="5" />
      <path d={HEADS} fill="#34D399" />
    </svg>
  );
}

/** The brand name as a logo, in purple. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-semibold tracking-tight text-gold ${className}`}>{SITE.brand.name}</span>;
}
