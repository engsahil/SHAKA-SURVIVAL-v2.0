import type { ReactNode } from "react";
import { audio } from "../game/audio";
import { cn } from "../utils/cn";

/* ------------------------------------------------------------------ Panel */
export function WoodPanel({
  title,
  children,
  className,
  onClose,
  width = "w-[min(92vw,420px)]",
}: {
  title?: string;
  children: ReactNode;
  className?: string;
  onClose?: () => void;
  width?: string;
}) {
  return (
    <div className={cn("relative pop-in", width, className)}>
      {title && (
        <div className="relative z-20 mx-auto -mb-3 w-[86%]">
          <div className="wood-dark gold-frame-sm relative rounded-xl px-4 py-1.5 text-center">
            <span className="font-display text-emboss text-[clamp(16px,4.2vw,24px)] leading-tight">{title}</span>
            <Rivets small />
          </div>
        </div>
      )}
      <div className="wood gold-frame relative overflow-hidden rounded-[18px] px-4 pt-6 pb-5">
        <Rivets />
        {children}
      </div>
      {onClose && (
        <div className="relative z-20 -mt-5 flex justify-center">
          <CircleButton label="Close" onClick={onClose}>
            ✕
          </CircleButton>
        </div>
      )}
    </div>
  );
}

function Rivets({ small = false }: { small?: boolean }) {
  const p = small ? "6px" : "9px";
  return (
    <>
      <span className="rivet" style={{ top: p, left: p, width: small ? 8 : 12, height: small ? 8 : 12 }} />
      <span className="rivet" style={{ top: p, right: p, width: small ? 8 : 12, height: small ? 8 : 12 }} />
      <span className="rivet" style={{ bottom: p, left: p, width: small ? 8 : 12, height: small ? 8 : 12 }} />
      <span className="rivet" style={{ bottom: p, right: p, width: small ? 8 : 12, height: small ? 8 : 12 }} />
    </>
  );
}

/* ------------------------------------------------------------------ Buttons */
type Variant = "wood" | "green" | "gold" | "red";

const VARIANTS: Record<Variant, string> = {
  wood: "bg-gradient-to-b from-[#c07c39] to-[#8b5623] text-[#3a1f08]",
  green: "bg-gradient-to-b from-[#5fd077] to-[#2c8f43] text-[#0f3a1a]",
  gold: "bg-gradient-to-b from-[#ffd977] to-[#e2a02b] text-[#4a2c05]",
  red: "bg-gradient-to-b from-[#f0785e] to-[#b83b2a] text-[#3f0f07]",
};

export function WoodButton({
  children,
  onClick,
  variant = "wood",
  className,
  full = true,
  size = "md",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: Variant;
  className?: string;
  full?: boolean;
  size?: "sm" | "md" | "lg";
}) {
  const sizes = {
    sm: "py-1.5 text-[clamp(12px,3.2vw,15px)]",
    md: "py-2.5 text-[clamp(14px,3.8vw,19px)]",
    lg: "py-3 text-[clamp(16px,4.6vw,23px)]",
  };
  return (
    <button
      type="button"
      onPointerEnter={() => audio.hover()}
      onClick={() => {
        audio.init();
        audio.click();
        onClick?.();
      }}
      className={cn(
        "wbtn gold-frame-sm font-display tracking-wide",
        VARIANTS[variant],
        sizes[size],
        full && "w-full",
        "px-4 shadow-lg",
        className
      )}
      style={{ textShadow: "0 1px 0 rgba(255,255,255,0.45)" }}
    >
      <span className="drop-shadow-[0_1px_0_rgba(255,255,255,0.3)]">{children}</span>
    </button>
  );
}

