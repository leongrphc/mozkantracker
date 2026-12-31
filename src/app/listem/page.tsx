import type { Metadata } from "next";
import Link from "next/link";
import { MyList } from "./my-list";

export const metadata: Metadata = { title: "Listem" };

export default function ListPage() {
  return (
    <div className="px-gutter py-8">
      <h1 className="font-display text-4xl sm:text-5xl">Listem</h1>
      <p className="mt-1 text-sm text-muted">
        Listen bu tarayıcıda saklanır. Cihazların arasında eşitlemek için{" "}
        <Link href="/hesap" className="underline hover:text-fg">giriş yapabilir</Link>, yedeklemek için dışa aktarabilirsin.
      </p>
      <MyList />
    </div>
  );
}
