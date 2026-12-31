import { ShortcutBinding } from "./types";

export class ShortcutRegistry {
  private bindings = new Map<string, ShortcutBinding>();

  register(binding: ShortcutBinding): () => void {
    const normalizedKey = binding.key.toLowerCase();
    for (const [existingId, existing] of this.bindings.entries()) {
      if (
        existingId !== binding.id &&
        existing.context === binding.context &&
        existing.key.toLowerCase() === normalizedKey &&
        Boolean(existing.ctrl) === Boolean(binding.ctrl) &&
        Boolean(existing.alt) === Boolean(binding.alt) &&
        Boolean(existing.shift) === Boolean(binding.shift) &&
        Boolean(existing.meta) === Boolean(binding.meta)
      ) {
        console.warn(
          `[KeyboardShortcutManager] Conflict in "${binding.context}" context: "${binding.id}" replaces "${existingId}".`
        );
        this.bindings.delete(existingId);
      }
    }

    this.bindings.set(binding.id, binding);
    return () => {
      this.unregister(binding.id);
    };
  }

  unregister(id: string): void {
    this.bindings.delete(id);
  }

  getAll(): ShortcutBinding[] {
    return Array.from(this.bindings.values());
  }

  clear(): void {
    this.bindings.clear();
  }
}
