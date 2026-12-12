import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Yasal Uyarı ve Telif Hakkı",
  description:
    "mozkantracker hiçbir video içeriği barındırmaz. Telif hakkı bildirimleri ve içerik kaldırma talepleri için iletişim bilgileri.",
};

const EMAIL = "mozkandev@gmail.com";

function Mail() {
  return (
    <a href={`mailto:${EMAIL}`} className="font-semibold text-fg underline underline-offset-2">
      {EMAIL}
    </a>
  );
}

function H2({ children }: { children: ReactNode }) {
  return <h2 className="font-display mt-10 text-xl text-fg sm:text-2xl">{children}</h2>;
}

function Ext({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="underline hover:text-fg">
      {children}
    </a>
  );
}

export default function LegalPage() {
  return (
    <article className="px-gutter mx-auto max-w-3xl py-10 text-sm leading-relaxed text-fg/80 sm:text-base">
      <p className="text-xs uppercase tracking-widest text-muted">Son güncelleme: 13 Aralık 2026</p>
      <h1 className="font-display mt-2 text-3xl text-fg sm:text-4xl">Yasal Uyarı ve Telif Hakkı Politikası</h1>

      <div className="mt-6 rounded-md border border-line bg-surface p-4 text-fg">
        <strong>Kısaca:</strong> mozkantracker hiçbir video barındırmaz. Telif hakkı size ait bir içeriğin
        kaldırılmasını istiyorsanız, hak sahipliğinizi gösteren belgelerle <Mail /> adresine yazın; geçerli
        bildirimler en geç 30 gün içinde işleme alınır.
      </div>

      <H2>1. İçerik barındırmıyoruz</H2>
      <p className="mt-3">
        mozkantracker (bu web sitesi, masaüstü uygulaması ve açık kaynak kodu) bir <strong>film ve dizi takip
        aracıdır</strong>. Sunucularımızda veya uygulamamızda <strong>hiçbir film, dizi, bölüm, video, ses ya da
        altyazı dosyası barındırılmaz, depolanmaz, yüklenmez veya dağıtılmaz.</strong>
      </p>
      <ul className="mt-3 list-disc space-y-2 pl-5">
        <li>
          Başlık, özet, afiş, oyuncu ve puan bilgileri <Ext href="https://www.themoviedb.org">TMDB</Ext> API&apos;sinden;
          platform bilgileri <Ext href="https://www.justwatch.com/tr">JustWatch</Ext> verilerinden alınır. Bu ürün TMDB
          API&apos;sini kullanır ancak TMDB tarafından onaylanmamıştır.
        </li>
        <li>
          Oynatıcıda görünen videolar, internette herkese açık olarak zaten yayında olan <strong>üçüncü taraf
          sitelerden</strong> bağlantı veya gömme (embed) yoluyla gösterilir. Bu içerikler o sitelerin sunucularında
          bulunur; varlığı, doğruluğu, yasallığı ve erişilebilirliği tamamen ilgili üçüncü tarafın sorumluluğundadır.
        </li>
        <li>Üçüncü taraf siteler üzerinde herhangi bir kontrolümüz, ortaklığımız veya ticari ilişkimiz yoktur.</li>
      </ul>

      <H2>2. Telif hakkı bildirimi ve içerik kaldırma</H2>
      <p className="mt-3">
        Fikri mülkiyet haklarına saygı duyuyoruz. Hak sahibi olduğunuz bir eserin hizmetimiz üzerinden izinsiz
        olarak erişilebilir hâle getirildiğini düşünüyorsanız, aşağıdaki bilgileri içeren bir bildirimi <Mail />{" "}
        adresine gönderin:
      </p>
      <ol className="mt-3 list-decimal space-y-2 pl-5">
        <li>Hakkının ihlal edildiğini düşündüğünüz eserin açık tanımı (eser adı, sezon/bölüm vb.).</li>
        <li>İlgili içeriğin hizmetimizdeki tam adresi (URL) veya uygulamada nasıl bulunacağının açıklaması.</li>
        <li>
          <strong>
            Telif hakkının veya ilgili lisansın size (ya da adına hareket ettiğiniz kişiye/kuruluşa) ait olduğunu
            gösteren belge veya kanıt.
          </strong>
        </li>
        <li>Ad-soyad veya kurum adı, posta adresi, telefon numarası ve e-posta adresi gibi iletişim bilgileriniz.</li>
        <li>
          İçeriğin bu şekilde kullanılmasına hak sahibi, temsilcisi veya kanun tarafından izin verilmediğine iyi
          niyetle inandığınıza dair beyan.
        </li>
        <li>
          Bildirimdeki bilgilerin doğru olduğuna ve hak sahibi adına hareket etmeye yetkili olduğunuza dair beyan ile
          ıslak veya elektronik imzanız.
        </li>
      </ol>
      <p className="mt-4">
        <strong className="text-fg">Süreç:</strong> Eksiksiz bildirimleri inceleyip haklı bulduğumuz içeriğe
        hizmetimiz üzerinden verilen bağlantıyı ve erişimi <strong className="text-fg">en geç 30 (otuz) gün
        içinde</strong> kaldırırız; mümkün olan durumlarda bu süreden çok daha önce işlem yaparız. Eksik veya
        doğrulanamayan bildirimler için ek bilgi isteyebiliriz. İçeriğin kendisi üçüncü taraf sunucularda
        bulunduğundan, kaynağından tamamen kaldırılması için ilgili siteye de başvurmanızı öneririz.
      </p>
      <p className="mt-3">Asılsız veya kötü niyetli bildirimlerin hukuki sorumluluk doğurabileceğini hatırlatırız.</p>

      <H2>3. Sorumluluğun sınırlandırılması</H2>
      <p className="mt-3">
        Hizmet &quot;olduğu gibi&quot; ve &quot;mevcut olduğu şekilde&quot; sunulur. Üçüncü taraf sitelerin
        içeriğinden, reklamlarından, güvenliğinden veya bu sitelere erişimden doğabilecek herhangi bir zarardan
        sorumlu değiliz. Kullanıcılar, hizmeti bulundukları ülkenin yasalarına uygun şekilde kullanmaktan kendileri
        sorumludur.
      </p>

      <H2>4. Değişiklikler</H2>
      <p className="mt-3">Bu metni gerektiğinde güncelleyebiliriz. Güncel sürüm her zaman bu sayfada yayımlanır.</p>

      <hr className="my-12 border-line" />

      <section lang="en">
        <h2 className="font-display text-2xl text-fg">English summary</h2>
        <p className="mt-3">
          mozkantracker is a movie and TV tracking tool and <strong>does not host, store, upload or distribute any
          video, audio or subtitle files</strong>. Metadata comes from the TMDB API (not endorsed or certified by
          TMDB) and availability data from JustWatch. Videos in the player are linked or embedded from third-party
          websites where they are already publicly available; that content resides on, and is the sole
          responsibility of, those third parties.
        </p>
        <p className="mt-3">
          If you own the copyright to material accessible through our service and want it removed, email <Mail />{" "}
          with: identification of the work; its URL or location in the app; <strong>proof that you own the copyright
          or are authorized to act for the owner</strong>; your contact details; a good-faith statement that the use is
          not authorized; and a statement that the notice is accurate, with your signature. We remove access to valid
          claims <strong>within 30 days at the latest</strong>, and much sooner wherever possible. False or bad-faith
          notices may result in legal liability. The service is provided &quot;as is&quot;; we are not responsible for
          third-party sites or their content.
        </p>
      </section>

      <p className="mt-10 text-fg">
        <strong>İletişim / Contact:</strong> <Mail />
      </p>
    </article>
  );
}
