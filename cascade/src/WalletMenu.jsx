import React, { useEffect, useRef, useState } from "react";
import { USDC } from "./config.js";
import { money, short, xlm } from "./format.js";
import { CopyIcon, DropIcon, NetworkIcon, OutIcon, PlusIcon, PowerIcon, SwapIcon } from "./icons.jsx";
import { Avatar } from "./ui.jsx";

const LOW = 50_000_000n; // 5 XLM or USDC

export default function WalletMenu({ wallet, busy, onCopy, onFund, onUsdc, onDisconnect }) {
  const [open, setOpen] = useState(false);
  const [tip, setTip] = useState(null); // null, "network" or "account"
  const root = useRef(null);
  const { address, balance, rightNetwork } = wallet;

  useEffect(() => {
    if (!open) { setTip(null); return undefined; }
    const onDown = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      root.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  // A switch made in Freighter has arrived.
  useEffect(() => setTip(null), [address, rightNetwork]);

  const toggle = (name) => () => setTip(tip === name ? null : name);
  const run = (action) => () => { setOpen(false); action(); };
  return (
    <div className="wallet" ref={root}>
      <button className={`wallet-btn${rightNetwork ? "" : " bad"}`} aria-expanded={open} aria-controls="wallet-menu" onClick={() => setOpen(!open)}>
        <Avatar address={address} size={28} />{short(address)}
        <svg width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M1.5 1.5 6 6l4.5-4.5" /></svg>
      </button>
      {open && (
        <div className="menu" id="wallet-menu">
          <div className="menu-head">
            <strong>{balance === undefined ? "Checking balance…" : balance === null ? "0 XLM" : xlm(balance.total)}</strong>
            <p>{balance ? `${xlm(balance.spendable)} available to use` : balance === null ? "Not active on testnet yet" : ""}</p>
            {balance && balance.usdc !== null && <strong>{money(balance.usdc, "USDC")}</strong>}
            <p className={rightNetwork ? "" : "bad-text"}>{rightNetwork ? "Stellar testnet" : "Freighter is on the wrong network"}</p>
          </div>
          {!rightNetwork && <button aria-expanded={tip === "network"} onClick={toggle("network")}><NetworkIcon />Switch to Testnet</button>}
          {tip === "network" && <p className="menu-tip">Websites can’t change this for you. Open Freighter from your browser’s toolbar, open its network menu and pick Test Net. This page follows within a few seconds.</p>}
          <button onClick={run(onCopy)}><CopyIcon />Copy address</button>
          <a href={`https://stellar.expert/explorer/testnet/account/${address}`} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}><OutIcon />View on explorer</a>
          {(balance === null || (balance && balance.spendable < LOW)) && (
            <button disabled={busy} onClick={run(onFund)}><DropIcon />Get free test XLM</button>
          )}
          {USDC && balance && balance.usdc === null && <button disabled={busy} onClick={run(onUsdc)}><PlusIcon />Add USDC to this wallet</button>}
          {balance && balance.usdc !== null && balance.usdc < LOW && (
            <a href="https://faucet.circle.com/" target="_blank" rel="noreferrer" onClick={onCopy}><DropIcon />Get free test USDC</a>
          )}
          <button aria-expanded={tip === "account"} onClick={toggle("account")}><SwapIcon />Switch account</button>
          {tip === "account" && <p className="menu-tip">Open Freighter and pick another account. This page follows within a few seconds. If it disconnects, the new account needs your approval: press Connect wallet.</p>}
          <button onClick={run(onDisconnect)}><PowerIcon />Disconnect</button>
        </div>
      )}
    </div>
  );
}
