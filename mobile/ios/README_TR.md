# Browser Core iOS — geliştirme durumu

iOS kaynakları GitHub'daki `ios` dalında (`mobile/ios/`) tutulur.

[KISMİ] SwiftUI ve WKWebView kaynak prototipi: HTTP(S) gezinme, arama, 32 sekme, oturumluk geçmiş, yerel yer imleri, arama/yakınlaştırma ve derlenmiş WebKit ağ/CSS filtreleri. Boş sekme WebView açmaz. Geçmiş sorgu ve fragmanı kaydetmez; kapalı sekmeyi geri açma oturum boyunca tam adresi bellekte tutar. Yer imleri yerel dosyada kalır. Kişisel veriler sunucuya gönderilmez; siteler kendi ağ isteklerini yapar.

[YAPILDI] 30 Kasım 2026 macOS Actions [run 46424720376](https://github.com/irmak-b/Browser-v0.1/actions/runs/46424720376), commit `dbfab1f89e49c0a2624c7155d0625562ba691957`, imzasız cihaz IPA'sını üretti ve iOS 18.5 simülatör WebKit smoke testini geçti. IPA artifact ID `15380721111`; doğrulanmış IPA SHA-256 `455aac3cc142eaf685bce932f58758d446b9000e4b0b7345574aebbb00ba6f20` (941.227 bayt), arm64 ve iOS 16+ hedefli. Gerçek localhost sayfasında üretimdeki DonanımHaber CSS seçicisi ilk aşamada gizlendi; yerel site istisnası sonrası yeniden yüklemede görünür oldu. Aşamalı sayaçlar doğruladı: ilk/izinli sayfa `1/1`, engellenen görsel `0/1`, izinli görsel `1/1`. Dokuz kural parçasının ilk soğuk derlemesi toplam yaklaşık 23,1 sn sürdü; yeniden derleme yaklaşık 18,2 sn sürdü. İmzalama veya gerçek cihaza kurulum yapılmadı. Yönlendirme ve eşzamanlı sekme davranışı henüz gerçek cihazda doğrulanmadı. Boyutu bilinen ana-frame GET indirmeleri ve HTTPS ana-frame kamera/mikrofon kullanıcı kararı kodda var; iOS cihaz kabulü yapılmadı. Diğer indirme türleri, popup inceleme/izin akışı ve masaüstü eşdeğerliği tamamlanmadı; hareket izinleri reddedilir. Popup yalnız kullanıcı bağlantısını yeni sekmede açar. YouTube için masaüstünün beş seçilmiş scriptleti yalnız üç YouTube HTTPS ana-frame hostunda uygulanır; yerel Node fixture ilk yanıt/player JSON dönüşümünü sınar. iOS/WebKit filtrelemesi masaüstüyle tam eşdeğer değildir; tüm reklamları engelleme garantisi yoktur.

## Native filtre varlıkları

`Sources/BrowserCore/Resources/blocker-network-NNN.json` ve `blocker-cosmetics-NNN.json` ortak çevrimdışı derleyiciyle üretilir. Sabitlenmiş 28 Ekim 2026 snapshot'ı şu an 40.333 host kuralı ve 17.350 güvenli CSS seçicisi verir; dosyalar 8.000 kuralı aşmayacak biçimde bölünür. Kaynak hash'leri, atlanan biçimler, YouTube medya negatifleri ve istisna sınırları [`mobile/shared/README_TR.md`](../shared/README_TR.md) içindedir; resource bundle ilgili GPL lisans metinlerini ve `FILTER-SOURCES.txt` dosyasını da içerir.

Repo kökünden `node --test mobile/shared/compile-filters.test.mjs` ve `node mobile/shared/compile-filters.mjs ios` çalıştırılır. macOS Actions workflow'u bu kontrolleri yineler ve iOS kaynaklarına kayıtlı JSON ile yeniden üretilen pinned çıktı farklıysa başarısız olur. WKContentRuleList alt kümesi scriptlet eşdeğeri veya tam reklam engelleme garantisi değildir. Bu Windows ortamında iOS SDK derlemesi yapılamaz; macOS derleme kanıtı yalnız kullanıcı tarafından yetkilendirilmiş iOS branch workflow'undan gelir.

## Mac üzerinde imzasız IPA

Xcode ve iOS SDK kurulu macOS'ta, bu dizinde `bash scripts/build-unsigned-ipa.sh /tmp/browsercore-output` çalıştırın. Çıktı `BrowserCore-unsigned.ipa` imzasızdır, AltStore Classic'in kendi imzalamasını ve uyumlu cihazı gerektirir. Geliştirici kimliği veya parola bu betikte istenmez. Bu Windows ortamında Xcode çalıştırılmadı. En son Actions run'ı IPA artifact'ı yükledi ve simülatör CSS/site istisnası smoke testini geçti. IPA betiği kaynak, persona görselleri ve lisanslar dahil tüm `Resources/` dosyalarını app bundle kopyalarıyla byte-byte karşılaştırır. Simulator build fiziksel cihaz kabulü değildir.

SwiftPM/xtool denemesi için `xtool.yml` kaynak metadata'sı bulunur; xtool 1.24.0 ve Swift 6.4.1 hedeflenmiştir. Apple SDK gereklidir; paket ve imza yolu ayrıca doğrulanmalıdır. SwiftPM testi iOS SDK ve uygun test hostu gerektirir. `Tests/BrowserCoreTests` adres politikası örneklerini içerir, çalıştırılmadı.

## Yerel araç kanıtı

Swift 6.4.1 Ubuntu arşivi resmi Swift 6.x anahtar parmak iziyle PGP doğrulandı; xtool 1.24.0 AppImage SHA-256 değeri GitHub release digest'iyle eşleşti. Bunlar bu çalışma sırasında geçici WSL dizinindeydi; kalıcı kurulum değildir. Swift ön yüzü Swift dosyalarını parse etti (exit 0, libc uyarısı); iOS tür denetimi ve derlemesi Windows'ta yapılmadı. macOS CI (run `46424720376`) Node filtre, YouTube, adres/sekme/loopback fixture testlerini; unsigned IPA derlemesini ve iOS 18.5 simülatör WebKit smoke testini geçti. Gerçek iPhone ve gerçek video/izin/indirme/redirect/popup kabulü bekliyor.

## 1.0.18 mobil kaynak kapsamı

[KISMİ] Üç mevcut karakter ve renk seçimi yalnız görünümü değiştirir. Menüde yer imleri, oturum geçmişi ve bağlantısız veritabanı paneli vardır; kayıtları getir/ekle işlevleri bağlanmadığını bildirir, Neon veya parola alınmaz. Kasa ve eklentiler beklemededir.

[KISMİ] Boş sekmeler hafiftir. Kaynakta dört sıcak WebView hedefi ve bellek uyarısında korumalı olmayan arka plan sekmelerini temizleme vardır; aktif, oynatan, düzenlenmiş, odağı hassas, izin/indirme bekleyen veya açık tutulması seçilen sayfalar korunur ve bu nedenle sınır aşılabilir. Geri açmada WebKit etkileşim durumu varsa kullanılır, aksi halde URL yüklenir; bütün geçmiş/form durumunun korunacağı garantisi yoktur. Bunlar henüz iOS cihazda doğrulanmadı.

[KISMİ] Medya oynatma durumu WebKit'ten sorgulanır; sessiz düğmesi yalnız ana dokümandaki HTML audio/video öğelerini etkiler, bütün alt çerçeve veya Web Audio sesini kapsamaz. Kapalı sekmeyi geri açma bu oturumdaki sessiz tercihini tutar. İndirmeler menüden iptal edilebilir. İzin ve indirme onayı aktif sekmeyle sınırlıdır. Video tam ekranı WebKit sistem davranışıdır. Konum/bildirim politikası ve geniş indirme/popup uyumluluğu tamamlanmamıştır.

[YAPILDI] Run `46424720376` üzerinde simülatör gerçek kural derlemesi, localhost CSS/ağ bloklama ve site istisnası kontrolü geçti; imzasız IPA artifact'ı hazırlandı. Bu kanıtlar cihaz kabulü değildir. Gerçek iPhone kurulumu, video, izin, indirme, yönlendirme, popup ve kaynak yönetimi testleri ayrıca gerekir.
