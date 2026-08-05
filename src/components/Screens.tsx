import { useEffect, useState, type ReactNode } from "react";
import { audio } from "../game/audio";
import { APP_VERSION } from "../game/version";
import { CircleButton, Segmented, StatRow, WoodButton, WoodPanel, WoodSlider } from "./ui";
import type { Difficulty, GameSettings } from "../game/storage";

/* ------------------------------------------------------------------ Branding */
export function Branding() {
  return (
    <div className="safe-x safe-b pointer-events-none absolute inset-x-0 bottom-0 z-30 flex items-end justify-between px-3 pb-2 text-[10px] leading-tight sm:text-[11px]">
      <div className="font-display text-[#ffe9b6]/85 drop-shadow-[0_2px_2px_rgba(0,0,0,0.8)]">
        <div>© All Rights Reserved</div>
        <div className="opacity-90">Developed by Engineer Sahil</div>
      </div>
      <div className="font-display text-[#ffe9b6]/85 drop-shadow-[0_2px_2px_rgba(0,0,0,0.8)]">
        Version {APP_VERSION}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ HUD */
export function Hud({ coins, score, best }: { coins: number; score: number; best: number }) {
  return (
    <div className="safe-x safe-t pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-2 sm:p-3">
      <HudChip icon="🪙" value={coins} tone="gold" />
      <div className="flex flex-col items-center">
        <div
          className="rounded-xl px-4 py-1 font-display text-[clamp(18px,5vw,30px)] leading-none text-[#fff3c9]"
          style={{
            background: "linear-gradient(180deg,rgba(28,72,42,0.92),rgba(11,43,22,0.92))",
            boxShadow: "0 0 0 3px #c9911f, 0 4px 12px rgba(0,0,0,0.45), inset 0 2px 0 rgba(255,255,255,0.12)",
            textShadow: "0 2px 0 rgba(0,0,0,0.55)",
          }}
        >
          {score.toLocaleString()}
        </div>
        <span className="mt-0.5 font-display text-[9px] tracking-[0.2em] text-[#ffe9b6]/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
          SCORE
        </span>
      </div>
      <HudChip icon="🏆" value={best} tone="green" />
    </div>
  );
}

function HudChip({ icon, value, tone }: { icon: string; value: number; tone: "gold" | "green" }) {
  return (
    <div
      className="flex items-center gap-1.5 rounded-full px-3 py-1 font-display text-[clamp(12px,3.4vw,18px)] text-[#fff3c9]"
      style={{
        background:
          tone === "gold"
            ? "linear-gradient(180deg,rgba(122,70,16,0.92),rgba(70,38,6,0.92))"
            : "linear-gradient(180deg,rgba(28,72,42,0.92),rgba(11,43,22,0.92))",
        boxShadow: "0 0 0 2.5px #c9911f, 0 3px 10px rgba(0,0,0,0.4), inset 0 2px 0 rgba(255,255,255,0.12)",
        textShadow: "0 2px 0 rgba(0,0,0,0.55)",
      }}
    >
      <span className="text-[15px] leading-none">{icon}</span>
      {value.toLocaleString()}
    </div>
  );
}

/* ------------------------------------------------------------------ Main menu */
export function MainMenu({
  best,
  coins,
  onPlay,
  onSettings,
  onQuit,
}: {
  best: number;
  coins: number;
  onPlay: () => void;
  onSettings: () => void;
  onQuit: () => void;
}) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFullscreen = () => {
    audio.init();
    audio.click();
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen().catch(() => {});
  };

  return (
    <Overlay>
      <div className="safe-t fixed right-3 top-3 z-40">
        <CircleButton
          label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          onClick={toggleFullscreen}
          className="h-10 w-10 text-[15px]"
        >
          {isFullscreen ? "⤡" : "⛶"}
        </CircleButton>
      </div>
      <div className="flex w-full flex-col items-center gap-3">
        <div className="float-soft relative">
          <div
            className="wood-dark gold-frame relative rounded-2xl px-6 py-3 text-center"
            style={{ transform: "rotate(-1.2deg)" }}
          >
            <div className="font-display text-emboss text-[clamp(26px,8vw,52px)] leading-none">SHAKA</div>
            <div className="font-display text-[clamp(14px,4.6vw,26px)] leading-none tracking-[0.35em] text-[#8ff0a4] drop-shadow-[0_2px_0_rgba(0,0,0,0.6)]">
              SURVIVAL
            </div>
          </div>
        </div>

        <WoodPanel width="w-[min(90vw,360px)]">
          <div className="flex flex-col gap-2.5">
            <div className="flex gap-2">
              <MiniStat icon="🏆" label="BEST" value={best.toLocaleString()} />
              <MiniStat icon="🪙" label="COINS" value={coins.toLocaleString()} />
            </div>
            <WoodButton variant="green" size="lg" onClick={onPlay} className="shine overflow-hidden">
              ▶ PLAY
            </WoodButton>
            <WoodButton variant="gold" onClick={onSettings}>
              ⚙ SETTINGS
            </WoodButton>
            <WoodButton variant="red" onClick={onQuit}>
              ✕ QUIT
            </WoodButton>
          </div>
        </WoodPanel>

        <div className="font-display text-[clamp(9px,2.6vw,12px)] tracking-wide text-[#e9ffd9]/85 drop-shadow-[0_2px_3px_rgba(0,0,0,0.9)]">
          TAP / SPACE = JUMP · SWIPE DOWN / ↓ = SLIDE · ESC = PAUSE
        </div>
      </div>
    </Overlay>
  );
}

function MiniStat({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <div
      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5"
      style={{
        background: "linear-gradient(180deg,rgba(60,32,10,0.55),rgba(30,16,4,0.6))",
        boxShadow: "inset 0 2px 6px rgba(0,0,0,0.55), 0 0 0 2px rgba(201,145,31,0.65)",
      }}
    >
      <span className="text-[14px]">{icon}</span>
      <span className="font-display text-[10px] tracking-widest text-[#f6dda8]">{label}</span>
      <span className="font-display text-[clamp(12px,3.4vw,16px)] text-[#ffd766]">{value}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ Settings */
export function SettingsPanel({
  settings,
  onChange,
  onBack,
}: {
  settings: GameSettings;
  onChange: (patch: Partial<GameSettings>) => void;
  onBack: () => void;
}) {
  return (
    <Overlay>
      <WoodPanel title="OPTIONS" width="w-[min(92vw,400px)]" onClose={onBack}>
        <WoodSlider
          label="MUSIC"
          value={settings.musicVolume}
          onChange={(v) => onChange({ musicVolume: v })}
          color="green"
        />
        <WoodSlider
          label="SOUND"
          value={settings.soundVolume}
          onChange={(v) => onChange({ soundVolume: v })}
          color="gold"
        />
        <Segmented<Difficulty>
          label="DIFFICULTY"
          value={settings.difficulty}
          onChange={(v) => onChange({ difficulty: v })}
          options={[
            { value: "easy", label: "EASY" },
            { value: "medium", label: "MEDIUM" },
            { value: "hard", label: "HARD" },
          ]}
          colors={{ easy: "green", medium: "gold", hard: "red" }}
        />
        <WoodSlider
          label="GAME SPEED"
          value={(settings.gameSpeed - 0.8) / 0.6}
          onChange={(v) => onChange({ gameSpeed: Math.round((0.8 + v * 0.6) * 20) / 20 })}
          color="gold"
          format={(v) => `${(0.8 + v * 0.6).toFixed(2)}×`}
        />
        <div className="mt-3">
          <WoodButton variant="wood" onClick={onBack}>
            ⬅ BACK
          </WoodButton>
        </div>
      </WoodPanel>
    </Overlay>
  );
}

/* ------------------------------------------------------------------ Pause */
export function PausePanel({
  onResume,
  onRestart,
  onSettings,
  onMenu,
}: {
  onResume: () => void;
  onRestart: () => void;
  onSettings: () => void;
  onMenu: () => void;
}) {
  return (
    <Overlay>
      <WoodPanel title="PAUSED" width="w-[min(88vw,340px)]" onClose={onResume}>
        <div className="flex flex-col gap-2.5">
          <WoodButton variant="green" size="lg" onClick={onResume}>
            ▶ RESUME
          </WoodButton>
          <WoodButton variant="wood" onClick={onRestart}>
            ⟳ RESTART
          </WoodButton>
          <WoodButton variant="gold" onClick={onSettings}>
            ⚙ OPTIONS
          </WoodButton>
          <WoodButton variant="red" onClick={onMenu}>
            ⌂ MAIN MENU
          </WoodButton>
        </div>
      </WoodPanel>
    </Overlay>
  );
}

/* ------------------------------------------------------------------ Game over */
export function GameOverPanel({
  score,
  coins,
  best,
  isNewBest,
  onRestart,
  onMenu,
}: {
  score: number;
  coins: number;
  best: number;
  isNewBest: boolean;
  onRestart: () => void;
  onMenu: () => void;
}) {
  return (
    <Overlay>
      <WoodPanel title="GAME OVER" width="w-[min(90vw,370px)]">
        {isNewBest && (
          <div className="mb-2 text-center font-display text-[clamp(12px,3.6vw,17px)] text-[#8ff0a4] drop-shadow-[0_2px_0_rgba(0,0,0,0.6)]">
            ★ NEW HIGH SCORE ★
          </div>
        )}
        <StatRow icon="🎯" label="FINAL SCORE" value={score.toLocaleString()} />
        <StatRow icon="🪙" label="COINS COLLECTED" value={coins.toLocaleString()} />
        <StatRow icon="🏆" label="BEST SCORE" value={best.toLocaleString()} />
        <div className="mt-3 flex flex-col gap-2.5">
          <WoodButton variant="green" size="lg" onClick={onRestart} className="shine overflow-hidden">
            ⟳ RESTART
          </WoodButton>
          <WoodButton variant="wood" onClick={onMenu}>
            ⌂ MAIN MENU
          </WoodButton>
        </div>
      </WoodPanel>
    </Overlay>
  );
}

/* ------------------------------------------------------------------ Quit */
export function QuitPanel({ onBack }: { onBack: () => void }) {
  return (
    <Overlay>
      <WoodPanel title="THANKS FOR PLAYING" width="w-[min(90vw,360px)]">
        <p className="mb-3 text-center font-display text-[clamp(12px,3.4vw,16px)] leading-relaxed text-[#ffe9b6]">
          SHAKA SURVIVAL v{APP_VERSION}
          <br />
          <span className="text-[#f6dda8]/85">You may now close this window.</span>
        </p>
        <WoodButton variant="green" onClick={onBack}>
          ⬅ BACK TO MENU
        </WoodButton>
      </WoodPanel>
    </Overlay>
  );
}

/* ------------------------------------------------------------------ Overlay shell */
function Overlay({ children }: { children: ReactNode }) {
  return (
    <div className="no-scrollbar absolute inset-0 z-30 flex items-center justify-center overflow-y-auto px-3 py-8">
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(ellipse at center, rgba(4,20,10,0.35), rgba(4,16,8,0.78))" }}
      />
      <div className="relative z-10 flex w-full flex-col items-center">{children}</div>
    </div>
  );
}

export function PauseButton({ onClick }: { onClick: () => void }) {
  return (
    <div className="safe-t absolute right-2 top-12 z-20 sm:right-3">
      <CircleButton label="Pause" onClick={onClick}>
        ❚❚
      </CircleButton>
    </div>
  );
}
