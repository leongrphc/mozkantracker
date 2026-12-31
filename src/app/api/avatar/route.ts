import { isAvatar, MAX_AVATAR_BYTES } from "@/lib/photo-format";
import { photoRoute } from "@/lib/photo-route";

export const { GET, PUT, DELETE } = photoRoute("user_avatar", MAX_AVATAR_BYTES, isAvatar);
