import React, { useState } from "react";
import { nowSec } from "./math.js";
import { splitAmount, useTick } from "./ui.jsx";

const INK = "#14052e";
const LIME = "#c8f902";
const LIME_DK = "#8fc400";
const VIOLET = "#7a1cf7";
const VIOLET_DK = "#4a0aa8";

const CoinFace = ({ r }) => (
  <>
    <ellipse cx={r * 0.13} cy={r * 0.08} rx={r} ry={r} fill="#fff" />
    <circle r={r} fill={LIME} />
    <circle r={r * 0.76} fill="none" strokeWidth="3" strokeDasharray={`${r * 1.7} ${r * 0.22}`} />
    <g transform={`scale(${r / 17}) translate(-12 -11)`} strokeWidth="2.8" fill="none">
      <path d="M4 8c2.7 0 2.7 3 5.3 3s2.7-3 5.4-3 2.6 3 5.3 3" />
      <path d="M4 14c2.7 0 2.7 3 5.3 3s2.7-3 5.4-3 2.6 3 5.3 3" />
    </g>
  </>
);

// Three nested groups keep the entrance, the cursor drift and the bobbing apart.
const Float = ({ x, y, depth, delay, children }) => (
  <g className="drift" style={{ "--depth": depth }}>
    <g className="scatter" style={{ "--fx": `${345 - x}px`, "--fy": `${440 - y}px`, animationDelay: `${0.45 + delay}s` }}>
      <g transform={`translate(${x} ${y})`}><g className="bob" style={{ animationDelay: `${-delay * 9}s` }}>{children}</g></g>
    </g>
  </g>
);

const Pill = ({ tilt, s = 1 }) => (
  <g transform={`rotate(${tilt}) scale(${s})`}>
    <rect x="-29" y="-18" width="58" height="36" rx="18" fill={LIME_DK} />
    <path d="M-11-18H11a18 18 0 0 1 0 36H4a18 18 0 0 0 0-36z" fill={LIME} stroke="none" />
    <rect x="-29" y="-18" width="58" height="36" rx="18" fill="none" />
  </g>
);

const Arrow = ({ transform, className }) => (
  <g className={className}><g transform={transform}>
    <path d="M-34 210V20H-68L0-74 68 20H34V210z" fill={LIME} />
    <path d="M-18 22v-14h-14L0-40 32 8H18v14z" fill="#fff" stroke="none" />
    <path d="M-20 48H8M-4 66H20M-20 84H2M-8 102H20M-20 120H8M0 138H20" strokeWidth="4" stroke={LIME_DK} />
  </g></g>
);

const SALARY_PER_SEC = 12000 / (30 * 86400);
const GIFT = 250;

function Salary({ since }) {
  const [int, frac] = splitAmount((useTick() - since) * SALARY_PER_SEC, 5);
  return (
    <>
      <text x="-66" y="-90" className="art-label">Salary, live</text>
      <text x="-66" y="-62" className="art-amount">{int}.{frac}</text>
      <path d="M-64-14l26-18 20 10 26-24 20 12 34-20" fill="none" strokeWidth="5" />
      <text x="-66" y="8" className="art-hint">A to withdraw</text>
    </>
  );
}

function Gift({ total }) {
  const full = total >= GIFT;
  return (
    <>
      <text x="-66" y="-90" className="art-label">Sam’s gift</text>
      <text x="-66" y="-62" className="art-amount">{full ? "Paid out!" : `${total} / ${GIFT}`}</text>
      <rect x="-64" y="-46" width="128" height="26" rx="13" fill="none" />
      <rect x="-59" y="-41" width={Math.max(16, 118 * (total / GIFT))} height="16" rx="8" fill={VIOLET} stroke="none" className="art-fill" />
      <text x="-66" y="8" className="art-hint">{full ? "A to start again" : "A to chip in 10"}</text>
    </>
  );
}

function Vesting({ day }) {
  const open = day >= 90;
  return (
    <>
      <text x="-66" y="-90" className="art-label">Vesting, day {day}</text>
      <text x="-66" y="-62" className="art-amount">{open ? `${Math.floor(day / 3.65)}% yours` : "Locked"}</text>
      <path d="M-64-14H-32V-24L64-50" fill="none" strokeWidth="5" />
      <circle cx={-64 + 128 * (day / 365)} cy={open ? -24 - 26 * ((day - 90) / 275) : -14} r="8" fill={VIOLET} className="art-fill" />
      <text x="-66" y="8" className="art-hint">{day >= 365 ? "A to start again" : "A to skip a month"}</text>
    </>
  );
}

// An SVG shape that behaves like a real button.
function Key({ label, onPress, className = "", children }) {
  return (
    <g className={`key ${className}`} role="button" tabIndex="0" aria-label={label} onClick={onPress}
       onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPress(); } }}>
      {children}
    </g>
  );
}

const SCREENS = 3;

