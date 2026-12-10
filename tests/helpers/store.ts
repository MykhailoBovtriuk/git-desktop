import { vi } from 'vitest';

/** Makes a mocked zustand hook answer its selectors from `state`. */
export function serveState(hook: unknown, state: object): void {
  vi.mocked(hook as (sel?: (s: object) => unknown) => unknown).mockImplementation(sel =>
    sel ? sel(state) : state,
  );
}
