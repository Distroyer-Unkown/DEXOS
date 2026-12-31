import { useEffect } from "react";
import { dispatchShortcutEvent } from "./ShortcutDispatcher";
import { ShortcutRegistry } from "./ShortcutRegistry";
import { ShortcutBinding, ShortcutContext } from "./types";

class KeyboardShortcutManagerImpl {
  private registry = new ShortcutRegistry();
  private activeContexts = new Set<ShortcutContext>(["desktop", "global"]);
  private initialized = false;
  private lastDispatchStamp = -1;

  init(): void {
    if (this.initialized) return;
    this.initialized = true;
    window.addEventListener("keydown", this.onKeyDown, { capture: true });
    window.addEventListener("blur", this.onWindowBlur);
  }

  destroy(): void {
    if (!this.initialized) return;
    this.initialized = false;
    window.removeEventListener("keydown", this.onKeyDown, { capture: true });
    window.removeEventListener("blur", this.onWindowBlur);
    this.registry.clear();
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    // Guard against duplicate dispatch of the same native event
    if (event.timeStamp === this.lastDispatchStamp) return;
    this.lastDispatchStamp = event.timeStamp;

    dispatchShortcutEvent(event, this.registry.getAll(), this.activeContexts);
  };

  private onWindowBlur = (): void => {
    this.lastDispatchStamp = -1;
  };

  setContextActive(context: ShortcutContext, active: boolean): void {
    if (active) {
      this.activeContexts.add(context);
    } else {
      this.activeContexts.delete(context);
    }
  }

  register(binding: ShortcutBinding): () => void {
    this.init();
    return this.registry.register(binding);
  }

  registerMany(bindings: ShortcutBinding[]): () => void {
    this.init();
    const unsubs = bindings.map((b) => this.registry.register(b));
    return () => {
      for (const unsub of unsubs) unsub();
    };
  }
}

export const keyboardShortcutManager = new KeyboardShortcutManagerImpl();

export function useShortcutContext(
  context: ShortcutContext,
  active: boolean
): void {
  useEffect(() => {
    keyboardShortcutManager.setContextActive(context, active);
    return () => {
      keyboardShortcutManager.setContextActive(context, false);
    };
  }, [context, active]);
}

export function useShortcuts(
  bindings: ShortcutBinding[],
  deps: React.DependencyList
): void {
  useEffect(() => {
    return keyboardShortcutManager.registerMany(bindings);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
