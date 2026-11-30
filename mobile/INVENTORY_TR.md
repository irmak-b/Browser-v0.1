# Mobil kaynak envanteri — iOS dalı

Bu envanter `.github/workflows/mobile-ios.yml` ve `mobile/ios/` prototipi için ayrıdır; masaüstü `docs/GITHUB_DOSYA_LISTESI.json` envanterini değiştirmez. Listelenen dosyalar uygulama/CI kaynakları, test girdileri, pinned filtre çıktıları ve atıf/lisans metinleridir.

## İzlenen iOS dosyaları

- `.github/workflows/mobile-ios.yml`: yalnız iOS branch'i için macOS Actions IPA iş akışı
- `mobile/ios/Package.swift`, `xtool.yml`, `BrowserCore.xcodeproj/project.pbxproj`, `Info.plist`, `Info-Xcode.plist`
- `mobile/ios/Sources/BrowserCore/*.swift`: adres/politika, tarayıcı, sekme yaşam döngüsü, görünüm ve tanı kaynakları
- `mobile/ios/Sources/BrowserCore/Resources/blocker-network-NNN.json`, `blocker-cosmetics-NNN.json`: 8.000 kural/dosya altında WKContentRuleList girdileri
- Aynı `Resources/` dizinindeki `FILTER-SOURCES.txt`, EasyList/uAssets/AdGuard ve Ghostery scriptlet lisansları, pinned `youtube-early.json` ve üç persona PNG'si
- IPA/simülatör betikleri `Resources/` içindeki her dosyayı app bundle kopyasıyla byte-byte karşılaştırır
- `FilterSmoke.swift`: yalnız açıkça işaretli Debug simülatöründe çalışan gerçek localhost navigasyonu, üretim DonanımHaber CSS kuralı/istisnası ve ağ kuralı smoke testi; `scripts/fixture-server.mjs` yalnız döngüsel test içeriğini yerel olarak sunar ve istek sayaçlarıyla doğrulanır
- `TabLifecycle.swift` ve `Tests/lifecycle.cjs` güvenli arka plan bırakma/sessize alma davranışlarını sınar
- `mobile/ios/Tests/`, `mobile/ios/scripts/`: host/fixture testleri ve imzasız derleme/simulator araçları; workflow adres, yaşam döngüsü, localhost fixture server, derleyici ve YouTube fixture testlerini çalıştırır
- `mobile/ios/README_TR.md`, `mobile/shared/README_TR.md`, `mobile/INVENTORY_TR.md`
- `mobile/shared/compile-filters.mjs`, `compile-filters.test.mjs`: platform argümanlı çevrimdışı derleyici ve regresyon testleri
- `mobile/ios/third-party/adblock/`: kaynak dağıtımı için lisans/NOTICE kayıtları; Xcode resource bundle'a kopyalanmaz

## Yeniden üretim ve iOS CI

Repo kökünden `node --test mobile/shared/compile-filters.test.mjs` ile ortak derleyici doğrulanır; `node mobile/shared/compile-filters.mjs ios` yalnız iOS `Resources/blocker-*.json` dosyalarını ve ilgili lisans/atfı yeniler. Workflow dosyası kaynak repoda izlenir; yalnız seçilen iOS dalında çalıştırılacak biçimde sınırlandırılmıştır. Android kaynağı ve Android asset'i bu iOS iş ağacında bulunmaz; isteğe bağlı kardeş iş akışı Android dalında tutulur.

## Kaynağa alınmayan makine/üretilmiş içerik

Xcode DerivedData, `build/`, `.build/`, `.swiftpm/`, simulator profilleri, SDK/Toolchain, sertifika/provisioning profile, signing key, kullanıcı/cache/log ve gerçek cihaz verisi kaynak arşivine girmez. İmzalama sırrı workflow/repository ayarlarından ya da yerel makinelerden dışa aktarılmaz.
