import React, {
  useEffect,
  useRef,
  useState,
  useReducer,
  useCallback,
} from "react";
import {
  connectWallet,
  getConnectedAddress,
  createStream,
  withdraw,
  cancel,
  loadMyStreams,
  getStream,
  fromStroops,
  toStroops,
  stroopsToNum,
  vestedXlmFloat,
  withdrawableStroops,
  vestedStroops,
  ratePerSec,
  accountExists,
  fundTestnetAccount,
  IS_TESTNET,
} from "./contract.js";
import { TOKEN_ID, CONTRACT_ID, KINDS } from "./config.js";

const short = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "");
const nowSec = () => Date.now() / 1000;

// ── "explore without a wallet" demo data ──
const DEMO_ADDR = "GDEMO7CASCADESTREAMSONSTELLARTESTNETEXPLOREXYZ12GLC3";
function demoStreams() {
  const n = Math.floor(Date.now() / 1000);
  const base = { token: TOKEN_ID, canceled: false, canceled_at: 0 };
  const list = [
    { title: "Engineering salary", kind: 1, sender: "GBOSSPAYROLLACMECOTREASURYQWERTY2ABCD3EFGH5IJKLMNOP", recipient: DEMO_ADDR, deposit: toStroops(12000), start_time: n - 10 * 86400, cliff_time: n - 10 * 86400, end_time: n + 20 * 86400, withdrawn: toStroops(1850), direction: "in" },
    { title: "Ecosystem grant", kind: 4, sender: "GGRANTSFOUNDATIONSTELLARDEVELOPERS5ZXCVBNMLKJHGFDSA", recipient: DEMO_ADDR, deposit: toStroops(5000), start_time: n - 3 * 86400, cliff_time: n - 3 * 86400, end_time: n + 87 * 86400, withdrawn: 0n, direction: "in" },
    { title: "Cloud subscription", kind: 2, sender: DEMO_ADDR, recipient: "GSAASPROVIDERBILLINGSUBSCRIPTIONS8POIUYTREWQLKJHGFD", deposit: toStroops(600), start_time: n - 5 * 86400, cliff_time: n - 5 * 86400, end_time: n + 25 * 86400, withdrawn: 0n, direction: "out" },
    { title: "Founder vesting", kind: 3, sender: DEMO_ADDR, recipient: "GCOFOUNDERVESTINGCLIFFEQUITY4MNBVCXZASDFGHJKLQWERTY", deposit: toStroops(48000), start_time: n - 120 * 86400, cliff_time: n - 30 * 86400, end_time: n + 245 * 86400, withdrawn: toStroops(2400), direction: "out" },
  ];
  return list.map((s, i) => ({ ...base, ...s, id: i, deposit: s.deposit.toString(), withdrawn: s.withdrawn.toString() }));
}

