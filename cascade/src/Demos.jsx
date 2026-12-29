// The two hands-on explainers on the landing page. Nothing here touches the chain.
import React, { useEffect, useRef, useState } from "react";
import { BackIcon, CheckIcon, StopIcon } from "./icons.jsx";
import { Avatar, progress, reducedMotion, useOnScreen } from "./ui.jsx";

const FRIENDS = [["Ana", 60], ["Leo", 80], ["Mia", 40], ["You", 70]];
const TARGET = 250;

// A round glass, lit from the top left. The liquid sits at `value` percent.
function Glass({ value }) {
  const level = value > 0 ? 200 - value * 1.4 : 236;
  return (
    <svg className="glass" viewBox="0 0 200 240" {...progress(value, "Demo pool")}>
      <linearGradient id="glass-body"><stop stopColor="#fff" stopOpacity=".75" /><stop offset=".45" stopColor="#fff" stopOpacity=".3" /><stop offset="1" stopColor="#7fae00" stopOpacity=".4" /></linearGradient>
      <linearGradient id="glass-liquid"><stop stopColor="#9a52ff" /><stop offset=".35" stopColor="#7a1cf7" /><stop offset="1" stopColor="#3d078f" /></linearGradient>
      <linearGradient id="glass-surface"><stop stopColor="#d9c2ff" /><stop offset="1" stopColor="#8f45ff" /></linearGradient>
      <radialGradient id="glass-shade"><stop stopColor="#2c3d00" stopOpacity=".6" /><stop offset="1" stopColor="#2c3d00" stopOpacity="0" /></radialGradient>
      <clipPath id="glass-inside"><path d="M24 34a76 16 0 0 1 152 0V200a76 16 0 0 1-152 0z" /></clipPath>
      <ellipse cx="108" cy="212" rx="92" ry="22" fill="url(#glass-shade)" />
      <g clipPath="url(#glass-inside)">
        <path d="M24 0H176V240H24z" fill="url(#glass-body)" />
        <ellipse cx="100" cy="200" rx="76" ry="16" fill="#fff" opacity=".35" />
        <g className="glass-level" style={{ transform: `translateY(${level}px)` }}>
          <path d="M24 0H176V240H24z" fill="url(#glass-liquid)" />
          <ellipse cx="100" rx="76" ry="16" fill="url(#glass-surface)" />
        </g>
      </g>
      <path d="M42 66V178" stroke="#fff" strokeOpacity=".7" strokeWidth="9" />
      <path d="M57 72V118" stroke="#fff" strokeOpacity=".45" strokeWidth="4" />
      <path d="M24 34V200a76 16 0 0 0 152 0V34" stroke="#14052e" strokeWidth="5" />
      <ellipse cx="100" cy="34" rx="79" ry="18" stroke="#14052e" strokeWidth="7" />
      <path d="M27 29C40 20 68 17 96 17" stroke="#fff" strokeOpacity=".75" strokeWidth="2.5" />
    </svg>
  );
}

