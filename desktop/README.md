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
