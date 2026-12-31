# mozkantracker

**🔗 Canlı / Live: [watch.mozkan.com.tr](https://watch.mozkan.com.tr)**

[Türkçe](#-türkçe) · [English](#-english)

---

## 🇹🇷 Türkçe

Dizi ve filmleri ara, Türkiye'de **hangi platformda** izlenebildiğini gör, izlediklerini bölüm bölüm takip et. Hesap gerekmez; veriler tarayıcında saklanır. İstersen giriş yapıp listeni cihazların arasında eşitleyebilirsin.

### Özellikler

- **Arama + canlı öneriler** — yazarken afişli öneri listesi, klavyeyle gezinme
- **Detay sayfası** — özet, tür, süre, puan, oyuncular, fragman (YouTube), benzer yapımlar, IMDb linki
- **Nerede izlenir** — Türkiye için abonelik / ücretsiz / kiralık / satın alma platformları (TMDB + JustWatch verisi)
- **Keşfet** — platforma (Netflix, Prime Video, Disney+, BluTV…) ve türe göre filtrele; popüler / en iyi / en yeni sıralama
- **Diziler** — sezon ve bölüm listesi, son yayınlanan ve sıradaki bölüm
- **Gömülü oynatıcı** (`/izle`) — birden fazla üçüncü taraf kaynak, çalışmayan kaynakta otomatik yedeğe geçiş, kaldığın saniyeden devam, bölüm bitince otomatik "izledim"
- **Listem** — İzleyeceğim / İzliyorum / Bitirdim durumları, bölüm bölüm işaretleme, ilerleme çubuğu, izleme istatistikleri
- **Kaldığın yerden devam** — ana sayfada her dizinin izlenmemiş ilk bölümü, tek tıkla işaretle
- **Takvim** — takip ettiğin dizilerin yaklaşan bölümleri, tarihe göre
- **Yedekleme** — listeni JSON olarak indir ya da GitHub Gist'e yükle; başka cihazda (masaüstü uygulaması dahil) önizleyip birleştir
- **PWA** — telefonun ana ekranına uygulama gibi eklenebilir; daha önce açtığın sayfalar ve Listem bağlantı olmadan da açılır
- **Masaüstü ve iPhone uygulaması** — Windows, macOS, Linux ve iPhone için ayrı uygulama: [desktop/README.md](desktop/README.md)

### Basit mod (anahtarsız)

TMDB anahtarı yoksa site **TVmaze** ile çalışır: dizi arama, detay, sezon/bölüm, takip ve takvim aktif kalır. Filmler, "nerede izlenir" ve Keşfet için TMDB anahtarı gerekir.

### Altyazılar

VidSrc kaynağı altyazıyı Türkçe açar. `WYZIE_KEY` tanımlıysa altyazı bizim `/api/subtitle` proxy'mizden UTF-8 WebVTT olarak geçer; böylece `don't → don?t` ve Türkçe karakter bozulmaları önlenir. Anahtar [sub.wyzie.io/redeem](https://sub.wyzie.io/redeem) adresinden ücretsiz alınır; tanımlı değilse mevcut kaynak davranışı aynen kalır.

### Kurulum

1. [themoviedb.org](https://www.themoviedb.org) üzerinde ücretsiz hesap aç.
2. [API ayarları](https://www.themoviedb.org/settings/api) sayfasından **API Read Access Token** al.
3. Proje kökünde `.env.local` oluştur (`.env.example` örnek alınabilir):

   ```env
   TMDB_READ_TOKEN=eyJhbGciOi...
   # veya v3 anahtarı:
   # TMDB_API_KEY=...
   ```

4. Çalıştır:

   ```bash
   npm install
   npm run dev
   ```

   → http://localhost:3000

### Yayına alma (Cloudflare Workers)

Site [vinext](https://github.com/cloudflare/vinext) ile derlenip Cloudflare Workers'ta çalışır (`wrangler.jsonc`). Anahtarlar Worker'a gizli değişken olarak bir kez eklenir:

```bash
npx wrangler secret put TMDB_READ_TOKEN
npx wrangler secret put WYZIE_KEY   # isteğe bağlı
```

Elle yayınlamak için:

```bash
npm run build:vinext
npm run deploy:vinext
```

**Hesaplar ve eşitleme (isteğe bağlı).** Google ile giriş ve liste eşitlemesi Cloudflare D1 kullanır. İlk kurulumda bir kez:

```bash
npx wrangler d1 create watch-mozkan                 # çıkan database_id'yi wrangler.jsonc'daki DB kaydına ekle
npx wrangler d1 migrations apply DB --remote        # her yeni migrations/ dosyasında tekrarla
npx wrangler secret put BETTER_AUTH_SECRET          # en az 32 karakter, rastgele
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put ACCOUNTS_ALLOWED_EMAILS     # isteğe bağlı: yalnızca bu adresler hesap açabilir
```

Google Cloud'daki OAuth istemcisinin yönlendirme adresi `https://watch.mozkan.com.tr/api/auth/callback/google` olmalı. `ACCOUNTS_ENABLED` değerini `"0"` yapmak hesapları kapatır, site yerel listeyle çalışmayı sürdürür. PR önizlemelerinde hesaplar kapalıdır.

Yerelde denemek için `.dev.vars.example` dosyasını `.dev.vars` olarak kopyala, sonra `npm run db:local` ve `npm run dev:vinext` (http://localhost:3001/hesap). Testler: `npm run test:e2e:accounts`.

**Otomatik yayın.** Depoya `CLOUDFLARE_API_TOKEN` ("Edit Cloudflare Workers" şablonuyla oluşturulmuş) ve `CLOUDFLARE_ACCOUNT_ID` gizli anahtarları eklenince `Deploy Web` iş akışı `master`'a gelen her değişikliği denetleyip yayınlar. Pull request'lerde trafiği değiştirmeyen bir önizleme sürümü yüklenir ve adresi PR'a yorum olarak yazılır.

API uçlarının hız sınırları (`ratelimits`, `wrangler.jsonc`) tüm Worker örnekleri arasında ortaktır; TMDB yanıtları Cloudflare'in kenar önbelleğinde tutulur. `next dev` ile yerelde çalışırken bunların yerine bellek içi sayaç kullanılır.

---

## 🇬🇧 English

Search TV shows and movies, see **which streaming platforms** carry them in Turkey, and track what you watch episode by episode. No account needed — everything is stored in your browser.

### Features

- **Search with live suggestions** — poster previews as you type, keyboard navigation
- **Detail pages** — overview, genres, runtime, rating, cast, YouTube trailer, recommendations, IMDb link
- **Where to watch** — subscription / free / rent / buy providers for Turkey (TMDB + JustWatch data)
- **Discover** — filter by platform (Netflix, Prime Video, Disney+, BluTV…) and genre; sort by popular / top rated / newest
- **TV shows** — season and episode lists, last aired and next upcoming episode
- **Embedded player** (`/izle`) — multiple third-party sources, automatic fallback when a source fails, resume from the exact second, auto-mark as watched when an episode ends
- **My List (Listem)** — Plan to watch / Watching / Completed, per-episode tracking, progress bars, watch stats
- **Continue watching** — first unwatched episode of every show on the home page, one-click mark
- **Calendar (Takvim)** — upcoming episodes of the shows you follow, grouped by date
- **Backup** — export your list as JSON or push it to a GitHub Gist; preview and merge it on another device (the desktop app included)
- **PWA** — installable to your phone's home screen; pages you have opened and My List load without a connection
- **Desktop and iPhone app** — a separate app for Windows, macOS, Linux and iPhone: [desktop/README.md](desktop/README.md)

### Keyless mode

Without a TMDB key the app falls back to **TVmaze**: show search, details, seasons/episodes, tracking and calendar keep working. Movies, "where to watch" and Discover require a TMDB key.

### Subtitles

The VidSrc source turns subtitles on in Turkish. When `WYZIE_KEY` is set, subtitles are served through our `/api/subtitle` proxy as UTF-8 WebVTT, which fixes `don't → don?t` and broken Turkish characters. Get a free key at [sub.wyzie.io/redeem](https://sub.wyzie.io/redeem); without it the current source behaviour is unchanged.

### Getting started

1. Create a free account at [themoviedb.org](https://www.themoviedb.org).
2. Grab your **API Read Access Token** from the [API settings](https://www.themoviedb.org/settings/api).
3. Create `.env.local` in the project root (see `.env.example`):

   ```env
   TMDB_READ_TOKEN=eyJhbGciOi...
   # or a v3 key:
   # TMDB_API_KEY=...
   ```

4. Run:

   ```bash
   npm install
   npm run dev
   ```

   → http://localhost:3000

### Deploy (Cloudflare Workers)

The site is built with [vinext](https://github.com/cloudflare/vinext) and runs on Cloudflare Workers (`wrangler.jsonc`). Add the keys to the Worker once, as secrets:

```bash
npx wrangler secret put TMDB_READ_TOKEN
npx wrangler secret put WYZIE_KEY   # optional
```

To deploy by hand:

```bash
npm run build:vinext
npm run deploy:vinext
```

**Automatic deploys.** Once the repository has the `CLOUDFLARE_API_TOKEN` (made from the "Edit Cloudflare Workers" template) and `CLOUDFLARE_ACCOUNT_ID` secrets, the `Deploy Web` workflow checks and deploys every change to `master`. Pull requests get a preview version that takes no traffic; its URL is posted as a PR comment.

API rate limits (`ratelimits` in `wrangler.jsonc`) are shared across all Worker instances, and TMDB responses are kept in Cloudflare's edge cache. Under `next dev` an in-memory counter stands in for them.

---

## Teknoloji / Tech stack

- **Next.js 16** (App Router, Cache Components) · **React 19** · **TypeScript**, built with **vinext** for **Cloudflare Workers**
- Desktop / iPhone: **Tauri 2** (Rust) with a React + Vite frontend (`desktop/`)
- **Tailwind CSS 4**
- TMDB / TVmaze responses are cached server-side hourly with `use cache`; the API key stays on the server and never reaches the browser. / TMDB/TVmaze yanıtları sunucuda `use cache` ile saatlik önbelleğe alınır; anahtar tarayıcıya gitmez.

## Yasal not / Disclaimer

**Bu proje hiçbir video içeriği barındırmaz.** Meta veriler TMDB API'sinden (TMDB tarafından onaylanmamıştır), platform verileri JustWatch'tan alınır; oynatıcıdaki içerikler internette zaten herkese açık olan üçüncü taraf sitelerden bağlantı/gömme yoluyla gösterilir.

Telif hakkı size ait olan bir içeriğin kaldırılmasını istiyorsanız, hak sahipliğinizi gösteren belgelerle birlikte **[mozkandev@gmail.com](mailto:mozkandev@gmail.com)** adresine yazın; geçerli bildirimler en geç 30 gün içinde işleme alınır. Ayrıntılar: [LEGAL.md](LEGAL.md).

**This project does not host any video content.** Metadata comes from the TMDB API (not endorsed or certified by TMDB) and availability data from JustWatch; player content is linked or embedded from third-party sites where it is already publicly available.

If you own the copyright to content you want removed, email **[mozkandev@gmail.com](mailto:mozkandev@gmail.com)** with proof of ownership; valid notices are actioned within 30 days at the latest. Full policy: [LEGAL.md](LEGAL.md).
