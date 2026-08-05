import { useCallback, useEffect, useRef, useState } from "react";
import GameCanvas from "./components/GameCanvas";
import {
  Branding,
  GameOverPanel,
  Hud,
  MainMenu,
  PauseButton,
  PausePanel,
  QuitPanel,
  SettingsPanel,
} from "./components/Screens";
import { audio } from "./game/audio";
import type { RunResult } from "./game/engine";
import { loadSave, saveGame, type GameSettings, type SaveData } from "./game/storage";
import { useInstallPrompt } from "./game/useInstallPrompt";
import InstallBanner from "./components/InstallBanner";

type Screen = "menu" | "settings" | "playing" | "paused" | "over" | "quit";

export default function App() {
  const [save, setSave] = useState<SaveData>(() => loadSave());
  const [screen, setScreen] = useState<Screen>("menu");
  const [settingsFrom, setSettingsFrom] = useState<"menu" | "paused">("menu");
  const [hud, setHud] = useState({ score: 0, coins: 0 });
  const [runToken, setRunToken] = useState(0);
  const [lastRun, setLastRun] = useState<RunResult>({ score: 0, coins: 0, meters: 0 });
  const [isNewBest, setIsNewBest] = useState(false);
  const saveRef = useRef(save);
  saveRef.current = save;
  const wantsPlayRef = useRef(false);
  const startRunRef = useRef<() => void>(() => {});

  /* ---------------- PWA "Play Now" shortcut ---------------- */
  useEffect(() => {
    try {
      wantsPlayRef.current = new URLSearchParams(window.location.search).get("play") === "1";
    } catch {
      /* malformed query — ignore */
    }
  }, []);

  const { canInstall, promptInstall, dismissInstall } = useInstallPrompt();

  /* ---------------- persist ---------------- */
  useEffect(() => {
    saveGame(save);
  }, [save]);

  /* ---------------- audio volumes ---------------- */
  useEffect(() => {
    audio.setMusicVolume(save.settings.musicVolume);
    audio.setSoundVolume(save.settings.soundVolume);
  }, [save.settings.musicVolume, save.settings.soundVolume]);

  /* ---------------- unlock audio on first gesture ---------------- */
  useEffect(() => {
    const unlock = () => {
      audio.init();
      audio.setMusicVolume(saveRef.current.settings.musicVolume);
      audio.setSoundVolume(saveRef.current.settings.soundVolume);
      audio.startMusic();
      audio.startAmbience();
      if (wantsPlayRef.current) {
        wantsPlayRef.current = false;
        startRunRef.current();
      }
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  /* --- resume the audio context when the app returns to the foreground (iOS/Android suspend it) --- */
  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) audio.resume();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, []);

  useEffect(() => () => audio.disposeAll(), []);

  /* ---------------- actions ---------------- */
  const hintTimer = useRef<number | null>(null);
  const [showHint, setShowHint] = useState(false);

  const startRun = useCallback(() => {
    setHud({ score: 0, coins: 0 });
    setIsNewBest(false);
    setRunToken((t) => t + 1);
    setScreen("playing");
    setShowHint(true);
    if (hintTimer.current !== null) window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => {
      setShowHint(false);
      hintTimer.current = null;
    }, 2600);
  }, []);
  startRunRef.current = startRun;

  useEffect(
    () => () => {
      if (hintTimer.current !== null) window.clearTimeout(hintTimer.current);
    },
    []
  );

  const onDeath = useCallback((r: RunResult) => {
    setLastRun(r);
    setIsNewBest(r.score > saveRef.current.highScore && r.score > 0);
    setSave((prev) => ({
      ...prev,
      highScore: Math.max(prev.highScore, r.score),
      totalCoins: prev.totalCoins + r.coins,
    }));
    setScreen("over");
  }, []);

  const togglePause = useCallback(() => {
    setScreen((s) => (s === "playing" ? "paused" : s === "paused" ? "playing" : s));
  }, []);

  const patchSettings = useCallback((patch: Partial<GameSettings>) => {
    setSave((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
  }, []);

  const onHud = useCallback((score: number, coins: number) => {
    setHud((prev) => (prev.score === score && prev.coins === coins ? prev : { score, coins }));
  }, []);

  const goMenu = useCallback(() => {
    setScreen("menu");
  }, []);

  const quit = useCallback(() => {
    audio.stopMusic();
    setScreen("quit");
    try {
      window.close();
    } catch {
      /* browsers block programmatic close — the farewell panel is the fallback */
    }
  }, []);

  const backFromQuit = useCallback(() => {
    audio.startMusic();
    setScreen("menu");
  }, []);

  const active = screen === "playing" || screen === "paused" || (screen === "settings" && settingsFrom === "paused");
  const paused = active && screen !== "playing";
  const attract = !active && screen !== "over";

  /* ---------------- menu keyboard shortcuts ---------------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.code;
      if ((screen === "menu" || screen === "over") && (k === "Space" || k === "Enter" || k === "NumpadEnter")) {
        e.preventDefault();
        startRun();
      } else if (k === "Escape") {
        if (screen === "settings") setScreen(settingsFrom === "paused" ? "paused" : "menu");
        else if (screen === "over" || screen === "quit") setScreen("menu");
      }
    };
    window.addEventListener("keydown", onKey, { passive: false });
    return () => window.removeEventListener("keydown", onKey);
  }, [screen, settingsFrom, startRun]);

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#0b1f12] select-none">
      <GameCanvas
        settings={save.settings}
        paused={paused}
        active={active}
        attract={attract}
        runToken={runToken}
        onHud={onHud}
        onDeath={onDeath}
        onTogglePause={togglePause}
      />

      {(screen === "playing" || screen === "paused") && (
        <>
          <Hud coins={hud.coins} score={hud.score} best={Math.max(save.highScore, hud.score)} />
          {screen === "playing" && <PauseButton onClick={togglePause} />}
          {screen === "playing" && showHint && (
            <div className="pointer-events-none absolute inset-x-0 top-[38%] z-20 flex justify-center px-4">
              <div
                className="pop-in rounded-xl px-4 py-2 text-center font-display text-[clamp(11px,3.2vw,15px)] text-[#fff3c9]"
                style={{
                  background: "linear-gradient(180deg,rgba(28,72,42,0.85),rgba(11,43,22,0.85))",
                  boxShadow: "0 0 0 2.5px #c9911f, 0 4px 12px rgba(0,0,0,0.45)",
                  textShadow: "0 2px 0 rgba(0,0,0,0.55)",
                }}
              >
                TAP / SPACE = JUMP · SWIPE DOWN / ↓ = SLIDE
              </div>
            </div>
          )}
        </>
      )}

      {screen === "menu" && (
        <MainMenu
          best={save.highScore}
          coins={save.totalCoins}
          onPlay={startRun}
          onSettings={() => {
            setSettingsFrom("menu");
            setScreen("settings");
          }}
          onQuit={quit}
        />
      )}

      {screen === "settings" && (
        <SettingsPanel
          settings={save.settings}
          onChange={patchSettings}
          onBack={() => setScreen(settingsFrom === "paused" ? "paused" : "menu")}
        />
      )}

      {screen === "paused" && (
        <PausePanel
          onResume={togglePause}
          onRestart={startRun}
          onSettings={() => {
            setSettingsFrom("paused");
            setScreen("settings");
          }}
          onMenu={goMenu}
        />
      )}

      {screen === "over" && (
        <GameOverPanel
          score={lastRun.score}
          coins={lastRun.coins}
          best={save.highScore}
          isNewBest={isNewBest}
          onRestart={startRun}
          onMenu={goMenu}
        />
      )}

      {screen === "quit" && <QuitPanel onBack={backFromQuit} />}

      {screen === "menu" && canInstall && (
        <InstallBanner onInstall={promptInstall} onLater={dismissInstall} />
      )}

      <Branding />
    </div>
  );
}
