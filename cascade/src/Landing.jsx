import React, { useEffect, useRef, useState } from "react";
import { PoolDemo, StreamDemo } from "./Demos.jsx";
import HeroArt from "./HeroArt.jsx";
import { POOL_CONTRACT_ID, STREAM_CONTRACT_ID } from "./config.js";
import { loadCounts } from "./data.js";
import {
  BillIcon, GiftIcon, GrantIcon, OutIcon, PayslipIcon, RepeatIcon, VestIcon,
} from "./icons.jsx";
import { Logo, Ribbon, useOnScreen } from "./ui.jsx";

const REPO = "https://github.com/HarshKochar9008/cascade";
const contractUrl = (id) => `https://stellar.expert/explorer/testnet/contract/${id}`;

const pool = { view: "new", mode: "pool" };
const stream = (kind) => ({ view: "new", mode: "stream", kind });
// Each one opens the matching form, already filled in.
const USES = [
  ["Group gifts", "Everyone chips in, one person gets it", GiftIcon, pool],
  ["Payroll", "Wages that arrive all month long", PayslipIcon, stream(1)],
  ["Shared bills", "Nobody fronts the money", BillIcon, pool],
  ["Subscriptions", "Pay for the days you actually use", RepeatIcon, stream(2)],
  ["Vesting", "Locked first, then a little every second", VestIcon, stream(3)],
  ["Grants", "Funding that stops if the work does", GrantIcon, stream(4)],
];

const Badge = () => (
  <a className="badge" href="#top" aria-label="Back to top"><svg viewBox="0 0 120 120" aria-hidden="true">
    <circle cx="60" cy="60" r="60" />
    <defs><path id="ring" d="M60 60m-46 0a46 46 0 1 1 92 0a46 46 0 1 1-92 0" /></defs>
    <circle cx="60" cy="60" r="38" fill="none" stroke="#3d3d3d" />
    <text className="badge-text"><textPath href="#ring" textLength="282">Cascade  Cascade  Cascade  Cascade  </textPath></text>
    <circle cx="58" cy="62" r="25" fill="#7a1cf7" /><circle cx="60" cy="60" r="25" fill="#c8f902" />
    <g transform="translate(60 60)" color="#000"><Ribbon size={34} /></g>
  </svg></a>
);

const plural = (n, word) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

function Counts() {
  const [counts, setCounts] = useState(null);
  useEffect(() => {
    loadCounts().then(setCounts).catch((e) => console.warn("Counts unavailable:", e.message));
  }, []);
  return (
    <div className="counts">
      <strong>{counts ? (counts.pools + counts.streams).toLocaleString("en-US") : "–"}</strong>
      <p>{counts
        ? <>payments opened on Stellar testnet: {plural(counts.pools, "pool")} and {plural(counts.streams, "stream")}</>
        : "payments opened on Stellar testnet"}</p>
    </div>
  );
}

// Who can move the money: the two people, through the contract. Not us.
function Custody() {
  const [ref, visible] = useOnScreen(0.5);
  return (
    <svg ref={ref} className={`custody${visible ? " on" : ""}`} viewBox="0 0 600 300" role="img"
         aria-label="Money goes from you, through the contract, to them. Cascade has no connection to it.">
      <path className="wire" d="M92 90H250M350 90H508" />
      <path className="wire-flow" d="M92 90H250M350 90H508" />
      <path className="wire-cut" pathLength="100" d="M300 250V212" />
      <g className="cut"><path d="M286 176l28 24M314 176l-28 24" /></g>
      <circle cx="56" cy="90" r="38" fill="#fff" /><text x="56" y="96" className="dark">You</text>
      <circle cx="544" cy="90" r="38" fill="#fff" /><text x="544" y="96" className="dark">Them</text>
      <rect x="246" y="42" width="108" height="100" rx="24" fill="#c8f902" />
      <path className="shackle" d="M278 44V26a22 22 0 0 1 44 0v18" /><text x="300" y="98" className="dark">Contract</text>
      <rect x="236" y="250" width="128" height="44" rx="22" fill="none" stroke="#5a5a5a" strokeWidth="2" strokeDasharray="6 7" /><text x="300" y="277">Cascade</text>
    </svg>
  );
}

