import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CheckIcon, CopyIcon } from "./icons.jsx";
import logo from "./logo.svg";
import { nowSec } from "./math.js";

/* Two stacked waves: money in motion. */
export const Waves = ({ size = 24, ...rest }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
       strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" {...rest}>
    <path d="M3 9c3 0 3 3 6 3s3-3 6-3 3 3 6 3" />
    <path d="M3 15c3 0 3 3 6 3s3-3 6-3 3 3 6 3" transform="translate(0 -1)" />
  </svg>
);

export const Logo = () => (
  <><img src={`${logo}#bare`} width="36" height="36" alt="" />Cascade</>
);

/* The logo's ribbon as one flat line, centred on 0,0, for coins and badges. */
export const Ribbon = ({ size }) => (
  <path transform={`scale(${size / 506}) translate(-253 -254)`} fill="none" stroke="currentColor" strokeWidth="49" d="M60 333C60 215 190 56 340 56 405 56 445 88 445 120 445 143 427 160 403 160 360 160 310 54 185 54 110 54 62 108 62 180 62 290 190 457 340 457 405 457 441 428 441 395 441 372 423 356 399 356 355 356 310 455 185 455 110 455 60 405 60 333z" />
);

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Current time, re-rendering every `ms`.
export function useNow(ms = 1000) {
  const [now, setNow] = useState(nowSec);
  useEffect(() => {
    const id = setInterval(() => setNow(nowSec()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export const useTick = () => useNow(reducedMotion() ? 1000 : 80);

// True while the element is on screen, so demos only run when someone can see them.
export function useOnScreen(threshold = 0.4) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [threshold]);
  return [ref, visible];
}

// Rows of the returned list glide to their new places whenever `order` changes, and new ones fade in.
export function useGlide(order) {
  const list = useRef(null);
  const places = useRef(null);
  useLayoutEffect(() => {
    const before = places.current;
    const rows = [...(list.current?.children ?? [])];
    places.current = new Map(rows.map((el) => [el.dataset.id, el.offsetTop]));
    if (!before || reducedMotion()) return;
    for (const el of rows) {
      const from = before.get(el.dataset.id);
      // Long trips are shortened so rows don't fly across the screen.
      const dy = from === undefined ? -14 : Math.max(-120, Math.min(120, from - el.offsetTop));
      if (dy) el.animate([{ transform: `translateY(${dy}px)`, opacity: from === undefined ? 0 : 1 }, {}], { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
  }, [order]);
  return list;
}

// The icon turns into a check once the link is really on the clipboard.
export function CopyLink({ onCopy }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const id = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(id);
  }, [copied]);
  return (
    <button className={`btn line${copied ? " copied" : ""}`} onClick={async () => setCopied((await onCopy()) === true)}>
      {copied ? <CheckIcon /> : <CopyIcon />}Copy link
    </button>
  );
}

export function splitAmount(n, dp) {
  const [int, frac] = (Number.isFinite(n) ? Math.max(0, n) : 0).toFixed(dp).split(".");
  return [Number(int).toLocaleString("en-US"), frac];
}

// `compute` maps a timestamp to an amount. Only this element re-renders on each tick.
export function LiveAmount({ compute, unit, dp = 6 }) {
  const [int, frac] = splitAmount(compute(useTick()), dp);
  return <span className="live">{int}<span className="frac">.{frac}</span> <small>{unit}</small></span>;
}

export const progress = (value, label) => ({
  role: "progressbar", "aria-label": label, "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(value),
});

/* ── avatars: four tiles picked by the address, so the same wallet always looks the same ── */
const TILES = ["M0 0H12A12 12 0 0 1 0 12z", "M12 0V12H0A12 12 0 0 1 12 0z", "M12 12H0A12 12 0 0 1 12 0z", "M0 0A12 12 0 0 1 12 12H0z", "M6 1a5 5 0 1 0 .01 0z", "M0 0H12V12z"];
const TONES = [["#c8f902", "#4a0aa8"], ["#7a1cf7", "#c8f902"], ["#b48bff", "#4a0aa8"], ["#ffffff", "#7a1cf7"]];

export function Avatar({ address, size = 36 }) {
  let h = 2166136261;
  for (const ch of address ?? "") h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const [bg, fg] = TONES[h % TONES.length];
  return (
    <svg className="avatar" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" fill={bg} />
      {[[0, 0], [12, 0], [0, 12], [12, 12]].map(([x, y], i) => (
        <path key={i} d={TILES[(h >>> (i * 5 + 3)) % TILES.length]} transform={`translate(${x} ${y})`} fill={fg} />
      ))}
    </svg>
  );
}

// Money travelling from one wallet to another. The lit part is what has been earned.
export function Lane({ from, to, value, flowing, label }) {
  return (
    <div className={`lane${flowing ? " flowing" : ""}`} {...progress(value, label)}>
      <Avatar address={from} />
      <div className="track"><div className="flow" style={{ width: `${value}%` }} /></div>
      <Avatar address={to} />
    </div>
  );
}

const WAVE = "M0 6c10 0 10-6 20-6s10 6 20 6 10-6 20-6 10 6 20 6 10-6 20-6 10 6 20 6 10-6 20-6 10 6 20 6V130H0z";

// A jar whose liquid sits at `value` percent.
export function Jar({ value, label, children }) {
  const id = React.useId();
  const level = 104 - Math.min(100, Math.max(0, value)) * 0.88;
  return (
    <svg className="jar" viewBox="0 0 100 116" {...progress(value, label)}>
      <clipPath id={id}><path d="M14 16H86V92A18 18 0 0 1 68 110H32A18 18 0 0 1 14 92z" /></clipPath>
      <g clipPath={`url(#${id})`}>
        <rect className="jar-glass" width="100" height="116" />
        <g className="jar-level" style={{ transform: `translateY(${value > 0 ? level : 116}px)` }}>
          <path className="jar-back" d={WAVE} /><path className="jar-wave" d={WAVE} />
        </g>
        {children}
      </g>
      <path className="jar-line" d="M14 16V92A18 18 0 0 0 32 110H68A18 18 0 0 0 86 92V16M8 14H92" />
    </svg>
  );
}

// Coins thrown from wherever the person last clicked, when a payment lands.
let origin = null;
window.addEventListener("pointerdown", (e) => { origin = [e.clientX, e.clientY]; }, { passive: true });

export function burst(count = 18) {
  if (reducedMotion() || !document.body.animate) return;
  const [x, y] = origin ?? [window.innerWidth / 2, window.innerHeight / 2];
  for (let i = 0; i < count; i++) {
    const coin = document.createElement("i");
    coin.className = `coin-bit${i % 3 === 0 ? " violet" : ""}`;
    coin.style.left = `${x}px`;
    coin.style.top = `${y}px`;
    document.body.append(coin);
    const dx = (Math.random() - 0.5) * 460;
    const up = 140 + Math.random() * 220;
    const spin = 360 + Math.random() * 720;
    coin.animate([
      { transform: "translate(-50%, -50%) scale(.3)", easing: "cubic-bezier(.1,.7,.4,1)" },
      { transform: `translate(${dx * 0.6}px, ${-up}px) rotateY(${spin / 2}deg)`, offset: 0.4, easing: "cubic-bezier(.5,0,.9,.5)" },
      { transform: `translate(${dx}px, ${window.innerHeight - y + 60}px) rotateY(${spin}deg)` },
    ], { duration: 1300 + Math.random() * 600 }).onfinish = () => coin.remove();
  }
}
