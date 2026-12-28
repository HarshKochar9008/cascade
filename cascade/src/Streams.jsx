import React from "react";
import { stroopsToNum } from "../../shared/amounts.js";
import { KINDS, unitOf } from "./config.js";
import { duration, money, short } from "./format.js";
import { claimableXlm, ratePerDay, streamProgress, streamStatus, vestedXlm, withdrawableStroops } from "./math.js";
import { DownIcon, KIND_ICONS, StopIcon, StreamIcon } from "./icons.jsx";
import { CopyLink, Lane, LiveAmount, useNow } from "./ui.jsx";

const STATUS = {
  streaming: (s, t) => `Streaming, ${duration(s.end_time - t)} left`,
  cliff: (s, t) => `Unlocks in ${duration(s.cliff_time - t)}`,
  scheduled: (s, t) => `Starts in ${duration(s.start_time - t)}`,
  completed: () => "Fully streamed",
  canceled: () => "Canceled",
};

export function StreamCard({ s, me, busy, onWithdraw, onCancel, onOpen, onShare }) {
  const now = useNow();
  const status = streamStatus(s, now);
  const incoming = s.recipient === me;
  const outgoing = s.sender === me;
  const title = s.title || `Stream #${s.id}`;
  const unit = unitOf(s.token);
  const KindIcon = KIND_ICONS[s.kind] ?? StreamIcon;
  return (
    <article className={`card stream ${status}`}>
      <header>
        <h3>{onOpen ? <button onClick={() => onOpen(s.id)}>{title}</button> : title}</h3>
        <span className="tag"><KindIcon />{KINDS[s.kind]?.label ?? "Stream"}</span>
      </header>
      <p className="who">
        {incoming ? <>From {short(s.sender)} to you</>
          : outgoing ? <>From you to {short(s.recipient)}</>
          : <>From {short(s.sender)} to {short(s.recipient)}</>}
      </p>
      <div className="amount">
        <LiveAmount unit={unit} compute={(t) => (incoming ? claimableXlm(s, t) : vestedXlm(s, t))} />
        <span>{incoming ? "ready to withdraw" : "earned so far"}, of {money(s.deposit, unit)}</span>
      </div>
      <Lane from={s.sender} to={s.recipient} value={streamProgress(s, now)} flowing={status === "streaming"} label={`${title} progress`} />
      <p className="facts">
        <span>{STATUS[status](s, now)}</span>
        <span>{ratePerDay(s).toLocaleString("en-US", { maximumFractionDigits: 2 })} {unit} a day</span>
      </p>
      <footer>
        {incoming && (
          <button className="btn lime" disabled={busy || withdrawableStroops(s, now) <= 0n} onClick={() => onWithdraw(s)}><DownIcon />Withdraw</button>
        )}
        {outgoing && !s.canceled && status !== "completed" && (
          <button className="btn line" disabled={busy} onClick={() => onCancel(s)}><StopIcon />Cancel stream</button>
        )}
        <CopyLink onCopy={() => onShare("stream", s.id)} />
      </footer>
    </article>
  );
}

export default function Streams({ streams, me, onNew, ...actions }) {
  if (streams.length === 0) {
    return (
      <div className="empty">
        <StreamIcon size={96} />
        <h2>No streams yet</h2>
        <p>Streams you send or receive show up here. Start with a salary, a subscription or a grant.</p>
        <button className="btn lime" onClick={onNew}>Start a stream</button>
      </div>
    );
  }
  const incoming = streams.filter((s) => s.recipient === me);
  const outgoing = streams.filter((s) => s.recipient !== me);
  const list = (title, rows) => rows.length > 0 && (
    <section>
      <h2>{title}</h2>
      <div className="grid">{rows.map((s) => <StreamCard key={s.id} s={s} me={me} {...actions} />)}</div>
    </section>
  );
  const sum = (rows, f) => (t) => rows.reduce((total, s) => total + f(s, t), 0);
  // Different currencies can't be added together, so each gets its own total.
  const byUnit = Object.entries(Object.groupBy(incoming, (s) => unitOf(s.token)));
  return (
    <>
      {byUnit.map(([unit, rows]) => (
        <div className="total" key={unit}>
          <svg className="total-waves" viewBox="0 0 160 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 30c10 0 10-10 20-10s10 10 20 10 10-10 20-10 10 10 20 10 10-10 20-10 10 10 20 10 10-10 20-10 10 10 20 10V60H0z" /></svg>
          <span>Ready to withdraw</span>
          <LiveAmount unit={unit} compute={sum(rows, claimableXlm)} />
          <span>of {rows.reduce((a, s) => a + stroopsToNum(s.deposit), 0).toLocaleString("en-US")} {unit} coming your way</span>
        </div>
      ))}
      {list("Coming in", incoming)}
      {list("Going out", outgoing)}
    </>
  );
}
