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

## TMDB Anahtarı (İsteğe Bağlı)

Uygulama varsayılan olarak yerleşik `mozkantracker.vercel.app/api/tmdb` proxy'si ve 24 saatlik yerel disk önbelleğiyle anahtarsız çalışır. İsterseniz **Ayarlar** ekranından kendi TMDB Read Token veya API Key'inizi girerek ya da `desktop/.env` dosyasına ekleyerek doğrudan kendi kotanızla bağlanabilirsiniz:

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

Tire içeren etiketler (`v0.3.0-beta.1`) beta sayılır: GitHub'da ön sürüm (prerelease) olarak yayınlanır, kararlı kanal onları görmez. Ayarlar'da **Beta sürümleri al** açık olan kurulumlar `updater-beta` sürümündeki `latest.json`'u okur; iş akışı her imzalı sürümden sonra, daha yeniyse, o dosyayı oraya kopyalar.

### Kod imzalama

İmza için gereken anahtarlar tanımlı değilse paketler bugünkü gibi imzasız çıkar; iş akışı yalnızca bir bilgi notu düşer.

**Windows (Azure Trusted Signing).** İmzasız `.exe`/`.msi` dosyalarında SmartScreen "tanınmayan yayımcı" uyarısı verir. Azure'da bir Trusted Signing hesabı ve sertifika profili açıp, profile "Trusted Signing Certificate Profile Signer" rolü verilmiş bir uygulama kaydı (service principal) oluşturun. Sonra depoda:

- Gizli anahtarlar (*Secrets*): `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_TENANT_ID`
- Değişkenler (*Variables*): `AZURE_SIGNING_ENDPOINT` (ör. `https://weu.codesigning.azure.net`), `AZURE_SIGNING_ACCOUNT`, `AZURE_SIGNING_PROFILE`

Hepsi tanımlıysa iş akışı `trusted-signing-cli`'yi kurar ve Tauri'nin `bundle.windows.signCommand` ayarıyla her ikili dosyayı imzalar.

**macOS (imza + noterleme).** Apple Developer Program üyeliği gerekir. Gizli anahtarlar: `APPLE_CERTIFICATE` (Developer ID Application sertifikasının base64'lenmiş `.p12` hali), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY` (ör. `Developer ID Application: Ad Soyad (TEAMID)`), `APPLE_ID`, `APPLE_PASSWORD` (uygulamaya özel parola), `APPLE_TEAM_ID`. Altısı da tanımlıysa Tauri uygulamayı imzalar ve noterlemeye gönderir; Gatekeeper "geliştirici doğrulanamadı" demez.
