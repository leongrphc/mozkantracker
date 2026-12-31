import type { YearSummary } from "../../../shared/profile-insights";
import type { ListItem } from "@/lib/tracker";
import { formatHours } from "@/lib/watch-stats";

const W = 1080;
const H = 1920;
const LEFT = 80;

export const amounts = ({ episodes, movies }: { episodes: number; movies: number }) =>
  [episodes && `${episodes.toLocaleString("tr-TR")} bölüm`, movies && `${movies.toLocaleString("tr-TR")} film`]
    .filter(Boolean).join(", ");

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    // Tuvalden dosya çıkarabilmek için görsel CORS ile istenmeli.
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

/** Hikâye boyutunda (1080x1920) paylaşım resmi; tarayıcıda çizilir, sunucuya gitmez. */
export async function drawYearCard(summary: YearSummary<ListItem>, userName: string): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue("--accent").trim() || css.getPropertyValue("--color-accent").trim() || "#e50914";
  const family = getComputedStyle(document.body).fontFamily;
  await document.fonts.load(`900 100px ${family}`, "2026ğışİ").catch(() => []);

  ctx.fillStyle = "#0b0b0b";
  ctx.fillRect(0, 0, W, H);
  const poster = summary.top?.poster && await loadImage(summary.top.poster.replace("/w342/", "/w780/")).catch(() => null);
  if (poster) {
    const height = (poster.height * W) / poster.width;
    ctx.drawImage(poster, 0, 0, W, height);
    const fade = ctx.createLinearGradient(0, 350, 0, Math.min(height, 1380));
    fade.addColorStop(0, "rgba(11,11,11,0)");
    fade.addColorStop(0.65, "rgba(11,11,11,0.85)");
    fade.addColorStop(1, "#0b0b0b");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 350, W, H - 350);
  } else {
    const glow = ctx.createLinearGradient(0, 0, W, 1200);
    glow.addColorStop(0, accent);
    glow.addColorStop(1, "#0b0b0b");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, 1200);
    const fade = ctx.createLinearGradient(0, 300, 0, 1200);
    fade.addColorStop(0, "rgba(11,11,11,0)");
    fade.addColorStop(1, "#0b0b0b");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 300, W, 900);
  }

  const line = (text: string, y: number, size: number, weight: number, color: string, x = LEFT) => {
    // Sığmayan satır önce küçülür, yine sığmazsa kısalır.
    let px = size;
    const font = () => { ctx.font = `${weight} ${px}px ${family}`; };
    font();
    while (px > size * 0.6 && ctx.measureText(text).width > W - x - LEFT) { px -= 2; font(); }
    let shown = text;
    while (shown.length > 1 && ctx.measureText(shown).width > W - x - LEFT) shown = `${shown.slice(0, -2).trimEnd()}…`;
    ctx.fillStyle = color;
    ctx.fillText(shown, x, y);
    return ctx.measureText(shown).width;
  };
  if (userName) line(userName, 1030, 52, 600, "rgba(255,255,255,0.85)");
  line(summary.year, 1250, 270, 900, "#fff", LEFT - 12);
  line(amounts(summary), 1375, 84, 800, "#fff");
  line(`ekran başında yaklaşık ${formatHours(summary.minutes)}`, 1445, 46, 500, "rgba(255,255,255,0.7)");
  if (summary.top) {
    line("En çok izlediğim", 1560, 38, 500, "rgba(255,255,255,0.6)");
    line(summary.top.title, 1625, 60, 800, "#fff");
  }
  if (summary.genre) line(`En sevdiğim tür: ${summary.genre}`, 1705, 44, 600, "rgba(255,255,255,0.85)");
  const brand = line("MOZKAN", 1835, 44, 900, accent);
  line("TRACKER", 1835, 44, 700, "#fff", LEFT + brand);

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("canvas"))), "image/jpeg", 0.9));
}
