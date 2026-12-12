import type { ReactNode } from "react";

/**
 * İki tasarımı da sunucuda üretir; CSS yalnızca etkin olanı gösterir
 * (bkz. globals.css [data-only]). Sayfalar statik/ISR kalır, seçim
 * tamamen tarayıcıda yapılır.
 */
export function Design({ cinema, classic }: { cinema: ReactNode; classic: ReactNode }) {
  return (
    <>
      <div data-only="cinema">{cinema}</div>
      <div data-only="classic">{classic}</div>
    </>
  );
}
