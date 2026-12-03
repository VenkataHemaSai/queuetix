import { createContext, useContext, useRef, useEffect } from "react";
import { useBlocker } from "react-router-dom";
import { ConfirmDialog } from "./overlays.jsx";

const Editing = createContext(null);
export function UnsavedChangesProvider({ children }) {
  const dirty = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty.current && currentLocation.pathname !== nextLocation.pathname,
  );
  return (
    <Editing.Provider value={dirty}>
      {children}
      {blocker.state === "blocked" && (
        <ConfirmDialog
          open
          title="Leave this draft?"
          description="Changes since your last save will be lost."
          confirmLabel="Discard and leave"
          onClose={blocker.reset}
          onConfirm={blocker.proceed}
        />
      )}
    </Editing.Provider>
  );
}
export function useDraftGuard() {
  const shared = useContext(Editing);
  const local = useRef(false);
  const guard = shared ?? local;
  useEffect(() => {
    function warn(event) {
      if (guard.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => {
      guard.current = false;
      window.removeEventListener("beforeunload", warn);
    };
  }, [guard]);
  return guard;
}
