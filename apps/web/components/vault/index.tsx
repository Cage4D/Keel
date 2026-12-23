"use client";
import { useEffect, useRef } from "react";

/**
 * Runs before the first paint, so the page is laid out for the vault from the start or not at all.
 * A browser that would have to draw the 3D without a graphics card gets the still page.
 * `data-vault` is "wait" while the 3D loads, "on" once it draws, and missing on the still page.
 */
const DECIDE = `try{
const gl=document.createElement("canvas").getContext("webgl2",{failIfMajorPerformanceCaveat:true});
const info=gl.getExtension("WEBGL_debug_renderer_info");
const card=gl.getParameter(info?info.UNMASKED_RENDERER_WEBGL:gl.RENDERER);
if(!/swiftshader|llvmpipe|software|basic render/i.test(card))document.documentElement.dataset.vault="wait"
}catch(e){}`;

/** The vault behind the page. Decoration only: everything it shows is also in the text. */
export function VaultStage() {
  const stage = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (!root.dataset.vault) return;
    let stop: (() => void) | undefined;
    const leaving = new AbortController();
    const { signal } = leaving;

    const still = () => {
      stop?.();
      stop = undefined;
      leaving.abort();
      // The still page is shorter, so keep the section someone is reading in view.
      const reading = [...document.querySelectorAll("section[data-key]")]
        .findLast((s) => s.getBoundingClientRect().top <= innerHeight / 2);
      delete root.dataset.vault;
      if (scrollY > 0) reading?.scrollIntoView({ behavior: "instant" });
    };

    import("./engine")
      .then(({ startVault }) => startVault(stage.current!, layer.current!, still, signal))
      .then((end) => {
        if (signal.aborted) return end?.();
        stop = end;
        root.dataset.vault = "on";
      })
      .catch((error: unknown) => {
        console.warn("The 3D vault didn't start, so the page shows still pictures.", error);
        if (!signal.aborted) still();
      });

    return () => {
      leaving.abort();
      stop?.();
      if (root.dataset.vault) root.dataset.vault = "wait";
    };
  }, []);

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: DECIDE }} />
      <div className="stage" ref={stage} aria-hidden />
      <div className="chips" ref={layer} aria-hidden />
    </>
  );
}
