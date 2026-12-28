import React from "react";
import { CoinFace, INK, LIME, LIME_DK, VIOLET, VIOLET_DK } from "./HeroArt.jsx";
import { useOnScreen } from "./ui.jsx";

const Person = ({ x, fill, name }) => (
  <g transform={`translate(${x} 236)`}>
    <ellipse cy="44" rx="30" ry="7" fill="#250b52" />
    <circle r="40" fill={fill} />
    <path d="M-24 28a24 22 0 0 1 48 0A38 38 0 0 1-24 28z" fill="#fff" />
    <circle cy="-9" r="13" fill="#fff" />
    <circle r="40" fill="url(#safe-ball)" />
    <text y="86">{name}</text>
  </g>
);

// Raises a shape off the left face: outlined copies, then the side, then the front.
const Raised = ({ by, side, children }) => {
  const steps = Array.from({ length: by + 1 }, (_, i) => i);
  return (
    <>
      {steps.map((i) => <g key={i} transform={`translate(${-i} ${i})`} fill={INK} stroke={INK} strokeWidth="5">{children}</g>)}
      {steps.map((i) => <g key={i} transform={`translate(${-i} ${i})`} fill={side} stroke="none">{children}</g>)}
    </>
  );
};

const DOOR = <rect x="24" y="8" width="104" height="122" rx="14" />;
// Each copy turns on its own centre, so the raised side always faces the same way.
const SPOKES = <path className="safe-wheel" d="M-5-42a5 5 0 0 1 10 0V-5H42a5 5 0 0 1 0 10H5V42a5 5 0 0 1-10 0V5H-42a5 5 0 0 1 0-10H-5z" />;
const HUB = <circle r="25" />;

// Who can move the money: the two people, through the contract. Not us.
export default function SafeArt() {
  const [ref, visible] = useOnScreen(0.5);
  return (
    <svg ref={ref} className={`safe${visible ? " on" : ""}`} viewBox="0 0 640 410" role="img"
         aria-label="A coin goes from you into a safe locked by code, then out to them. Cascade has no key.">
      <linearGradient id="safe-top" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#edff9a" /><stop offset=".5" stopColor={LIME} /><stop offset="1" stopColor="#a5d600" /></linearGradient>
      <linearGradient id="safe-left" x1="0" y1="0" x2=".6" y2="1"><stop stopColor="#a463ff" /><stop offset=".5" stopColor={VIOLET} /><stop offset="1" stopColor="#4f0cb0" /></linearGradient>
      <linearGradient id="safe-right" x1="0" y1="0" x2=".5" y2="1"><stop stopColor="#fff" /><stop offset="1" stopColor="#b3a6d1" /></linearGradient>
      <linearGradient id="safe-door" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#8f3fff" /><stop offset="1" stopColor="#4408a0" /></linearGradient>
      <radialGradient id="safe-hub" cx=".35" cy=".3" r=".8"><stop stopColor="#f2ffb0" /><stop offset=".45" stopColor={LIME} /><stop offset="1" stopColor={LIME_DK} /></radialGradient>
      <radialGradient id="safe-ball" cx=".32" cy=".26" r=".8"><stop stopColor="#fff" stopOpacity=".45" /><stop offset=".45" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor={INK} stopOpacity=".55" /></radialGradient>

      <path d="M150 318L330 408 500 323 450 285z" fill="#250b52" />
      <path d="M186 312L330 384 470 314 450 290z" fill="#0d0320" />
      <path className="safe-path" d="M60 236C64 60 230-20 320 128M400 210C460 110 560 110 580 236" />
      <g className="safe-coin out"><CoinFace r={23} /></g>
      <g stroke={INK} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
        <path d="M204 296v22l26 13v-22zM290 339v22l26 13v-22zM424 306v22l-26 13v-22z" fill={VIOLET_DK} />
        <path d="M190 130L330 200V360L190 290z" fill="url(#safe-left)" />
        <path d="M330 200L450 140V300L330 360z" fill="url(#safe-right)" />
        <path d="M190 130L310 70 450 140 330 200z" fill="url(#safe-top)" />
        <path d="M211 130L310 80.5 429 140 330 189.5z" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="3" />
        <path d="M288 119L352 151" strokeWidth="17" />
        <path d="M287 124L349 155" stroke={LIME_DK} strokeWidth="4" />
        {/* The door lies in the plane of the left face. */}
        <g transform="matrix(1 .5 0 1 190 130)">
          <Raised by={12} side={VIOLET_DK}>{DOOR}</Raised>
          <g transform="translate(-12 12)">
            <g fill="url(#safe-door)" stroke="none">{DOOR}</g>
            <rect x="32" y="16" width="88" height="106" rx="8" fill="none" stroke="#c9a3ff" strokeOpacity=".55" strokeWidth="2.5" />
            <g transform="translate(76 69)">
              <Raised by={5} side={LIME_DK}>{SPOKES}</Raised>
              <g transform="translate(-5 5)" fill={LIME} stroke="none">{SPOKES}</g>
              <Raised by={12} side={LIME_DK}>{HUB}</Raised>
              <g transform="translate(-12 12)">
                <g fill="url(#safe-hub)" stroke="none">{HUB}</g>
                <path d="M-4 12L-3 1a8 8 0 1 1 6 0L4 12z" fill={INK} strokeWidth="2" />
              </g>
            </g>
          </g>
        </g>
      </g>
      <g className="safe-stamp" transform="matrix(1 -.5 0 1 330 200)">
        <text x="14" y="66">LOCKED</text><text x="14" y="90">BY</text><text x="14" y="114">CODE</text>
      </g>
      <g className="safe-coin in"><CoinFace r={23} /></g>
      <Person x={60} fill={LIME_DK} name="You" />
      <Person x={580} fill={VIOLET} name="Them" />
    </svg>
  );
}
