import { isCover, MAX_COVER_BYTES } from "@/lib/photo-format";
import { photoRoute } from "@/lib/photo-route";

export const { GET, PUT, DELETE } = photoRoute("user_cover", MAX_COVER_BYTES, isCover);
