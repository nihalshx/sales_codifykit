import { color } from '@ck/shared';

/** Stacked pair of bars per column: blue = connected, lavBar = not connected (NDashboard / NExec). */
export function PairBars({
  data,
  height = 170,
  max,
  barMax = 56,
}: {
  data: Array<{ label: string; a: number; b: number; title?: string }>;
  height?: number;
  max?: number;
  barMax?: number;
}) {
  const top = Math.max(1, max ?? Math.max(...data.map((d) => d.a + d.b)));
  const room = height - 26;
  return (
    <div
      className="bars"
      style={{ height }}
      role="img"
      aria-label={data.map((d) => `${d.label}: ${d.a} connected, ${d.b} not connected`).join('; ')}
    >
      {data.map((d) => (
        <div
          key={d.label}
          className="bar-col"
          title={d.title ?? `${d.label}: ${d.a} connected · ${d.b} not connected`}
        >
          <span style={{ fontSize: 12, color: color.muted }}>{d.label}</span>
          <div
            className="bar"
            style={{
              maxWidth: barMax,
              height: Math.max(d.a ? 6 : 0, (d.a / top) * room),
              background: color.blue,
            }}
          />
          <div
            className="bar"
            style={{
              maxWidth: barMax,
              height: Math.max(d.b ? 6 : 0, (d.b / top) * room),
              background: color.lavBar,
            }}
          />
        </div>
      ))}
    </div>
  );
}

export function Legend() {
  return (
    <div className="legend">
      <span>
        <i style={{ background: color.blue }} />
        Connected
      </span>
      <span>
        <i style={{ background: color.lavBar }} />
        Not connected
      </span>
    </div>
  );
}

/** White line on lavender with dots (the selected executive's card). */
export function Sparkline({
  values,
  width = 240,
  height = 70,
}: {
  values: number[];
  width?: number;
  height?: number;
}) {
  if (values.length < 2) values = [0, ...values, 0].slice(0, Math.max(2, values.length));
  const max = Math.max(1, ...values);
  const pts = values.map(
    (v, i) => [5 + (i * (width - 10)) / (values.length - 1), height - 8 - (v / max) * (height - 16)] as const,
  );
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} aria-hidden="true">
      <polyline
        points={pts.map((p) => p.join(',')).join(' ')}
        fill="none"
        stroke={color.white}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <g fill={color.ink}>
        {pts.map(([x, y], i) =>
          i % 2 === 1 || i === pts.length - 1 ? <circle key={i} cx={x} cy={y} r="3" /> : null,
        )}
      </g>
    </svg>
  );
}
