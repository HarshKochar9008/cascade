import React, { useEffect, useState } from "react";
import { unitOf } from "./config.js";
import { loadActivity } from "./data.js";
import { demoActivity } from "./demo.js";
import { duration, money, short } from "./format.js";
import { BackIcon, CheckIcon, DownIcon, PlusIcon, PoolIcon, StopIcon, StreamIcon } from "./icons.jsx";
import { arrangeActivity } from "./math.js";
import { receiptUrl } from "./Status.jsx";
import { useGlide, useNow } from "./ui.jsx";

const VERBS = {
  "stream:created": "started streaming",
  "stream:withdrawn": "withdrew",
  "stream:canceled": "Stream canceled, returned",
  "pool:created": "opened a pool for",
  "pool:contributed": "chipped in",
  "pool:refunded": "took back",
  "pool:settled": "Pool paid out",
  "pool:started": "Target met, now paying out",
  "pool:claimed": "collected",
  "pool:left": "left and took back",
};
const ICONS = {
  "stream:created": StreamIcon, "stream:withdrawn": DownIcon, "stream:canceled": StopIcon,
  "pool:created": PoolIcon, "pool:contributed": PlusIcon, "pool:refunded": BackIcon, "pool:settled": CheckIcon,
  "pool:started": StreamIcon, "pool:claimed": DownIcon, "pool:left": BackIcon,
};
// The contract doesn't record who triggered these.
const NO_ACTOR = new Set(["stream:canceled", "pool:settled", "pool:started"]);

const SOURCES = [["all", "All"], ["pool", "Pools", PoolIcon], ["stream", "Streams", StreamIcon]];
const SORTS = [["newest", "Newest first"], ["oldest", "Oldest first"], ["largest", "Largest first"], ["smallest", "Smallest first"]];

export default function Activity({ demo, account, version, onOpen }) {
  const [mine, setMine] = useState(!!account);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [source, setSource] = useState("all");
  const [sort, setSort] = useState("newest");
  const shown = arrangeActivity(rows ?? [], source, sort);
  const list = useGlide(shown.map((e) => e.id).join());
  const now = useNow(10_000);
  useEffect(() => {
    if (demo) { setRows(demoActivity()); return undefined; }
    let current = true;
    loadActivity(mine ? account : null)
      .then((r) => { if (current) { setRows(r); setError(""); } })
      .catch((e) => current && setError(e.message));
    return () => { current = false; };
  }, [demo, mine, account, version]);

  if (error && !rows) return <p className="notice error" role="alert">Couldn’t load activity: {error}</p>;
  const show = (next) => () => { if (next !== mine) { setRows(null); setMine(next); } };
  const filter = (
    <div className="filters">
      {account && (
        <div className="kinds" role="group" aria-label="Whose activity">
          <button aria-pressed={mine} onClick={show(true)}>Yours</button>
          <button aria-pressed={!mine} onClick={show(false)}>Everyone’s</button>
        </div>
      )}
      {rows?.length !== 0 && (
        <>
          <div className="kinds" role="group" aria-label="Type of payment">
            {SOURCES.map(([key, label, Icon]) => (
              <button key={key} className={key} aria-pressed={source === key} onClick={() => setSource(key)}>{Icon && <Icon />}{label}</button>
            ))}
          </div>
          <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
            {SORTS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </>
      )}
    </div>
  );
  if (!rows) return <>{filter}<p className="loading">Loading activity…</p></>;
  if (rows.length === 0) return <>{filter}<div className="empty gap"><h2>Nothing yet</h2><p>{mine ? "Payments you’re part of will be listed here." : "New pools, streams and payments will be listed here."}</p></div></>;
  return (
    <>{filter}<p className="shown" role="status">{shown.length === rows.length ? `Latest ${rows.length}` : `Showing ${shown.length} of the latest ${rows.length}`}</p>
    {shown.length === 0 && <div className="empty gap"><h2>No {source}s in the latest activity</h2><button className="btn line" onClick={() => setSource("all")}>Show everything</button></div>}
    <ul className="activity" ref={list}>
      {shown.map((e) => {
        const key = `${e.source}:${e.type}`;
        const Icon = ICONS[key] ?? PoolIcon;
        return (
          <li key={e.id} data-id={e.id} className={e.source}>
            <span className="dot"><Icon /></span>
            <div>
              <button onClick={() => onOpen(e.source, e.refId)}>{e.title || `${e.source} #${e.refId}`}</button>
              <p>{e.actor && !NO_ACTOR.has(key) && `${short(e.actor)} `}{VERBS[key] ?? e.type} <b>{money(e.amount, unitOf(e.token))}</b></p>
            </div>
            <span className="when">
              {duration(now - e.at)} ago
              {e.tx && <a href={receiptUrl(e.tx)} target="_blank" rel="noreferrer">Receipt</a>}
            </span>
          </li>
        );
      })}
    </ul></>
  );
}
