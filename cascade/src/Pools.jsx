import React, { useState } from "react";
import { fromStroops, toStroops } from "../../shared/amounts.js";
import { unitOf } from "./config.js";
import { duration, money, short } from "./format.js";
import { poolProgress, poolStatus } from "./math.js";
import { PoolIcon } from "./icons.jsx";
import { CopyLink, Jar, useNow } from "./ui.jsx";

const STATUS = {
  open: (p, t) => `Open, ${duration(p.deadline - t)} left`,
  funded: () => "Target met, ready to pay out",
  missed: () => "Target missed, refunds open",
  settled: () => "Paid out",
};

export function PoolCard({ p, me, busy, onContribute, onSettle, onRefund, onOpen, onShare }) {
  const now = useNow();
  const status = poolStatus(p, now);
  const left = BigInt(p.target) - BigInt(p.total);
  const [amount, setAmount] = useState(() => (left > 0n && left < toStroops(5) ? fromStroops(left) : "5"));
  const mine = BigInt(p.mine ?? 0);
  const title = p.title || `Pool #${p.id}`;
  const unit = unitOf(p.token);
  return (
    <article className={`card pool ${status}`}>
      <header>
        <h3>{onOpen ? <button onClick={() => onOpen(p.id)}>{title}</button> : title}</h3>
        <span className="tag"><PoolIcon />Pool</span>
      </header>
      <p className="who">Pays {p.recipient === me ? "you" : short(p.recipient)}, opened by {p.organizer === me ? "you" : short(p.organizer)}</p>
      <div className="level">
        <Jar value={poolProgress(p)} label={`${title} progress`} />
        <div className="amount">
          <span className="live">{money(p.total, "").trim()} <small>{unit}</small></span>
          <span>of {money(p.target, unit)}</span>
        </div>
      </div>
      <p className="facts">
        <span>{STATUS[status](p, now)}</span>
        {status === "open" && <span>{money(left, unit)} to go</span>}
        {mine > 0n && <span>You put in {money(mine, unit)}</span>}
      </p>
      <footer>
        {status === "open" && (
          <form className="chip-in" onSubmit={(e) => { e.preventDefault(); onContribute(p, amount); }}>
            <input aria-label={`Amount in ${unit}`} type="number" min="0.0000001" step="any" required
                   max={fromStroops(left)}
                   value={amount} onChange={(e) => setAmount(e.target.value)} />
            <button type="submit" className="btn lime" disabled={busy}>Chip in</button>
          </form>
        )}
        {status === "funded" && <button className="btn lime" disabled={busy} onClick={() => onSettle(p)}>Pay out</button>}
        {status === "missed" && mine > 0n && (
          <button className="btn lime" disabled={busy} onClick={() => onRefund(p)}>Take back {money(mine, unit)}</button>
        )}
        <CopyLink onCopy={() => onShare("pool", p.id)} />
      </footer>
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
