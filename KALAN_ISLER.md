# MozkanTracker — Kalan işler

13 Aralık 2026 · `master` · Web ve masaüstü v0.6.2 yayında

## Yayın

- [x] `feature/tracker-reliability` PR #1 ile master'a rebase edildi. Son commit'te CI'daki dört iş (quality, e2e, desktop-frontend, desktop-rust) geçti.
- [x] Web, Cloudflare Workers'a (`npm run build:vinext` + `npm run deploy:vinext`) dağıtıldı: https://watch.mozkan.com.tr. Master'a push otomatik dağıtım yapmaz.
- [x] Masaüstü v0.6.2, `v0.6.2` etiketiyle Release Desktop workflow'u üzerinden Windows, macOS ve Linux için imzalı paketler ve `latest.json` ile yayınlandı.
- [x] **Pencere düğmeleri** — Masaüstünde küçült / büyüt / kapat düğmeleri başlığın son öğesi oldu. Tam menü 1440 piksel ve üzerinde açılıyor, arama kutusu gerektiğinde daralıyor. 1280–1440 piksel arasında ayarlar ve profil düğmesinin pencere düğmelerinin altında kalması düzeldi.
- [ ] v0.6.1 kurulumundan otomatik güncelleme gerçek cihazda denenmedi. Kayıt anahtarı ve uygulama kimliği değişmediği için veri korunuyor.

## Tamamlananlar

- [x] **Masaüstü Keşfet filtreleri** — Ayrıntılı filtrelerde yıl aralığı, orijinal dil, azami süre, asgari puan ve oy sayısı var. İlk sayfa ve devam sayfaları aynı filtreleri kullanıyor. Sınırlar, ters yıl aralığının düzeltilmesi ve TMDB parametreleri `shared/discovery.ts` içinde.
- [x] **Bölüm tarihleri ve tekrarlar** — Web ve masaüstünde bölüm satırındaki Tarihler ile yapım detayındaki İzleme geçmişi üzerinden kayıt eklenebilir, tarihi değiştirilebilir veya tek tek silinebilir. Web’de Listem üzerinden de izlenen bir bölüm seçilebilir. Tekrarlar günlükte, aylık grafikte ve film veya bölüm süresi tahmininde sayılır.

- [x] **Kişisel öneriler** — Web’de Listem → Bana özel öner, masaüstünde Robot ve ana sayfa aynı seçim kurallarını kullanıyor. Favoriler ve en az 8/10 puan verilen TMDB yapımlarından en fazla üçü seçiliyor. Öneriler kaynaklar arasında dönüşümlü alınıyor. Listede olanlar ve tekrarlar eleniyor. Web ve Robot, yeni sonuç bulamazsa haftanın popülerlerini gösteriyor.
- [x] **Grafikler** — Listem → Grafikler son 12 ayın izleme sayılarını, kişisel puan dağılımını ve listedeki en yaygın altı türü gösteriyor. Tarihsiz kayıtlar aylara eklenmiyor. Süre tahmini olarak işaretlendi. Tür bilgisi eksik eski kayıtlar için tür tahmini yapılmıyor.
- [x] **Takvim ve geçmiş** — Web’de yayınlanmış bölümler, yaklaşan bölümler ve izleme geçmişi ayrı görünümlerde. Geçmişte geçerli `watchedDate` değerleri en yeniden eskiye sıralanıyor. İzleme geçmişi ve aylık grafik için gün sınırı İstanbul saatine göre belirleniyor.
- [x] **Benzer yapımlar** — TMDB film ve dizi detaylarında ortak tür sayısı önce geliyor. Eşitlikte oy sayısına göre ağırlıklandırılmış puan kullanılıyor. Açık yapım ve tekrarlar sıralamadan çıkarılıyor.
- [x] **Platform karşılaştırması ve yedek testi** — Ortak kurallar `shared/activity.ts`, `shared/recommendations.ts` ve `shared/backup.ts` içinde. `src/lib/tracker.test.ts` gerçek içe ve dışa aktarma işlevleriyle web → masaüstü → web geçişini sınar. TVmaze kayıtları, özel listeler, favoriler, değerlendirmeler, izlenen bölümler ve bölüm bazlı oynatma konumları korunuyor.

## Platform farkları ve sıradaki işler

| Alan | Web | Masaüstü |
| --- | --- | --- |
| Keşfet | Yıl aralığı, dil, süre, puan, oy sayısı, tür, platform ve sıralama | Aynı filtreler var. Tür ve platform seçenekleri sabit listeden geliyor. |
| Listeler | Favoriler, özel listeler, ad değiştirme ve sıralama (son güncellenen, kişisel puan, TMDB puanı, A–Z) var. | Aynısı var. Sıralama `shared/list-sort.ts`, ad kuralları web ile aynı (1–60 karakter, aynı ad yok, Favoriler değişmez). |
| Değerlendirme | Puan, not, izleme tarihi ve gelecek tarih kontrolü var. | Puan, not, izleme tarihi ve gelecek tarih kontrolü var. |
| Öneriler | Kaynak yapım kart altında gösteriliyor. Serbest metinle öneri yok. | Robot ve ana sayfa var. Ana sayfa kartlarında “… ile benzer” gerekçesi var; sinema tasarımında kartın üstüne gelince görünüyor. |
| Geçmiş | Takvimde kişisel geçmiş, yayınlananlar ve yaklaşanlar var. | Günlük istatistiklerde, takvim yalnızca yaklaşan bölümleri gösteriyor. |

## Bölüm ve tekrar izleme modeli

- [x] V3 yedeğinde `watchEvents` her yeni izlemeyi benzersiz kimlik, yapım anahtarı, varsa bölüm anahtarı ve tarihle saklar. Değerlendirmedeki `watchedDate` ayrı bir yapım izleme tarihi olarak korunur.
- [x] Birleştirme kimliğe göre yapılır. Aynı gün yapılan tekrarların kimlikleri farklıdır. Aynı kaydın tarih düzeltmelerinde en yeni değişiklik alınır. `updatedAt` izleme tarihi olarak kullanılmaz.
- [x] Tek bölüm ilk kez işaretlendiğinde İstanbul’daki gün kaydedilir. Toplu sezon işaretlemesi ve eski tarihsiz kayıtlar için tarih üretilmez. Tek tarih silindiğinde izlendi işareti korunur. İşaret kaldırılırken bağlı tarihler için onay istenir.
- [x] Sürümsüz, v1 ve v2 yedekler okunur. V3 dosyaları için iki istemci de güncel olmalıdır. Eski sürümler desteklemedikleri yedeği reddeder. Web → masaüstü → web aktarımı ve aynı yedeği birden fazla kez birleştirme test edildi.

## Son doğrulama

Web’de 49, masaüstünde 48 birim testi ve Chromium’da 15 senaryo geçti.
Öneri ve takvim senaryolarında sabit API yanıtları kullanıldı.
Web’in iki teması 320 piksel genişliğinde kontrol edildi. Masaüstü ön yüzünün
iki teması da Chromium’da sabit TMDB yanıtlarıyla denendi. Tauri komutuna
iletilen parametreler testte doğrulandı. Yerel Tauri uygulaması dev modda
derlenip açıldı ve elle denendi.
Lint, TypeScript, Next.js, Vinext ve masaüstü ön yüz derlemeleri başarılı.
Vinext kaynak haritası ve rota sınıflandırması, masaüstü Vite derlemesi ise
HLS paket boyutu (598 kB) için uyarı verdi.
