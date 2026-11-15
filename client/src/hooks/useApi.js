// Loads data from the server and tracks the three states every list has:
// loading, error, or data.
//
//   const { data, loading, error, reload } = useApi(() => api.get('/suppliers'), []);
//
// `deps` works like the dependency list of useEffect: when a value in it
// changes (for example the search text), the data is loaded again.
import { useCallback, useEffect, useRef, useState } from 'react';

export function useApi(load, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const [reloadCount, setReloadCount] = useState(0);
  // Keep the newest `load` function without making it a dependency.
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let cancelled = false; // ignore an answer that arrives after a newer request started
    setState((previous) => ({ ...previous, loading: true, error: null }));
    loadRef
      .current()
      .then((data) => {
        if (!cancelled) setState({ data, loading: false, error: null });
      })
      .catch((error) => {
        if (!cancelled) setState({ data: null, loading: false, error });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, reloadCount]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);
  return { ...state, reload };
}

// Returns `value`, but only after it has stopped changing for `delay` ms.
// Used for search boxes, so we do not send a request on every key press.
export function useDebounced(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
