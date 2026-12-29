import React, { useState } from "react";
import { fromStroops, toStroops } from "../../shared/amounts.js";
import { unitOf } from "./config.js";
import { duration, money, short } from "./format.js";
import {
  poolClaimable, poolClaimableLive, poolEarnedLive, poolProgress, poolRatePerDay, poolReturn, poolStatus, poolUnspent,
} from "./math.js";
import { BackIcon, DownIcon, PoolIcon, StreamIcon } from "./icons.jsx";
import { CopyLink, Jar, LiveAmount, useNow } from "./ui.jsx";

const STATUS = {
  open: (p, t) => `Open, ${duration(p.deadline - t)} left`,
  funded: () => "Target met, ready to pay out",
  missed: () => "Target missed, refunds open",
  settled: () => "Paid out",
  streaming: (p, t) => `Paying out, ${duration(p.started_at + p.stream_secs - t)} left`,
  finished: () => "Fully paid out",
  stopped: () => "Every backer has left",
};

export function PoolCard({ p, me, busy, onContribute, onSettle, onRefund, onClaim, onLeave, onOpen, onShare, readOnly }) {
  const now = useNow();
  const status = poolStatus(p, now);
  const left = BigInt(p.target) - BigInt(p.total);
  const [amount, setAmount] = useState(() => (left > 0n && left < toStroops(5) ? fromStroops(left) : "5"));
  const mine = BigInt(p.mine ?? 0);
  const title = p.title || `Pool #${p.id}`;
  const unit = unitOf(p.token);
  const started = p.started_at > 0;
  const incoming = p.recipient === me;
  const back = poolReturn(p, now);
  return (
    <article className={`card pool ${status}`}>
      <header>
        <h3>{onOpen ? <button onClick={() => onOpen(p.id)}>{title}</button> : title}</h3>
        <span className="tag">{p.stream_secs > 0 ? <><StreamIcon />Pays by the second</> : <><PoolIcon />Pool</>}</span>
      </header>
      <p className="who">Pays {incoming ? "you" : short(p.recipient)}, opened by {p.organizer === me ? "you" : short(p.organizer)}</p>
      <div className="level">
        <Jar value={started ? poolUnspent(p, now) : poolProgress(p)} label={started ? `${title}, share not paid out yet` : `${title} progress`} />
        <div className="amount">
          {started ? (
            <>
              <LiveAmount unit={unit} compute={(t) => (incoming ? poolClaimableLive(p, t) : poolEarnedLive(p, t))} />
              <span>{incoming ? "ready to collect" : "earned so far"}, of {money(BigInt(p.active) + BigInt(p.kept), unit)}</span>
            </>
          ) : (
            <>
              <span className="live">{money(p.total, "").trim()} <small>{unit}</small></span>
              <span>of {money(p.target, unit)}</span>
            </>
          )}
        </div>
      </div>
      <p className="facts">
        <span>{STATUS[status](p, now)}</span>
        {status === "open" && <span>{money(left, unit)} to go</span>}
        {status === "open" && p.stream_secs > 0 && <span>Then pays out over {duration(p.stream_secs)}</span>}
        {status === "streaming" && <span>{poolRatePerDay(p).toLocaleString("en-US", { maximumFractionDigits: 2 })} {unit} a day</span>}
        {mine > 0n && <span>You put in {money(mine, unit)}</span>}
      </p>
      {!readOnly && <footer>
        {status === "open" && (
          <form className="chip-in" onSubmit={(e) => { e.preventDefault(); onContribute(p, amount); }}>
            <input aria-label={`Amount in ${unit}`} type="number" min="0.0000001" step="any" required
                   max={fromStroops(left)}
                   value={amount} onChange={(e) => setAmount(e.target.value)} />
            <button type="submit" className="btn lime" disabled={busy}>Chip in</button>
          </form>
        )}
        {status === "funded" && <button className="btn lime" disabled={busy} onClick={() => onSettle(p)}>Pay out</button>}
        {started && incoming && (
          <button className="btn lime" disabled={busy || poolClaimable(p, now) <= 0n} onClick={() => onClaim(p)}><DownIcon />Collect</button>
        )}
        {status === "streaming" && back > 0n && (
          <button className="btn line" disabled={busy} onClick={() => onLeave(p)}><BackIcon />Leave, get {Number(fromStroops(back)).toLocaleString("en-US", { maximumFractionDigits: 2 })} {unit} back</button>
        )}
        {status === "missed" && mine > 0n && (
          <button className="btn lime" disabled={busy} onClick={() => onRefund(p)}>Take back {money(mine, unit)}</button>
        )}
        <CopyLink onCopy={() => onShare("pool", p.id)} />
      </footer>}
    </article>
  );
}

export default function Pools({ pools, onNew, ...actions }) {
  if (pools.length === 0) {
    return (
      <div className="empty">
        <PoolIcon size={96} />
        <h2>No pools yet</h2>
        <p>Pools you open or chip in to show up here. Start one and share the link with your group.</p>
        <button className="btn lime" onClick={onNew}>Start a pool</button>
      </div>
    );
  }
  return <div className="grid">{pools.map((p) => <PoolCard key={p.id} p={p} {...actions} />)}</div>;
}
