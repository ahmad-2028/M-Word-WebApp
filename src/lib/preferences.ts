export interface UserPreferences {
  soundEffects: boolean;
  haptics: boolean;
  reducedMotion: boolean;
  showKeyboardHints: boolean;
  autoFocusInput: boolean;
}

const PREFS_KEY = "m-word-preferences";

export const DEFAULT_PREFERENCES: UserPreferences = {
  soundEffects: true,
  haptics: true,
  reducedMotion: false,
  showKeyboardHints: true,
  autoFocusInput: true,
};

export function loadPreferences(): UserPreferences {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return { ...DEFAULT_PREFERENCES, ...parsed };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: UserPreferences): void {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.reducedMotion = prefs.reducedMotion ? "true" : "false";
  }
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
