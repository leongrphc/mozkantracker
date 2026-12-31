# mozkantracker Desktop

`mozkantracker`'ın takip, yayın takvimi, Türkiye "Nerede izlenir?" ve TMDB keşfet özelliklerini; yerel Rust akış proxy'si, DNS-over-HTTPS, 18 Türkçe kaynak ve reklamsız HLS.js oynatıcısıyla birleştiren masaüstü istemcisi (Tauri v2).

## Çalıştırma

```bash
cd desktop
npm install
npm run tauri:dev
```

Kurulum paketi (`.exe` / `.msi`) üretmek için:

```bash
npm run tauri:build
```

## Testler

`desktop/` içinde:

```bash
npm run typecheck && npm run lint && npm test
cd src-tauri && cargo clippy --all-targets -- -D warnings && cargo test --lib
```

Depo kökünde, arayüzü iPhone profiliyle Playwright'ta sınamak için: `npm run test:e2e:desktop`.

## iPhone (IPA)

iPhone sürümü aynı kod tabanından `.github/workflows/ios.yml` ile macOS'ta derlenir. Paket imzasızdır; ücretsiz bir Apple kimliğiyle [SideStore](https://sidestore.io) ya da [AltStore](https://altstore.io) üzerinden yüklenir (ücretsiz imza 7 günde bir yenilenir; SideStore bunu arka planda yapar).

1. SideStore/AltStore'a kaynak olarak şunu ekleyin: `https://github.com/leongrphc/mozkantracker/releases/download/ios-source/altstore.json` (uygulamada **Ayarlar → Güncellemeler**'deki "SideStore'a Ekle" düğmesi de aynısını yapar).
2. Kaynaktan **mozkantracker**'ı kurun. Yeni sürümler aynı kaynaktan gelir; uygulama da açılışta GitHub'daki son `ios-v*` sürümünü denetler.

Her iş akışı çalışması `ios-v<sürüm>-<derleme>` etiketiyle bir ön sürüm yayınlar ve kaynak dosyasını günceller. Yedekler **Dosyalar → Bu iPhone'da → mozkantracker** klasörüne yazılır. iPhone'a özgü notlar: Chromecast için "Yerel Ağ" izni gerekir; HLS yayınları WebKit'in kendi oynatıcısıyla açılır (gerçek tam ekran, arka planda ses ve resim içinde resim).

## Tanılama

Uygulama günlüğü `mozkantracker.log` adıyla uygulama veri klasöründeki `logs` altına yazılır (Windows: `%LOCALAPPDATA%\com.mozkantracker.desktop\logs`). Hata bildirirken **Ayarlar → Tanılama → Tanılama bilgisini kopyala** sürümü, sistemi ve günlüğün son satırlarını panoya alır; token'lar ve ev klasörü maskelenir.

**Hesap.** Ayarlar → Hesap → Giriş yap kısa bir kod gösterir ve sitedeki hesap sayfasını açar; kod orada onaylanınca aktif profil hesapla eşitlenir (öbür profiller cihazda kalır). Oturum anahtarı aşağıdaki Gist token'ıyla aynı yerde saklanır. Geliştirme derlemesini yerel siteye bağlamak için `MOZKANTRACKER_SITE_URL=http://localhost:3001` ile başlatın.

GitHub Gist token'ı Windows Credential Manager'da ya da macOS/iOS Anahtar Zinciri'nde saklanır (Linux ve tarayıcıda yerel depolamada kalır).

## TMDB Anahtarı (İsteğe Bağlı)

Uygulama varsayılan olarak yerleşik `watch.mozkan.com.tr/api/tmdb` proxy'si ve 24 saatlik yerel disk önbelleğiyle anahtarsız çalışır. İsterseniz **Ayarlar** ekranından kendi TMDB Read Token veya API Key'inizi girerek ya da `desktop/.env` dosyasına ekleyerek doğrudan kendi kotanızla bağlanabilirsiniz:

```env
VITE_TMDB_READ_TOKEN=eyJhbGciOi...
```

## Yayınlama ve Otomatik Güncelleme

Uygulama içi imzalı otomatik güncelleme (`tauri-plugin-updater`) GitHub Releases üzerinden `latest.json` ile çalışır.

1. GitHub deposunda **Settings → Secrets and variables → Actions** altına `TAURI_SIGNING_PRIVATE_KEY` gizli anahtarını ekleyin (`~/.tauri/mozkantracker.key` içeriği).
2. Yeni sürüm yayınlamak için sürüm etiketi gönderin veya Actions üzerinden **Release Desktop** iş akışını manuel çalıştırın:

```bash
git tag v0.2.0
git push origin v0.2.0
```

Tire içeren etiketler (`v0.7.0-1`, `v0.7.0-2`…) beta sayılır. Ek yalnızca sayı olabilir: Windows MSI paketleyicisi `-beta.1` gibi ekleri kabul etmez, iş akışı böyle bir sürümü baştan reddeder. Beta sürümler GitHub'da ön sürüm (prerelease) olarak yayınlanır, kararlı kanal onları görmez. Ayarlar'da **Beta sürümleri al** açık olan kurulumlar `updater-beta` sürümündeki `latest.json`'u okur; iş akışı her imzalı sürümden sonra, daha yeniyse, o dosyayı oraya kopyalar.

### Kod imzalama

İmza için gereken anahtarlar tanımlı değilse paketler bugünkü gibi imzasız çıkar; iş akışı yalnızca bir bilgi notu düşer.

**Windows (Azure Trusted Signing).** İmzasız `.exe`/`.msi` dosyalarında SmartScreen "tanınmayan yayımcı" uyarısı verir. Azure'da bir Trusted Signing hesabı ve sertifika profili açıp, profile "Trusted Signing Certificate Profile Signer" rolü verilmiş bir uygulama kaydı (service principal) oluşturun. Sonra depoda:

- Gizli anahtarlar (*Secrets*): `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_TENANT_ID`
- Değişkenler (*Variables*): `AZURE_SIGNING_ENDPOINT` (ör. `https://weu.codesigning.azure.net`), `AZURE_SIGNING_ACCOUNT`, `AZURE_SIGNING_PROFILE`

Hepsi tanımlıysa iş akışı `trusted-signing-cli`'yi kurar ve Tauri'nin `bundle.windows.signCommand` ayarıyla her ikili dosyayı imzalar.

**macOS (imza + noterleme).** Apple Developer Program üyeliği gerekir. Gizli anahtarlar: `APPLE_CERTIFICATE` (Developer ID Application sertifikasının base64'lenmiş `.p12` hali), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY` (ör. `Developer ID Application: Ad Soyad (TEAMID)`), `APPLE_ID`, `APPLE_PASSWORD` (uygulamaya özel parola), `APPLE_TEAM_ID`. Altısı da tanımlıysa Tauri uygulamayı imzalar ve noterlemeye gönderir; Gatekeeper "geliştirici doğrulanamadı" demez.
