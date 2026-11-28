'use client';

import { useState } from 'react';

/**
 * Local editable state that re-initialises whenever `source` changes (e.g. fresh server data), using React's
 * "adjust state while rendering" pattern instead of a setState-in-effect cascade.
 */
export function useSyncedState<T, S>(source: T, map: (t: T) => S): [S, (s: S) => void] {
  const [prev, setPrev] = useState(source);
  const [state, setState] = useState<S>(() => map(source));
  if (source !== prev) {
    setPrev(source);
    setState(map(source));
  }
  return [state, setState];
}
