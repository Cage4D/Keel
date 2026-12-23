import type { ReplayPoint } from "@keel/shared";
import { day } from "@/lib/format";

/** The strip runs from this far below what the bond is worth to this far above it, in %. */
const [LOW, HIGH] = [-4, 6.5];
const place = (gap: number) => `${((gap - LOW) / (HIGH - LOW)) * 100}%`;

/** One bar per day: how far that day's prices were from what the bond was worth. */
export function ThirtyStrip({ points, bandPct }: { points: ReplayPoint[]; bandPct: number }) {
  const days = [...Map.groupBy(points, (p) => p.at.slice(0, 10))].map(([date, trades]) => {
    const kept = trades.filter((t) => t.decision === "ACCEPTED").map((t) => t.gapPct);
    return {
      date,
      low: Math.min(...kept),
      high: Math.max(...kept),
      refused: trades.filter((t) => t.decision === "REFUSED").map((t) => t.gapPct),
    };
  });
  const farthest = Math.max(...days.map((d) => d.high));
  const first = days[0];
  const last = days.at(-1);

  return (
    <figure className="strip">
      <div
        className="strip-plot" role="img"
        aria-label={`Every day's accepted prices were within ${farthest}% of what the bond was worth. One trade was further away and refused.`}
      >
        <div className="strip-band" style={{ bottom: place(-bandPct), top: `calc(100% - ${place(bandPct)})` }} />
        <div className="strip-worth" style={{ bottom: place(0) }} />
        <div className="strip-days">
          {days.map((d) => (
            <div key={d.date}>
              <i style={{ bottom: place(d.low), height: `max(3px, calc(${place(d.high)} - ${place(d.low)}))` }} />
              {d.refused.map((gap) => <u key={gap} style={{ bottom: place(gap) }} />)}
            </div>
          ))}
        </div>
        <span style={{ bottom: place(bandPct) }}>+{bandPct}%</span>
        <span style={{ bottom: place(0) }}>Worth</span>
        <span style={{ bottom: place(-bandPct) }}>−{bandPct}%</span>
      </div>
      <figcaption className="s">
        {first && last && `${day(first.date)} to ${day(last.date)}. `}
        Each bar is one day&apos;s prices, and the shaded part is what Keel accepts. The ring is the refused trade.
      </figcaption>
    </figure>
  );
}
