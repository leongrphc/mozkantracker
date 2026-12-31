/** Saklanan metnin üst sınırları (base64 dahil). */
export const MAX_COVER_BYTES = 420_000;
export const MAX_AVATAR_BYTES = 60_000;

const UPLOAD = /^data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
const SCENE = /^https:\/\/(?:image\.tmdb\.org\/t\/p\/w\d+|static\.tvmaze\.com\/uploads\/images)\/[\w/-]+\.(?:jpg|jpeg|png|webp)$/;

/** Yalnızca tarayıcıda küçültülmüş resim ya da bilinen iki görsel sunucusu. */
export const isCover = (value: string) =>
  value.length <= MAX_COVER_BYTES && (UPLOAD.test(value) || SCENE.test(value));

export const isAvatar = (value: string) => value.length <= MAX_AVATAR_BYTES && UPLOAD.test(value);