export default function HeroArt() {
  const [screen, setScreen] = useState(0);
  const [since, setSince] = useState(() => nowSec() - 18_662);
  const [gift, setGift] = useState(180);
  const [day, setDay] = useState(60);
  const [coins, setCoins] = useState([]);
  const [touched, setTouched] = useState(false);

  const turn = (by) => () => { setTouched(true); setScreen((s) => (s + by + SCREENS) % SCREENS); };
  const act = () => {
    setTouched(true);
    if (screen === 0) setSince(nowSec());
    if (screen === 1) setGift((g) => (g >= GIFT ? 0 : g + 10));
    if (screen === 2) setDay((d) => (d >= 365 ? 0 : Math.min(365, d + 30)));
    setCoins((c) => [...c.slice(-7), { id: performance.now(), dx: -150 + Math.random() * 300 }]);
  };

  return (
    <svg viewBox="-2 62 680 694" preserveAspectRatio="xMaxYMid meet" role="group"
         aria-label="A box of money tools with a small handheld you can play with">
      <g stroke={INK} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
        <path className="shadow" d="M40 610L345 752 676 610 640 560 100 560z" fill="#24085c" stroke="none" />
        <g className="drift" style={{ "--depth": 4 }}>
          <path className="flap bl" d="M92 408L352 316 262 236 14 322z" fill="#fff" />
          <path className="flap br" d="M352 316L612 412 672 318 428 238z" fill="#e6e2f2" />
          <path d="M92 408L352 316 612 412 345 522z" fill={INK} />
        </g>
        <g className="drift" style={{ "--depth": 11 }}>
          <Arrow className="pop p2" transform="translate(520 210) rotate(17)" />
          <Arrow className="pop p3" transform="translate(612 330) rotate(17) scale(.6)" />
          <g className="pop p3">
            {[0, 1, 2, 3, 4].map((i) => (
              <g key={i} transform={`translate(${540 - i * 3} ${446 - i * 23})`}>
                <path d="M-46 0v20a46 17 0 0 0 92 0V0" fill={i % 2 ? "#fff" : LIME_DK} />
                <ellipse rx="46" ry="17" fill={i % 2 ? "#fff" : LIME} />
              </g>
            ))}
          </g>
          {coins.map((c) => (
            <g key={c.id} className="toss" style={{ "--dx": `${c.dx}px` }}
               onAnimationEnd={() => setCoins((all) => all.filter((o) => o.id !== c.id))}>
              <g transform="translate(360 330)"><CoinFace r={26} /></g>
            </g>
          ))}
          <g className="pop p1">
            <g transform="translate(330 330) rotate(15)">
              <rect x="-84" y="-160" width="220" height="372" rx="22" fill={VIOLET_DK} />
              <rect x="-106" y="-160" width="212" height="372" rx="22" fill={VIOLET} />
              <path d="M-86-146h40M34-146h52" stroke={VIOLET_DK} strokeWidth="4" />
              <rect x="-92" y="-128" width="184" height="162" rx="14" fill={INK} />
              <rect x="-78" y="-112" width="156" height="128" rx="8" fill={LIME} />
              <g key={screen} className="screen">
                {screen === 0 ? <Salary since={since} /> : screen === 1 ? <Gift total={gift} /> : <Vesting day={day} />}
              </g>
              <Key label="Next screen" onPress={turn(1)}>
                <path d="M-70 62h22v-22h26v22h22v26h-22v22h-26V88h-22z" fill={INK} />
                <path d="M-60 75h6M-16 75h6M-35 50v6M-35 94v6" stroke={VIOLET} strokeWidth="4" />
              </Key>
              <Key label="Previous screen" onPress={turn(-1)}>
                <circle cx="42" cy="88" r="17" fill={INK} /><text x="42" y="94" className="art-key">B</text>
              </Key>
              <Key label="Use this screen" onPress={act} className={touched ? "" : "beckon"}>
                <circle className="halo" cx="82" cy="66" r="18" fill="none" stroke={LIME} />
                <circle cx="82" cy="66" r="18" fill={LIME} /><text x="82" y="72" className="art-key dark">A</text>
              </Key>
            </g>
          </g>
        </g>
        <g className="drift" style={{ "--depth": 4 }}>
          <path d="M92 408L345 522V732L92 612z" fill="#fff" />
          <path d="M345 522L612 412V612L345 732z" fill="#d5d0e6" />
          <path className="flap fl" d="M92 408L345 522 318 566 48 446z" fill="#fff" />
          <path className="flap fr" d="M612 412L345 522 386 570 660 452z" fill="#f4f1fb" />
          <g transform="matrix(1 .455 0 1 92 408)" className="art-box" stroke="none" fill="#2a0a6b">
            <text x="24" y="112">PAYDAY</text>
            <text x="24" y="148" className="sm">STARTER</text>
            <text x="24" y="183" className="sm">KIT</text>
          </g>
          <path d="M560 520v64M540 542l20-24 20 22" fill="none" stroke="#2a0a6b" transform="skewY(-3) translate(0 34)" />
        </g>
        <Float x={196} y={176} depth={26} delay={0}><g transform="rotate(-12)"><CoinFace r={62} /></g></Float>
        <Float x={70} y={196} depth={34} delay={0.1}><Pill tilt={38} s={1.1} /></Float>
        <Float x={330} y={92} depth={20} delay={0.16}><Pill tilt={-20} s={0.8} /></Float>
        <Float x={148} y={300} depth={16} delay={0.06}><Pill tilt={30} s={0.85} /></Float>
        <Float x={230} y={706} depth={30} delay={0.2}><Pill tilt={-8} /></Float>
        <g className="drift" style={{ "--depth": 18 }}>
          <ellipse cx="84" cy="694" rx="74" ry="34" fill={VIOLET} stroke="none" />
          <path d="M24 664v20a60 26 0 0 0 120 0v-20" fill={LIME_DK} />
          <ellipse cx="84" cy="664" rx="60" ry="26" fill={LIME} />
          <ellipse cx="84" cy="664" rx="42" ry="16" fill="none" strokeWidth="3" />
        </g>
        <path className="twinkle" d="M34 500c5 30 8 33 34 40-26 7-29 10-34 40-5-30-8-33-34-40 26-7 29-10 34-40z" fill="#ffd84d" stroke="none" />
      </g>
    </svg>
  );
}
