import { useEffect, useRef } from "react";
import { GameEngine, type RunResult } from "../game/engine";
import { audio } from "../game/audio";
import type { GameSettings } from "../game/storage";

interface Props {
  settings: GameSettings;
  paused: boolean;
  active: boolean; // a run is in progress (playing or paused)
  attract: boolean; // idle animated menu background
  runToken: number; // increments to (re)start a run
  onHud: (score: number, coins: number) => void;
  onDeath: (r: RunResult) => void;
  onTogglePause: () => void;
}

export default function GameCanvas({
  settings,
  paused,
  active,
  attract,
  runToken,
  onHud,
  onDeath,
  onTogglePause,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const activeRef = useRef(active);
  const pausedRef = useRef(paused);
  const pauseCb = useRef(onTogglePause);
  activeRef.current = active;
  pausedRef.current = paused;
  pauseCb.current = onTogglePause;

  // ---- create engine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new GameEngine(canvas, {
      onHud,
      onCoin: (streak) => audio.coin(streak - 1),
      onStep: () => audio.footstep(),
      onJump: () => audio.jump(),
      onLand: () => audio.land(),
      onSlide: () => audio.slide(),
      onHit: () => audio.hit(),
      onDeath: (r) => {
        audio.gameOver();
        onDeath(r);
      },
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- settings
  useEffect(() => {
    engineRef.current?.setSettings(settings.difficulty, settings.gameSpeed);
  }, [settings.difficulty, settings.gameSpeed]);

  // ---- start a run
  useEffect(() => {
    if (runToken > 0 && engineRef.current) {
      engineRef.current.setSettings(settings.difficulty, settings.gameSpeed);
      engineRef.current.start();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runToken]);

  // ---- pause
  useEffect(() => {
    engineRef.current?.setPaused(paused);
    audio.setPausedDuck(paused);
  }, [paused]);

  // ---- attract mode on menus, hard stop everywhere else
  useEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    if (!active) {
      if (attract) e.startAttract();
      else e.stop();
    }
  }, [active, attract]);

  // ---- keyboard
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.code;
      if (k === "Escape" || k === "KeyP") {
        if (activeRef.current) {
          e.preventDefault();
          pauseCb.current();
        }
        return;
      }
      if (!activeRef.current || pausedRef.current) return;
      if (k === "Space" || k === "ArrowUp" || k === "KeyW") {
        e.preventDefault();
        engineRef.current?.pressJump();
      } else if (k === "ArrowDown" || k === "KeyS") {
        e.preventDefault();
        engineRef.current?.pressSlide();
      }
    };
    const up = (e: KeyboardEvent) => {
      const k = e.code;
      if (k === "Space" || k === "ArrowUp" || k === "KeyW") engineRef.current?.releaseJump();
      else if (k === "ArrowDown" || k === "KeyS") engineRef.current?.releaseSlide();
    };
    window.addEventListener("keydown", down, { passive: false });
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // ---- touch / pointer (tap = jump, swipe down = slide)
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    let startY = 0;
    let startX = 0;
    let swiped = false;
    let jumped = false;
    let holdTimer: number | null = null;
    let releaseTimer: number | null = null;
    let pointerId = -1;

    const clearHold = () => {
      if (holdTimer !== null) {
        window.clearTimeout(holdTimer);
        holdTimer = null;
      }
    };
    const scheduleRelease = (ms: number) => {
      if (releaseTimer !== null) window.clearTimeout(releaseTimer);
      releaseTimer = window.setTimeout(() => {
        engineRef.current?.releaseJump();
        releaseTimer = null;
      }, ms);
    };

    const down = (e: PointerEvent) => {
      if (!activeRef.current || pausedRef.current) return;
      pointerId = e.pointerId;
      startY = e.clientY;
      startX = e.clientX;
      swiped = false;
      jumped = false;
      audio.init();
      // Hold ≥90ms without a downward swipe → jump (and keep holding for a higher jump)
      holdTimer = window.setTimeout(() => {
        if (!swiped) {
          jumped = true;
          engineRef.current?.pressJump();
        }
        holdTimer = null;
      }, 80);
    };

    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId || swiped || jumped) return;
      const dy = e.clientY - startY;
      const dx = Math.abs(e.clientX - startX);
      if (dy > 26 && dy > dx) {
        swiped = true;
        clearHold();
        engineRef.current?.pressSlide();
      } else if (dy < -30 && Math.abs(dy) > dx) {
        swiped = true;
        clearHold();
        jumped = true;
        engineRef.current?.pressJump();
        scheduleRelease(160);
      }
    };

    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      pointerId = -1;
      clearHold();
      if (swiped) {
        engineRef.current?.releaseSlide();
        return;
      }
      if (!jumped) {
        // quick tap → short hop
        engineRef.current?.pressJump();
        scheduleRelease(110);
      } else {
        engineRef.current?.releaseJump();
      }
    };

    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      clearHold();
      if (releaseTimer !== null) window.clearTimeout(releaseTimer);
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  // ---- auto-pause when the tab/app loses focus (and never leave a key stuck held)
  useEffect(() => {
    const suspend = () => {
      engineRef.current?.releaseJump();
      engineRef.current?.releaseSlide();
      if (activeRef.current && !pausedRef.current) pauseCb.current();
    };
    const onVisibility = () => {
      if (document.hidden) suspend();
    };
    window.addEventListener("blur", suspend);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("blur", suspend);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 h-full w-full touch-none"
      role="img"
      aria-label="Shaka Survival gameplay. Tap or press Space to jump, swipe down or press the down arrow to slide."
    />
  );
}
