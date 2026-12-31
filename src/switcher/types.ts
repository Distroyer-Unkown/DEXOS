export interface OpenWindowCard {
  hwnd: number;
  title: string;
  app_name: string;
  is_minimized: boolean;
  is_active: boolean;
  preview_data_url: string | null;
}

export type SwitcherMode = "deck" | "expanded";
