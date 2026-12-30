/** The SVG booster's soot and tally (core/wear): all of it is there, and --booster-wear says how much shows. */
import { MARKS, type Mark } from './core/wear';

const path = ({ rows }: Mark) => `M${[...rows.map(([y, l]) => `${l.toFixed(2)} ${y}`), ...rows.slice().reverse().map(([y, , r]) => `${r.toFixed(2)} ${y}`)].join(' L')}Z`;

export function BoosterWear() {
  return (
    <g>
      {MARKS.map((m, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
        <path key={i} className="pad__paper" d={path(m)} fillOpacity={m.alpha} style={{ opacity: `clamp(0, calc(var(--booster-wear, 0) - ${m.k}), 1)` }} />
      ))}
    </g>
  );
}
