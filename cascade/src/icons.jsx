import React from "react";

// One family: 24px grid, 2px round strokes, and one solid shape per icon (.f)
// that takes the accent colour.
const make = (body) => function Icon({ size = 20, className = "" }) {
  return (
    <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
         strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{body}</svg>
  );
};

export const StreamIcon = make(<><circle className="f" cx="5" cy="7" r="2.6" /><path d="M10 7c3 0 2 5 5 5h6M3 17c3 0 3-3 6-3s2 4 5 4h7" /></>);
export const PoolIcon = make(<><path className="f" d="M5 13c2-1.5 4-1.5 7 0s5 1.5 7 0v4a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z" /><path d="M5 7v10a4 4 0 0 0 4 4h6a4 4 0 0 0 4-4V7M3 7h18" /></>);
export const ActivityIcon = make(<><path d="M3 12h4l3-8 4 16 3-8h4" /><circle className="f" cx="21" cy="12" r="1.5" /></>);
export const GiftIcon = make(<><rect className="f" x="4" y="11" width="16" height="10" rx="2" /><path d="M3 8h18v3H3zM12 8v13" /><path className="lid" d="M12 8C9 8 7 6.5 7 5s2.5-2 5 3c2.5-5 5-4.5 5-3s-2 3-5 3" /></>);
export const PayslipIcon = make(<><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z" /><path d="M9 8h6" /><circle className="f" cx="12" cy="13" r="2.5" /></>);
export const RepeatIcon = make(<><path d="M4 11a8 8 0 0 1 14-4l2 2M20 13a8 8 0 0 1-14 4l-2-2" /><path d="M20 4v5h-5M4 20v-5h5" /><circle className="f" cx="12" cy="12" r="2" /></>);
export const VestIcon = make(<><rect className="f" x="5" y="11" width="14" height="10" rx="3" /><path className="lid" d="M8 11V8a4 4 0 0 1 8 0v3" /><path d="M12 15v2" /></>);
export const GrantIcon = make(<><path d="M12 21v-9" /><path className="f" d="M12 12c0-5 3-8 8-8 0 5-3 8-8 8z" /><path d="M12 15c0-4-3-6-7-6 0 4 3 6 7 6zM7 21h10" /></>);
export const CustomIcon = make(<><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle className="f" cx="16" cy="7" r="2.5" /><circle className="f" cx="8" cy="17" r="2.5" /></>);
export const BillIcon = make(<><path className="f" d="M12 12V3a9 9 0 0 1 9 9z" /><path d="M9 4.5A9 9 0 1 0 19.5 15H9z" /></>);
export const WalletIcon = make(<><path d="M18 7V5a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h13a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a3 3 0 0 1-3-3V6" /><circle className="f" cx="16.5" cy="15" r="1.5" /></>);
export const CopyIcon = make(<><rect className="f" x="9" y="9" width="12" height="12" rx="3" /><path d="M5 15a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2" /></>);
export const CheckIcon = make(<path className="draw" pathLength="1" d="M4 12.5l5.5 5.5L20 7" />);
export const PlusIcon = make(<path d="M12 5v14M5 12h14" />);
export const DownIcon = make(<><path d="M12 3v11M7 10l5 5 5-5" /><path d="M4 20h16" /></>);
export const StopIcon = make(<><circle cx="12" cy="12" r="9" /><rect className="f" x="9" y="9" width="6" height="6" rx="1" /></>);
export const OutIcon = make(<path d="M7 17 17 7M9 7h8v8" />);
export const SwapIcon = make(<path d="M4 8h15l-4-4M20 16H5l4 4" />);
export const NetworkIcon = make(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18" /></>);
export const PowerIcon = make(<><path d="M12 3v9" /><path d="M6.5 7a8 8 0 1 0 11 0" /></>);
export const DropIcon = make(<path className="f" d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z" />);
export const BackIcon = make(<path d="M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3" />);

export const KIND_ICONS = { 0: CustomIcon, 1: PayslipIcon, 2: RepeatIcon, 3: VestIcon, 4: GrantIcon };
