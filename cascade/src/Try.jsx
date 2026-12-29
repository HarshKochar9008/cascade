import React, { useEffect, useRef, useState } from "react";
import { friendlyError } from "../../shared/errors.js";
import { TOKEN_ID } from "./config.js";
import { claim, contribute, createPool, fundTestnetAccount, leave, newPracticeAccount, onTransaction } from "./contract.js";
import { loadPool } from "./data.js";
import { short, xlm } from "./format.js";
import { BackIcon, CheckIcon, OutIcon } from "./icons.jsx";
import { nowSec, poolEarnedLive, poolStatus } from "./math.js";
import { PoolCard } from "./Pools.jsx";
import { createPractice, PUTS, STEPS } from "./practice.js";
import { receiptUrl } from "./Status.jsx";
import { toStroops } from "../../shared/amounts.js";
import { Avatar, burst, LiveAmount } from "./ui.jsx";

const newPractice = () => createPractice({
  newAccount: newPracticeAccount, fund: fundTestnetAccount, loadPool, contribute, leave, claim,
  createPool: (args) => createPool({ ...args, token: TOKEN_ID }),
});
const PEOPLE = [["you", "You", "backer"], ["leo", "Leo", "backer"], ["rio", "Rio", "gets paid"]];
const accountUrl = (address) => `https://stellar.expert/explorer/testnet/account/${address}`;

// What each finished step did, in numbers read back from the contract.
const RESULTS = [
  () => "Three accounts, each with free test XLM.",
  (pool) => `Pool #${pool.id} is on Stellar testnet.`,
  () => "Target met. Rio is being paid right now.",
  (pool) => `${xlm(toStroops(PUTS.you) - BigInt(pool.kept))} came back to you. Rio keeps the ${xlm(pool.kept)} earned from your share.`,
  (pool) => `Rio collected ${xlm(pool.claimed)}. Leo’s share keeps paying until the time is up or Leo leaves.`,
];

function Walkthrough({ go, onRestart }) {
  const [practice] = useState(newPractice);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pool, setPool] = useState(null);
  const [results, setResults] = useState([]);
  const [receipts, setReceipts] = useState([]); // { step, hash }
  const running = useRef(0);
  const acting = useRef(false);

  useEffect(() => onTransaction(({ stage, hash }) => {
    if (stage === "done" && acting.current) setReceipts((list) => [...list, { step: running.current, hash }]);
  }), []);

  const run = async () => {
    if (acting.current) return;
    acting.current = true;
    running.current = step;
    setBusy(true);
    setError("");
    try {
      const next = (await practice[STEPS[step].run]()) ?? null;
      if (next) setPool(next);
      setResults((list) => [...list, RESULTS[step](next)]);
      setStep(step + 1);
      if (step > 1) burst();
    } catch (e) {
      setError(friendlyError(e).message);
    } finally {
      acting.current = false;
      setBusy(false);
    }
  };

  const done = step === STEPS.length;
  // Someone who waits out the whole stream has nothing left to take back.
  const tooLate = step === 3 && pool && poolStatus(pool, nowSec()) === "finished";
  return (
    <div className="try">
      <ol>
        {STEPS.map(({ title, text, button }, i) => (
          <li key={title} className={i < step ? "past" : i === step ? "now" : ""} aria-current={i === step ? "step" : undefined}>
            <span className="num" aria-hidden="true">{i < step ? <CheckIcon size={18} /> : i + 1}</span>
            <div>
              <h2>{title}</h2>
              <p>{results[i] ?? text}</p>
              {receipts.some((r) => r.step === i) && (
                <p className="receipts">{receipts.filter((r) => r.step === i).map(({ hash }) => (
                  <a key={hash} href={receiptUrl(hash)} target="_blank" rel="noreferrer">Receipt {hash.slice(0, 6)}<OutIcon size={14} /></a>
                ))}</p>
              )}
              {i === step && i === 3 && <p className="earning">Rio has earned <LiveAmount unit="XLM" compute={(t) => poolEarnedLive(pool, t)} /></p>}
              {i === step && error && <p className="bad-text" role="alert">{error}</p>}
              {i === step && (
                <button className="btn lime" disabled={busy} onClick={run}>{busy ? "Working on Stellar…" : error ? "Try again" : button}</button>
              )}
            </div>
          </li>
        ))}
      </ol>
      <aside>
        <ul className="people">
          {PEOPLE.map(([key, name, role]) => (
            <li key={key}>
              <Avatar address={practice.people[key]} size={40} />
              <span>{name}<small>{role}</small></span>
              {step > 0 && <a href={accountUrl(practice.people[key])} target="_blank" rel="noreferrer">{short(practice.people[key])}</a>}
            </li>
          ))}
        </ul>
        {pool?.started_at > 0 && <PoolCard p={pool} me={practice.people.you} busy={busy} readOnly />}
        <p className="fine">These are real transactions on Stellar testnet with free test money. The accounts’ keys stay in this tab and are gone when you close it, so never send real money to them.</p>
        {(done || tooLate || error) && (
          <div className="actions" role={done ? "status" : undefined}>
            <button className="btn line" disabled={busy} onClick={onRestart}><BackIcon />Start again</button>
            {done && <button className="btn lime" onClick={() => go({ view: "new", mode: "pool", payout: "stream" })}>Open one with your wallet</button>}
          </div>
        )}
      </aside>
    </div>
  );
}

export default function Try({ go }) {
  const [round, setRound] = useState(0);
  return <Walkthrough key={round} go={go} onRestart={() => setRound(round + 1)} />;
}
