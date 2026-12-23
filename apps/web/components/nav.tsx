"use client";
import { PLAY_REPLAY } from "./replay";

export const Nav = () => (
  <header className="nav">
    <a className="logo" href="/">Keel</a>
    <nav aria-label="Main">
      <a className="navlink" href="/#replay" onClick={() => window.dispatchEvent(new Event(PLAY_REPLAY))}>Replay</a>
      <a className="navlink" href="/docs">Docs</a>
      <a className="btn pri" href="/#try">Try the attack</a>
    </nav>
  </header>
);
