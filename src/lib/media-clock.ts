/** Kaynaklar en geç ~5 saniyede bir haber verir; susarsa video takılmış sayılır. */
const STALE_MS = 7_000;
const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

/**
 * Gömülü videonun konumunu, seyrek gelen bildirimlerin arasını doldurarak izler.
 * Hiç bildirim gelmeyen kaynaklarda kullanıcının başlattığı bir sayaç olarak çalışır.
 */
export class MediaClock {
  /** En az bir bildirim geldi: konum videodan geliyor. */
  auto = false;
  playing = false;
  private time = 0;
  private at = 0;
  private rate = 1;
  private lastReport: { time: number; at: number } | null = null;
  private rateBase: { time: number; at: number } | null = null;
  private rateGuess = 0;

  now(at = performance.now()) {
    if (!this.playing) return this.time;
    const elapsed = Math.max(0, at - this.at);
    return this.time + ((this.auto ? Math.min(elapsed, STALE_MS) : elapsed) / 1000) * this.rate;
  }

  reset() {
    this.auto = false;
    this.playing = false;
    this.rate = 1;
    this.set(0, 0);
    this.lastReport = null;
    this.forgetRate();
  }

  /** Videodan gelen konum. */
  report(time: number, coarse = false, at = performance.now()) {
    if (!this.auto) {
      this.auto = true;
      this.playing = false;
      this.set(time, at);
    }
    const previous = this.lastReport;
    this.lastReport = { time, at };
    if (previous) {
      const moved = time - previous.time;
      const elapsed = (at - previous.at) / 1000;
      // Oynatma olayı kaçmışsa ilerleyen süreden anla; duraklatılmışken sarmayı oynatma sanma.
      if (!this.playing && moved > 0 && moved <= elapsed * 2.2 + (coarse ? 1 : 0.1)) this.playing = true;
      if (this.playing) this.guessRate(time, coarse, at);
    }

    const expected = this.now(at);
    if (coarse) {
      if (expected >= time && expected < time + 1) this.set(expected, at);
      else if (Math.abs(expected - time) > 2.5) this.set(time + 0.5, at);
      else this.set(expected < time ? time : time + 0.99, at);
    } else {
      // Küçük oynamaları yok say; altyazı titremesin.
      this.set(Math.abs(expected - time) < 0.12 ? expected : time, at);
    }
  }

  play(at = performance.now()) {
    if (this.playing) return;
    this.set(this.time, at);
    this.playing = true;
    this.forgetRate();
  }

  pause(at = performance.now()) {
    this.set(this.now(at), at);
    this.playing = false;
    this.forgetRate();
  }

  seek(time: number, at = performance.now()) {
    this.set(time, at);
    this.lastReport = null;
    this.forgetRate();
  }

  setRate(rate: number, at = performance.now()) {
    if (rate <= 0) return;
    this.set(this.now(at), at);
    this.rate = rate;
    this.forgetRate();
  }

  private set(time: number, at: number) {
    this.time = Math.max(0, time);
    this.at = at;
  }

  private forgetRate() {
    this.rateBase = null;
    this.rateGuess = 0;
  }

  /** Hız değişikliğini bildirmeyen kaynaklarda hızı iki bildirimin arasından bulur. */
  private guessRate(time: number, coarse: boolean, at: number) {
    const base = this.rateBase;
    if (!base || time < base.time) {
      this.rateBase = { time, at };
      return;
    }
    const elapsed = (at - base.at) / 1000;
    if (elapsed < (coarse ? 20 : 0.9)) return;
    this.rateBase = { time, at };
    const measured = (time - base.time) / elapsed;
    const rate = RATES.find((r) => Math.abs(r - measured) <= 0.05) ?? 0;
    // Kısa bir takılma da oranı bozar; aynı sonucu iki kez görmeden hızı değiştirme.
    if (rate && rate === this.rateGuess && rate !== this.rate) {
      this.set(this.now(at), at);
      this.rate = rate;
    }
    this.rateGuess = rate;
  }
}
