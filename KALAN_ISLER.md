# MozkanTracker — Kalan işler

13 Aralık 2026 · `feature/tracker-reliability` · Son kod commit’i `f8bcb7d`

## Devam noktası

İlk iş olarak masaüstündeki “Bana özel öner” akışını ve testlerini incele.
Web’de de kullanılabilecek sıralama kurallarını belirle. Aşağıdaki sıra ve
uygulama ayrıntıları öneridir.

## Yapılacaklar

- [ ] **Kişiselleştirilmiş film ve dizi önerileri**
  - `desktop/src/lib/robot.ts` ve `desktop/src/lib/__tests__/robot.test.ts` dosyalarından başla.
  - Web’de favorileri ve kişisel puanları kullanarak öneriler sun. Bitirilen yapımları ele.
  - Henüz tercih verisi olmayan kullanıcıya popüler yapımları göster. Önerinin nedenini kısaca belirt.
- [ ] **Grafiklerle izleme istatistikleri**
  - `src/app/listem/my-list.tsx` içindeki mevcut özetlere aylık izleme sayısı, puan dağılımı ve tür kırılımı ekle.
  - Tarihi bilinmeyen kayıtları aylara dağıtma. Tahmini izleme süresini açıkça etiketle.
- [ ] **İzleme geçmişi ve takvim görünümü**
  - `watchedDate` alanı bulunan kayıtları tarihe göre göster. Mevcut yayın takviminde geçmiş ve yaklaşan bölümleri ayrı görünümlerde sun.
  - Bölüm bazında tarih ve tekrar izleme için kayıt modelini değerlendir. Eski yedeklerle uyumluluğu koru. `updatedAt` alanını izleme tarihi olarak kullanma.
- [ ] **Benzer yapımların sıralanması**
  - Film ve dizi detaylarında kullanılan TMDB önerilerini ortak tür, puan ve oy sayısına göre yeniden sırala.
  - Açık olan yapımı ve yinelenen sonuçları ele. Eksik verili sonuçlarla sıralamayı test et.
- [ ] **Web ve masaüstü özelliklerinin eşitlenmesi**
  - Keşfet filtrelerini, özel listeleri, değerlendirmeleri, önerileri ve geçmişi iki istemcide karşılaştır. Eksikleri platform bazında işaretle.
  - Ortak veri kurallarını `shared/` altında tut. Web → masaüstü → web yedek aktarımında kayıtların korunduğunu doğrula.

## Son doğrulama

Web’de gelişmiş filtreler, mobil gezinme, favoriler, özel listeler, puan,
not, izleme tarihi ve silme onayı tamamlandı. Son çalıştırmada 39 birim
testi ve 10 Chromium testi geçti. Lint, TypeScript, Next.js ve Vinext
derlemeleri başarılıydı. Mobil görünüm tarayıcı emülasyonunda kontrol edildi.
Değişiklikler yerel branch’te. Push ve dağıtım yapılmadı.
