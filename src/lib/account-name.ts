export const MAX_NAME = 40;

/** Görünen ad: tek satır, fazla boşluksuz. Uygun değilse null. */
export function cleanName(value: unknown) {
  if (typeof value !== "string") return null;
  const name = value.normalize("NFC").replace(/[\s\p{Cc}]+/gu, " ").trim();
  return name && name.length <= MAX_NAME ? name : null;
}
