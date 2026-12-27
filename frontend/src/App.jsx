import React, { useEffect, useState, useCallback } from "react";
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
} from "./contract.js";
import { TOKEN_ID, CONTRACT_ID } from "./config.js";

const short = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "");

function poolIdFromUrl() {
  const p = new URLSearchParams(window.location.search).get("pool");
  return p !== null && p !== "" ? Number(p) : null;
}

export default function App() {
  const [address, setAddress] = useState(null);
  const [view, setView] = useState(poolIdFromUrl() === null ? "create" : "pool");
  const [activePool, setActivePool] = useState(poolIdFromUrl());
  const [error, setError] = useState("");

  useEffect(() => {
    getConnectedAddress().then((a) => a && setAddress(a));
  }, []);

  const connect = async () => {
    setError("");
    try {
      setAddress(await connectWallet());
    } catch (e) {
      setError(e.message);
    }
  };

  const openPool = (id) => {
    setActivePool(id);
    setView("pool");
    const url = new URL(window.location);
    url.searchParams.set("pool", id);
    window.history.pushState({}, "", url);
  };

  return (
    <div className="app">
      <header>
        <h1>
          <span className="bee">🐝</span> BuzzSplit
        </h1>
        <p className="tag">Group payment pools that settle on Stellar.</p>
        <div className="wallet">
          {address ? (
            <span className="pill">{short(address)}</span>
          ) : (
            <button onClick={connect}>Connect Freighter</button>
          )}
        </div>
      </header>

      {!CONTRACT_ID && (
        <Banner kind="warn">
          No contract configured. Deploy with <code>scripts/deploy.sh</code> and
          fill <code>frontend/.env</code>.
        </Banner>
      )}
      {error && <Banner kind="error">{error}</Banner>}

      <nav className="tabs">
        <button
          className={view === "create" ? "active" : ""}
          onClick={() => setView("create")}
        >
          Create a pool
        </button>
        <button
          className={view === "pool" ? "active" : ""}
          onClick={() => setView("pool")}
          disabled={activePool === null}
        >
          {activePool === null ? "Open a pool" : `Pool #${activePool}`}
        </button>
      </nav>

      {view === "create" ? (
        <CreatePool address={address} onCreated={openPool} setError={setError} />
      ) : (
        <PoolView
          address={address}
          poolId={activePool}
          setActivePool={openPool}
          setError={setError}
        />
      )}

      <footer>
        Testnet demo · token <code>{short(TOKEN_ID) || "unset"}</code>
      </footer>
    </div>
  );
}

function Banner({ kind, children }) {
  return <div className={`banner ${kind}`}>{children}</div>;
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
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Sarah's birthday gift"
          required
        />
      </label>
      <label>
        Recipient wallet (who gets paid)
        <input
          value={recipient}
          onChange={(e) => setRecipient(e.target.value)}
          placeholder="G…"
          required
        />
      </label>
      <div className="row">
        <label>
          Target (XLM)
          <input
            type="number"
            min="0.0000001"
            step="any"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            required
          />
        </label>
        <label>
          Deadline (hours from now)
          <input
            type="number"
            min="1"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            required
          />
        </label>
      </div>
      <button type="submit" disabled={busy}>
        {busy ? "Creating…" : "Create pool & get link"}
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

  const caller = address; // reads need a source account; wallet works fine.

  const refresh = useCallback(async () => {
    if (poolId === null || !caller) return;
    setError("");
    try {
      const p = await getPool({ caller, poolId });
      setPool(p);
      const c = await getContribution({ caller, poolId, who: caller });
      setMine(c);
    } catch (e) {
      setError(e.message);
      setPool(null);
    }
  }, [poolId, caller, setError]);

  useEffect(() => {
    refresh();
  }, [refresh]);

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

  const copyLink = () => {
    const url = `${window.location.origin}${window.location.pathname}?pool=${poolId}`;
    navigator.clipboard?.writeText(url);
  };

  if (poolId === null) {
    return (
      <div className="card">
        <label>
          Open a pool by id
          <input
            value={lookup}
            onChange={(e) => setLookup(e.target.value)}
            placeholder="0"
          />
        </label>
        <button onClick={() => setActivePool(Number(lookup))}>Open</button>
      </div>
    );
  }

  if (!address)
    return <div className="card">Connect your wallet to view this pool.</div>;
  if (!pool) return <div className="card">Loading pool #{poolId}…</div>;

  const total = BigInt(pool.total);
  const targetV = BigInt(pool.target);
  const pct = targetV > 0n ? Number((total * 100n) / targetV) : 0;
  const metTarget = total >= targetV;
  const expired = Date.now() / 1000 >= pool.deadline;
  const canSettle = metTarget && !pool.settled;
  const canRefund = expired && !metTarget && !pool.settled && mine > 0n;

  return (
    <div className="card pool">
      <div className="pool-head">
        <h2>{pool.title}</h2>
        <button className="link-btn" onClick={copyLink}>
          🔗 Copy share link
        </button>
      </div>

      <div className="progress">
        <div className="bar" style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
      <p className="amounts">
        <strong>{fromStroops(total)}</strong> / {fromStroops(targetV)} XLM
        {pool.settled && <span className="status done"> · settled ✓</span>}
        {!pool.settled && metTarget && (
          <span className="status ready"> · target met</span>
        )}
        {!pool.settled && !metTarget && expired && (
          <span className="status expired"> · expired</span>
        )}
      </p>
      <p className="meta">
        Recipient {short(pool.recipient)} · you've put in {fromStroops(mine)} XLM
      </p>

      {!pool.settled && !expired && (
        <div className="action-row">
          <input
            type="number"
            min="0.0000001"
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <button
            disabled={busy !== ""}
            onClick={() =>
              run("contribute", () =>
                contribute({ caller: address, poolId, amountXlm: amount }),
              )
            }
          >
            {busy === "contribute" ? "Sending…" : "Chip in"}
          </button>
        </div>
      )}

      {canSettle && (
        <button
          className="settle"
          disabled={busy !== ""}
          onClick={() =>
            run("settle", () => settle({ caller: address, poolId }))
          }
        >
          {busy === "settle" ? "Settling…" : "Pay out to recipient"}
        </button>
      )}

      {canRefund && (
        <button
          className="refund"
          disabled={busy !== ""}
          onClick={() =>
            run("refund", () => refund({ caller: address, poolId }))
          }
        >
          {busy === "refund" ? "Refunding…" : "Reclaim my contribution"}
        </button>
      )}

      <button className="ghost" onClick={refresh}>
        Refresh
      </button>
    </div>
  );
}
