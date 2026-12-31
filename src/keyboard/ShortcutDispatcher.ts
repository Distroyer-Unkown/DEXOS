import { CONTEXT_PRIORITY, ShortcutBinding, ShortcutContext } from "./types";

export function isTextInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (target.isContentEditable) return true;
  if (target.getAttribute("role") === "textbox") return true;
  if (target.closest(".monaco-editor, .CodeMirror, [contenteditable='true']")) {
    return true;
  }
  return false;
}

function matchesBinding(e: KeyboardEvent, b: ShortcutBinding): boolean {
  const keyMatch = b.code
    ? e.code.toLowerCase() === b.code.toLowerCase()
    : e.key.toLowerCase() === b.key.toLowerCase();
  if (!keyMatch) return false;

  if (Boolean(b.ctrl) !== e.ctrlKey) return false;
  if (Boolean(b.alt) !== e.altKey) return false;
  if (Boolean(b.shift) !== e.shiftKey) return false;
  if (Boolean(b.meta) !== e.metaKey) return false;
  return true;
}

export function dispatchShortcutEvent(
  event: KeyboardEvent,
  bindings: ShortcutBinding[],
  activeContexts: ReadonlySet<ShortcutContext>
): boolean {
  const inInput = isTextInputTarget(event.target);

  const candidates = bindings
    .filter((b) => activeContexts.has(b.context))
    .filter((b) => !inInput || Boolean(b.allowInInput))
    .filter((b) => matchesBinding(event, b))
    .sort((a, b) => CONTEXT_PRIORITY[b.context] - CONTEXT_PRIORITY[a.context]);

  for (const binding of candidates) {
    const handled = binding.handler(event);
    if (handled !== false) {
      if (binding.preventDefault !== false) {
        event.preventDefault();
        event.stopPropagation();
      }
      return true;
    }
  }

  return false;
}
