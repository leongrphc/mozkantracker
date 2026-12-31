"use client";

import { useCallback, useEffect, useState } from "react";
import { setAvatar } from "./account-sync";
import { MAX_AVATAR_BYTES, MAX_COVER_BYTES } from "./photo-format";
import { USER_HEADER } from "../../shared/sync-protocol";

export type PhotoKind = "cover" | "avatar";

export class PhotoError extends Error {}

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

/** Fotoğrafın saklanacak bölümü ve denenecek genişlikler, büyükten küçüğe. */
function plan(kind: PhotoKind, { width, height }: ImageBitmap) {
  if (kind === "avatar") {
    const side = Math.min(width, height);
    // Dikey portrede yüz çoğunlukla ortanın üstündedir.
    return { x: (width - side) / 2, y: (height - side) * 0.3, w: side, h: side, max: MAX_AVATAR_BYTES, widths: [Math.min(256, side), 160] };
  }
  if (width < 320) throw new PhotoError("Bu fotoğraf çok küçük. En az 320 piksel genişlikte bir fotoğraf seç.");
  // Çok uzun dikey fotoğrafın tamamını saklamaya gerek yok; vitrin yatay.
  const h = Math.min(height, width * 1.25);
  const widths = [1920, 1440, 1080, 810, 600, 320].map((size) => Math.min(size, width));
  return { x: 0, y: (height - h) / 2, w: width, h, max: MAX_COVER_BYTES, widths: [...new Set(widths)] };
}

/**
 * Fotoğrafı yüklemeden önce tarayıcıda kırpıp küçültür. Yeniden çizildiği için
 * konum ve kamera bilgisi (EXIF) dosyada kalmaz.
 */
export async function shrinkPhoto(file: File, kind: PhotoKind): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new PhotoError("Bu dosya açılamadı. JPG, PNG ya da WebP bir fotoğraf seç.");
  }
  try {
    const { x, y, w, h, max, widths } = plan(kind, bitmap);
    for (const width of widths) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = Math.max(1, Math.round((h * width) / w));
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      ctx.imageSmoothingQuality = "high";
      // Saydam alanlar JPEG'de siyah lekeye dönmesin: sayfa zemini.
      ctx.fillStyle = "#141414";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, x, y, w, h, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.82, 0.65]) {
        const url = (await toDataUrl(canvas, "image/webp", quality)) ?? (await toDataUrl(canvas, "image/jpeg", quality));
        if (url && url.length <= max) return url;
      }
    }
    throw new PhotoError("Bu fotoğraf yeterince küçültülemedi. Başka bir fotoğraf dene.");
  } finally {
    bitmap.close();
  }
}

async function loadPhoto(kind: PhotoKind, userId: string, signal: AbortSignal): Promise<string | null> {
  const res = await fetch(`/api/${kind}`, { headers: { [USER_HEADER]: userId }, cache: "no-store", signal });
  if (!res.ok) throw new Error(`photo_${res.status}`);
  return res.status === 200 ? res.text() : null;
}

async function savePhoto(kind: PhotoKind, userId: string, next: string | null) {
  let res: Response;
  try {
    res = await fetch(`/api/${kind}`, {
      method: next === null ? "DELETE" : "PUT",
      headers: { [USER_HEADER]: userId, ...(next !== null && { "Content-Type": "text/plain" }) },
      ...(next !== null && { body: next }),
    });
  } catch {
    throw new PhotoError("Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene.");
  }
  if (res.status === 401 || res.status === 403) throw new PhotoError("Oturumun kapanmış. Sayfayı yenileyip yeniden giriş yap.");
  if (!res.ok) throw new PhotoError("Fotoğraf kaydedilemedi. Biraz sonra yeniden dene.");
}

/** Hesabın kapağı. `undefined`: henüz bilinmiyor, `null`: seçilmemiş. */
export function useCover(userId: string) {
  const [cover, setCover] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    const abort = new AbortController();
    loadPhoto("cover", userId, abort.signal).then(setCover, () => {
      if (!abort.signal.aborted) setCover(null);
    });
    return () => abort.abort();
  }, [userId]);

  const save = useCallback(async (next: string | null) => {
    await savePhoto("cover", userId, next);
    setCover(next);
  }, [userId]);

  return { cover, save };
}

/**
 * Profil resmini sunucudan tazeler. Resmin kendisi hesap kaydında durur; üst
 * menü her sayfada ek istek atmadan oradan okur.
 */
export function useAvatarSync(userId: string) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    loadPhoto("avatar", userId, abort.signal)
      .then((image) => setAvatar(userId, image))
      .catch(() => {})
      .finally(() => {
        if (!abort.signal.aborted) setReady(true);
      });
    return () => abort.abort();
  }, [userId]);

  const save = useCallback(async (next: string | null) => {
    await savePhoto("avatar", userId, next);
    setAvatar(userId, next);
  }, [userId]);

  return { ready, save };
}
