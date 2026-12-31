import type { Metadata } from "next";
import { AccountPanel } from "./account-panel";

export const metadata: Metadata = { title: "Hesap" };

export default function AccountPage() {
  return (
    <div className="px-gutter mx-auto max-w-2xl py-8">
      <h1 className="font-display text-4xl sm:text-5xl">Hesap</h1>
      <AccountPanel />
    </div>
  );
}
