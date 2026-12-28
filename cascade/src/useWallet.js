import { useCallback, useEffect, useRef, useState } from "react";
import { connectWallet, getBalance, readWallet } from "./contract.js";

const POLL_MS = 2500;
const BALANCE_MS = 20_000;
// Freighter can't be told to forget a site, so remember a disconnect ourselves.
const OFF_KEY = "cascade:disconnected";

const isOff = () => localStorage.getItem(OFF_KEY) === "1";

// Follows Freighter: account and network changes made in the extension show up
// here within a few seconds, without a reload.
export function useWallet() {
  const [address, setAddress] = useState(null);
  const [rightNetwork, setRightNetwork] = useState(true);
  const [balance, setBalance] = useState(undefined); // undefined: unknown, null: no account yet
  const [connecting, setConnecting] = useState(false);
  const misses = useRef(0);
  const current = useRef(null);

  const use = useCallback((next) => {
    if (current.current === next) return;
    current.current = next;
    setBalance(undefined);
    setAddress(next);
  }, []);

  useEffect(() => {
    let timer;
    let stopped = false;
    const poll = async () => {
      if (!document.hidden && !isOff()) {
        const wallet = await readWallet().catch(() => null);
        if (stopped) return;
        if (wallet && !isOff()) {
          setRightNetwork(wallet.rightNetwork);
          // One empty answer can be the extension waking up; two means it's gone.
          misses.current = wallet.address ? 0 : misses.current + 1;
          if (wallet.address || misses.current >= 2) use(wallet.address);
        }
      }
      if (!stopped) timer = setTimeout(poll, POLL_MS);
    };
    void poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [use]);

  const refreshBalance = useCallback(async () => {
    const who = current.current;
    if (!who) return;
    try {
      const next = await getBalance(who);
      if (current.current === who) setBalance(next);
    } catch (e) {
      console.warn("Balance unavailable:", e.message);
    }
  }, []);

  useEffect(() => {
    if (!address) return undefined;
    void refreshBalance();
    const id = setInterval(() => { if (!document.hidden) void refreshBalance(); }, BALANCE_MS);
    return () => clearInterval(id);
  }, [address, refreshBalance]);

  const connect = useCallback(async () => {
    setConnecting(true);
    try {
      const next = await connectWallet();
      if (!next) throw new Error("Freighter didn't share an account. Unlock it and try again.");
      localStorage.removeItem(OFF_KEY);
      misses.current = 0;
      use(next);
      return next;
    } finally {
      setConnecting(false);
    }
  }, [use]);

  const disconnect = useCallback(() => {
    localStorage.setItem(OFF_KEY, "1");
    use(null);
  }, [use]);

  return { address, rightNetwork, balance, connecting, connect, disconnect, refreshBalance };
}
