import logo from "../../cascade/src/logo.svg";
import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  connectWallet,
  getConnectedAddress,
  createPool,
  contribute,
  settle,
  refund,
  getPool,
  getContribution,
  fromStroops,
  accountExists,
  fundTestnetAccount,
  IS_TESTNET,
} from "./contract.js";
import { TOKEN_ID, CONTRACT_ID } from "./config.js";

const short = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "");

function poolIdFromUrl() {
  const p = new URLSearchParams(window.location.search).get("pool");
  return p !== null && p !== "" ? Number(p) : null;
}

/* ── icons (Lucide-style, stroke = currentColor) ───────────────── */
const Ico = ({ d, size = 18, fill }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill || "none"}
       stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {d}
  </svg>
);
const WalletIcon = (p) => <Ico {...p} d={<><path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-2" /><path d="M16 12h5v4h-5a2 2 0 0 1 0-4Z" /></>} />;
const LinkIcon = (p) => <Ico {...p} d={<><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.5 1.5" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.5-1.5" /></>} />;
const CheckIcon = (p) => <Ico {...p} d={<><circle cx="12" cy="12" r="9" /><path d="m9 12 2 2 4-4" /></>} />;
const RefreshIcon = (p) => <Ico {...p} d={<><path d="M3 12a9 9 0 0 1 15-6.7L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-15 6.7L3 16" /><path d="M3 21v-5h5" /></>} />;
const ArrowIcon = (p) => <Ico {...p} d={<><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></>} />;
const UndoIcon = (p) => <Ico {...p} d={<><path d="M9 14 4 9l5-5" /><path d="M4 9h11a6 6 0 0 1 0 12h-3" /></>} />;

function Logo({ size = 27 }) {
  return <img className="logo-wave" src={logo} width={size + 6} height={size + 6} alt="" />;
}

/* ───────────────────────── landing hero ───────────────────────── */
function HeroScene() {
  // Pure-CSS/SVG dusk scene: layered hills + sun glow + the wave "character".
  // The wave lazily trails the cursor (~1.5s eased lag) and turns to face it.
  const sceneRef = useRef(null);
  const waveRef = useRef(null);

  useEffect(() => {
    const scene = sceneRef.current;
    const wave = waveRef.current;
    if (!scene || !wave) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (window.matchMedia?.("(hover: none)").matches) return; // skip on touch

    let base = null;
    const measure = () => {
      scene.style.setProperty("--bx", "0px");
      scene.style.setProperty("--by", "0px");
      const r = wave.getBoundingClientRect();
      base = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    measure();
    const remeasure = setTimeout(measure, 400); // after webfont/emoji settle

    let raf = 0;
    const onMove = (e) => {
      if (!base) return;
      cancelAnimationFrame(raf);
      const cx = e.clientX;
      const cy = e.clientY;
      raf = requestAnimationFrame(() => {
        const maxX = Math.min(window.innerWidth * 0.42, 540);
        const dx = Math.max(-maxX, Math.min(maxX, cx - base.x));
        const dy = Math.max(-320, Math.min(150, cy - base.y));
        scene.style.setProperty("--bx", dx.toFixed(1) + "px");
        scene.style.setProperty("--by", dy.toFixed(1) + "px");
        if (dx > 14) scene.style.setProperty("--bface", "-1");
        else if (dx < -14) scene.style.setProperty("--bface", "1");
      });
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("resize", measure);
      clearTimeout(remeasure);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="hero-scene" ref={sceneRef} aria-hidden="true">
      <div className="hero-sun" />
      <svg className="hero-hills" viewBox="0 0 1440 420" preserveAspectRatio="xMidYMax slice">
        <path className="hill hill-3" d="M0 240 C 240 170 420 210 640 200 S 1080 150 1440 210 V420 H0 Z" />
        <path className="hill hill-2" d="M0 300 C 300 240 520 290 760 270 S 1160 230 1440 290 V420 H0 Z" />
        <path className="hill hill-1" d="M0 360 C 260 320 560 360 820 345 S 1220 320 1440 360 V420 H0 Z" />
      </svg>
      <div className="hero-mound" />
      <div className="hero-wave" ref={waveRef}>
        <span className="hero-wave-face">
          <img className="hero-wave-emoji" src={logo} alt="" />
        </span>
      </div>
    </div>
  );
}

function Hero({ address, onConnect, onEnter }) {
  return (
    <section className="hero">
      <header className="hero-nav">
        <div className="brand">
          <Logo size={24} />
          <span className="brand-word">Cas<b>cade</b></span>
        </div>
        {address ? (
          <span className="ghost-chip"><span className="status-dot" />{short(address)}</span>
        ) : (
          <button className="hero-wallet" onClick={onConnect}><WalletIcon size={16} />Connect</button>
        )}
      </header>

      <div className="hero-content">
        <h1 className="hero-title">
          Split the cost, <em>settled on-chain.</em>
        </h1>
        <p className="hero-sub">
          Open a pool, share one link, let everyone chip in. The moment the goal
          is met the contract pays out — and if it isn't, <strong>everyone is
          refunded</strong>. No custodian, no chasing. On <strong>Stellar
          testnet</strong>.
        </p>

        <div className="hero-cta">
          <button className="pill pill-solid" onClick={() => onEnter(true)}>
            <LinkIcon size={18} />Create a pool
          </button>
          <a className="pill pill-ghost" href="#how">See how it works</a>
        </div>
        <button className="hero-explore" onClick={() => onEnter(false)}>
          or open a pool with a link
        </button>
      </div>

      <HeroScene />
    </section>
  );
}

function HowItWorks() {
  const steps = [
    { n: "01", t: "Open a pool", d: "Set a recipient, a target and a deadline. You get a shareable link." },
    { n: "02", t: "Everyone chips in", d: "Anyone with the link contributes. The contract tracks each exact share." },
    { n: "03", t: "Settle or refund", d: "Goal met → pays the recipient. Missed by the deadline → everyone reclaims their funds." },
  ];
  return (
    <section className="how" id="how">
      <h2 className="how-title">How it works</h2>
      <div className="how-grid">
        {steps.map((s) => (
          <div className="how-step" key={s.n}>
            <span className="how-n">{s.n}</span>
            <h3>{s.t}</h3>
            <p>{s.d}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function App() {
  const [address, setAddress] = useState(null);
  const urlPool = poolIdFromUrl();
  const [entered, setEntered] = useState(urlPool !== null);
  const [view, setView] = useState(urlPool === null ? "create" : "pool");
  const [activePool, setActivePool] = useState(urlPool);
  const [error, setError] = useState("");
  const [unfunded, setUnfunded] = useState(false);
  const [funding, setFunding] = useState(false);

  const checkFunded = useCallback(async (a) => {
    if (!a || !IS_TESTNET) return;
    setUnfunded(!(await accountExists(a)));
  }, []);

  useEffect(() => {
    getConnectedAddress().then((a) => {
      if (a) {
        setAddress(a);
        checkFunded(a);
      }
    }).catch((e) => setError(e.message));
  }, [checkFunded]);

  const connect = async () => {
    setError("");
    try {
      const a = await connectWallet();
      setAddress(a);
      checkFunded(a);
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
    } catch (e) {
      setError(e.message);
    } finally {
      setFunding(false);
    }
  };

  // Show the fund prompt proactively (unfunded account) or if an
  // "Account not found" error surfaces from a contract call.
  const needsFunding =
    IS_TESTNET && !!address && (unfunded || /account not found/i.test(error));

  // enterCreate: true → land on the create form (and prompt connect); false → open-a-pool view
  const enter = async (enterCreate) => {
    setView(enterCreate ? "create" : "pool");
    if (!enterCreate) setActivePool(null);
    setEntered(true);
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "smooth" }));
    if (enterCreate && !address) void connect();
  };

  const openPool = (id) => {
    setActivePool(id);
    setView("pool");
    setEntered(true);
    const url = new URL(window.location);
    url.searchParams.set("pool", id);
    window.history.pushState({}, "", url);
  };

  if (!entered) {
    return (
      <>
        <Hero address={address} onConnect={connect} onEnter={enter} />
        <HowItWorks />
        <footer className="landing-footer">
          Stellar testnet · open source ·{" "}
          <a href="https://github.com/HarshKochar9008/cascade" target="_blank" rel="noreferrer">GitHub</a>
        </footer>
      </>
    );
  }

  return (
    <div className="app">
      <header className="header">
        <button className="brand brand-btn" onClick={() => setEntered(false)} title="Back to home">
          <Logo />
          <span className="brand-word">Cas<b>cade</b></span>
        </button>
        <div className="header-spacer" />
        {address ? (
          <span className="ghost-chip"><span className="status-dot" />{short(address)}</span>
        ) : (
          <button className="wallet-btn" onClick={connect}><WalletIcon size={16} />Connect</button>
        )}
      </header>

      {!CONTRACT_ID && (
        <div className="banner warn">
          No contract configured — deploy with <code>scripts/deploy.sh</code> and fill <code>.env</code>.
        </div>
      )}
      {needsFunding && (
        <div className="banner fund">
          <div className="fund-text">
            <b>Activate your testnet account</b>
            <span>This wallet isn't funded on Stellar testnet yet — it needs free test XLM before it can create or join a pool.</span>
          </div>
          <button className="fund-btn" onClick={fundSelf} disabled={funding}>
            {funding ? "Funding…" : "Fund testnet account"}
          </button>
        </div>
      )}
      {error && !/account not found/i.test(error) && <div className="banner error">{error}</div>}

      <nav className="tabs">
        <button className={view === "create" ? "active" : ""} onClick={() => setView("create")}>
          Create a pool
        </button>
        <button className={view === "pool" ? "active" : ""} onClick={() => setView("pool")} disabled={activePool === null}>
          {activePool === null ? "Open a pool" : `Pool #${activePool}`}
        </button>
      </nav>

      {view === "create" ? (
        <CreatePool address={address} onCreated={openPool} setError={setError} />
      ) : (
        <PoolView address={address} poolId={activePool} setActivePool={openPool} setError={setError} />
      )}

      <footer className="footer">
        Stellar testnet · token <code>{short(TOKEN_ID) || "unset"}</code>
      </footer>
    </div>
  );
}

function CreatePool({ address, onCreated, setError }) {
  const [recipient, setRecipient] = useState("");
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("10");
  const [hours, setHours] = useState("48");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!address) return setError("Connect your wallet first.");
    setBusy(true);
    try {
      const deadlineUnix = Math.floor(Date.now() / 1000) + Number(hours) * 3600;
      const id = await createPool({
        organizer: address,
        recipient,
        token: TOKEN_ID,
        title,
        targetXlm: target,
        deadlineUnix,
      });
      onCreated(id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={submit}>
      <label>
        What's it for?
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Sarah's birthday gift" required />
      </label>
      <label>
        Recipient wallet
        <input value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="G…" required />
      </label>
      <div className="field-row">
        <label>
          Target (XLM)
          <input type="number" min="0.0000001" step="any" value={target} onChange={(e) => setTarget(e.target.value)} required />
        </label>
        <label>
          Deadline (hours)
          <input type="number" min="1" value={hours} onChange={(e) => setHours(e.target.value)} required />
        </label>
      </div>
      <button type="submit" className="primary" disabled={busy}>
        <LinkIcon size={17} />{busy ? "Creating…" : "Create pool & get link"}
      </button>
    </form>
  );
}

function PoolView({ address, poolId, setActivePool, setError }) {
  const [pool, setPool] = useState(null);
  const [mine, setMine] = useState(0n);
  const [amount, setAmount] = useState("5");
  const [busy, setBusy] = useState("");
  const [lookup, setLookup] = useState(poolId ?? "");
  const caller = address;

  const refresh = useCallback(async () => {
    if (poolId === null || !caller) return;
    setError("");
    try {
      const p = await getPool({ caller, poolId });
      setPool(p);
      setMine(await getContribution({ caller, poolId, who: caller }));
    } catch (e) {
      setError(e.message);
      setPool(null);
    }
  }, [poolId, caller, setError]);

  useEffect(() => { refresh(); }, [refresh]);

  const run = async (label, fn) => {
    setError("");
    setBusy(label);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  const copyLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}?pool=${poolId}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      setError(`Your browser blocked copying. The link is ${url}`);
    }
  };

  if (poolId === null) {
    return (
      <div className="card">
        <label>
          Open a pool by id
          <input value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="0" />
        </label>
        <button className="primary" onClick={() => setActivePool(Number(lookup))}>Open pool</button>
      </div>
    );
  }
  if (!address) return <div className="card"><p className="empty">Connect your wallet to view this pool.</p></div>;
  if (!pool) return <div className="card"><p className="loading">Loading pool #{poolId}…</p></div>;

  const total = BigInt(pool.total);
  const targetV = BigInt(pool.target);
  const pct = targetV > 0n ? Number((total * 100n) / targetV) : 0;
  const metTarget = total >= targetV;
  const expired = Date.now() / 1000 >= pool.deadline;
  const canSettle = metTarget && !pool.settled;
  const canRefund = expired && !metTarget && !pool.settled && mine > 0n;

  return (
    <div className="card">
      <div className="pool-head">
        <h2>{pool.title}</h2>
        <button className="copy-btn" onClick={copyLink}><LinkIcon size={14} />Share link</button>
      </div>

      <div className="amount-row">
        <div className="amount-big"><b>{fromStroops(total)}</b> XLM</div>
        <div className="amount-target">of {fromStroops(targetV)}</div>
      </div>
      <div className="progress"><div className="bar" style={{ width: `${Math.min(pct, 100)}%` }} /></div>

      <div>
        {pool.settled && <span className="status done"><CheckIcon size={16} />Settled</span>}
        {!pool.settled && metTarget && <span className="status ready"><CheckIcon size={16} />Target met</span>}
        {!pool.settled && !metTarget && expired && <span className="status expired">Expired</span>}
        {!pool.settled && !metTarget && !expired && (
          <p className="meta">Recipient <b>{short(pool.recipient)}</b> · you've put in <b>{fromStroops(mine)}</b> XLM</p>
        )}
      </div>

      {!pool.settled && !expired && (
        <div className="action-row">
          <input type="number" min="0.0000001" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <button className="primary" disabled={busy !== ""} onClick={() => run("contribute", () => contribute({ caller: address, poolId, amountXlm: amount }))}>
            {busy === "contribute" ? "Sending…" : "Chip in"}
          </button>
        </div>
      )}

      {canSettle && (
        <button className="success" disabled={busy !== ""} onClick={() => run("settle", () => settle({ caller: address, poolId }))}>
          <ArrowIcon size={17} />{busy === "settle" ? "Settling…" : "Pay out to recipient"}
        </button>
      )}

      {canRefund && (
        <button className="subtle" disabled={busy !== ""} onClick={() => run("refund", () => refund({ caller: address, poolId }))}>
          <UndoIcon size={17} />{busy === "refund" ? "Refunding…" : "Reclaim my contribution"}
        </button>
      )}

      <button className="linkish" onClick={refresh}><RefreshIcon size={14} />Refresh</button>
    </div>
  );
}
