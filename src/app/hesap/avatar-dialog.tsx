"use client";

import { Avatar } from "@/components/avatar";
import type { AccountUser } from "@/lib/account-sync";
import { Dialog } from "./dialog";
import { PhotoFooter, UploadButton, usePhotoSave } from "./photo-picker";

export function AvatarDialog({ user, image, save, onClose }: {
  user: AccountUser;
  image?: string;
  save: (next: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const state = usePhotoSave(save, onClose);
  return (
    <Dialog title="Profil resmi" onClose={onClose}>
      <div className="mt-5 flex items-center gap-5">
        <Avatar user={user} image={image} className="size-24 rounded-md text-5xl font-black" />
        <p className="text-sm leading-relaxed text-muted">
          Fotoğrafın kare kırpılır. Yüzün ortadaysa en iyi sonucu verir. Resmini yalnızca sen görürsün.
        </p>
      </div>
      <UploadButton kind="avatar" state={state} />
      <PhotoFooter removeLabel={image ? "Resmi kaldır" : null} state={state} onClose={onClose} />
    </Dialog>
  );
}
