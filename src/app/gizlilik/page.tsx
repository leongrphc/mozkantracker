import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Gizlilik",
  description: "mozkantracker hangi verileri saklar, neden saklar ve nasıl silersin.",
};

const EMAIL = "mozkandev@gmail.com";

function H2({ children }: { children: ReactNode }) {
  return <h2 className="font-display mt-8 text-xl text-fg sm:text-2xl">{children}</h2>;
}

export default function PrivacyPage() {
  return (
    <article className="px-gutter mx-auto max-w-3xl py-10 text-sm leading-relaxed text-fg/80 sm:text-base">
      <p className="text-xs uppercase tracking-widest text-muted">Son güncelleme: 31 Aralık 2026</p>
      <h1 className="font-display mt-2 text-3xl text-fg sm:text-4xl">Gizlilik ve Kişisel Veriler</h1>

      <H2>Giriş yapmadan</H2>
      <p className="mt-3">
        Listen, izlediklerin ve kaldığın yer yalnızca kendi tarayıcında durur; sunucumuza gönderilmez.
      </p>

      <H2>Giriş yaparsan sakladıklarımız</H2>
      <ul className="mt-3 list-disc space-y-2 pl-5">
        <li>Google hesabındaki ad, e-posta adresi ve hesap kimliği. Seni tanımak için kullanılır.</li>
        <li>Listen: durumlar, izlenen bölümler ve tarihleri, kaldığın yer, puanların, notların ve özel listelerin. Cihazların arasında eşitlemek için kullanılır.</li>
        <li>Eklersen profil resmin ve kapağın. Fotoğraflar cihazında küçültülür, konum gibi ek bilgileri silinir ve yalnızca sana gösterilir.</li>
        <li>Oturum kaydı ve giriş için zorunlu çerez. Oturum, kullanılmazsa 60 gün sonra sona erer. Bağladığın her uygulama kendi oturumunu alır.</li>
      </ul>
      <p className="mt-3">
        Google şifreni görmeyiz. Google erişim jetonlarını, profil resmini, IP adresini ve tarayıcı bilgini hesabına
        kaydetmeyiz. Reklam ya da takip çerezi kullanmayız; verini satmayız.
      </p>

      <H2>Nerede durur, kim görür</H2>
      <p className="mt-3">
        Veriler Cloudflare altyapısında, yurt dışındaki sunucularda da saklanabilir. Giriş işlemini Google yürütür. Site
        yöneticisi teknik olarak veritabanına erişebilir. Oynatıcıdaki üçüncü taraf siteler hesap bilgini almaz;
        ancak videoyu açtığında IP adresin gibi bağlantı bilgilerini kendileri görebilir.
      </p>

      <H2>Silme ve haklarının kullanımı</H2>
      <p className="mt-3">
        Hesap sayfasından verilerini indirebilir, hesabını sunucudaki listenle birlikte silebilirsin. Silinen veri,
        veritabanının geri yükleme geçmişinde en çok 30 gün daha kalabilir. KVKK&apos;nın 11. maddesindeki
        haklarınla ilgili başvurularını{" "}
        <a href={`mailto:${EMAIL}`} className="font-semibold text-fg underline underline-offset-2">{EMAIL}</a>{" "}
        adresine gönderebilirsin.
      </p>
    </article>
  );
}
