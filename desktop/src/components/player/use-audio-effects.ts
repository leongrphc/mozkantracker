import { useEffect, useRef, type RefObject } from "react";

interface AudioNodes {
  ctx: AudioContext;
  gain: GainNode;
  comp: DynamicsCompressorNode;
}

interface Options {
  /** 1 = %100; 2'ye kadar yükseltir. */
  boost: number;
  /** Diyalogları öne çıkaran kompresör. */
  nightMode: boolean;
  /** Kaynak değişince ayarlar yeniden uygulanır. */
  sourceKey: unknown;
  /** WebKit'in kendi HLS oynatıcısı: sesi Web Audio'ya verilmez. */
  nativeHls: boolean;
}

/**
 * Ses yükseltme (%100–%200) ve gece modu. Web Audio grafiği yalnızca
 * gerektiğinde kurulur; bir kez kurulduktan sonra video sesi hep oradan geçer.
 */
export function useAudioEffects(videoRef: RefObject<HTMLVideoElement | null>, opts: Options) {
  const nodesRef = useRef<AudioNodes | null>(null);
  const { boost, nightMode, sourceKey, nativeHls } = opts;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!nodesRef.current && boost <= 1 && !nightMode) return;
    // WebKit, kendi oynattığı HLS'in sesini Web Audio'ya vermez: bağlanırsa ses tamamen kesilir.
    if (nativeHls && !nodesRef.current) return;

    try {
      if (!nodesRef.current) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const source = ctx.createMediaElementSource(video);
        const comp = ctx.createDynamicsCompressor();
        const gain = ctx.createGain();
        source.connect(comp);
        comp.connect(gain);
        gain.connect(ctx.destination);
        nodesRef.current = { ctx, gain, comp };
      }

      const { ctx, gain, comp } = nodesRef.current;
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      gain.gain.value = boost;
      if (nightMode) {
        comp.threshold.value = -24;
        comp.knee.value = 30;
        comp.ratio.value = 12;
        comp.attack.value = 0.003;
        comp.release.value = 0.25;
      } else {
        comp.threshold.value = 0;
        comp.ratio.value = 1;
      }
    } catch {
      // Ses grafiği oluşturulamazsa standart video sesine devam et
    }
  }, [videoRef, boost, nightMode, sourceKey, nativeHls]);

  useEffect(
    () => () => {
      if (nodesRef.current) {
        void nodesRef.current.ctx.close().catch(() => {});
        nodesRef.current = null;
      }
    },
    [],
  );
}
