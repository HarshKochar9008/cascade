import React, { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Activity from "./Activity.jsx";
import Landing from "./Landing.jsx";
import NewPayment from "./NewPayment.jsx";
import Pools, { PoolCard } from "./Pools.jsx";
import Try from "./Try.jsx";
import Streams, { StreamCard } from "./Streams.jsx";
import { friendlyError } from "../../shared/errors.js";
import { Confirm, Status } from "./Status.jsx";
import WalletMenu from "./WalletMenu.jsx";
import { unitOf } from "./config.js";
import { addUsdc, cancel, claim, contribute, fundTestnetAccount, leave, onTransaction, refund, settle, withdraw } from "./contract.js";
import { loadAccount, loadPool, loadStream } from "./data.js";
import { DEMO_ADDRESS, demoAccount } from "./demo.js";
import { money } from "./format.js";
import { nowSec, poolClaimable, poolReturn, vestedStroops, withdrawableStroops } from "./math.js";
import { ActivityIcon, PlusIcon, PoolIcon, StreamIcon, WalletIcon } from "./icons.jsx";
import { burst, Logo, reducedMotion, Waves } from "./ui.jsx";
import { useWallet } from "./useWallet.js";

const TABS = [["streams", "Streams", StreamIcon], ["pools", "Pools", PoolIcon], ["activity", "Activity", ActivityIcon]];
const HEADINGS = { streams: "Streams", pools: "Pools", activity: "Activity", new: "New payment", stream: "Stream", pool: "Pool", try: "Try it for real" };
const EMPTY = { streams: [], pools: [] };
const REFRESH_MS = 15_000;

// Everything shareable lives in the URL: ?stream=1, ?pool=1, ?view=pools, ?view=try, ?demo=1
function readUrl() {
  const q = new URLSearchParams(window.location.search);
  const demo = q.get("demo") === "1";
  for (const view of ["stream", "pool"]) {
    if (/^\d+$/.test(q.get(view) ?? "")) return { view, id: Number(q.get(view)), demo };
  }
  const view = q.get("view");
  if (view === "new") return { view, mode: q.get("type") === "pool" ? "pool" : "stream", demo };
  if (view === "try") return { view, demo: false };
  if (TABS.some(([key]) => key === view)) return { view, demo };
  return { view: demo ? "streams" : "home", demo };
}

function toUrl({ view, id, mode, demo }) {
  const q = new URLSearchParams();
  if (id !== undefined) q.set(view, id);
  else if (view !== "home") q.set("view", view);
  if (view === "new") q.set("type", mode);
  if (demo) q.set("demo", "1");
  const query = q.toString();
  return window.location.pathname + (query ? `?${query}` : "");
}

function Detail({ type, id, address, version, card }) {
  const [item, setItem] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setError("");
    (type === "pool" ? loadPool(id, address) : loadStream(id))
      .then((r) => current && setItem(r))
      .catch((e) => current && setError(friendlyError(e).message));
    return () => { current = false; };
  }, [type, id, address, version]);
  if (error && !item) return <p className="notice error" role="alert">{error}</p>;
  return item ? card(item) : <p className="loading">Loading {type} #{id}…</p>;
}