export function PoolDemo() {
  const [paid, setPaid] = useState([]);
  const [end, setEnd] = useState(null); // "paid" | "refunded"
  const total = paid.reduce((sum, i) => sum + FRIENDS[i][1], 0);
  const full = total === TARGET;
  const toggle = (i) => setPaid((p) => (p.includes(i) ? p : [...p, i]));
  const reset = () => { setPaid([]); setEnd(null); };

  const message = end === "paid" ? "Rio got 250 XLM. The contract paid it out by itself."
    : end === "refunded" ? "Time ran out, so everyone took back exactly what they put in."
    : full ? "Target met. Anyone can press pay out now, even if the organizer is asleep."
    : total === 0 ? "Rio’s birthday gift needs 250 XLM. Tap a friend to chip in."
    : `${TARGET - total} XLM to go. Tap another friend, or let the deadline pass.`;

  return (
    <div className="demo pool-demo" role="group" aria-label="Try a pool">
      <div className="demo-stage">
        <Glass value={end ? 0 : (total / TARGET) * 100} />
        <div className="friends">
          {FRIENDS.map(([name, amount], i) => {
            const inJar = paid.includes(i) && end !== "refunded";
            return (
              <button key={name} disabled={paid.includes(i) || !!end} className={inJar ? "in" : ""} onClick={() => toggle(i)}>
                <Avatar address={`friend-${name}`} size={40} />
                <span>{name}<small>{amount} XLM</small></span>
                {inJar && <CheckIcon size={22} />}
                {paid.includes(i) && <i className={`hop${end === "refunded" ? " back" : ""}`} key={end} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>
      <p className="demo-say" role="status">{message}</p>
      <div className="actions">
        {end ? <button className="btn black" onClick={reset}><BackIcon />Start again</button>
          : full ? <button className="btn black" onClick={() => setEnd("paid")}>Pay out</button>
          : <button className="btn outline" disabled={total === 0} onClick={() => setEnd("refunded")}>Let the deadline pass</button>}
      </div>
    </div>
  );
}

const DAYS = 30;
const PAY = 3000;
const PIPE = "M0 32C45 32 45 6 80 6S130 58 160 58 185 32 220 32";
const xlm = (n) => `${Math.round(n).toLocaleString("en-US")} XLM`;

// Moves `setDay` through the month while `playing`, then starts over if `loop`.
function usePlay(playing, loop, setDay) {
  const last = useRef(0);
  useEffect(() => {
    if (!playing) return undefined;
    let frame;
    last.current = performance.now();
    const step = (t) => {
      const dt = Math.min(100, t - last.current);
      last.current = t;
      setDay((d) => (d >= DAYS ? (loop ? 0 : DAYS) : Math.min(DAYS, d + dt / 420)));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, loop, setDay]);
}

const RAISED = FRIENDS.reduce((sum, [, amount]) => sum + amount, 0);

// A pool that pays by the second: every backer can walk away on their own.
export function BackedDemo() {
  const [ref, visible] = useOnScreen();
  const [day, setDay] = useState(() => (reducedMotion() ? 12 : 0));
  const [gone, setGone] = useState({}); // backer -> the day they left
  const touched = Object.keys(gone).length > 0;
  usePlay(visible && !reducedMotion(), !touched, setDay);

  const paid = (i) => (FRIENDS[i][1] * Math.min(day, gone[i] ?? DAYS)) / DAYS;
  const earned = FRIENDS.reduce((sum, _, i) => sum + paid(i), 0);
  const rate = FRIENDS.reduce((sum, [, amount], i) => sum + (i in gone ? 0 : amount / DAYS), 0);
  const done = day >= DAYS;
  const latest = Object.entries(gone).sort((a, b) => b[1] - a[1])[0];
  const [name, amount] = latest ? FRIENDS[latest[0]] : [];
  const message = !touched ? `Four backers put in ${RAISED} XLM to fund Rio’s app for a month. Tap Leave on anyone.`
    : rate === 0 ? "Everyone left, so the money stopped. Rio keeps what was earned up to then."
    : done ? "The month is over. Rio was paid by everyone who stayed."
    : `${name} left on day ${Math.floor(latest[1])} and got ${xlm(amount - paid(latest[0]))} back. No vote, and nobody else was affected.`;

  return (
    <div className="demo backed-demo" ref={ref} role="group" aria-label="Try a pool that pays by the second">
      <div className="demo-stage">
        <ul>
          {FRIENDS.map(([who, put], i) => {
            const left = i in gone;
            return (
              <li key={who} className={left ? "left" : ""}>
                <Avatar address={`friend-${who}`} size={40} />
                <span>{who}<small>{left ? `took back ${xlm(put - paid(i))}` : `put in ${put} XLM`}</small></span>
                <div className="track" aria-hidden="true"><div className="flow" style={{ width: `${(paid(i) / put) * 100}%` }} /></div>
                <button className="btn line" disabled={left || done} aria-label={left ? `${who} has left` : `${who} leaves the pool`}
                        onClick={() => setGone((g) => ({ ...g, [i]: day }))}>{left ? "Left" : "Leave"}</button>
              </li>
            );
          })}
        </ul>
        <div className="payee">
          <Avatar address="friend-Rio" size={64} />
          <p>Rio has earned<b>{earned.toFixed(2)} XLM</b><small>Day {Math.floor(day)} of {DAYS}, at {rate.toFixed(2)} XLM a day</small></p>
        </div>
      </div>
      <p className="demo-say" role={touched ? "status" : undefined}>{message}</p>
      {touched && <div className="actions"><button className="btn lime" onClick={() => { setGone({}); setDay(reducedMotion() ? 12 : 0); }}><BackIcon />Start again</button></div>}
    </div>
  );
}

export function StreamDemo() {
  const [ref, visible] = useOnScreen();
  const [day, setDay] = useState(() => (reducedMotion() ? 12 : 0));
  const [auto, setAuto] = useState(() => !reducedMotion());
  const [stopped, setStopped] = useState(false);
  // Plays by itself until someone takes over.
  usePlay(auto && visible, true, setDay);

  const earned = (PAY * day) / DAYS;
  const share = (day / DAYS) * 100;
  const done = day >= DAYS;
  return (
    <div className={`demo stream-demo${stopped ? " stopped" : ""}`} ref={ref} role="group" aria-label="Try a stream">
      <div className="demo-stage">
        <div className="end"><Avatar address="friend-You" size={64} /><span>You<b>{xlm(PAY - earned)}</b><small>{stopped ? "came back" : "still locked"}</small></span></div>
        <svg className="pipe" viewBox="0 0 220 64" preserveAspectRatio="none" aria-hidden="true">
          {["shade", "wall", "core", "flow", "glint", "shine"].map((part) => <path key={part} className={`pipe-${part}`} d={PIPE} />)}
        </svg>
        <div className="end"><Avatar address="friend-Maya" size={64} /><span>Maya<b>{xlm(earned)}</b><small>{stopped ? "kept" : "earned"}</small></span></div>
      </div>
      <label className="scrub">
        <span>Day {Math.floor(day)} of {DAYS}</span>
        <input type="range" min="0" max={DAYS} step="0.1" value={day} disabled={stopped} style={{ "--v": `${share}%` }}
               aria-valuetext={`Day ${Math.floor(day)}, Maya has earned ${xlm(earned)}`}
               onPointerDown={() => setAuto(false)} onChange={(e) => { setAuto(false); setDay(Number(e.target.value)); }} />
      </label>
      <p className="demo-say" role={auto ? undefined : "status"}>
        {stopped ? `Canceled on day ${Math.floor(day)}. Maya keeps ${xlm(earned)}, and ${xlm(PAY - earned)} went straight back to you.`
          : done ? "Fully paid. There’s nothing left to cancel."
          : "Drag through the month. Maya can withdraw what she’s earned at any moment."}
      </p>
      <div className="actions">
        {stopped
          ? <button className="btn lime" onClick={() => { setStopped(false); setDay(0); setAuto(!reducedMotion()); }}><BackIcon />Start again</button>
          : <button className="btn lime" disabled={done} onClick={() => { setAuto(false); setStopped(true); }}><StopIcon />Cancel it now</button>}
      </div>
    </div>
  );
}
