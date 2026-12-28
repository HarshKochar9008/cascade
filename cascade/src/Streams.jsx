import React from "react";
import { stroopsToNum } from "../../shared/amounts.js";
import { KINDS } from "./config.js";
import { duration, short, xlm } from "./format.js";
import { claimableXlm, ratePerDay, streamProgress, streamStatus, vestedXlm, withdrawableStroops } from "./math.js";
import { CopyIcon, DownIcon, KIND_ICONS, StopIcon, StreamIcon } from "./icons.jsx";
import { Lane, LiveAmount, useNow } from "./ui.jsx";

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
        <LiveAmount compute={(t) => (incoming ? claimableXlm(s, t) : vestedXlm(s, t))} />
        <span>{incoming ? "ready to withdraw" : "earned so far"}, of {xlm(s.deposit)}</span>
      </div>
      <Lane from={s.sender} to={s.recipient} value={streamProgress(s, now)} flowing={status === "streaming"} label={`${title} progress`} />
      <p className="facts">
        <span>{STATUS[status](s, now)}</span>
        <span>{ratePerDay(s).toLocaleString("en-US", { maximumFractionDigits: 2 })} XLM a day</span>
      </p>
      <footer>
        {incoming && (
          <button className="btn lime" disabled={busy || withdrawableStroops(s, now) <= 0n} onClick={() => onWithdraw(s)}><DownIcon />Withdraw</button>
        )}
        {outgoing && !s.canceled && status !== "completed" && (
          <button className="btn line" disabled={busy} onClick={() => onCancel(s)}><StopIcon />Cancel stream</button>
        )}
        <button className="btn line" onClick={() => onShare("stream", s.id)}><CopyIcon />Copy link</button>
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
  return (
    <>
      {incoming.length > 0 && (
        <div className="total">
          <svg className="total-waves" viewBox="0 0 160 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 30c10 0 10-10 20-10s10 10 20 10 10-10 20-10 10 10 20 10 10-10 20-10 10 10 20 10 10-10 20-10 10 10 20 10V60H0z" /></svg>
          <span>Ready to withdraw</span>
          <LiveAmount compute={sum(incoming, claimableXlm)} />
          <span>of {incoming.reduce((a, s) => a + stroopsToNum(s.deposit), 0).toLocaleString("en-US")} XLM coming your way</span>
        </div>
      )}
      {list("Coming in", incoming)}
      {list("Going out", outgoing)}
    </>
  );
}
