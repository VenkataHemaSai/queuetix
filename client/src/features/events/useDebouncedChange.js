import { useEffect, useLayoutEffect, useRef } from "react";

export function useDebouncedChange(commit, resetKey) {
  const pending = useRef(null);
  const action = useRef(commit);
  useLayoutEffect(() => {
    action.current = commit;
  }, [commit]);
  useEffect(() => () => clearTimeout(pending.current), [resetKey]);
  return (value, immediate = false) => {
    clearTimeout(pending.current);
    if (value === undefined) return;
    if (immediate) action.current(value);
    else pending.current = setTimeout(() => action.current(value), 320);
  };
}
