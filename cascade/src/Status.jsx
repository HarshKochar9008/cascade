import React, { useEffect, useRef } from "react";
import { CheckIcon } from "./icons.jsx";

const ORDER = ["preparing", "signing", "confirming"];
const STAGES = {
  preparing: "Preparing your transaction…",
  signing: "Approve it in Freighter",
  confirming: "Confirming on Stellar…",
};

export const receiptUrl = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`;

// Progress while a payment is under way, then the outcome with its receipt.
export function Status({ stage, toast }) {
  const text = STAGES[stage];
  return (
    <div className="toast" role="status">
      {text ? <span><i className="steps" aria-hidden="true">{ORDER.map((s, i) => <i key={s} className={i < ORDER.indexOf(stage) ? "past" : s === stage ? "now" : ""} />)}</i>{text}</span>
        : toast && <span>{toast.hash && <CheckIcon size={22} />}{toast.text}{toast.hash && <a href={receiptUrl(toast.hash)} target="_blank" rel="noreferrer">View receipt</a>}</span>}
    </div>
  );
}

export function Confirm({ title, children, action, keep = "Keep it running", onConfirm, onClose }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="confirm-title">
      <h2 id="confirm-title">{title}</h2>
      {children}
      <div className="actions">
        <button className="btn lime" onClick={() => { ref.current.close(); onConfirm(); }}>{action}</button>
        <button className="btn line" onClick={() => ref.current.close()}>{keep}</button>
      </div>
    </dialog>
  );
}
