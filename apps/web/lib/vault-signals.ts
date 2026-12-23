/**
 * What the page tells the vault. The replay and the two-pool demo write here,
 * the engine listens, and nothing on the page waits for it.
 */
export type VaultSignals = {
  /** Where the replay player is, and whether it has reached the fake trade. Null until someone plays. */
  replay: { progress: number; attacked: boolean } | null;
  /** The real pools. Null until they load. `refused` is the run in which Keel last stopped Pool B. */
  pools: { pushed: boolean; paidA: boolean; paidB: boolean; refused: string | null } | null;
};

let current: VaultSignals = { replay: null, pools: null };
const listeners = new Set<(now: VaultSignals, before: VaultSignals) => void>();

export function tellVault(change: Partial<VaultSignals>) {
  const before = current;
  current = { ...current, ...change };
  for (const listen of listeners) listen(current, before);
}

export function onVaultSignals(listen: (now: VaultSignals, before: VaultSignals) => void) {
  listeners.add(listen);
  return () => void listeners.delete(listen);
}

export const vaultSignals = () => current;
