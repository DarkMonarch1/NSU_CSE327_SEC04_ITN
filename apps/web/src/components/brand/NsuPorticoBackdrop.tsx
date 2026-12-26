import React from 'react';

interface StarSpec {
  cx: number;
  cy: number;
  r: number;
  fill: string;
  opacity: number;
}

interface ShimmerSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  opacity: number;
}

function createSeededRandom(initialSeed: number) {
  let seed = initialSeed;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

const STARS: StarSpec[] = (() => {
  const rand = createSeededRandom(91);
  const items: StarSpec[] = [];
  for (let i = 0; i < 66; i++) {
    const cx = Math.round(rand() * 1440);
    const cy = Math.round(rand() * 445);
    const r = rand() > 0.85 ? 1.45 : rand() > 0.48 ? 1 : 0.65;
    items.push({
      cx,
      cy,
      r,
      fill: rand() > 0.8 ? '#F6DC92' : '#FFFFFF',
      opacity: Number((0.14 + rand() * 0.42).toFixed(2)),
    });
  }
  return items;
})();

const PLAZA_SHIMMERS: ShimmerSpec[] = (() => {
  const rand = createSeededRandom(143);
  const pools = [
    { cx: 521, w: 72, op: 0.22 },
    { cx: 720, w: 200, op: 0.36 },
    { cx: 919, w: 72, op: 0.22 },
  ];
  const items: ShimmerSpec[] = [];
  for (const pool of pools) {
    for (let i = 0; i < 6; i++) {
      const y = Math.round(809 + i * 14 + rand() * 3);
      const w = Math.round(Math.max(20, pool.w * (1 - i * 0.12) * (0.75 + rand() * 0.25)));
      items.push({
        x: Math.round(pool.cx - w / 2),
        y,
        w,
        h: i < 2 ? 3 : 2,
        opacity: Number((pool.op * (1 - i * 0.14)).toFixed(2)),
      });
    }
  }
  return items;
})();

const PORTICO_COLUMNS = [498, 636, 786, 924] as const;
const ENTABLATURE_COURSES = [552, 558, 564, 570] as const;
const GLASS_TRANSOMS = [628, 658, 722, 748] as const;
const CENTER_MULLIONS = [652, 686, 720, 754, 788] as const;

/**
 * Pure deterministic vector illustration of North South University's iconic
 * symmetrical 4-pillar terracotta portico at dusk (Bashundhara Campus).
 * Crisp at 4K, 0ms asset load, zero SSR hydration mismatch.
 */
export function NsuPorticoBackdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <svg
        className="h-full w-full"
        viewBox="0 0 1440 900"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMax slice"
      >
        <defs>
          <linearGradient id="nsuSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#020817" />
            <stop offset="44%" stopColor="#051538" />
            <stop offset="68%" stopColor="#0D2452" />
            <stop offset="79%" stopColor="#2B3450" />
            <stop offset="87%" stopColor="#6F5330" />
            <stop offset="100%" stopColor="#040B1C" />
          </linearGradient>
          <radialGradient id="nsuDuskGlow" cx="50%" cy="68%" r="44%">
            <stop offset="0%" stopColor="#E5BC62" stopOpacity="0.34" />
            <stop offset="42%" stopColor="#8A6529" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#051538" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="nsuSandOuter" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#53494E" />
            <stop offset="55%" stopColor="#333242" />
            <stop offset="100%" stopColor="#191F33" />
          </linearGradient>
          <linearGradient id="nsuSandInner" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#605354" />
            <stop offset="58%" stopColor="#3A3646" />
            <stop offset="100%" stopColor="#1D2236" />
          </linearGradient>
          <linearGradient id="nsuSandShade" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#282838" />
            <stop offset="100%" stopColor="#4A4147" />
          </linearGradient>
          <linearGradient id="nsuTerraMain" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8C4332" />
            <stop offset="50%" stopColor="#6B3025" />
            <stop offset="100%" stopColor="#421C19" />
          </linearGradient>
          <linearGradient id="nsuTerraCol" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#471F1B" />
            <stop offset="28%" stopColor="#8A4230" />
            <stop offset="68%" stopColor="#763628" />
            <stop offset="100%" stopColor="#3A1816" />
          </linearGradient>
          <linearGradient id="nsuTerraCrown" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#9A4D39" />
            <stop offset="65%" stopColor="#743426" />
            <stop offset="100%" stopColor="#4F221C" />
          </linearGradient>
          <linearGradient id="nsuCapital" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F2DFA6" />
            <stop offset="100%" stopColor="#B99658" />
          </linearGradient>
          <linearGradient id="nsuAtriumGlass" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#344666" />
            <stop offset="28%" stopColor="#9C7A49" />
            <stop offset="62%" stopColor="#E5BC68" />
            <stop offset="100%" stopColor="#F7DF9A" />
          </linearGradient>
          <linearGradient id="nsuAtriumSideGlass" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22314F" />
            <stop offset="38%" stopColor="#6A593E" />
            <stop offset="82%" stopColor="#D4A652" />
            <stop offset="100%" stopColor="#E8C572" />
          </linearGradient>
          <linearGradient id="nsuSoffitDark" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1E1418" />
            <stop offset="100%" stopColor="#3C2926" />
          </linearGradient>
          <linearGradient id="nsuPlaza" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1C2845" />
            <stop offset="24%" stopColor="#0A1530" />
            <stop offset="100%" stopColor="#020714" />
          </linearGradient>
          <linearGradient id="nsuReflPool" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F2CB70" stopOpacity="0.38" />
            <stop offset="50%" stopColor="#C59B27" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#020714" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Velvet midnight sky & delicate meridian rings */}
        <rect width="1440" height="900" fill="url(#nsuSky)" />
        <rect width="1440" height="900" fill="url(#nsuDuskGlow)" />
        <circle cx="720" cy="260" r="300" stroke="rgba(229,190,92,0.13)" strokeWidth="1" />
        <circle cx="720" cy="260" r="426" stroke="rgba(255,255,255,0.045)" strokeWidth="1" />
        <circle
          cx="720"
          cy="260"
          r="560"
          stroke="rgba(255,255,255,0.028)"
          strokeWidth="1"
          strokeDasharray="2 10"
        />
        <line x1="720" y1="0" x2="720" y2="518" stroke="rgba(229,190,92,0.11)" strokeWidth="1" />

        {/* Deterministic sparse night stars */}
        <g>
          {STARS.map((star, idx) => (
            <circle
              key={idx}
              cx={star.cx}
              cy={star.cy}
              r={star.r}
              fill={star.fill}
              fillOpacity={star.opacity}
            />
          ))}
        </g>

        {/* Soft horizon ground base flanking the portico */}
        <rect x="0" y="766" width="1440" height="38" fill="#0B1429" fillOpacity="0.72" />
        <line x1="0" y1="766" x2="218" y2="766" stroke="rgba(229,190,92,0.12)" strokeWidth="1" />
        <line x1="1222" y1="766" x2="1440" y2="766" stroke="rgba(229,190,92,0.12)" strokeWidth="1" />

        {/* Symmetric Stepped Sandstone Left Wing */}
        <g>
          <rect x="218" y="592" width="84" height="202" fill="url(#nsuSandOuter)" />
          <line x1="218" y1="592" x2="302" y2="592" stroke="rgba(242,216,158,0.34)" strokeWidth="1.2" />
          <rect x="278" y="592" width="24" height="202" fill="#252739" fillOpacity="0.45" />
          <rect x="302" y="576" width="166" height="218" fill="url(#nsuSandInner)" />
          <line x1="302" y1="576" x2="468" y2="576" stroke="rgba(242,216,158,0.4)" strokeWidth="1.3" />
          <rect x="302" y="588" width="166" height="3" fill="#231F2C" fillOpacity="0.5" />
          <rect x="314" y="592" width="24" height="202" fill="url(#nsuSandShade)" fillOpacity="0.4" />
          <rect x="424" y="592" width="26" height="202" fill="url(#nsuSandShade)" fillOpacity="0.35" />
          <path d="M352 794 V650 A30 28 0 0 1 412 650 V794 Z" fill="#232336" fillOpacity="0.62" />
          <path
            d="M352 794 V650 A30 28 0 0 1 412 650"
            stroke="rgba(242,216,158,0.3)"
            strokeWidth="1.4"
            fill="none"
          />
          <path d="M360 794 V654 A22 20 0 0 1 404 654 V794 Z" fill="#3B3645" fillOpacity="0.72" />
        </g>

        {/* Symmetric Stepped Sandstone Right Wing */}
        <g>
          <rect x="972" y="576" width="166" height="218" fill="url(#nsuSandInner)" />
          <line x1="972" y1="576" x2="1138" y2="576" stroke="rgba(242,216,158,0.4)" strokeWidth="1.3" />
          <rect x="972" y="588" width="166" height="3" fill="#231F2C" fillOpacity="0.5" />
          <rect x="990" y="592" width="26" height="202" fill="url(#nsuSandShade)" fillOpacity="0.35" />
          <rect x="1102" y="592" width="24" height="202" fill="url(#nsuSandShade)" fillOpacity="0.4" />
          <path d="M1028 794 V650 A30 28 0 0 1 1088 650 V794 Z" fill="#232336" fillOpacity="0.62" />
          <path
            d="M1028 794 V650 A30 28 0 0 1 1088 650"
            stroke="rgba(242,216,158,0.3)"
            strokeWidth="1.4"
            fill="none"
          />
          <path d="M1036 794 V654 A22 20 0 0 1 1080 654 V794 Z" fill="#3B3645" fillOpacity="0.72" />
          <rect x="1138" y="592" width="84" height="202" fill="url(#nsuSandOuter)" />
          <line x1="1138" y1="592" x2="1222" y2="592" stroke="rgba(242,216,158,0.34)" strokeWidth="1.2" />
          <rect x="1138" y="592" width="24" height="202" fill="#252739" fillOpacity="0.45" />
        </g>

        {/* Recessed Two-Tier Glass Atrium, Inner Brick Pilasters & Curved Balcony */}
        <g>
          <rect x="468" y="588" width="504" height="206" fill="#10182B" />
          <rect x="476" y="596" width="90" height="194" fill="url(#nsuAtriumSideGlass)" fillOpacity="0.72" />
          <rect x="874" y="596" width="90" height="194" fill="url(#nsuAtriumSideGlass)" fillOpacity="0.72" />
          <rect x="572" y="592" width="46" height="202" fill="url(#nsuTerraCol)" />
          <rect x="822" y="592" width="46" height="202" fill="url(#nsuTerraCol)" />
          <rect x="618" y="596" width="204" height="194" fill="url(#nsuAtriumGlass)" fillOpacity="0.78" />

          {/* Curtain-wall mullions & horizontal transoms */}
          <g>
            {[506, 536, 904, 934].map((x) => (
              <line key={x} x1={x} y1={596} x2={x} y2={790} stroke="#10182B" strokeWidth="1.8" />
            ))}
            {CENTER_MULLIONS.map((x) => (
              <line
                key={x}
                x1={x}
                y1={596}
                x2={x}
                y2={790}
                stroke="#10182B"
                strokeWidth={x === 720 ? 1.6 : 1.4}
                strokeOpacity="0.85"
              />
            ))}
            {GLASS_TRANSOMS.map((y) => (
              <React.Fragment key={y}>
                <line x1={476} y1={y} x2={566} y2={y} stroke="#10182B" strokeWidth="1.3" />
                <line x1={618} y1={y} x2={822} y2={y} stroke="#10182B" strokeWidth="1.3" />
                <line x1={874} y1={y} x2={964} y2={y} stroke="#10182B" strokeWidth="1.3" />
              </React.Fragment>
            ))}
          </g>

          {/* Mid-level sandstone transom slab */}
          <rect x="468" y="688" width="104" height="15" fill="#463E46" />
          <rect x="868" y="688" width="104" height="15" fill="#463E46" />
          <rect x="572" y="688" width="46" height="15" fill="#5A2A22" />
          <rect x="822" y="688" width="46" height="15" fill="#5A2A22" />

          {/* Central dark curved cantilevered balcony */}
          <rect x="668" y="692" width="104" height="10" fill="#1E1C28" fillOpacity="0.55" />
          <path d="M674 686 Q720 698 766 686 L766 704 Q720 716 674 704 Z" fill="#111626" />
          <path
            d="M674 686 Q720 698 766 686"
            stroke="rgba(242,213,130,0.52)"
            strokeWidth="1.3"
            fill="none"
          />

          {/* Recessed base plinth & entrance portal */}
          <rect x="468" y="772" width="504" height="22" fill="#0B1120" />
          <rect
            x="688"
            y="760"
            width="64"
            height="32"
            fill="#121A30"
            stroke="rgba(229,190,92,0.38)"
            strokeWidth="1"
          />
          <line x1="720" y1="760" x2="720" y2="792" stroke="rgba(229,190,92,0.28)" strokeWidth="1" />
          <rect x="692" y="764" width="56" height="26" fill="#F8E2A2" fillOpacity="0.18" />
        </g>

        {/* Deep portico soffit overhang & warm downlights */}
        <g>
          <rect x="462" y="574" width="516" height="24" fill="url(#nsuSoffitDark)" />
          <g fill="#FFE8A6" fillOpacity="0.92">
            <ellipse cx="566" cy="586" rx="10" ry="2.4" />
            <ellipse cx="668" cy="586" rx="10" ry="2.4" />
            <ellipse cx="720" cy="586" rx="12" ry="2.6" />
            <ellipse cx="772" cy="586" rx="10" ry="2.4" />
            <ellipse cx="874" cy="586" rx="10" ry="2.4" />
          </g>
        </g>

        {/* 4 Tall Terracotta Columns with Cream-Gold Stepped Capitals */}
        <g>
          {PORTICO_COLUMNS.map((cx) => (
            <React.Fragment key={cx}>
              <rect x={cx - 5} y={584} width={16} height={208} fill="#0A0D1C" fillOpacity="0.35" />
              <rect x={cx - 9} y={586} width={18} height={194} fill="url(#nsuTerraCol)" />
              <rect x={cx - 15} y={574} width={30} height={7} rx={1} fill="url(#nsuCapital)" />
              <rect x={cx - 12} y={581} width={24} height={5} fill="#C9A96A" />
              <rect x={cx - 13} y={780} width={26} height={6} fill="#5E2820" />
              <rect x={cx - 15} y={786} width={30} height={7} fill="#331514" />
            </React.Fragment>
          ))}
        </g>

        {/* Terracotta Stepped Crown Pediment & Circular Crest Medallion */}
        <g>
          <rect x="458" y="546" width="524" height="30" fill="url(#nsuTerraMain)" />
          <rect x="524" y="538" width="392" height="10" fill="url(#nsuTerraCrown)" />
          <path d="M524 542 Q720 502 916 542 Z" fill="url(#nsuTerraCrown)" />
          <path
            d="M524 542 Q720 502 916 542"
            stroke="rgba(242,216,158,0.58)"
            strokeWidth="1.5"
            fill="none"
          />
          <line x1="458" y1="546" x2="982" y2="546" stroke="rgba(242,216,158,0.34)" strokeWidth="1" />
          <line x1="458" y1="575" x2="982" y2="575" stroke="rgba(30,14,12,0.85)" strokeWidth="1.6" />
          <line
            x1="538"
            y1="561"
            x2="902"
            y2="561"
            stroke="rgba(248,236,204,0.22)"
            strokeWidth="1.6"
            strokeDasharray="12 7"
          />
          {ENTABLATURE_COURSES.map((y) => (
            <line key={y} x1={458} y1={y} x2={982} y2={y} stroke="rgba(20,8,8,0.22)" strokeWidth="0.8" />
          ))}
          <circle cx="720" cy="542" r="14" fill="#FAF6EC" stroke="#C59B27" strokeWidth="1.4" />
          <circle cx="720" cy="542" r="10.5" fill="none" stroke="#061742" strokeOpacity="0.35" strokeWidth="0.9" />
          <polygon points="720,534 722.6,542 720,540.4 717.4,542" fill="#C59B27" />
          <path
            d="M714 546.5 Q720 544 726 546.5"
            stroke="#061742"
            strokeWidth="1.2"
            fill="none"
            strokeLinecap="round"
          />
        </g>

        {/* Ceremonial steps & reflective twilight arrival plaza */}
        <g>
          <rect x="448" y="792" width="544" height="5" fill="#2A3147" />
          <rect x="438" y="797" width="564" height="6" fill="#1F283F" />
          <rect x="0" y="803" width="1440" height="97" fill="url(#nsuPlaza)" />
          <line x1="0" y1="803" x2="1440" y2="803" stroke="rgba(236,198,108,0.44)" strokeWidth="1.2" />
          <polygon points="480,803 960,803 1080,900 360,900" fill="url(#nsuReflPool)" />
          {PLAZA_SHIMMERS.map((s, idx) => (
            <rect
              key={idx}
              x={s.x}
              y={s.y}
              width={s.w}
              height={s.h}
              rx={1.5}
              fill="#F5D57C"
              fillOpacity={s.opacity}
            />
          ))}
        </g>
      </svg>

      {/* Subtle tactile print grain */}
      <div
        className="absolute inset-0 opacity-[0.032] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 240 240' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E\")",
          backgroundSize: '200px 200px',
        }}
      />
    </div>
  );
}
