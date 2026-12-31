import Image from "next/image";
import type { AccountUser } from "@/lib/account-sync";

/** Profil resmi; yoksa adın baş harfi. Boyut ve köşe `className` ile gelir. */
export function Avatar({ user, image, className }: { user: AccountUser; image?: string; className: string }) {
  return (
    <span aria-hidden="true" className={`relative flex shrink-0 items-center justify-center overflow-hidden bg-accent text-accent-ink ${className}`}>
      {image
        ? <Image src={image} alt="" fill unoptimized className="object-cover" />
        : (user.name || user.email).trim().charAt(0).toLocaleUpperCase("tr")}
    </span>
  );
}