export function CircleButton({
  children,
  onClick,
  label,
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onPointerEnter={() => audio.hover()}
      onClick={() => {
        audio.init();
        audio.click();
        onClick?.();
      }}
      className={cn(
        "wbtn flex h-11 w-11 items-center justify-center rounded-full text-[18px] font-bold text-[#5a3708]",
        "bg-gradient-to-b from-[#ffdd8a] to-[#dd9c26]",
        className
      )}
      style={{
        boxShadow:
          "0 0 0 3px #8a5c0d, 0 4px 10px rgba(0,0,0,0.45), inset 0 2px 0 rgba(255,255,255,0.5), inset 0 -3px 6px rgba(0,0,0,0.28)",
      }}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ Slider */
export function WoodSlider({
  label,
  value,
  onChange,
  color = "green",
  format,
}: {
  label: string;
  value: number; // 0..1
  onChange: (v: number) => void;
  color?: "green" | "gold";
  format?: (v: number) => string;
}) {
  const pct = Math.round(value * 100);
  const fill =
    color === "green"
      ? "linear-gradient(180deg,#7ee08d,#2f9e46)"
      : "linear-gradient(180deg,#ffe08a,#e6a52c)";
  const step = (d: number) => {
    audio.init();
    audio.click();
    onChange(Math.min(1, Math.max(0, Math.round((value + d) * 20) / 20)));
  };
  return (
    <div className="mb-3">
      <div className="mb-1 text-center font-display text-[clamp(11px,3vw,14px)] text-[#ffe9b6] drop-shadow-[0_2px_0_rgba(0,0,0,0.45)]">
        {label}
      </div>
      <div className="flex items-center gap-2">
        <MiniRound onClick={() => step(-0.05)} label={`decrease ${label}`}>
          −
        </MiniRound>
        <div className="relative flex-1">
          <div
            className="relative h-7 overflow-hidden rounded-full"
            style={{
              background: "linear-gradient(180deg,#4b2c10,#2f1a08)",
              boxShadow: "0 0 0 3px #c9911f, inset 0 3px 6px rgba(0,0,0,0.7)",
            }}
          >
            <div
              className="h-full rounded-full transition-[width] duration-100"
              style={{ width: `${pct}%`, background: fill, boxShadow: "inset 0 2px 0 rgba(255,255,255,0.4)" }}
            />
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-display text-[12px] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
              {format ? format(value) : `${pct}%`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={pct}
            aria-label={label}
            onChange={(e) => {
              audio.init();
              onChange(Number(e.target.value) / 100);
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>
        <MiniRound onClick={() => step(0.05)} label={`increase ${label}`}>
          +
        </MiniRound>
      </div>
    </div>
  );
}

function MiniRound({ children, onClick, label }: { children: ReactNode; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="wbtn flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[18px] font-bold leading-none text-[#5a3708]"
      style={{
        background: "linear-gradient(180deg,#ffdd8a,#dd9c26)",
        boxShadow:
          "0 0 0 2px #8a5c0d, 0 3px 6px rgba(0,0,0,0.4), inset 0 2px 0 rgba(255,255,255,0.5), inset 0 -2px 4px rgba(0,0,0,0.3)",
      }}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ Segmented */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  colors,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  colors?: Record<string, Variant>;
}) {
  return (
    <div className="mb-3">
      <div className="mb-1 text-center font-display text-[clamp(11px,3vw,14px)] text-[#ffe9b6] drop-shadow-[0_2px_0_rgba(0,0,0,0.45)]">
        {label}
      </div>
      <div className="flex gap-2">
        {options.map((o) => {
          const active = o.value === value;
          const variant: Variant = colors?.[o.value] ?? "wood";
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              onPointerEnter={() => audio.hover()}
              onClick={() => {
                audio.init();
                audio.click();
                onChange(o.value);
              }}
              className={cn(
                "wbtn flex-1 rounded-lg px-2 py-2 font-display text-[clamp(11px,3vw,15px)]",
                VARIANTS[variant],
                active ? "gold-frame-sm scale-[1.02]" : "opacity-70 saturate-50"
              )}
              style={{ textShadow: "0 1px 0 rgba(255,255,255,0.4)" }}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Stat row */
export function StatRow({ icon, label, value }: { icon: string; label: string; value: string | number }) {
  return (
    <div
      className="mb-2 flex items-center justify-between rounded-lg px-3 py-2"
      style={{
        background: "linear-gradient(180deg,rgba(60,32,10,0.55),rgba(30,16,4,0.6))",
        boxShadow: "inset 0 2px 6px rgba(0,0,0,0.55), 0 0 0 2px rgba(201,145,31,0.65)",
      }}
    >
      <span className="flex items-center gap-2 font-display text-[clamp(11px,3vw,14px)] text-[#f6dda8]">
        <span className="text-[16px]">{icon}</span>
        {label}
      </span>
      <span className="font-display text-[clamp(14px,4vw,20px)] text-[#ffd766] drop-shadow-[0_2px_0_rgba(0,0,0,0.5)]">
        {value}
      </span>
    </div>
  );
}
