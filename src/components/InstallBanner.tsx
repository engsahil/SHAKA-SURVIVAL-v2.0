import { WoodButton } from "./ui";

export default function InstallBanner({ onInstall, onLater }: { onInstall: () => void; onLater: () => void }) {
  return (
    <div className="safe-x pointer-events-none absolute inset-x-0 bottom-12 z-40 flex justify-center px-3">
      <div
        role="region"
        aria-label="Install Shaka Survival"
        className="wood gold-frame pop-in pointer-events-auto relative w-[min(92vw,390px)] rounded-[18px] p-4"
      >
        <span className="rivet" style={{ top: 8, left: 8 }} />
        <span className="rivet" style={{ top: 8, right: 8 }} />
        <div className="flex items-center gap-3">
          <img
            src="./icons/icon-512.png"
            alt=""
            loading="lazy"
            decoding="async"
            width={56}
            height={56}
            draggable={false}
            className="shrink-0 rounded-xl"
            style={{ boxShadow: "0 0 0 2px #c9911f, 0 4px 10px rgba(0,0,0,0.45)" }}
          />
          <div className="min-w-0">
            <div className="font-display text-emboss text-[clamp(15px,4.2vw,20px)] leading-tight">
              Install SHAKA SURVIVAL
            </div>
            <div className="text-[clamp(11px,3vw,13px)] font-semibold text-[#ffe9b6]/90">
              Play faster with the installed version.
            </div>
          </div>
        </div>
        <div className="mt-3 flex gap-2">
          <WoodButton
            variant="green"
            onClick={() => {
              void onInstall();
            }}
          >
            ⬇ INSTALL
          </WoodButton>
          <WoodButton variant="wood" onClick={onLater}>
            LATER
          </WoodButton>
        </div>
      </div>
    </div>
  );
}