export default function Landing({ go, address, onConnect, onDemo }) {
  const hero = useRef(null);
  // The artwork leans towards the cursor; CSS decides how far each layer moves.
  const lean = (e) => {
    if (e.pointerType !== "mouse") return;
    const box = hero.current.getBoundingClientRect();
    hero.current.style.setProperty("--mx", ((e.clientX - box.left) / box.width - 0.5).toFixed(3));
    hero.current.style.setProperty("--my", ((e.clientY - box.top) / box.height - 0.5).toFixed(3));
  };
  return (
    <>
      <header className="nav">
        <a className="logo" href="#top"><Logo /></a>
        <nav aria-label="Page">
          <a href="#pools">Pools</a><a href="#streams">Streams</a><a href="#uses">Uses</a><a href="#trust">Safety</a>
        </nav>
        <button className="btn lime" onClick={address ? () => go({ view: "streams" }) : onConnect}>
          {address ? "Open the app" : "Connect wallet"}
        </button>
      </header>
      <section className="hero" ref={hero} onPointerMove={lean}>
        <div className="hero-copy">
          <h1>
            <span><i>Your money,</i></span>{" "}
            <span><i><b>pooled &amp;</b></i></span>{" "}
            <span><i><b>streamed</b> live</i></span>
          </h1>
          <div className="hero-act">
            <p>Collect from a group, or pay someone by the second. A Stellar contract holds the funds, so nobody has to.</p>
            <button className="btn lime" onClick={() => go({ view: "streams" })}>Get started</button>
          </div>
          <hr />
          <div className="hero-foot">
            <Counts />
            <div className="chips">
              {USES.slice(0, 4).map(([label, , Icon, route]) => (
                <button key={label} className={route.mode} onClick={() => go(route)}><Icon />{label}</button>
              ))}
            </div>
          </div>
        </div>
        <div className="hero-art"><HeroArt /></div>
      </section>

      <section className="explain">
        <article className="slab pool" id="pools">
          <h2><b>Pools</b> collect from a group</h2>
          <PoolDemo />
          <button className="more" onClick={() => go(pool)}>Start a real pool<OutIcon /></button>
        </article>
        <article className="slab stream" id="streams">
          <h2><b>Streams</b> pay by the second</h2>
          <StreamDemo />
          <button className="more" onClick={() => go(stream(1))}>Start a real stream<OutIcon /></button>
        </article>
      </section>

      <section className="uses" id="uses">
        <h2>Pick one and <b>it’s set up for you</b></h2>
        <ul>
          {USES.map(([label, note, Icon, route]) => (
            <li key={label}>
              <button className={route.mode} onClick={() => go(route)}>
                <Icon size={40} /><span>{label}</span><small>{note}</small><OutIcon size={28} className="go" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="trust" id="trust">
        <div>
          <h2>The contract holds the money. <b>We can’t touch it.</b></h2>
          <p>The rules are enforced on-chain and the code is public. Cascade runs on Stellar testnet, so everything here uses free test XLM.</p>
          <div className="actions">
            <button className="btn lime" onClick={onDemo}>Try it with sample data</button>
            <a className="btn line" href={REPO} target="_blank" rel="noreferrer">Read the code</a>
          </div>
        </div>
        <Custody />
      </section>

      <Badge />
      <footer className="foot">
        <span className="logo"><Logo /></span>
        <nav aria-label="Contracts and code">
          <a href={contractUrl(POOL_CONTRACT_ID)} target="_blank" rel="noreferrer">Pool contract</a>
          <a href={contractUrl(STREAM_CONTRACT_ID)} target="_blank" rel="noreferrer">Stream contract</a>
          <a href={REPO} target="_blank" rel="noreferrer">GitHub</a>
        </nav>
      </footer>
    </>
  );
}