/* ───────────────────────── icons ───────────────────────── */
const I = ({ d, s = 18, f = "none" }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill={f} stroke="currentColor"
       strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
);
const FlowIcon = (p) => <I {...p} d={<><path d="M3 7c4 0 4 4 8 4s4-4 8-4" /><path d="M3 13c4 0 4 4 8 4s4-4 8-4" /></>} />;
const WalletIcon = (p) => <I {...p} d={<><path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-2" /><path d="M16 12h5v4h-5a2 2 0 0 1 0-4Z" /></>} />;
const PlusIcon = (p) => <I {...p} d={<><path d="M12 5v14" /><path d="M5 12h14" /></>} />;
const GridIcon = (p) => <I {...p} d={<><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>} />;
const DownIcon = (p) => <I {...p} d={<><path d="M12 5v14" /><path d="m19 12-7 7-7-7" /></>} />;
const XIcon = (p) => <I {...p} d={<><path d="M18 6 6 18" /><path d="m6 6 12 12" /></>} />;
const CheckIcon = (p) => <I {...p} d={<><path d="M20 6 9 17l-5-5" /></>} />;
const CopyIcon = (p) => <I {...p} d={<><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>} />;
const BackIcon = (p) => <I {...p} d={<><path d="m15 18-6-6 6-6" /></>} />;
const kindIcon = {
  wallet: WalletIcon,
  repeat: (p) => <I {...p} d={<><path d="m17 2 4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14" /><path d="m7 22-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /></>} />,
  lock: (p) => <I {...p} d={<><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></>} />,
  gift: (p) => <I {...p} d={<><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13" /><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" /><path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8" /><path d="M16.5 8a2.5 2.5 0 0 0 0-5C13 3 12 8 12 8" /></>} />,
  sparkle: (p) => <I {...p} d={<><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2 2M16 16l2 2M18 6l-2 2M8 16l-2 2" /></>} />,
};

/* ─────────── live-ticking amount (rAF driven) ─────────── */
function fmtFlow(n, dp) {
  if (!isFinite(n)) n = 0;
  const s = Math.max(0, n).toFixed(dp);
  const [i, f] = s.split(".");
  return { int: Number(i).toLocaleString("en-US"), frac: f };
}
function LiveAmount({ compute, dp = 7, live = true, unit = "XLM" }) {
  const [, tick] = useReducer((x) => x + 1, 0);
  useEffect(() => {
    if (!live) return;
    let raf;
    const loop = () => {
      tick();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [live]);
  const { int, frac } = fmtFlow(compute(nowSec()), dp);
  return (
    <>
      {int}
      <span className="frac">.{frac}</span>
      <span className="unit">{unit}</span>
    </>
  );
}

/* ───────────────────────── landing ───────────────────────── */
function Hero({ onEnter }) {
  const start = useRef(nowSec());
  // synthetic demo: a 12,000 XLM salary over 30 days, streaming since mount
  const rate = 12000 / (30 * 86400);
  return (
    <section className="hero">
      <div className="aurora" />
      <div className="aurora b" />
      <div className="grain" />
      <header className="hero-nav">
        <div className="brand">
          <span className="logo-mark"><FlowIcon s={20} /></span>
          <span className="brand-word">Cas<b>cade</b></span>
        </div>
        <a className="pill pill-ghost" style={{ padding: "10px 20px", fontSize: 14 }} href="#how">How it works</a>
      </header>

      <div className="hero-content">
        <span className="eyebrow"><span className="dot" />Live on Stellar testnet</span>
        <h1 className="hero-title">Money that moves <em>by the second.</em></h1>
        <p className="hero-sub">
          Cascade streams value continuously on Stellar — <b>payroll, subscriptions,
          vesting and grants</b> that flow in real time. Fund once; the recipient
          withdraws what's vested, any second. Cancel and the split is exact.
        </p>
        <div className="hero-cta">
          <button className="pill pill-solid" onClick={() => onEnter("dashboard")}>
            <FlowIcon s={18} />Open the app
          </button>
          <button className="pill pill-ghost" onClick={() => onEnter("dashboard", true)}>
            Explore a live demo
          </button>
        </div>

        <div className="hero-demo">
          <div className="hero-demo-head">
            <span>Alex's salary · streaming</span>
            <span className="live"><span className="dot" />LIVE</span>
          </div>
          <div className="hero-demo-amount">
            <LiveAmount compute={(t) => (t - start.current) * rate} dp={7} />
          </div>
          <div className="hero-demo-bar"><div className="fill" style={{ width: "64%" }} /></div>
          <div className="hero-demo-foot">
            <span>Payroll · 30-day stream</span>
            <span className="mono">{(rate * 86400).toFixed(1)} XLM / day</span>
          </div>
        </div>
      </div>

      <HowItWorks />
      <footer className="landing-foot">
        Cascade · Soroban smart contract on Stellar testnet · open source ·{" "}
        <a href="https://github.com/HarshKochar9008/buzzsplit" target="_blank" rel="noreferrer">GitHub</a>
      </footer>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    { n: "01", t: "Open a stream", d: "Pick a recipient, an amount and a duration (with an optional cliff). The full deposit is locked in the contract up front." },
    { n: "02", t: "Value flows live", d: "Every second, a slice vests to the recipient. They withdraw whatever has vested, whenever they want — no invoices, no waiting for payday." },
    { n: "03", t: "Cancel anytime, fairly", d: "The sender can stop a stream at any moment. The recipient keeps exactly what vested; the sender reclaims the rest. Neither can take more." },
  ];
  const uses = [
    ["Payroll", "var(--flow-1)"],
    ["Subscriptions", "var(--flow-2)"],
    ["Token vesting", "var(--flow-3)"],
    ["Grants & milestones", "var(--success)"],
    ["Contractor pay", "var(--warn)"],
  ];
  return (
    <>
      <section className="section" id="how">
        <h2 className="section-title">Three primitives, one contract</h2>
        <p className="section-sub">A single audited-style streaming primitive expresses most of how money actually moves between people and companies.</p>
        <div className="grid-3">
          {steps.map((s) => (
            <div className="feature" key={s.n}>
              <span className="fn">{s.n}</span>
              <h3>{s.t}</h3>
              <p>{s.d}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="section" style={{ paddingTop: 0 }}>
        <h2 className="section-title">Built for real payments</h2>
        <p className="section-sub">The same stream covers the cases businesses pay for today.</p>
        <div className="usecases">
          {uses.map(([label, c]) => (
            <span className="uc" key={label}><span className="ucd" style={{ background: c }} />{label}</span>
          ))}
        </div>
      </section>
    </>
  );
}

/* ───────────────────────── stream card ───────────────────────── */
function streamStatus(s, t) {
  if (s.canceled) return { k: "canceled", label: "Canceled" };
  if (t >= s.end_time) return { k: "done", label: "Completed" };
  if (t < s.start_time) return { k: "pending", label: "Scheduled" };
  return { k: "streaming", label: "Streaming" };
}
function timeProgress(s, t) {
  const eff = s.canceled ? s.canceled_at : t;
  if (eff <= s.start_time) return 0;
  if (eff >= s.end_time) return 100;
  return ((eff - s.start_time) / (s.end_time - s.start_time)) * 100;
}
function fmtDuration(secs) {
  const d = Math.floor(secs / 86400);
  if (d >= 1) return `${d}d`;
  const h = Math.floor(secs / 3600);
  if (h >= 1) return `${h}h`;
  const m = Math.floor(secs / 60);
  return m >= 1 ? `${m}m` : `${Math.max(0, Math.floor(secs))}s`;
}

function StreamCard({ s, me, onWithdraw, onCancel, onOpen, busy }) {
  const t = nowSec();
  const st = streamStatus(s, t);
  const live = st.k === "streaming";
  const KindIcon = kindIcon[KINDS[s.kind]?.icon] || kindIcon.sparkle;
  const other = s.direction === "in" ? s.sender : s.recipient;

  // incoming: show claimable-now; outgoing: show streamed-out
  const compute = (tt) => {
    if (s.direction === "in") {
      const vested = vestedXlmFloat(s, tt);
      return Math.max(0, vested - stroopsToNum(s.withdrawn));
    }
    return vestedXlmFloat(s, tt);
  };
  const totalXlm = stroopsToNum(s.deposit);
  const rateDay = ratePerSec(s) * 86400;

  return (
    <div className={`scard ${s.direction} ${st.k === "done" || st.k === "canceled" ? "done" : ""}`}>
      <div className="scard-head">
        <div>
          <h3 className="scard-title">
            {s.title || "Untitled stream"}
            <span className="kind-badge"><KindIcon s={13} />{KINDS[s.kind]?.label}</span>
          </h3>
          <div className="scard-sub">
            {s.direction === "in" ? "from" : "to"} <span className="mono">{short(other)}</span>
          </div>
        </div>
        <span className={`dir-badge ${s.direction}`}>{s.direction === "in" ? "Incoming" : "Outgoing"}</span>
      </div>

      <div className={`scard-amount ${live ? "flowing" : ""}`}>
        <LiveAmount compute={compute} dp={7} live={live} />
      </div>
      <div className="scard-sub">
        {s.direction === "in" ? "claimable now" : "streamed"} · of {totalXlm.toLocaleString()} XLM total
      </div>

      <div className={`sbar ${live ? "" : "done"}`}>
        <div className="fill" style={{ width: `${timeProgress(s, t)}%` }} />
      </div>
      <div className="scard-meta">
        <span className={`status-tag ${st.k}`}>
          {live && <FlowIcon s={13} />}{st.label}
        </span>
        <span className="mono">
          {st.k === "streaming" ? `${fmtDuration(s.end_time - t)} left` :
           st.k === "pending" ? `starts in ${fmtDuration(s.start_time - t)}` :
           `${fmtDuration(s.end_time - s.start_time)} total`}
        </span>
      </div>

      <div className="scard-foot">
        <span className="scard-rate">Rate <b>{rateDay.toFixed(4)}</b> XLM/day</span>
        {s.direction === "in" ? (
          <button
            className="btn btn-accent"
            disabled={busy || !onWithdraw}
            onClick={() => onWithdraw(s)}
          >
            <DownIcon s={16} />Withdraw
          </button>
        ) : (
          !s.canceled && st.k !== "done" && (
            <button className="btn btn-danger" disabled={busy} onClick={() => onCancel(s)}>
              <XIcon s={16} />Cancel
            </button>
          )
        )}
        <button className="btn btn-ghost" onClick={() => onOpen(s.id)} title="Open / share">
          <CopyIcon s={16} />
        </button>
      </div>
    </div>
  );
}

/* ───────────────────────── dashboard ───────────────────────── */
function Dashboard({ me, streams, loading, onWithdraw, onCancel, onOpen, busy, onNew }) {
  const t = nowSec();
  const incoming = streams.filter((s) => s.direction === "in");
  const outgoing = streams.filter((s) => s.direction === "out");

  // live totals
  const claimable = (tt) =>
    incoming.reduce((a, s) => a + Math.max(0, vestedXlmFloat(s, tt) - stroopsToNum(s.withdrawn)), 0);
  const outflow = (tt) => outgoing.reduce((a, s) => a + (ratePerSec(s) * (streamStatus(s, tt).k === "streaming" ? 1 : 0)), 0) * 86400;
  const activeCount = streams.filter((s) => streamStatus(s, t).k === "streaming").length;

  return (
    <>
      <div className="stats">
        <div className="stat">
          <div className="k">Claimable now</div>
          <div className="v"><LiveAmount compute={claimable} dp={6} live={incoming.length > 0} /></div>
        </div>
        <div className="stat">
          <div className="k">Outgoing rate</div>
          <div className="v"><LiveAmount compute={outflow} dp={2} live={false} unit="/day" /></div>
        </div>
        <div className="stat">
          <div className="k">Active streams</div>
          <div className="v">{activeCount}<span className="unit">of {streams.length}</span></div>
        </div>
      </div>

      {loading ? (
        <div className="empty">Loading your streams…</div>
      ) : streams.length === 0 ? (
        <div className="empty">
          <div className="big">No streams yet</div>
          <p>Open your first stream — a salary, a subscription, a vesting schedule.</p>
          <button className="btn btn-accent btn-lg" style={{ marginTop: 14 }} onClick={onNew}>
            <PlusIcon s={18} />New stream
          </button>
        </div>
      ) : (
        <>
          {incoming.length > 0 && (
            <>
              <div className="section-label">Incoming <span className="count">{incoming.length}</span></div>
              <div className="stream-grid">
                {incoming.map((s) => (
                  <StreamCard key={s.id} s={s} me={me} onWithdraw={onWithdraw} onCancel={onCancel} onOpen={onOpen} busy={busy} />
                ))}
              </div>
            </>
          )}
          {outgoing.length > 0 && (
            <>
              <div className="section-label">Outgoing <span className="count">{outgoing.length}</span></div>
              <div className="stream-grid">
                {outgoing.map((s) => (
                  <StreamCard key={s.id} s={s} me={me} onWithdraw={onWithdraw} onCancel={onCancel} onOpen={onOpen} busy={busy} />
                ))}
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}

/* ───────────────────────── new stream ───────────────────────── */
const PRESETS = {
  1: { days: 30, cliffDays: 0, label: "Monthly salary" },
  2: { days: 30, cliffDays: 0, label: "Monthly subscription" },
  3: { days: 365, cliffDays: 90, label: "1-year vest, 3-month cliff" },
  4: { days: 90, cliffDays: 0, label: "Quarterly grant" },
  0: { days: 7, cliffDays: 0, label: "Custom" },
};

function NewStream({ me, onCreated, setError }) {
  const [kind, setKind] = useState(1);
  const [recipient, setRecipient] = useState("");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("100");
  const [days, setDays] = useState("30");
  const [cliffDays, setCliffDays] = useState("0");
  const [busy, setBusy] = useState(false);

  const pickKind = (k) => {
    setKind(k);
    setDays(String(PRESETS[k].days));
    setCliffDays(String(PRESETS[k].cliffDays));
  };

  const amt = Number(amount) || 0;
  const dur = (Number(days) || 0) * 86400;
  const ratePerDay = dur > 0 ? amt / (Number(days) || 1) : 0;

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!me) return setError("Connect your wallet first.");
    const dnum = Number(days);
    if (!recipient || amt <= 0 || !(dnum > 0)) return setError("Fill in recipient, amount and duration.");
    setBusy(true);
    try {
      const start = Math.floor(Date.now() / 1000);
      const end = start + Math.floor(dnum * 86400);
      const cliff = start + Math.floor((Number(cliffDays) || 0) * 86400);
      const id = await createStream({
        sender: me,
        recipient,
        token: TOKEN_ID,
        depositXlm: amount,
        startUnix: start,
        cliffUnix: cliff,
        endUnix: end,
        title: title || KINDS[kind].label,
        kind,
      });
      onCreated(id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={submit} style={{ maxWidth: 560 }}>
      <h2 className="form-title">New stream</h2>
      <p className="form-hint">Lock a deposit and let it flow to the recipient, second by second.</p>

      <div className="kinds">
        {Object.entries(KINDS).map(([k, v]) => {
          const KIcon = kindIcon[v.icon] || kindIcon.sparkle;
          return (
            <button type="button" key={k} className={`kindbtn ${Number(k) === kind ? "sel" : ""}`} onClick={() => pickKind(Number(k))}>
              <KIcon s={16} />{v.label}
            </button>
          );
        })}
      </div>

      <label>Label
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={KINDS[kind].label} />
      </label>
      <label>Recipient wallet
        <input value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="G…" required />
      </label>
      <div className="row">
        <label>Total amount (XLM)
          <input type="number" min="0.0000001" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </label>
        <label>Duration (days)
          <input type="number" min="0.01" step="any" value={days} onChange={(e) => setDays(e.target.value)} required />
        </label>
        <label>Cliff (days)
          <input type="number" min="0" step="any" value={cliffDays} onChange={(e) => setCliffDays(e.target.value)} />
        </label>
      </div>

      <div className="preview">
        Streams <b className="accent">{amt.toLocaleString()}</b> XLM over <b>{days || 0}</b> days
        {Number(cliffDays) > 0 && <> — nothing withdrawable for the first <b>{cliffDays}</b> days</>}.
        <br />Flow rate ≈ <b className="accent">{ratePerDay.toFixed(4)}</b> XLM/day
        (<b>{(ratePerDay / 86400).toFixed(7)}</b> XLM/sec).
      </div>

      <button type="submit" className="btn btn-accent btn-lg btn-block" disabled={busy}>
        <FlowIcon s={18} />{busy ? "Opening stream…" : "Open stream"}
      </button>
    </form>
  );
}

/* ───────────────────────── single stream view ───────────────────────── */
function StreamView({ me, streamId, onBack, onAction, setError }) {
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!me) return;
    try {
      setS(await getStream({ caller: me, streamId }));
    } catch (e) {
      setError(e.message);
    }
  }, [me, streamId, setError]);
  useEffect(() => { refresh(); }, [refresh]);

  if (!me) return <div className="card"><p className="empty">Connect your wallet to view this stream.</p></div>;
  if (!s) return <div className="card"><p className="empty">Loading stream #{streamId}…</p></div>;

  const direction = s.recipient === me ? "in" : s.sender === me ? "out" : "view";
  const withdrawableNow = withdrawableStroops(s, nowSec());

  const run = async (fn) => {
    setError(""); setBusy(true);
    try { await fn(); await refresh(); onAction?.(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div>
      <button className="linkish" onClick={onBack} style={{ marginBottom: 14 }}><BackIcon s={15} />Back to dashboard</button>
      <StreamCard
        s={{ ...s, direction: direction === "view" ? "in" : direction }}
        me={me}
        busy={busy}
        onOpen={() => {}}
        onWithdraw={() => run(() => withdraw({ caller: me, streamId, amountStroops: withdrawableNow.toString() }))}
        onCancel={() => run(() => cancel({ caller: me, streamId }))}
      />
    </div>
  );
}

/* ───────────────────────── app root ───────────────────────── */
function streamIdFromUrl() {
  const p = new URLSearchParams(window.location.search).get("stream");
  return p !== null && p !== "" ? Number(p) : null;
}

export default function App() {
  const urlStream = streamIdFromUrl();
  const urlDemo = new URLSearchParams(window.location.search).get("demo") === "1";
  const [address, setAddress] = useState(null);
  const [demo, setDemo] = useState(urlDemo);
  const [entered, setEntered] = useState(urlStream !== null || urlDemo);
  const [tab, setTab] = useState("dashboard");
  const [focus, setFocus] = useState(urlStream);
  const [streams, setStreams] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [unfunded, setUnfunded] = useState(false);
  const [funding, setFunding] = useState(false);

  const flash = (m) => { setToast(m); setTimeout(() => setToast(""), 2600); };

  const checkFunded = useCallback(async (a) => {
    if (!a || !IS_TESTNET) return;
    setUnfunded(!(await accountExists(a)));
  }, []);

  const refresh = useCallback(async (a) => {
    if (demo) { setStreams(demoStreams()); return; }
    const who = a || address;
    if (!who) return;
    setLoading(true);
    try {
      setStreams(await loadMyStreams({ caller: who }));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [address, demo]);

  useEffect(() => {
    if (urlDemo) {
      setAddress(DEMO_ADDR);
      setStreams(demoStreams());
      return;
    }
    getConnectedAddress().then((a) => {
      if (a) { setAddress(a); checkFunded(a); refresh(a); }
    }).catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connect = async () => {
    setError("");
    try {
      const a = await connectWallet();
      setAddress(a);
      checkFunded(a);
      refresh(a);
    } catch (e) {
      setError(e.message);
    }
  };

  const fundSelf = async () => {
    if (!address) return;
    setFunding(true);
    try {
      await fundTestnetAccount(address);
      setUnfunded(false);
      setError("");
      flash("Account funded with test XLM");
    } catch (e) {
      setError(e.message);
    } finally {
      setFunding(false);
    }
  };

  const enter = (which, asDemo = false) => {
    setTab(which);
    setFocus(null);
    if (asDemo) {
      setDemo(true);
      setAddress(DEMO_ADDR);
      setStreams(demoStreams());
      const url = new URL(window.location);
      url.searchParams.set("demo", "1");
      window.history.pushState({}, "", url);
    }
    setEntered(true);
    requestAnimationFrame(() => window.scrollTo({ top: 0 }));
  };

  const openStream = (id) => {
    setFocus(id);
    setEntered(true);
    const url = new URL(window.location);
    url.searchParams.set("stream", id);
    window.history.pushState({}, "", url);
    if (!navigator.clipboard) { flash("Couldn't copy the stream link"); return; }
    navigator.clipboard.writeText(url.toString())
      .then(() => flash("Stream link copied"))
      .catch(() => flash("Couldn't copy the stream link"));
  };

  const backToDash = () => {
    setFocus(null);
    const url = new URL(window.location);
    url.searchParams.delete("stream");
    window.history.pushState({}, "", url);
    refresh();
  };

  const doWithdraw = async (s) => {
    if (demo) return flash("Demo mode — connect a wallet to transact");
    setError(""); setBusy(true);
    try {
      const amt = withdrawableStroops(s, nowSec());
      if (amt <= 0n) throw new Error("Nothing vested to withdraw yet.");
      await withdraw({ caller: address, streamId: s.id, amountStroops: amt.toString() });
      flash(`Withdrew ${fromStroops(amt)} XLM`);
      await refresh();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const doCancel = async (s) => {
    if (demo) return flash("Demo mode — connect a wallet to transact");
    setError(""); setBusy(true);
    try {
      await cancel({ caller: address, streamId: s.id });
      flash("Stream canceled — unvested funds refunded");
      await refresh();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const onCreated = (id) => {
    flash(`Stream #${id} opened`);
    setTab("dashboard");
    refresh();
  };

  const needsFunding = IS_TESTNET && !!address && (unfunded || /account not found/i.test(error));

  if (!entered) return <Hero onEnter={enter} />;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand" onClick={() => { setEntered(false); setFocus(null); }}>
          <span className="logo-mark"><FlowIcon s={20} /></span>
          <span className="brand-word">Cas<b>cade</b></span>
        </div>
        <div className="spacer" />
        {demo ? (
          <button className="wallet-chip" onClick={() => { setDemo(false); setAddress(null); setStreams([]); const u = new URL(window.location); u.searchParams.delete("demo"); window.history.pushState({}, "", u); }}>
            <span className="dot" style={{ background: "var(--warn)", boxShadow: "0 0 8px var(--warn)" }} />Demo · exit
          </button>
        ) : address ? (
          <span className="wallet-chip connected"><span className="dot" />{short(address)}</span>
        ) : (
          <button className="wallet-chip" onClick={connect}><WalletIcon s={16} />Connect wallet</button>
        )}
      </header>

      {demo && (
        <div className="banner fund">
          <div className="fund-text">
            <b>You're exploring a live demo</b>
            <span>These streams are sample data, ticking in real time. Connect a wallet to open real streams on testnet.</span>
          </div>
          <button className="btn btn-accent" onClick={() => { setDemo(false); setAddress(null); setStreams([]); void connect(); }}>Connect wallet</button>
        </div>
      )}

      {!CONTRACT_ID && <div className="banner error">No contract configured.</div>}
      {needsFunding && (
        <div className="banner fund">
          <div className="fund-text">
            <b>Activate your testnet account</b>
            <span>This wallet needs free test XLM before it can open or receive a stream.</span>
          </div>
          <button className="btn btn-accent" onClick={fundSelf} disabled={funding}>
            {funding ? "Funding…" : "Fund testnet account"}
          </button>
        </div>
      )}
      {error && !/account not found/i.test(error) && <div className="banner error">{error}</div>}

      {focus === null && (
        <nav className="tabs">
          <button className={tab === "dashboard" ? "active" : ""} onClick={() => setTab("dashboard")}><GridIcon s={15} style={{ verticalAlign: -2, marginRight: 6 }} />Dashboard</button>
          <button className={tab === "new" ? "active" : ""} onClick={() => setTab("new")}><PlusIcon s={15} style={{ verticalAlign: -2, marginRight: 6 }} />New stream</button>
        </nav>
      )}

      {focus !== null ? (
        <StreamView me={address} streamId={focus} onBack={backToDash} onAction={() => flash("Done")} setError={setError} />
      ) : !address ? (
        <div className="empty">
          <div className="big">Connect to begin</div>
          <p>Connect Freighter (on Testnet) to see your streams and open new ones.</p>
          <button className="btn btn-accent btn-lg" style={{ marginTop: 14 }} onClick={connect}><WalletIcon s={18} />Connect wallet</button>
        </div>
      ) : tab === "dashboard" ? (
        <Dashboard me={address} streams={streams} loading={loading} onWithdraw={doWithdraw} onCancel={doCancel} onOpen={openStream} busy={busy} onNew={() => setTab("new")} />
      ) : (
        <NewStream me={address} onCreated={onCreated} setError={setError} />
      )}

      {toast && <div className="toast"><CheckIcon s={16} />{toast}</div>}
    </div>
  );
}
