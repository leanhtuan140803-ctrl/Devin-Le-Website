'use client';

import { useInView } from '@/hooks/useInView';

/**
 * Line-drawn skyline along the bottom edge of the hero. When it scrolls into
 * view the outline sketches itself left to right, a tower crane goes up over
 * the building under construction, floors stack, and a few windows light up.
 * Decorative only (aria-hidden). The motion itself is CSS, see globals.css.
 */

const OUTLINE =
  'M0 170 H38 V122 H88 V170 H108 V96 H122 V82 H162 V96 H176 V170 H198 V132 H246 V170 ' +
  'H268 V62 H280 V44 H318 V62 H330 V170 H352 V112 H400 V170 ' +
  'H428 V130 H452 V114 H464 Q466 84 490 78 V60 V78 Q514 84 516 114 H528 V130 H552 V170 ' +
  'H580 V88 H598 V72 H640 V88 H658 V170 H682 V34 L702 10 L722 34 V170 ' +
  'H746 V102 H800 V170 H822 V52 H836 V38 H850 V24 H880 V38 H894 V52 H908 V170 ' +
  'H934 V116 H984 V170 H1006 V76 H1060 V170 H1082 V136 H1120 V170 ' +
  'H1142 V58 L1166 42 L1190 58 V170 H1214 V106 H1264 V170 ' +
  'H1288 V90 H1304 V74 H1336 V90 H1352 V170 H1376 V126 H1414 V170 H1440';

// Buildings that get lit windows: [left, right, top]
const BUILDINGS: [number, number, number][] = [
  [108, 176, 96],
  [268, 330, 62],
  [352, 400, 112],
  [580, 658, 88],
  [682, 722, 40],
  [746, 800, 102],
  [822, 908, 52],
  [934, 984, 116],
  [1142, 1190, 60],
  [1214, 1264, 106],
  [1288, 1352, 90],
];

// Deterministic "random" so server and client render the same windows.
function windows() {
  const out: { x: number; y: number; delay: number }[] = [];
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (const [x0, x1, top] of BUILDINGS) {
    for (let x = x0 + 9; x <= x1 - 13; x += 13) {
      for (let y = top + 12; y <= 152; y += 16) {
        if (rand() < 0.34) out.push({ x, y, delay: Math.round(rand() * 1600) });
      }
    }
  }
  return out;
}

const FLOORS = [154, 138, 122, 106, 90];

export default function Skyline() {
  const lit = windows();
  const { ref, inView } = useInView(0.3);
  return (
    <div
      ref={ref as React.RefObject<HTMLDivElement>}
      className={`skyline relative h-28 sm:h-36 lg:h-44 pointer-events-none ${inView ? 'is-drawing' : ''}`}
      aria-hidden="true"
    >
      <svg
        className="absolute inset-0 w-full h-full"
      viewBox="0 0 1440 172"
      preserveAspectRatio="xMidYMax slice"
      fill="none"
    >
      {/* Lit windows */}
      <g fill="#BF5700">
        {lit.map((w, i) => (
          <rect
            key={i}
            className="skyline-window"
            x={w.x}
            y={w.y}
            width="5"
            height="7"
            style={{ animationDelay: `${2100 + w.delay}ms` }}
          />
        ))}
      </g>

      {/* Floors stacking in the building under construction */}
      <g stroke="#BF5700" strokeWidth="1.5" vectorEffect="non-scaling-stroke">
        {FLOORS.map((y, i) => (
          <line
            key={y}
            className="skyline-floor"
            x1="1006"
            x2="1060"
            y1={y}
            y2={y}
            vectorEffect="non-scaling-stroke"
            style={{ animationDelay: `${2400 + i * 260}ms` }}
          />
        ))}
      </g>

      {/* Skyline outline */}
      <path
        className="skyline-outline"
        d={OUTLINE}
        pathLength={1}
        stroke="#BF5700"
        strokeWidth="1.75"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />

      {/* Tower crane */}
      <g
        className="skyline-crane"
        stroke="#333F48"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          className="skyline-crane-line"
          d="M1046 76 V14 M1012 28 H1100 M1046 14 L1020 28 M1046 14 L1090 28 M1012 28 V37 H1024 V28"
          pathLength={1}
          vectorEffect="non-scaling-stroke"
        />
        <g className="skyline-hook">
          <path d="M1086 28 V50 M1082 50 H1090 V55 H1082 Z" vectorEffect="non-scaling-stroke" />
        </g>
        </g>
      </svg>
    </div>
  );
}
