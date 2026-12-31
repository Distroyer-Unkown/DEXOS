export type ShortcutContext =
  | "modal"
  | "task_manager"
  | "app"
  | "desktop"
  | "global";

export const CONTEXT_PRIORITY: Record<ShortcutContext, number> = {
  modal: 500,
  task_manager: 400,
  app: 300,
  desktop: 200,
  global: 100,
};

export interface ShortcutBinding {
  id: string;
  key: string;
  code?: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  meta?: boolean;
  context: ShortcutContext;
  allowInInput?: boolean;
  preventDefault?: boolean;
  description: string;
  handler: (event: KeyboardEvent) => boolean | void;
}
