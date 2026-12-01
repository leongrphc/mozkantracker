import {
  SUBTITLE_BG_CLASS,
  SUBTITLE_FONT_PX,
  type SubtitleBg,
  type SubtitleSize,
} from "@/lib/player-prefs";

interface SubtitleOverlayProps {
  text: string;
  size: SubtitleSize;
  bg: SubtitleBg;
  controlsRaised: boolean;
}

export function SubtitleOverlay({
  text,
  size,
  bg,
  controlsRaised,
}: SubtitleOverlayProps) {
  if (!text) return null;

  return (
    <div
      className={`pointer-events-none absolute inset-x-0 z-30 flex justify-center px-6 transition-all duration-200 ${
        controlsRaised ? "bottom-24" : "bottom-12"
      }`}
    >
      <div
        className={`max-w-4xl whitespace-pre-line rounded-xl px-4 py-1.5 text-center font-medium leading-snug text-fg ${SUBTITLE_BG_CLASS[bg]}`}
        style={{
          fontSize: `${SUBTITLE_FONT_PX[size]}px`,
          textShadow: "0 2px 6px rgba(0,0,0,0.95)",
        }}
      >
        {text}
      </div>
    </div>
  );
}
