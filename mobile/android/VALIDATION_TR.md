# Android V1.0.18.0 doğrulaması

Windows x64, Temurin JDK 17.0.18, Gradle 9.1.0, Android Gradle Plugin 9.0.0, AndroidX WebKit 1.12.1, SDK Platform 36 ve Build Tools 36.0.0 ile 30 Kasım 2026.

| Durum | Komut veya kapsam | Sonuç |
| --- | --- | --- |
| [YAPILDI] | `gradle --offline :app:assembleDebug :app:assembleDebugAndroidTest :app:lintDebug` | Çıkış 0. Uygulama ve test APK'ları ayrı üretildi. Lint 0 hata ve 3 uyarı verdi. Uyarılar HTTP desteği, API 33 geri gezinme özniteliği ve WebView dokunma gözlemcisini kapsar. Dokunma gözlemcisi olayı WebView'a iletir. |
| [YAPILDI] | `tests/model.ps1 -JavaHome <JDK 17>` | Çıkış 0. Adres politikası, filtre istisnaları ve CSS kapsamı, olay tekilliği ve geçmiş sınırları, dokunulan hedef eşleşmesi ve veri servisi bağlantısız dönüşleri. |
| [YAPILDI] | `node tests/youtube.cjs` | Çıkış 0. Pinned beş kuralın özeti doğrulandı. Yerel oynatıcı verisindeki reklam alanları giderildi ve `streamingData` korundu. Yalnız üç HTTPS alan adı ve üst belge kabul edilir. Aynı belgeye ikinci uygulama ek kanca kurmaz. |
| [YAPILDI] | `apksigner verify --verbose` | Her iki APK için çıkış 0. APK Signature Scheme v2 doğrulandı. Uygulama paketi `dev.browsercore.mobile`, minSdk 29, targetSdk 36. APK içindeki reklam kuralı, YouTube kaynağı ve atıflar kaynak dosyalarıyla eşleşti. |
| [YAPILDI] | `adb shell am instrument -w dev.browsercore.mobile.test/dev.browsercore.mobile.SmokeInstrumentation` | Çıkış 0. WHPX ile penceresiz AOSP Android 14/API 34 x86_64 ve WebView 113.0.5672.136 üzerinde her iki APK kuruldu. Yerel yönlendirme, sorgu ve fragment temizliği, reklam hedefi engelleme, dosya URL'si reddi, WebView güvenlik ayarları ve JS köprüsü yokluğu, boş sekmeler, dört görünüm sınırı, bellekte tutma tercihi, kapalı sekme geri açma ve SQLite yer imi işlemleri geçti. Belge başlangıcı ve ses denetimi, WebView ilgili desteği bildirdiğinde sınanır. |
| [BEKLEME] | Gerçek site ve cihaz denemeleri | Canlı YouTube reklam/oynatma, DPI, dokunma/IME, izin diyalogları, dış dosya sağlayıcıları ve CPU/RAM karşılaştırması ayrıca ölçülür. |

Debug uygulama APK'sı 4.145.239 bayt, SHA-256 `849c19f1a5f496b6ec9000701dea484647de7370619e38ab3aa7dc9343ab7f2e`. Test APK'sı 56.832 bayt, SHA-256 `19ac6181df23eab9fd84babc8894c577683ee0a697c60823ca576fad4ac3697`. Bu değerler bu derlemenin dosyalarına aittir.

Telefon ve emülatör komutları ile masaüstüne göre kapsam [Android rehberinde](README_TR.md) bulunur.
