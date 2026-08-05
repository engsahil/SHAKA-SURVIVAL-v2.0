export type Difficulty = "easy" | "medium" | "hard";

export interface GameSettings {
  musicVolume: number; // 0..1
  soundVolume: number; // 0..1
  difficulty: Difficulty;
  gameSpeed: number; // 0.8 .. 1.4
}

export interface SaveData {
  highScore: number;
  totalCoins: number;
  settings: GameSettings;
}

const KEY = "shaka_survival_save_v1";

export const DEFAULT_SETTINGS: GameSettings = {
  musicVolume: 0.6,
  soundVolume: 0.8,
  difficulty: "medium",
  gameSpeed: 1,
};

const DEFAULT_SAVE: SaveData = {
  highScore: 0,
  totalCoins: 0,
  settings: { ...DEFAULT_SETTINGS },
};

const clamp01 = (n: unknown, fallback: number) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback;

export function loadSave(): SaveData {
  if (typeof localStorage === "undefined") return { ...DEFAULT_SAVE, settings: { ...DEFAULT_SETTINGS } };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SAVE, settings: { ...DEFAULT_SETTINGS } };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const s = (parsed.settings ?? {}) as Partial<GameSettings>;
    const difficulty: Difficulty =
      s.difficulty === "easy" || s.difficulty === "medium" || s.difficulty === "hard"
        ? s.difficulty
        : DEFAULT_SETTINGS.difficulty;
    return {
      highScore:
        typeof parsed.highScore === "number" && Number.isFinite(parsed.highScore)
          ? Math.max(0, Math.floor(parsed.highScore))
          : 0,
      totalCoins:
        typeof parsed.totalCoins === "number" && Number.isFinite(parsed.totalCoins)
          ? Math.max(0, Math.floor(parsed.totalCoins))
          : 0,
      settings: {
        musicVolume: clamp01(s.musicVolume, DEFAULT_SETTINGS.musicVolume),
        soundVolume: clamp01(s.soundVolume, DEFAULT_SETTINGS.soundVolume),
        difficulty,
        gameSpeed:
          typeof s.gameSpeed === "number" && Number.isFinite(s.gameSpeed)
            ? Math.min(1.4, Math.max(0.8, s.gameSpeed))
            : DEFAULT_SETTINGS.gameSpeed,
      },
    };
  } catch {
    return { ...DEFAULT_SAVE, settings: { ...DEFAULT_SETTINGS } };
  }
}

let writeTimer: number | null = null;
export function saveGame(data: SaveData) {
  if (typeof localStorage === "undefined") return;
  if (writeTimer !== null) window.clearTimeout(writeTimer);
  // Debounced write keeps slider dragging allocation-free & smooth.
  writeTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      /* storage disabled — game still fully playable */
    }
    writeTimer = null;
  }, 180);
}

export const DIFFICULTY_TUNING: Record<
  Difficulty,
  { startSpeed: number; maxSpeed: number; accel: number; gapScale: number; coinRate: number }
> = {
  easy: { startSpeed: 360, maxSpeed: 700, accel: 6.5, gapScale: 1.28, coinRate: 0.75 },
  medium: { startSpeed: 420, maxSpeed: 860, accel: 9, gapScale: 1.0, coinRate: 0.6 },
  hard: { startSpeed: 490, maxSpeed: 1010, accel: 12.5, gapScale: 0.84, coinRate: 0.5 },
};