export default function App() {
  const [route, setRoute] = useState(readUrl);
  const [account, setAccount] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const [canceling, setCanceling] = useState(null);
  const [leaving, setLeaving] = useState(null);
  const [version, setVersion] = useState(0);
  const wallet = useWallet();
  const { address, balance, refreshBalance } = wallet;
  const request = useRef(0);
  const toastTimer = useRef(null);
  const latestMove = useRef(null);
  const acting = useRef(false);
  const lastHash = useRef(null);
  const latestAddress = useRef(address);
  latestAddress.current = address;
  const { view, demo } = route;
  const me = demo ? DEMO_ADDRESS : address;

  const go = useCallback((next) => {
    const target = { demo: false, ...next };
    // Stream or Pool on the payment form is a choice within the page, not a new page.
    const samePage = target.view === "new" && readUrl().view === "new";
    window.history.pushState(null, "", toUrl(target));
    const swap = () => {
      setRoute(target);
      setError("");
      if (!samePage) window.scrollTo({ top: 0, behavior: "instant" });
    };
    if (samePage || !document.startViewTransition || reducedMotion()) { swap(); return; }
    // `ready` rejects when the browser skips the animation; the page still changes.
    const root = document.documentElement;
    root.classList.add("moving");
    const move = document.startViewTransition(() => flushSync(swap));
    move.ready.catch(() => {});
    // A newer page change replaces this one and still needs the class.
    latestMove.current = move;
    void move.finished.finally(() => { if (latestMove.current === move) root.classList.remove("moving"); });
  }, []);

  useEffect(() => {
    const onPop = () => { setRoute(readUrl()); setError(""); };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    document.title = view === "home" ? "Cascade: pool and stream money on Stellar" : `${HEADINGS[view]} | Cascade`;
  }, [view]);

  useEffect(() => onTransaction(({ stage: next, hash }) => {
    setStage(next);
    if (next === "done") lastHash.current = hash;
  }), []);

  const flash = (text, hash = null) => {
    clearTimeout(toastTimer.current);
    setToast({ text, hash });
    toastTimer.current = setTimeout(() => setToast(null), hash ? 9000 : 3500);
  };

  // Only the newest request may update the screen. Quiet ones run in the background.
  const refresh = useCallback(async (who, { quiet = false, fresh = false } = {}) => {
    request.current += 1;
    const mine = request.current;
    if (!quiet) setLoading(true);
    try {
      const data = await loadAccount(who, { fresh });
      if (mine === request.current) setAccount(data);
    } catch (e) {
      if (quiet) console.warn("Background refresh failed:", e.message);
      else if (mine === request.current) setError(`Couldn't load your payments. ${friendlyError(e).message}`);
    } finally {
      if (mine === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (demo) {
      request.current += 1;
      setLoading(false);
      setAccount(demoAccount());
      return undefined;
    }
    setAccount(EMPTY);
    if (address) void refresh(address);
    // Pick up what other people do, such as chipping in to your pool.
    const id = setInterval(() => {
      if (document.hidden) return;
      setVersion((v) => v + 1);
      if (address) void refresh(address, { quiet: true });
    }, REFRESH_MS);
    return () => clearInterval(id);
  }, [address, demo, refresh]);

  const connect = async () => {
    setError("");
    try {
      await wallet.connect();
      if (view === "home" || demo) go({ view: "streams" });
    } catch (e) {
      setError(e.message);
    }
  };

  // Runs a wallet action, then reloads from the chain so the result shows at once.
  const act = async (action, done) => {
    setError("");
    if (demo) { flash("This is sample data. Connect a wallet to move real test money."); return; }
    if (!address) { await connect(); return; }
    // A disabled button only takes effect after a render; this stops a fast second click.
    if (acting.current) return;
    acting.current = true;
    setBusy(true);
    lastHash.current = null;
    try {
      const result = await action();
      flash(done, lastHash.current);
      burst();
      setVersion((v) => v + 1);
      // The wallet may have switched accounts while this was confirming.
      const now = latestAddress.current;
      if (now) await Promise.all([refresh(now, { fresh: true, quiet: true }), refreshBalance()]);
      return result;
    } catch (e) {
      setError(friendlyError(e).message);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      acting.current = false;
      setStage(null);
      setBusy(false);
    }
  };

  const onCreate = async (type, create) => {
    const id = await act(create, type === "pool" ? "Pool started. Share the link with your group." : "Stream started");
    if (id !== undefined) go({ view: type, id });
  };

  const fund = () => act(() => fundTestnetAccount(address), "Test XLM added to your wallet");

  const enableUsdc = () => act(() => addUsdc(address), "Your wallet can now hold USDC");

  const copy = async (text, done) => {
    try {
      await navigator.clipboard.writeText(text);
      flash(done);
      return true;
    } catch {
      flash("Your browser blocked copying. Check its clipboard permission.");
    }
  };

  const actions = {
    me, busy,
    onShare: (type, id) => (demo
      ? flash("Sample payments don't have a link to share.")
      : copy(window.location.origin + toUrl({ view: type, id }), "Link copied")),
    onWithdraw: (s) => {
      // Ledger time trails the clock by a few seconds, so ask for slightly less.
      const lagged = withdrawableStroops(s, nowSec() - 10);
      const amount = lagged > 0n ? lagged : withdrawableStroops(s, nowSec());
      return act(() => withdraw({ caller: address, streamId: s.id, amountStroops: amount }), `Withdrew ${money(amount, unitOf(s.token))}`);
    },
    onCancel: (s) => (demo ? act() : setCanceling(s)),
    onContribute: (p, amount) => act(() => contribute({ caller: address, poolId: p.id, amount }), `Chipped in ${amount} ${unitOf(p.token)}`),
    onSettle: (p) => act(() => settle({ caller: address, poolId: p.id }), "Pool paid out"),
    onClaim: (p) => act(() => claim({ caller: address, poolId: p.id }), `Collected about ${money(poolClaimable(p, nowSec()), unitOf(p.token))}`),
    onLeave: (p) => (demo ? act() : setLeaving(p)),
    onRefund: (p) => act(() => refund({ caller: address, poolId: p.id }), `Took back ${money(p.mine, unitOf(p.token))}`),
  };

  const open = (type) => (id) => go({ view: type, id });
  // Sample payments have no page of their own.
  const openers = demo ? {} : { stream: open("stream"), pool: open("pool") };
  const connectButton = (
    <button className="btn lime" disabled={wallet.connecting} onClick={connect}>{wallet.connecting ? "Check Varial…" : "Connect wallet"}</button>
  );
  const messages = (
    <>
      {error && (
        <div className="notice error" role="alert">
          <span>{error} {/not detected/i.test(error) && <a href="https://varialwallet.com/" target="_blank" rel="noreferrer">Get Varial</a>}</span>
          <button className="text" onClick={() => setError("")}>Dismiss</button>
        </div>
      )}
      <Status stage={stage} toast={toast} />
    </>
  );

  if (view === "home") {
    return (
      <main className="panel" id="top">
        <Landing go={go} address={address} onConnect={connect} onDemo={() => go({ view: "pools", demo: true })} />
        {messages}
      </main>
    );
  }

  const isDetail = view === "stream" || view === "pool";
  const needsWallet = !me && (view === "streams" || view === "pools" || view === "new");

  let body;
  if (needsWallet) {
    body = (
      <div className="empty">
        <WalletIcon size={96} />
        <h2>Connect your wallet to continue</h2>
        <p>Cascade uses the Varial browser extension (formerly Freighter), set to Testnet. No wallet? Try the real contract with practice accounts.</p>
        <div className="actions">
          {connectButton}
          <button className="btn line" onClick={() => go({ view: "try" })}>Try it without a wallet</button>
          <button className="btn line" onClick={() => go({ ...route, demo: true })}>See sample data</button>
        </div>
      </div>
    );
  } else if (isDetail) {
    body = (
      <div className="single">
        <Detail key={`${view}${route.id}${address}`} type={view} id={route.id} address={address} version={version}
                card={(item) => (view === "pool" ? <PoolCard p={item} {...actions} /> : <StreamCard s={item} {...actions} />)} />
      </div>
    );
  } else if (view === "try") {
    body = <Try go={go} />;
  } else if (view === "activity") {
    body = <Activity key={me} demo={demo} account={demo ? null : address} version={version} onOpen={(type, id) => (demo ? go({ view: `${type}s`, demo }) : go({ view: type, id }))} />;
  } else if (view === "new") {
    body = (
      <NewPayment me={me} balance={demo ? undefined : balance} demo={demo} busy={busy} mode={route.mode ?? "stream"} kind={route.kind} payout={route.payout}
                  setError={setError} setMode={(mode) => go({ ...route, mode })} onCreate={onCreate} />
    );
  } else if (loading && account.streams.length + account.pools.length === 0) {
    body = <p className="loading"><Waves size={32} />Loading your {view}…</p>;
  } else if (view === "pools") {
    body = <Pools pools={account.pools} onNew={() => go({ view: "new", mode: "pool", demo })} onOpen={openers.pool} {...actions} />;
  } else {
    body = <Streams streams={account.streams} onNew={() => go({ view: "new", mode: "stream", demo })} onOpen={openers.stream} {...actions} />;
  }

  const earned = canceling && vestedStroops(canceling, nowSec());
  return (
    <div className="panel app">
      <header className="nav">
        <button className="logo" onClick={() => go({ view: "home" })}><Logo /></button>
        <nav aria-label="App">
          {TABS.map(([key, label, TabIcon]) => (
            <button key={key} aria-current={view === key || `${view}s` === key ? "page" : undefined}
                    onClick={() => go({ view: key, demo })}><TabIcon />{label}</button>
          ))}
        </nav>
        {demo ? <button className="btn line" onClick={() => go({ view: "home" })}>Leave demo</button>
          : address ? <WalletMenu wallet={wallet} busy={busy} onFund={fund} onUsdc={enableUsdc} onDisconnect={wallet.disconnect} onCopy={() => copy(address, "Address copied")} />
          : connectButton}
      </header>
      <main>
        <div className="title">
          <h1>{HEADINGS[view]}</h1>
          {view !== "new" && view !== "try" && !needsWallet && !isDetail && (
            <button className="btn lime" onClick={() => go({ view: "new", mode: view === "pools" ? "pool" : "stream", demo })}><PlusIcon />New payment</button>
          )}
        </div>
        {demo && <p className="notice">You’re looking at sample data. Nothing here is on the blockchain.</p>}
        {!demo && view !== "try" && address && !wallet.rightNetwork && (
          <p className="notice error" role="alert">Varial is on a different network. Switch it to Testnet to send or withdraw money.</p>
        )}
        {!demo && view !== "try" && address && balance === null && (
          <div className="notice">
            <span>This wallet has no test XLM yet, so it can’t send or receive payments.</span>
            <button className="btn lime" disabled={busy} onClick={fund}>Get free test XLM</button>
          </div>
        )}
        {messages}
        {body}
        {canceling && (
          <Confirm title={`Cancel ${canceling.title || "this stream"}?`} action="Cancel stream" onClose={() => setCanceling(null)}
                   onConfirm={() => act(() => cancel({ caller: address, streamId: canceling.id }), "Stream canceled")}>
            <p>The recipient keeps about <b>{money(earned, unitOf(canceling.token))}</b> they’ve earned. About <b>{money(BigInt(canceling.deposit) - earned, unitOf(canceling.token))}</b> comes back to you now. This can’t be undone.</p>
          </Confirm>
        )}
        {leaving && (
          <Confirm title={`Leave ${leaving.title || "this pool"}?`} action="Leave and take it back" keep="Keep backing it" onClose={() => setLeaving(null)}
                   onConfirm={() => act(() => leave({ caller: address, poolId: leaving.id }), "You left, and your unspent share is back in your wallet")}>
            <p>About <b>{money(poolReturn(leaving, nowSec()), unitOf(leaving.token))}</b> of your <b>{money(leaving.mine, unitOf(leaving.token))}</b> comes back to you now. The rest has already been earned. Other backers aren’t affected.</p>
          </Confirm>
        )}
      </main>
    </div>
  );
}
