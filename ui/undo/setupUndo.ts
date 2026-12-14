// Keyboard shortcuts: Ctrl/Cmd+Z undoes, M hides or shows the side cards and the tables (outside form inputs).
import type { AppState } from "../state";

export function setupUndo(state: AppState): () => void {
  const onKey = (ev: KeyboardEvent) => {
    const target = ev.target as HTMLElement | null;
    if (target && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z" && !ev.shiftKey) {
      ev.preventDefault();
      state.undo();
    } else if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.key.toLowerCase() === "m") {
      ev.preventDefault();
      state.toggleMaximise();
    }
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}
