"use client";
import { useRef, useState, type FormEvent } from "react";
import { useCheck } from "@/lib/api";
import { readTyped, type Problems, type Typed } from "@/lib/check-numbers";
import { price } from "@/lib/format";
import { Verdict } from "./bits";

const FIELDS: { name: keyof Typed; label: string; optional?: boolean }[] = [
  { name: "market", label: "Market price (USD)" },
  { name: "worth", label: "What it's worth (USD)" },
  { name: "marketHours", label: "Hours since the last trade", optional: true },
  { name: "worthHours", label: "Hours since its value was published", optional: true },
];
const EMPTY: Typed = { market: "", worth: "", marketHours: "", worthHours: "" };

/** Ask the real contract about any two numbers. Sends no transaction. */
export function TryNumbers({ attack }: { attack: { market: string; worth: string } }) {
  const [typed, setTyped] = useState(EMPTY);
  const [problems, setProblems] = useState<Problems>({});
  const form = useRef<HTMLFormElement>(null);
  const check = useCheck();

  const ask = (e: FormEvent) => {
    e.preventDefault();
    if (check.isPending) return;
    const read = readTyped(typed);
    if ("problems" in read) {
      setProblems(read.problems);
      const first = FIELDS.find((f) => read.problems[f.name]);
      if (first) form.current?.querySelector<HTMLInputElement>(`[name=${first.name}]`)?.focus();
      return;
    }
    setProblems({});
    check.mutate(read.input);
  };

  const asked = check.variables;
  return (
    <details className="more">
      <summary>Try your own numbers</summary>
      <form className="ask" ref={form} onSubmit={ask} noValidate>
        {FIELDS.map(({ name, label, optional }) => (
          <div key={name}>
            <label htmlFor={`ask-${name}`}>{label}{optional && <small> (optional)</small>}</label>
            <input
              id={`ask-${name}`} name={name} inputMode="decimal" autoComplete="off" value={typed[name]}
              aria-invalid={problems[name] !== undefined} aria-describedby={problems[name] && `ask-${name}-problem`}
              onChange={(e) => {
                setTyped({ ...typed, [name]: e.target.value });
                setProblems({ ...problems, [name]: undefined });
              }}
            />
            {problems[name] && <small id={`ask-${name}-problem`}>{problems[name]}</small>}
          </div>
        ))}
        <div className="cta">
          <button className="btn pri" type="submit" aria-disabled={check.isPending}>Ask Keel</button>
          <button
            className="textbtn" type="button"
            onClick={() => { setTyped({ ...EMPTY, ...attack }); setProblems({}); }}
          >
            Use the attack&apos;s numbers
          </button>
        </div>
      </form>
      <div className="answer" role="status">
        {check.isPending ? <p className="doing"><i aria-hidden />Asking the contract…</p>
          : check.isError ? <p><b>Keel couldn&apos;t answer.</b> {check.error.message}</p>
            : check.data && asked && (
              <>
                <p className="s">For {price(asked.marketUsd)} against {price(asked.navUsd)}:</p>
                <Verdict verdict={check.data} />
              </>
            )}
      </div>
      <p className="s">This asks the Keel contract on Stellar testnet. It sends no transaction.</p>
    </details>
  );
}
