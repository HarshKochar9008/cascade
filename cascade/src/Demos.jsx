// The two hands-on explainers on the landing page. Nothing here touches the chain.
import React, { useEffect, useRef, useState } from "react";
import { BackIcon, CheckIcon, StopIcon } from "./icons.jsx";
import { Avatar, Jar, reducedMotion, useOnScreen } from "./ui.jsx";

const FRIENDS = [["Ana", 60], ["Leo", 80], ["Mia", 40], ["You", 70]];
const TARGET = 250;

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
        <Jar value={end ? 0 : (total / TARGET) * 100} label="Demo pool" />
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
const xlm = (n) => `${Math.round(n).toLocaleString("en-US")} XLM`;

export function StreamDemo() {
  const [ref, visible] = useOnScreen();
  const [day, setDay] = useState(() => (reducedMotion() ? 12 : 0));
  const [auto, setAuto] = useState(() => !reducedMotion());
  const [stopped, setStopped] = useState(false);
  const last = useRef(0);

  // Plays by itself until someone takes over.
  useEffect(() => {
    if (!auto || !visible) return undefined;
    let frame;
    last.current = performance.now();
    const step = (t) => {
      const dt = Math.min(100, t - last.current);
      last.current = t;
      setDay((d) => (d >= DAYS ? 0 : Math.min(DAYS, d + dt / 420)));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [auto, visible]);

  const earned = (PAY * day) / DAYS;
  const share = (day / DAYS) * 100;
  const done = day >= DAYS;
  return (
    <div className={`demo stream-demo${stopped ? " stopped" : ""}`} ref={ref} role="group" aria-label="Try a stream">
      <div className="demo-stage">
        <div className="end"><Avatar address="friend-You" size={64} /><span>You<b>{xlm(PAY - earned)}</b><small>{stopped ? "came back" : "still locked"}</small></span></div>
        <svg className="pipe" viewBox="0 0 220 64" preserveAspectRatio="none" aria-hidden="true">
          <path className="pipe-wall" d="M0 32C45 32 45 6 80 6S130 58 160 58 185 32 220 32" />
          <path className="pipe-flow" d="M0 32C45 32 45 6 80 6S130 58 160 58 185 32 220 32" />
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
