# Browser Core iOS — geliştirme durumu

[KISMİ] SwiftUI ve WKWebView kaynak prototipi: HTTP(S) gezinme, arama, 32 sekme, oturumluk geçmiş, yerel yer imleri, arama/yakınlaştırma ve derlenmiş WebKit ağ/CSS filtreleri. Boş sekme WebView açmaz. Geçmiş sorgu ve fragmanı kaydetmez; kapalı sekmeyi geri açma oturum boyunca tam adresi bellekte tutar. Yer imleri yerel dosyada kalır. Kişisel veriler sunucuya gönderilmez; siteler kendi ağ isteklerini yapar.

[BEKLEME] 4b95c56 için macOS Actions cihaz IPA derlemesini üretti; WebKit filtreli simülatör başlatma aşaması `Missing bundle ID` hatasıyla durdu, artifact yüklenmedi. Bu takip sürümü app bundle kaynak yolunu doğrulayan ve gerçek CSS/domain istisnasını simülatörde smoke eden kontroller ekler; yeni Actions sonucu bekleniyor. Site filtre istisnası her kural parçasında ana sayfa URL istisnasına çevrilir; yönlendirme ve eşzamanlı sekme davranışı henüz cihazda doğrulanmadı. Boyutu bilinen ana-frame GET indirmeleri ve HTTPS ana-frame kamera/mikrofon kullanıcı kararı kodda var; iOS cihaz kabulü yapılmadı. Diğer indirme türleri, popup inceleme/izin akışı, ses durumu/mute, arka plan uyutma ve masaüstü eşdeğerliği tamamlanmadı; hareket izinleri reddedilir. Popup yalnız kullanıcı bağlantısını yeni sekmede açar. YouTube için masaüstünün beş seçilmiş scriptleti yalnız üç YouTube HTTPS ana-frame hostunda uygulanır; yerel Node fixture ilk yanıt/player JSON dönüşümünü sınar. iOS/WebKit filtrelemesi masaüstüyle tam eşdeğer değildir; tüm reklamları engelleme garantisi yoktur.

## Native filtre varlıkları

`Sources/BrowserCore/Resources/blocker-network-NNN.json` ve `blocker-cosmetics-NNN.json` ortak çevrimdışı derleyiciyle üretilir. Sabitlenmiş 28 Ekim 2026 snapshot'ı şu an 40.333 host kuralı ve 17.350 güvenli CSS seçicisi verir; dosyalar 8.000 kuralı aşmayacak biçimde bölünür. Kaynak hash'leri, atlanan biçimler, YouTube medya negatifleri ve istisna sınırları [`mobile/shared/README_TR.md`](../shared/README_TR.md) içindedir; resource bundle ilgili GPL lisans metinlerini ve `FILTER-SOURCES.txt` dosyasını da içerir.

Repo kökünden `node --test mobile/shared/compile-filters.test.mjs` ve `node mobile/shared/compile-filters.mjs ios` çalıştırılır. macOS Actions workflow'u bu kontrolleri yineler ve iOS kaynaklarına kayıtlı JSON ile yeniden üretilen pinned çıktı farklıysa başarısız olur. WKContentRuleList alt kümesi scriptlet eşdeğeri veya tam reklam engelleme garantisi değildir. Bu Windows ortamında iOS SDK derlemesi yapılamaz; macOS derleme kanıtı yalnız kullanıcı tarafından yetkilendirilmiş iOS branch workflow'undan gelir.

## Mac üzerinde imzasız IPA

Xcode ve iOS SDK kurulu macOS'ta, bu dizinde `bash scripts/build-unsigned-ipa.sh /tmp/browsercore-output` çalıştırın. Çıktı `BrowserCore-unsigned.ipa` imzasızdır, AltStore Classic'in kendi imzalamasını ve uyumlu cihazı gerektirir. Geliştirici kimliği veya parola bu betikte istenmez. Bu build makinesinde Xcode çalıştırılmadı; ilk Actions denemesi unsigned IPA'yı üretti ancak simulator adımındaki bundle ID sorunu nedeniyle artifact yüklenmedi. Takip Actions'ı simülatör filtre doğrulamasını da geçmelidir. Simulator build fiziksel cihaz kabulü değildir.

SwiftPM/xtool denemesi için `xtool.yml` kaynak metadata'sı bulunur; xtool 1.24.0 ve Swift 6.4.1 hedeflenmiştir. Apple SDK gereklidir; paket ve imza yolu ayrıca doğrulanmalıdır. SwiftPM testi iOS SDK ve uygun test hostu gerektirir. `Tests/BrowserCoreTests` adres politikası örneklerini içerir, çalıştırılmadı.

## Yerel araç kanıtı

Swift 6.4.1 Ubuntu arşivi resmi Swift 6.x anahtar parmak iziyle PGP doğrulandı; xtool 1.24.0 AppImage SHA-256 değeri GitHub release digest'iyle eşleşti. Bunlar bu çalışma sırasında geçici WSL dizinindeydi; kalıcı kurulum değildir. Swift ön yüzü Swift dosyalarını parse etti (exit 0, libc uyarısı); iOS tür denetimi ve derlemesi yapılmadı. Node YouTube fixture exit 0. macOS CI ve fiziksel cihaz kabulü bekliyor.
