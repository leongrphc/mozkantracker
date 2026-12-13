# MozkanTracker — Kalan işler

13 Aralık 2026 · `feature/tracker-reliability` · Yerel değişiklikler

## Devam noktası

Masaüstünde Keşfet filtreleriyle başla. `desktop/src/components/DiscoverView.tsx`,
`desktop/src/App.tsx` ve `desktop/src/lib/tmdb.ts` üzerinden filtreleri hem ilk
isteğe hem de sonraki sayfalara uygula. Web kuralları `src/lib/discovery.ts`
içinde. Sunucu ve Tauri üzerinden geçen parametreleri iki akışta da test et.

## Tamamlananlar

- [x] **Kişisel öneriler** — Web’de Listem → Bana özel öner, masaüstünde Robot ve ana sayfa aynı seçim kurallarını kullanıyor. Favoriler ve en az 8/10 puan verilen TMDB yapımlarından en fazla üçü seçiliyor. Öneriler kaynaklar arasında dönüşümlü alınıyor. Listede olanlar ve tekrarlar eleniyor. Web ve Robot, yeni sonuç bulamazsa haftanın popülerlerini gösteriyor.
- [x] **Grafikler** — Listem → Grafikler son 12 ayın izleme sayılarını, kişisel puan dağılımını ve listedeki en yaygın altı türü gösteriyor. Tarihsiz kayıtlar aylara eklenmiyor. Süre tahmini olarak işaretlendi. Tür bilgisi eksik eski kayıtlar için tür tahmini yapılmıyor.
- [x] **Takvim ve geçmiş** — Web’de yayınlanmış bölümler, yaklaşan bölümler ve izleme geçmişi ayrı görünümlerde. Geçmişte geçerli `watchedDate` değerleri en yeniden eskiye sıralanıyor. İzleme geçmişi ve aylık grafik için gün sınırı İstanbul saatine göre belirleniyor.
- [x] **Benzer yapımlar** — TMDB film ve dizi detaylarında ortak tür sayısı önce geliyor. Eşitlikte oy sayısına göre ağırlıklandırılmış puan kullanılıyor. Açık yapım ve tekrarlar sıralamadan çıkarılıyor.
- [x] **Platform karşılaştırması ve yedek testi** — Ortak kurallar `shared/activity.ts`, `shared/recommendations.ts` ve `shared/backup.ts` içinde. `src/lib/tracker.test.ts` gerçek içe ve dışa aktarma işlevleriyle web → masaüstü → web geçişini sınar. TVmaze kayıtları, özel listeler, favoriler, değerlendirmeler, izlenen bölümler ve bölüm bazlı oynatma konumları korunuyor.

## Platform farkları ve sıradaki işler

| Alan | Web | Masaüstü |
| --- | --- | --- |
| Keşfet | Yıl aralığı, dil, süre, puan, oy sayısı, tür, platform ve sıralama | Tür, platform ve sıralama var. Diğer filtreler eksik. |
| Listeler | Favoriler, özel listeler ve ad değiştirme var. Puan ve başlığa göre sıralama eksik. | Favoriler, özel listeler ve sıralama var. Liste adı değiştirme eksik. |
| Değerlendirme | Puan, not, izleme tarihi ve gelecek tarih kontrolü var. | Puan, not ve tarih var. Gelecek tarihi kaydetme engeli eksik. |
| Öneriler | Kaynak yapım kart altında gösteriliyor. Serbest metinle öneri yok. | Robot ve ana sayfa var. Ana sayfada kart başına gerekçe yok. |
| Geçmiş | Takvimde kişisel geçmiş, yayınlananlar ve yaklaşanlar var. | Günlük istatistiklerde, takvim yalnızca yaklaşan bölümleri gösteriyor. |

## Bölüm ve tekrar izleme modeli

Mevcut v2 yedeğinde `watched` bölüm anahtarlarını tekilleştiriyor.
`watchedDate` yapım başına bir tarih tutuyor. İkisi de tekrarları saymaya
yetmiyor. Bu turda yedek biçimi değişmedi.

- [ ] İki istemciye birlikte, her izleme için benzersiz kimlik, yapım anahtarı, isteğe bağlı bölüm anahtarı ve izleme tarihi taşıyan bir olay listesi ekle.
- [ ] Birleştirmede olay kimliğine göre tekilleştir. Aynı gün tekrar izlenen bölümleri ayrı tut. Eski yedeklerdeki tarihsiz bölümlere tarih atama ve `updatedAt` kullanma.
- [ ] Eski yedekleri okumayı sürdür. Yeni alanı aktaramayan istemcilerde veri kaybını önlemek için sürüm kontrolünü ve iki yönlü aktarımı test et.

## Son doğrulama

Web’de 45, masaüstünde 45 birim testi ve Chromium’da 14 senaryo geçti.
Öneri ve takvim senaryolarında sabit API yanıtları kullanıldı.
Her iki tema 320 piksel genişliğinde tarayıcı emülasyonunda kontrol edildi.
Lint, TypeScript, Next.js, Vinext ve masaüstü ön yüz derlemeleri başarılı.
Vinext kaynak haritası ve rota sınıflandırması, masaüstü Vite derlemesi ise
HLS paket boyutu için uyarı verdi. Push ve dağıtım yapılmadı.
