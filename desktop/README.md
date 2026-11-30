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

## TMDB Anahtarı

Uygulama içindeki **Ayarlar** ekranından TMDB Read Token veya API Key girebilir, ya da `desktop/.env` dosyasına ekleyebilirsiniz:

```env
VITE_TMDB_READ_TOKEN=eyJhbGciOi...
```
