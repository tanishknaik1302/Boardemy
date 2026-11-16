/**
 * Which engine does the solid maths. three.js draws everything; Manifold (WebAssembly) bakes groups
 * and makes the watertight solids for printing. Manifold loads asynchronously at start-up; until it
 * is ready (or if it fails to load) the three-bvh-csg fallback in geometry.ts is used.
 */
import { bakeGroupManifold, initManifold } from './csg-manifold';
import { setGroupBaker } from './geometry';

export type EngineState = 'loading' | 'ready' | 'failed';

let state: EngineState = 'loading';
let started: Promise<EngineState> | null = null;

/** Start loading Manifold (once). Resolves to 'ready' or 'failed'; never rejects. */
export function startShapeEngine(): Promise<EngineState> {
  started ??= initManifold().then(
    () => {
      setGroupBaker(bakeGroupManifold);
      return (state = 'ready');
    },
    (err) => {
      console.warn('Manifold could not load, so three-bvh-csg does the grouping instead.', err);
      setGroupBaker(null);
      return (state = 'failed');
    },
  );
  return started;
}

export const shapeEngineState = (): EngineState => state;

/** True when Manifold does the solid maths. */
export const manifoldInUse = (): boolean => state === 'ready';

/**
 * Wait until the engine has settled. While Manifold is still loading, `onWait` is called once so the
 * page can show a small "getting ready" note.
 */
export async function shapeEngineSettled(onWait?: () => void): Promise<EngineState> {
  if (state !== 'loading') return state;
  onWait?.();
  return startShapeEngine();
}
