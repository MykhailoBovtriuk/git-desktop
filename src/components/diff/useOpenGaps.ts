import { useCallback, useState } from 'react';

const NONE: ReadonlySet<string> = new Set();

/** Which gaps are expanded; all close when `owner`, the file on screen, changes. */
export function useOpenGaps(owner: string) {
  const [state, setState] = useState({ owner, open: NONE });
  const openGaps = state.owner === owner ? state.open : NONE;

  const toggleGap = useCallback(
    (id: string) =>
      setState(s => {
        const open = new Set(s.owner === owner ? s.open : NONE);
        if (!open.delete(id)) open.add(id);
        return { owner, open };
      }),
    [owner],
  );

  return { openGaps, toggleGap };
}
