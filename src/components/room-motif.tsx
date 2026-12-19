import type { MotifKey } from "@/content/catalog";
import { cn } from "@/lib/utils";

const BRASS = "#A9854F";
const PAPER = "#F3EBDD";
const DEEP_SEA = "#163F43";
const SAGE = "#74816E";

export function starPoints(
  cx: number,
  cy: number,
  outer: number,
  inner: number,
  points = 8,
): string {
  const coordinates: string[] = [];
  for (let index = 0; index < points * 2; index += 1) {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = (Math.PI / points) * index - Math.PI / 2;
    coordinates.push(
      `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`,
    );
  }
  return coordinates.join(" ");
}

/**
 * Abstract architectural plates used in place of photography during Day 1.
 * They are illustrations, not photographs of a real property.
 */
export function RoomMotif({ motif, className }: { motif: MotifKey; className?: string }) {
  return (
    <svg
      viewBox="0 0 400 260"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className={cn("h-full w-full", className)}
    >
      <rect width="400" height="260" fill={DEEP_SEA} />

      {motif === "arch" ? (
        <g>
          <circle cx="200" cy="92" r="38" fill={BRASS} />
          <g fill="none" stroke={PAPER} strokeOpacity="0.45" strokeWidth="1">
            <circle cx="200" cy="92" r="54" />
            <circle cx="200" cy="92" r="70" strokeOpacity="0.2" />
          </g>
          <g fill={DEEP_SEA} stroke={BRASS} strokeWidth="1.4">
            <path d="M118 260V132a82 82 0 0 1 164 0v128Z" />
            <path
              d="M142 260V138a58 58 0 0 1 116 0v122Z"
              fill="none"
              stroke={PAPER}
              strokeOpacity="0.55"
            />
          </g>
          <g fill={BRASS}>
            <circle cx="42" cy="54" r="2.5" />
            <circle cx="358" cy="54" r="2.5" />
            <circle cx="42" cy="210" r="2.5" />
            <circle cx="358" cy="210" r="2.5" />
          </g>
          <g stroke={BRASS} strokeOpacity="0.5" strokeWidth="1">
            <line x1="24" y1="132" x2="76" y2="132" />
            <line x1="324" y1="132" x2="376" y2="132" />
          </g>
        </g>
      ) : null}

      {motif === "zellige" ? (
        <g>
          {[0, 1, 2].map((row) =>
            [0, 1, 2, 3].map((column) => {
              const cx = 62 + column * 92 + (row % 2 === 0 ? 0 : 46);
              const cy = 54 + row * 76;
              return (
                <g
                  key={`${row}-${column}`}
                  transform={`translate(${cx} ${cy})`}
                  fill="none"
                  stroke={BRASS}
                  strokeWidth="1.1"
                >
                  <rect x="-19" y="-19" width="38" height="38" />
                  <rect x="-19" y="-19" width="38" height="38" transform="rotate(45)" />
                  <circle r="3.6" fill={column % 2 === 0 ? PAPER : SAGE} stroke="none" />
                </g>
              );
            }),
          )}
        </g>
      ) : null}

      {motif === "star" ? (
        <g>
          <circle
            cx="200"
            cy="130"
            r="98"
            fill="none"
            stroke={PAPER}
            strokeOpacity="0.25"
          />
          <circle
            cx="200"
            cy="130"
            r="112"
            fill="none"
            stroke={BRASS}
            strokeOpacity="0.55"
            strokeDasharray="2 7"
          />
          <polygon
            points={starPoints(200, 130, 94, 38)}
            fill={BRASS}
            fillOpacity="0.94"
          />
          <polygon
            points={starPoints(200, 130, 48, 20)}
            fill={DEEP_SEA}
            stroke={PAPER}
            strokeOpacity="0.7"
            strokeWidth="1"
          />
          <circle cx="200" cy="130" r="6" fill={BRASS} />
          <g fill={PAPER} fillOpacity="0.55">
            <circle cx="48" cy="42" r="2" />
            <circle cx="352" cy="42" r="2" />
            <circle cx="48" cy="218" r="2" />
            <circle cx="352" cy="218" r="2" />
          </g>
        </g>
      ) : null}

      {motif === "palm" ? (
        <g fill="none" strokeLinecap="round">
          <circle cx="200" cy="96" r="44" fill={BRASS} fillOpacity="0.95" />
          <g stroke={PAPER} strokeOpacity="0.5" strokeWidth="1">
            <path d="M92 214c52-6 86-30 108-72" />
            <path d="M308 214c-52-6-86-30-108-72" />
          </g>
          <g stroke={SAGE} strokeWidth="2.2">
            <path d="M200 260C196 206 166 152 104 118" />
            <path d="M200 260C198 200 176 138 140 88" />
            <path d="M200 260C202 196 218 128 246 78" />
            <path d="M200 260C206 208 244 152 304 122" />
          </g>
          <g stroke={BRASS} strokeWidth="1.4" strokeOpacity="0.9">
            <path d="M200 260C198 220 198 180 200 142" />
            <path d="M126 138c-16-4-28-14-34-28" />
            <path d="M154 108c-8-12-8-26-2-38" />
            <path d="M238 98c8-12 8-26 2-38" />
            <path d="M280 140c16-4 28-14 34-28" />
          </g>
        </g>
      ) : null}

      {motif === "terrace" ? (
        <g>
          <circle cx="286" cy="82" r="44" fill={BRASS} />
          <circle cx="286" cy="82" r="58" fill="none" stroke={PAPER} strokeOpacity="0.3" />
          <g fill="none" stroke={PAPER} strokeOpacity="0.65" strokeWidth="1.2">
            <path d="M48 236V148a62 62 0 0 1 124 0v88" />
            <path d="M70 236V154a40 40 0 0 1 80 0v82" strokeOpacity="0.35" />
            <line x1="48" y1="236" x2="352" y2="236" />
            <line x1="324" y1="198" x2="324" y2="236" />
            <line x1="336" y1="188" x2="336" y2="236" />
            <line x1="348" y1="198" x2="348" y2="236" />
            <line x1="366" y1="214" x2="366" y2="236" />
          </g>
          <path
            d="M324 198v-14h24v14"
            fill="none"
            stroke={BRASS}
            strokeWidth="1.2"
            opacity="0.85"
          />
          <g stroke={BRASS} strokeOpacity="0.55" strokeWidth="1">
            <line x1="24" y1="54" x2="76" y2="54" />
            <line x1="24" y1="66" x2="56" y2="66" />
          </g>
        </g>
      ) : null}
    </svg>
  );
}
