import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { StrKey } from "@stellar/stellar-sdk";
import { fromStroops, toStroops } from "../../shared/amounts.js";
import { KINDS, TOKEN_ID, unitOf, USDC } from "./config.js";
import { createPool, createStream, getBalance } from "./contract.js";
import { money, short } from "./format.js";
import { PoolIcon, StreamIcon } from "./icons.jsx";
import { Avatar } from "./ui.jsx";

const DAY = 86400;
// Leaves room for network fees, which the balance has to cover too.
const FEE_ROOM = 5_000_000n;

const Person = ({ address, you }) => <span className="person"><Avatar address={address} size={26} />{you ? "You" : short(address)}</span>;

const isAddress = (raw) => StrKey.isValidEd25519PublicKey(raw.trim());
const when = (secs) => new Date(secs * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const nowInt = () => Math.floor(Date.now() / 1000);

// Up to 7 decimals, no exponents: anything else can't be a whole number of stroops.
function parseAmount(raw) {
  return /^\d*\.?\d{0,7}$/.test(raw) && Number(raw) > 0 ? toStroops(raw) : null;
}

function checkRecipient(raw) {
  if (!isAddress(raw)) {
    throw new Error("That recipient isn't a Stellar address. It should start with G and have 56 characters.");
  }
  return raw.trim();
}

function checkAmount(raw) {
  const amount = parseAmount(raw);
  if (amount === null) throw new Error("Enter an amount above zero, with at most 7 decimal places.");
  return amount;
}

const Field = ({ label, hint, bad, action, ...input }) => (
  <div className="field">
    <label>{label}<input {...input} aria-invalid={bad || undefined} /></label>
    {(hint || action) && <div className="under"><small className={bad ? "bad-text" : ""}>{hint}</small>{action}</div>}
  </div>
);

function Currency({ token, onPick }) {
  if (!USDC) return null;
  return (
    <div className="kinds" role="group" aria-label="Currency">
      {[TOKEN_ID, USDC.contract].map((t) => (
        <button type="button" key={t} aria-pressed={t === token} onClick={() => onPick(t)}>{unitOf(t)}</button>
      ))}
    </div>
  );
}

function Recipient({ label, value, onChange, me, allowMe, token }) {
  const [found, setFound] = useState(undefined); // their balance; null: no account yet
  const address = value.trim();
  const valid = isAddress(address);
  useEffect(() => {
    setFound(undefined);
    if (!valid) return undefined;
    let current = true;
    getBalance(address)
      .then((b) => current && setFound(b))
      .catch((e) => console.warn("Couldn't check the recipient:", e.message));
    return () => { current = false; };
  }, [address, valid]);
  const self = valid && address === me && !allowMe;
  const hint = address && !valid ? "Not a full Stellar address yet. It starts with G and has 56 characters."
    : self ? "That's your own wallet. Enter someone else's address."
    : found === null ? "This wallet isn't active on testnet yet. It needs some test XLM before it can be paid."
    : found?.usdc === null && token === USDC?.contract ? `${address === me ? "Your" : "This"} wallet hasn't added USDC yet. It has to do that, from the wallet menu here, before it can be paid.`
    : "";
  return (
    <Field label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder="G…" required
           autoComplete="off" spellCheck="false" hint={hint} bad={!!address && (!valid || self)}
           action={allowMe && address !== me && <button type="button" className="text" onClick={() => onChange(me)}>Use my wallet</button>} />
  );
}

// How the money unlocks: flat until the locked period ends, then a straight line.
function UnlockChart({ cliff, days }) {
  const x = 10 + 300 * Math.min(1, Math.max(0, cliff / days || 0));
  const y = 120 - 100 * Math.min(1, Math.max(0, cliff / days || 0));
  const line = `M10 120H${x}V${y}L310 20`;
  return (
    <svg className="chart" viewBox="8 14 304 108" preserveAspectRatio="none" role="img" aria-label={cliff > 0 ? `Nothing unlocks for ${cliff} days, then it grows steadily until day ${days}` : `Unlocks steadily over ${days} days`}>
      <path className="morph" d={`${line}V120z`} style={{ d: `path("${line}V120z")` }} fill="#7a1cf7" opacity=".45" />
      <path d="M10 120H310" stroke="#555" strokeWidth="2" />
      <path className="morph" d={line} style={{ d: `path("${line}")` }} fill="none" stroke="#b48bff" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

const Preview = ({ title, children, rows }) => (
  <aside className="preview" aria-label="Preview">
    <h2>{title}</h2>
    {children}
    <dl>{rows.filter(Boolean).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  </aside>
);

const TAB_ORDER = [1, 2, 3, 4, 0];

function KindTabs({ kind, onPick }) {
  const row = useRef(null);
  const last = useRef(TAB_ORDER.indexOf(kind));
  // The underline is placed from the chosen word's real position and width.
  useLayoutEffect(() => {
    const el = row.current;
    const index = TAB_ORDER.indexOf(kind);
    if (index !== last.current) el.dataset.dir = index > last.current ? "right" : "left";
    last.current = index;
    const place = () => {
      const tab = el.children[index];
      el.style.setProperty("--l", `${tab.offsetLeft}px`);
      el.style.setProperty("--r", `${el.clientWidth - tab.offsetLeft - tab.offsetWidth}px`);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    observer.observe(el.children[index]);
    return () => observer.disconnect();
  }, [kind]);
  return (
    <div className="types"><div ref={row} role="group" aria-label="Type of stream">
      {TAB_ORDER.map((k) => (
        <button type="button" key={k} aria-pressed={k === kind} onClick={() => onPick(k)}>{KINDS[k].label}</button>
      ))}
    </div></div>
  );
}

function StreamForm({ me, balance, kind: initialKind, busy, submit }) {
  const [kind, setKind] = useState(initialKind);
  const [token, setToken] = useState(TOKEN_ID);
  const unit = unitOf(token);
  const [form, setForm] = useState({
    title: "", recipient: "", amount: "100",
    days: String(KINDS[initialKind].days), cliffDays: String(KINDS[initialKind].cliffDays),
  });
  const put = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const set = (key) => (e) => put(key, e.target.value);
  const pick = (k) => {
    setKind(k);
    setForm((f) => ({ ...f, days: String(KINDS[k].days), cliffDays: String(KINDS[k].cliffDays) }));
  };
  const amount = parseAmount(form.amount);
  const days = Number(form.days);
  const cliff = Number(form.cliffDays);
  const perDay = Number(form.amount) / days;
  const available = !balance ? null
    : token === USDC?.contract ? balance.usdc ?? 0n
    : balance.spendable > FEE_ROOM ? balance.spendable - FEE_ROOM : 0n;
  const tooMuch = available !== null && amount !== null && amount > available;
  const cliffTooLong = cliff > days;
  const start = nowInt();

  const onSubmit = submit("stream", () => {
    const recipient = checkRecipient(form.recipient);
    const deposit = checkAmount(form.amount);
    if (recipient === me) throw new Error("You can't stream to your own wallet. Enter someone else's address.");
    if (cliffTooLong) throw new Error("The locked period can't be longer than the stream.");
    if (available !== null && deposit > available) throw new Error(`You can stream up to ${money(available, unit)} from this wallet.`);
    const startUnix = nowInt();
    return createStream({
      sender: me, recipient, token, amount: form.amount, kind,
      title: form.title.trim() || KINDS[kind].label, startUnix,
      cliffUnix: startUnix + Math.floor(cliff * DAY),
      endUnix: startUnix + Math.floor(days * DAY),
    });
  });

  return (
    <>
      <form onSubmit={onSubmit}>
        <KindTabs kind={kind} onPick={pick} />
        <Field label="Name" value={form.title} onChange={set("title")} placeholder={KINDS[kind].label} maxLength={64} />
        <Recipient label="Recipient’s Stellar address" value={form.recipient} onChange={(v) => put("recipient", v)} me={me} token={token} />
        <Currency token={token} onPick={setToken} />
        <Field label={`Total (${unit})`} type="number" min="0.0000001" step="any" value={form.amount} onChange={set("amount")} required bad={tooMuch}
               hint={available === null ? "" : `${tooMuch ? "More than you have. " : ""}${money(available, unit)} available`}
               action={available > 0n && <button type="button" className="text" onClick={() => put("amount", fromStroops(available))}>Use all</button>} />
        <div className="row roll" key={kind}>
          <Field label="Runs for (days)" type="number" min="0.01" step="any" value={form.days} onChange={set("days")} required />
          <Field label="Locked for first (days)" type="number" min="0" step="any" value={form.cliffDays} onChange={set("cliffDays")} required
                 bad={cliffTooLong} hint={cliffTooLong ? "Longer than the stream" : ""} />
        </div>
        <button type="submit" className="btn lime big" disabled={busy}>{busy ? "Starting…" : "Start stream"}</button>
      </form>
      <Preview title={form.title.trim() || KINDS[kind].label} rows={[
        ["You lock now", amount === null ? "–" : money(amount, unit)],
        ["To", isAddress(form.recipient) ? <Person address={form.recipient.trim()} /> : "–"],
        ["They earn", Number.isFinite(perDay) && perDay > 0 ? `${perDay.toLocaleString("en-US", { maximumFractionDigits: 4 })} ${unit} a day` : "–"],
        cliff > 0 && !cliffTooLong && ["First withdrawal", when(start + cliff * DAY)],
        ["Finishes", days > 0 && days < 1e6 ? when(start + days * DAY) : "–"],
      ]}>
        {days > 0 && !cliffTooLong && <UnlockChart cliff={cliff} days={days} />}
        <p>You can cancel any time. They keep what they’ve earned, and the rest comes back to you.</p>
      </Preview>
    </>
  );
}

function PoolForm({ me, busy, submit, payout }) {
  const [flows, setFlows] = useState(payout === "stream");
  const [token, setToken] = useState(TOKEN_ID);
  const unit = unitOf(token);
  const [form, setForm] = useState({ title: "", recipient: "", target: "10", hours: "48", days: "30" });
  const put = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const set = (key) => (e) => put(key, e.target.value);
  const target = parseAmount(form.target);
  const hours = Number(form.hours);
  const days = Number(form.days);
  const perDay = Number(form.target) / days;
  const onSubmit = submit("pool", async () => {
    checkAmount(form.target);
    const recipient = checkRecipient(form.recipient);
    // A full pool can only be emptied by paying it out, so the money would be stuck.
    if (token === USDC?.contract && (await getBalance(recipient))?.usdc == null) {
      throw new Error("The person getting paid hasn't added USDC to their wallet yet. Ask them to add it from the wallet menu here, then start the pool.");
    }
    return createPool({
      organizer: me, recipient, token,
      title: form.title.trim(), target: form.target, deadlineUnix: Math.floor(nowInt() + hours * 3600),
      streamSecs: flows ? Math.max(1, Math.floor(days * DAY)) : 0,
    });
  });
  return (
    <>
      <form onSubmit={onSubmit}>
        <Field label="What’s it for?" value={form.title} onChange={set("title")} placeholder="Sam’s birthday gift" required pattern=".*\S.*" title="Give the pool a name" maxLength={64} />
        <Recipient label="Who gets paid? (Stellar address)" value={form.recipient} onChange={(v) => put("recipient", v)} me={me} allowMe token={token} />
        <Currency token={token} onPick={setToken} />
        <div className="row">
          <Field label={`Target (${unit})`} type="number" min="0.0000001" step="any" value={form.target} onChange={set("target")} required />
          <Field label="Open for (hours)" type="number" min="1" step="any" value={form.hours} onChange={set("hours")} required />
        </div>
        <div className="kinds" role="group" aria-label="How it pays out">
          <button type="button" aria-pressed={!flows} onClick={() => setFlows(false)}><PoolIcon />Pay all at once</button>
          <button type="button" aria-pressed={flows} onClick={() => setFlows(true)}><StreamIcon />Pay by the second</button>
        </div>
        {flows && <Field label="Pays out over (days)" type="number" min="0.01" max="3650" step="any" value={form.days} onChange={set("days")} required
                         hint="Starts by itself when the target is met." />}
        <button type="submit" className="btn lime big" disabled={busy}>{busy ? "Starting…" : "Start pool"}</button>
      </form>
      <Preview title={form.title.trim() || "Your pool"} rows={[
        ["Target", target === null ? "–" : money(target, unit)],
        ["Pays", isAddress(form.recipient) ? <Person address={form.recipient.trim()} you={form.recipient.trim() === me} /> : "–"],
        ["Closes", hours > 0 && hours < 1e7 ? when(nowInt() + hours * 3600) : "–"],
        flows && ["They earn", Number.isFinite(perDay) && perDay > 0 ? `${perDay.toLocaleString("en-US", { maximumFractionDigits: 4 })} ${unit} a day` : "–"],
        ["You pay now", "Only a small network fee"],
      ]}>
        <p>After you start it, you’ll get a link to share. If the target isn’t met in time, everyone can take their money back.{flows && " Once it’s paying out, any backer can still leave and take back what hasn’t been paid yet."}</p>
      </Preview>
    </>
  );
}

export default function NewPayment({ me, balance, demo, mode, kind = 1, payout, busy, setMode, onCreate, setError }) {
  const submit = (type, create) => (e) => {
    e.preventDefault();
    if (demo) { setError("This is sample data. Leave the demo and connect a wallet to start a payment."); return; }
    onCreate(type, create);
  };
  return (
    <div className="new">
      <div className="switch" role="group" aria-label="Type of payment">
        <button aria-pressed={mode === "stream"} onClick={() => setMode("stream")}><StreamIcon size={36} /><span><b>Stream</b> pay one person over time</span></button>
        <button aria-pressed={mode === "pool"} onClick={() => setMode("pool")}><PoolIcon size={36} /><span><b>Pool</b> collect from a group</span></button>
      </div>
      {mode === "pool"
        ? <PoolForm key={payout} me={me} busy={busy} submit={submit} payout={payout} />
        : <StreamForm key={kind} me={me} balance={balance} kind={kind} busy={busy} submit={submit} />}
    </div>
  );
}
