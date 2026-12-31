"use client";

import { useCallback, useEffect, useState } from "react";
import { MAX_COVER_BYTES } from "./cover-format";
import { USER_HEADER } from "./sync-protocol";

const MAX_WIDTH = 1920;
/** Çok uzun dikey fotoğrafların tamamını saklamaya gerek yok; vitrin yatay. */
const MAX_RATIO = 1.25;

export class CoverError extends Error {}

async function toDataUrl(canvas: HTMLCanvasElement, type: string, quality: number) {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  // WebP yazamayan tarayıcı sessizce PNG döndürür.
  if (!blob || blob.type !== type) return null;
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * Fotoğrafı yüklemeden önce tarayıcıda küçültür. Yeniden çizildiği için konum
 * ve kamera bilgisi (EXIF) dosyada kalmaz.
 */
export async function shrinkPhoto(file: File): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new CoverError("Bu dosya açılamadı. JPG, PNG ya da WebP bir fotoğraf seç.");
  }
  try {
    const height = Math.min(bitmap.height, bitmap.width * MAX_RATIO);
    const top = (bitmap.height - height) / 2;
    for (let width = Math.min(MAX_WIDTH, bitmap.width); width >= 320; width = Math.round(width * 0.75)) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = Math.max(1, Math.round((height * width) / bitmap.width));
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      // Saydam alanlar JPEG'de siyah lekeye dönmesin: sayfa zemini.
      ctx.fillStyle = "#141414";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, top, bitmap.width, height, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.82, 0.65]) {
        const url = (await toDataUrl(canvas, "image/webp", quality)) ?? (await toDataUrl(canvas, "image/jpeg", quality));
        if (url && url.length <= MAX_COVER_BYTES) return url;
      }
      if (width === 320) break;
    }
    if (bitmap.width < 320) throw new CoverError("Bu fotoğraf çok küçük. En az 320 piksel genişlikte bir fotoğraf seç.");
    throw new CoverError("Bu fotoğraf yeterince küçültülemedi. Başka bir fotoğraf dene.");
  } finally {
    bitmap.close();
  }
}

/** Hesabın kapağı. `undefined`: henüz bilinmiyor, `null`: seçilmemiş. */
export function useCover(userId: string) {
  const [cover, setCover] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/cover", { headers: { [USER_HEADER]: userId }, cache: "no-store", signal: abort.signal })
      .then(async (res) => setCover(res.status === 200 ? await res.text() : null))
      .catch(() => {
        if (!abort.signal.aborted) setCover(null);
      });
    return () => abort.abort();
  }, [userId]);

  const save = useCallback(async (next: string | null) => {
    let res: Response;
    try {
      res = await fetch("/api/cover", {
        method: next === null ? "DELETE" : "PUT",
        headers: { [USER_HEADER]: userId, ...(next !== null && { "Content-Type": "text/plain" }) },
        ...(next !== null && { body: next }),
      });
    } catch {
      throw new CoverError("Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene.");
    }
    if (res.status === 401 || res.status === 403) throw new CoverError("Oturumun kapanmış. Sayfayı yenileyip yeniden giriş yap.");
    if (!res.ok) throw new CoverError("Kapak kaydedilemedi. Biraz sonra yeniden dene.");
    setCover(next);
  }, [userId]);

  return { cover, save };
}
