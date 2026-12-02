/**
 * Small animated chart at the top of each project card. Each one sketches the
 * idea of the project (pro forma bars, capital stack, promote waterfall,
 * regression, portfolio vs benchmark). They are illustrations, not data:
 * no axis values, no labels, hidden from screen readers.
 *
 * `play` starts the animation; changing `runKey` replays it (used on hover).
 */

export type ChartKind = 'bars' | 'stack' | 'waterfall' | 'regression' | 'lines';

const ORANGE = '#BF5700';
const CHARCOAL = '#333F48';
const GRAY = '#B9BEC4';

const delay = (ms: number) => ({ animationDelay: `${ms}ms` });

function Bars() {
  const heights = [30, 40, 47, 58, 66, 80];
  return (
    <>
      <line x1="70" x2="350" y1="100" y2="100" stroke={GRAY} strokeWidth="1" />
      {heights.map((h, i) => (
        <rect
          key={i}
          className="chart-grow"
          x={84 + i * 44}
          y={100 - h}
          width="30"
          height={h}
          rx="2"
          fill={i === heights.length - 1 ? ORANGE : CHARCOAL}
          opacity={i === heights.length - 1 ? 1 : 0.82}
          style={delay(i * 90)}
        />
      ))}
      <polyline
        className="chart-draw"
        points={heights.map((h, i) => `${99 + i * 44},${90 - h}`).join(' ')}
        pathLength={1}
        fill="none"
        stroke={ORANGE}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={delay(650)}
      />
    </>
  );
}

function Stack() {
  // Two financing structures side by side, built from the bottom up.
  const left = [
    { h: 55, fill: CHARCOAL },
    { h: 29, fill: ORANGE },
  ];
  const right = [
    { h: 46, fill: CHARCOAL },
    { h: 20, fill: GRAY },
    { h: 18, fill: ORANGE },
  ];
  const column = (layers: { h: number; fill: string }[], x: number, base: number) => {
    let y = 100;
    return layers.map((l, i) => {
      y -= l.h;
      return (
        <rect
          key={`${x}-${i}`}
          className="chart-grow"
          x={x}
          y={y + 1}
          width="78"
          height={l.h - 2}
          rx="2"
          fill={l.fill}
          style={delay(base + i * 260)}
        />
      );
    });
  };
  return (
    <>
      <line x1="90" x2="330" y1="100" y2="100" stroke={GRAY} strokeWidth="1" />
      {column(left, 116, 0)}
      {column(right, 226, 200)}
    </>
  );
}

function Waterfall() {
  // Four tiers; the orange (sponsor) share widens tier by tier.
  const tiers = [0.1, 0.2, 0.3, 0.42];
  const width = 250;
  return (
    <>
      {tiers.map((gp, i) => {
        const y = 22 + i * 21;
        const lp = width * (1 - gp);
        return (
          <g key={i}>
            <rect className="chart-wipe" x="85" y={y} width={lp - 2} height="14" rx="2" fill={CHARCOAL} opacity="0.85" style={delay(i * 220)} />
            <rect className="chart-wipe" x={85 + lp} y={y} width={width * gp} height="14" rx="2" fill={ORANGE} style={delay(i * 220 + 180)} />
          </g>
        );
      })}
    </>
  );
}

function Regression() {
  const pts: [number, number][] = [
    [92, 86], [110, 92], [124, 78], [140, 84], [156, 70], [170, 77], [188, 62],
    [204, 68], [220, 52], [236, 60], [254, 45], [270, 50], [288, 36], [306, 42], [326, 28],
  ];
  return (
    <>
      <path d="M78 20 V100 H342" stroke={GRAY} strokeWidth="1" fill="none" />
      {pts.map(([x, y], i) => (
        <circle key={i} className="chart-pop" cx={x} cy={y} r="3.5" fill={CHARCOAL} opacity="0.75" style={delay(i * 55)} />
      ))}
      <line
        className="chart-draw"
        x1="84"
        y1="93"
        x2="336"
        y2="27"
        pathLength={1}
        stroke={ORANGE}
        strokeWidth="2.5"
        strokeLinecap="round"
        style={delay(900)}
      />
    </>
  );
}

function Lines() {
  // Portfolio (orange) weaving around its benchmark (gray); both end together.
  return (
    <>
      <line x1="78" x2="342" y1="100" y2="100" stroke={GRAY} strokeWidth="1" />
      <polyline
        className="chart-draw"
        points="82,82 110,76 138,79 166,66 194,69 222,58 250,60 278,50 306,47 334,40"
        pathLength={1}
        fill="none"
        stroke={GRAY}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={delay(0)}
      />
      <polyline
        className="chart-draw"
        points="82,82 110,84 138,68 166,74 194,56 222,66 250,48 278,56 306,38 334,40"
        pathLength={1}
        fill="none"
        stroke={ORANGE}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={delay(250)}
      />
      <circle className="chart-pop" cx="334" cy="40" r="4.5" fill={ORANGE} style={delay(1500)} />
    </>
  );
}

export default function ProjectChart({
  kind,
  play,
  runKey = 0,
}: {
  kind: ChartKind;
  play: boolean;
  runKey?: number;
}) {
  return (
    <div className="bg-off-white border-b border-light-gray rounded-t-lg overflow-hidden" aria-hidden="true">
      <svg
        key={runKey}
        className={`project-chart block w-full h-28 ${play ? 'is-playing' : ''}`}
        viewBox="0 0 420 120"
        preserveAspectRatio="xMidYMid meet"
        fill="none"
      >
        {kind === 'bars' && <Bars />}
        {kind === 'stack' && <Stack />}
        {kind === 'waterfall' && <Waterfall />}
        {kind === 'regression' && <Regression />}
        {kind === 'lines' && <Lines />}
      </svg>
    </div>
  );
}
