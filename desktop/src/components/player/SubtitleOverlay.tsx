import {
  SUBTITLE_BG_CLASS,
  SUBTITLE_COLOR_CLASS,
  SUBTITLE_FONT_PX,
  type SubtitleBg,
  type SubtitleColor,
  type SubtitleOutline,
  type SubtitlePos,
  type SubtitleSize,
} from "@/lib/player-prefs";

interface SubtitleOverlayProps {
  text: string;
  secondaryText?: string;
  size: SubtitleSize;
  bg: SubtitleBg;
  color: SubtitleColor;
  pos: SubtitlePos;
  outline: SubtitleOutline;
  controlsRaised: boolean;
}

const OUTLINE_SHADOW: Record<SubtitleOutline, string> = {
  normal: "0 2px 6px rgba(0,0,0,0.95)",
  heavy:
    "0 2px 8px rgba(0,0,0,1), -1px -1px 0 rgba(0,0,0,0.95), 1px -1px 0 rgba(0,0,0,0.95), -1px 1px 0 rgba(0,0,0,0.95), 1px 1px 0 rgba(0,0,0,0.95)",
};

export function SubtitleOverlay({
  text,
  secondaryText,
  size,
  bg,
  color,
  pos,
  outline,
  controlsRaised,
}: SubtitleOverlayProps) {
  if (!text && !secondaryText) return null;

  const bottomClass =
    pos === "high"
      ? controlsRaised
        ? "bottom-36"
        : "bottom-28"
      : pos === "mid"
        ? controlsRaised
          ? "bottom-28"
          : "bottom-20"
        : controlsRaised
          ? "bottom-24"
          : "bottom-10";

  const px = SUBTITLE_FONT_PX[size];

  return (
    <div
      className={`pointer-events-none absolute inset-x-0 z-30 flex flex-col items-center gap-1.5 px-6 transition-all duration-200 ${bottomClass}`}
    >
      {secondaryText && (
        <div
          className={`max-w-4xl whitespace-pre-line rounded-xl px-3.5 py-1 text-center font-medium leading-snug text-fg/80 ${SUBTITLE_BG_CLASS[bg]}`}
          style={{
            fontSize: `${Math.max(13, Math.round(px * 0.8))}px`,
            textShadow: OUTLINE_SHADOW[outline],
          }}
        >
          {secondaryText}
        </div>
      )}
      {text && (
        <div
          className={`max-w-4xl whitespace-pre-line rounded-xl px-4 py-1.5 text-center font-medium leading-snug ${SUBTITLE_COLOR_CLASS[color]} ${SUBTITLE_BG_CLASS[bg]}`}
          style={{
            fontSize: `${px}px`,
            textShadow: OUTLINE_SHADOW[outline],
          }}
        >
          {text}
        </div>
      )}
    </div>
  );
}
