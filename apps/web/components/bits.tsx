import type { KeelVerdict } from "@keel/shared";
import type { ReactNode } from "react";
import { gapText } from "@/lib/format";
import { testnetTx } from "@/lib/links";

export const SourceLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <a className="link" href={href} target="_blank" rel="noreferrer">
    {children}
    <span className="sr"> (opens in a new tab)</span>
  </a>
);

export const TxLink = ({ hash, children = "View transaction" }: { hash: string; children?: ReactNode }) => (
  <SourceLink href={testnetTx(hash)}>
    {children}
    <span className="sr"> on Stellar Expert</span>
  </SourceLink>
);

export const ErrorState = ({ message, onRetry, retry = "Retry" }: {
  message: string;
  onRetry: () => void;
  retry?: string;
}) => (
  <div className="problem" role="alert">
    <p>{message}</p>
    <button className="btn" onClick={onRetry}>{retry}</button>
  </div>
);

/** Keel's decision in words, never by colour alone. */
export const Verdict = ({ verdict: v }: { verdict: KeelVerdict }) => (
  <>
    <b>{v.decision === "ACCEPTED" && <span aria-hidden>✓ </span>}{v.summary}</b>
    {v.gapPct !== null && <small>{gapText(v.gapPct)}</small>}
  </>
);

/** Holds a value's place while it loads, so nothing moves when it arrives. */
export const Waiting = ({ width = "6ch" }: { width?: string }) => (
  <span className="waiting" style={{ width }}>
    <span className="sr">Loading</span>
  </span>
);

/** What each part of the vault stands for: a numbered list on phones, and everywhere without 3D. */
export const Labels = ({ items }: { items: { title: string; text: ReactNode }[] }) => (
  <ol className="keys">
    {items.map(({ title, text }) => (
      <li key={title}>
        <div>
          <b>{title}</b>
          <span>{text}</span>
        </div>
      </li>
    ))}
  </ol>
);
