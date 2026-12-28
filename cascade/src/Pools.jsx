import React, { useState } from "react";
import { fromStroops, toStroops } from "../../shared/amounts.js";
import { duration, short, xlm } from "./format.js";
import { poolProgress, poolStatus } from "./math.js";
import { CopyIcon, PoolIcon } from "./icons.jsx";
import { Jar, useNow } from "./ui.jsx";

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
          <span className="live">{xlm(p.total).replace(" XLM", "")} <small>XLM</small></span>
          <span>of {xlm(p.target)}</span>
        </div>
      </div>
      <p className="facts">
        <span>{STATUS[status](p, now)}</span>
        {status === "open" && <span>{xlm(left)} to go</span>}
        {mine > 0n && <span>You put in {xlm(mine)}</span>}
      </p>
      <footer>
        {status === "open" && (
          <form className="chip-in" onSubmit={(e) => { e.preventDefault(); onContribute(p, amount); }}>
            <input aria-label="Amount in XLM" type="number" min="0.0000001" step="any" required
                   max={fromStroops(left)}
                   value={amount} onChange={(e) => setAmount(e.target.value)} />
            <button type="submit" className="btn lime" disabled={busy}>Chip in</button>
          </form>
        )}
        {status === "funded" && <button className="btn lime" disabled={busy} onClick={() => onSettle(p)}>Pay out</button>}
        {status === "missed" && mine > 0n && (
          <button className="btn lime" disabled={busy} onClick={() => onRefund(p)}>Take back {xlm(mine)}</button>
        )}
        <button className="btn line" onClick={() => onShare("pool", p.id)}><CopyIcon />Copy link</button>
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
