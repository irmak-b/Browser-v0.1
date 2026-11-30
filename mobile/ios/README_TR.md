# Browser Core iOS — geliştirme durumu

iOS kaynakları GitHub'daki `ios` dalında (`mobile/ios/`) tutulur.

## iPhone'da denemek

Bu test sürümü **iOS 16 veya üzerini** hedefler. IPA imzasızdır: AltStore Classic ile kişisel Apple hesabınız üzerinden imzalanıp iPhone'a kurulması gerekir. Kişisel kullanım için ücretli Apple Developer Program üyeliği veya App Store yayını gerekmez. Apple hesabı ve cihazla ilgili onaylar AltStore/Apple ekranlarında yapılır; bu projeyle parola veya doğrulama kodu paylaşmayın.

### İlk kez AltStore Classic kuranlar

AltStore Classic iPhone'da ve AltServer Windows'ta zaten kuruluysa bu kısmı atlayıp **IPA'yı yükleme** bölümüne geçin.

1. Apple'dan iTunes ve iCloud'u, ardından Windows için AltServer'ı indirin. Kurulum sırası ve güncel bağlantılar için [AltStore'un Windows rehberini](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows) kullanın. Windows'ta AltServer'ı yönetici olarak başlatın.
2. iPhone'un kilidini açıp USB ile bilgisayara bağlayın; istenirse iki cihazda güven onayını verin. iTunes'u açın, gerekirse Apple hesabınızla giriş yapın ve cihazın **Wi-Fi üzerinden eşzamanlama** seçeneğini etkinleştirin.
3. Windows bildirim alanındaki AltServer menüsünde **Install AltStore** üzerinden iPhone'u seçin. AltServer'ın istediği Apple hesabı ve varsa doğrulama işlemlerini kendi ekranında tamamlayın.
4. iPhone'da **Ayarlar → Genel → VPN ve Aygıt Yönetimi** bölümüne gidin; geliştirici uygulaması altında hesabınızı seçip **Güven** seçeneğini onaylayın. Bölüm adı iOS sürümüne göre değişebilir.
5. **Ayarlar → Gizlilik ve Güvenlik → Geliştirici Modu** seçeneğini açın ve istendiğinde iPhone'u yeniden başlatın. Yeniden başlatma sonrası ekrandaki etkinleştirme onayını ve cihaz parolasını tamamlayın. [Apple: Geliştirici Modu](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)

### IPA'yı yükleme

