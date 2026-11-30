# Mobil kaynak envanteri

Bu envanter yalnız yerel mobil uygulama kaynaklarını ve dağıtıma giren filtre lisans/JSON varlıklarını kapsar. Desktop GitHub kaynak envanterinin yerine geçmez. Dosyalar platform kökleri ve ortak derleyici altında tutulur.

## Android iş ağacı

- `android/settings.gradle`, `android/build.gradle`, `android/gradle.properties`, `android/gradle/verification-metadata.xml`, `android/app/build.gradle`, `android/app/gradle.lockfile`
- `android/app/src/main/AndroidManifest.xml`
- `android/app/src/main/java/dev/browsercore/mobile/` altındaki Java uygulama kaynakları
- `android/app/src/androidTest/` altındaki cihaz doğrulama girişi; `android/tests/` altındaki host fixture/model kontrolleri
- `android/app/src/main/res/` altındaki drawable, values, network-security ve data-extraction XML kaynakları
- `android/app/src/main/assets/blocker.json`, `youtube-early.json`, `youtube-wrapper.js`, `FILTER-SOURCES.txt` ve kullanılan upstream lisans metinleri
- `android/README_TR.md`
- `android/VALIDATION_TR.md`

`blocker.json` ve lisans varlıkları `shared/compile-filters.mjs android` ile pinned kaynaklardan yeniden üretilebilir. Tam kaynak URL/hash listesi `src/main/browser/filter-data/20261028/manifest.json` içindedir.

## Ortak geliştirme girdileri

- `shared/compile-filters.mjs`: bağımlılıksız, platform argümanlı Node CLI
- `shared/compile-filters.test.mjs`: kaynak hash, native kural alt kümesi, exception kapsamı, kozmetik ve YouTube negatifleri
- `shared/README_TR.md`: komutlar, kaynak/lisans, kapsam ve Android/iOS farkları
- `INVENTORY_TR.md`: bu mobil kapsam/çıkarma kaydı

## İsteğe bağlı iOS iş akışı

iOS prototipi ayrı `codex/mobile-ios` yerel dalında tutulur. Dal birleştirilince `ios/Package.swift`, `ios/Sources/BrowserCore/`, `ios/Tests/`, `ios/README_TR.md` ve `ios/Sources/BrowserCore/Resources/blocker-*.json` kaynak/varlıkları iOS kapsamına girer. Komut `node mobile/shared/compile-filters.mjs ios` olup Android assets'ini değiştirmez. iOS SDK/DerivedData, Xcode proje kullanıcı durumu ve imzalama anahtarı kaynak envanterine girmez.

## Dışlanan yerel veriler

`android/.gradle/`, `android/.gradle-home/`, `android/**/build/`, SDK/NDK ve Unity klasörleri, `local.properties`, `.cxx/`, imza anahtarları, kullanıcı profil/cache ve kişisel veriler kaynak teslimine alınmaz. Bu envanter listelenen kaynak/varlık yoluyla sınırlıdır; çalışma makinesinin genel klasörlerini taramaz.
