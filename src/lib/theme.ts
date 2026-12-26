export type BackgroundThemeId =
  | 'slate'
  | 'ledger'
  | 'teal-mist'
  | 'warm-sand'
  | 'midnight';

export interface BackgroundThemeOption {
  id: BackgroundThemeId;
  label: string;
  description: string;
  canvasClass: string;
  swatchClass: string;
  isDarkChrome: boolean;
}

export const BACKGROUND_THEME_STORAGE_KEY = 'banksheet_bg_theme';

export const BACKGROUND_THEMES: BackgroundThemeOption[] = [
  {
    id: 'slate',
    label: 'Bersih',
    description: 'Latar netral terang standar',
    canvasClass: 'bg-theme-slate',
    swatchClass: 'bg-slate-100 border-slate-300',
    isDarkChrome: false,
  },
  {
    id: 'ledger',
    label: 'Kertas Ledger',
    description: 'Pola titik halus seperti buku kas',
    canvasClass: 'bg-theme-ledger',
    swatchClass: 'bg-slate-200 border-slate-400',
    isDarkChrome: false,
  },
  {
    id: 'teal-mist',
    label: 'Teal Lembut',
    description: 'Nuansa teal sejuk yang tenang',
    canvasClass: 'bg-theme-teal-mist',
    swatchClass: 'bg-teal-100 border-teal-400',
    isDarkChrome: false,
  },
  {
    id: 'warm-sand',
    label: 'Krem Kertas',
    description: 'Latar kertas hangat ramah mata',
    canvasClass: 'bg-theme-warm-sand',
    swatchClass: 'bg-stone-200 border-stone-400',
    isDarkChrome: false,
  },
  {
    id: 'midnight',
    label: 'Kanvas Gelap',
    description: 'Latar gelap kontras untuk fokus data',
    canvasClass: 'bg-theme-midnight',
    swatchClass: 'bg-slate-900 border-slate-600',
    isDarkChrome: true,
  },
];

export function loadSavedBackgroundTheme(): BackgroundThemeId {
  try {
    const raw = localStorage.getItem(BACKGROUND_THEME_STORAGE_KEY);
    if (
      raw &&
      BACKGROUND_THEMES.some((option) => option.id === raw)
    ) {
      return raw as BackgroundThemeId;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'slate';
}

export function saveBackgroundTheme(themeId: BackgroundThemeId): void {
  try {
    localStorage.setItem(BACKGROUND_THEME_STORAGE_KEY, themeId);
  } catch {
    // Ignore storage write errors
  }
}

export function getBackgroundTheme(
  themeId: BackgroundThemeId
): BackgroundThemeOption {
  return (
    BACKGROUND_THEMES.find((option) => option.id === themeId) ??
    BACKGROUND_THEMES[0]
  );
}