1. GitHub'da oturum açıp [doğrulanmış Actions çalışmasının IPA artifact'ını](https://github.com/irmak-b/Browser-v0.1/actions/runs/46424720376/artifacts/15380721111) indirin. Artifact'a erişim yetkisi gerekir ve GitHub saklama süresi dolunca bağlantı çalışmayabilir. [Çalışma ve test sonucu](https://github.com/irmak-b/Browser-v0.1/actions/runs/46424720376) ayrı sayfadadır.
2. İndirilen **artifact ZIP'ini** çıkarın; içindeki `BrowserCore-unsigned.ipa` dosyasını iPhone'daki **Dosyalar** uygulamasından erişilebilir bir yere aktarın. Örneğin iCloud Drive kullanabilirsiniz. `.ipa` dosyasının kendisini ayrıca açmayın.
3. Windows'ta AltServer'ı açın; iPhone'u USB ile bağlayın veya iki cihazı aynı Wi-Fi ağına bağlayın. iPhone'da **AltStore → My Apps → +** üzerinden Dosyalar'daki IPA'yı seçin; istenen hesap/doğrulama adımlarını AltStore'da tamamlayın. AltStore uygulamayı kişisel imzanızla yükler. [AltStore: AltServer bağlantısı](https://faq.altstore.io/altstore-classic/altserver)
4. Kurulum tamamlandığında Browser Core'u açın. Bu paket simülatörde sınanmıştır; **gerçek iPhone'a kurulum ve kullanım henüz proje ekibince doğrulanmamıştır**. Sorun yaşarsanız cihaz modeli ve iOS sürümüyle birlikte hatanın metnini, hesap veya kişisel bilgi olmadan paylaşın.

Ücretsiz Apple hesabıyla yüklenen uygulamalar genellikle **7 gün** sonunda açılmaz. Süre dolmadan Windows'ta AltServer çalışırken AltStore Classic **My Apps → Refresh All** ile yenileyin; otomatik yenileme denenir ancak garanti değildir. AltStore'un da süresi dolarsa AltServer üzerinden AltStore'u silmeden yeniden yüklemek mümkündür. Ücretsiz hesapta eşzamanlı uygulama ve App ID sınırları vardır. [AltStore: My Apps ve yenileme](https://faq.altstore.io/altstore-classic/your-altstore) · [AltServer](https://faq.altstore.io/altstore-classic/altserver) · [App ID sınırı](https://faq.altstore.io/altstore-classic/app-ids)

## Uygulamayı kullanma

- **Adres ve sekmeler:** Üstte adres veya arama yazıp klavyede **Git**'e basın. Alt çubuktaki geri/ileri okları, **+** yeni sekmeyi ve üst üste kareler sekme listesini açar. Listeden sekme seçilir veya kapatılır. En fazla 32 sekme açılır; **☰ → Kapalı sekmeyi aç** son kapatılan adreslerden birini oturum içinde geri açar.
- **Reklam filtresi:** İlk açılışta kurallar hazırlanır. Bu sırada girdiğiniz son geçerli adres bekletilir; filtreler hazır olduğunda ilgili sekme aktifse açılır. Sayfa açıkken **☰ → Bu sitede filtreyi kapat/aç** ile o site için tercih değiştirilebilir. Değişiklik sonrası sayfa yenilenir. Ağ ve CSS kuralları ile sınırlı YouTube kuralları kullanılır; her reklamın engelleneceği garanti edilmez. İlk hazırlık süresi cihaza göre değişir; gerçek cihaz süresi ölçülmedi.
- **Yer imleri ve geçmiş:** Adres çubuğundaki **⋯ → Yer imi ekle** açık sayfayı kaydeder. **☰ → Yer imleri** listesinden ekleme, düzenleme, silme veya yeni sekmede açma yapılır; yer imleri cihazda kalır. **☰ → Geçmiş (oturum)** yalnız mevcut oturumdaki ziyaretleri gösterir; uygulama kapanınca silinir. Geçmişte sorgu ve bağlantı parçası saklanmaz.
- **Sayfa araçları:** Adres çubuğundaki **⋯** üzerinden sayfada bulma, yakınlaştırma, ana sayfa HTML medyasını sessize alma, medya durumunu görme, sekmeyi açık tutma ve etkin indirmeleri iptal etme seçenekleri bulunur. Sessize alma tüm alt çerçeveleri veya Web Audio'yu kapsamaz. Uygun dosyalarda indirme başlamadan onay istenir; desteklenmeyen indirme türleri reddedilir.
- **Görünüm ve bağlantılar:** **☰ → Görünüm** üç karakter ve renk arasında geçiş yapar; açık sekmeler korunur. **☰ → Veritabanını gör** bağlantısız bir gösterimdir; kayıt getirme ve ekleme gerçek sunucuya bağlı değildir. Gerçek giriş, Neon, cihazlar arası eşitleme, parola kasası ve eklentiler hazır değildir.

Kamera/mikrofon erişimi yalnız uygun HTTPS ana sayfası ve kullanıcı onayıyla istenir; iOS'un kendi izni de gerekir. Bu akış, indirme, popup, gerçek sitelerde filtre ve video davranışı fiziksel cihazda henüz kabul edilmedi. Uygulama masaüstü tarayıcının tüm özelliklerini kapsamaz.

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
