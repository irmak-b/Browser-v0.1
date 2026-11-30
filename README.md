# Browser Core Android

`android` dalının odağı Android için yerel Browser Core istemcisi **V1.0.18.0**. Uygulama Android 10 (API 29) ve üzerindeki cihazlarda Android System WebView ile çalışır. Android kaynakları `mobile/android/` altında.

## Android'e kur

**Android 10 veya üzeri** bir telefona GitHub’daki test APK’sını doğrudan kurabilirsin.

1. Telefonda GitHub hesabına giriş yap. [APK paketini indir](https://github.com/irmak-b/Browser-v0.1/actions/runs/46448599195/artifacts/15393116573) · [Doğrulanmış derleme](https://github.com/irmak-b/Browser-v0.1/actions/runs/46448599195)
2. **Dosyalar → İndirilenler** bölümünde `BrowserCore-Android-debug.zip` dosyasını çıkar ve içindeki `BrowserCore-Android-debug.apk` dosyasına dokun.
3. Android izin isterse **Ayarlar → Bu kaynaktan izin ver** seçeneğini APK’yı açan uygulama için etkinleştir. Yükleme ekranına dönüp **Yükle**’ye dokun.
4. Kurulum bitince **Aç**’a dokun veya uygulama listesinden **Browser Core**’u aç.

İndirme bağlantısının süresi dolarsa `android` dalındaki en yeni başarılı **Android APK** derlemesinin **Artifacts** bölümünü kullan. [Android APK derlemeleri](https://github.com/irmak-b/Browser-v0.1/actions?query=branch%3Aandroid)

Ekipten doğrudan `.apk` dosyası aldıysan dosyaya dokunup 3. adımdan devam et. [Güncelleme ve kurulum ayrıntıları](mobile/android/README_TR.md) · [Windows’ta APK üretme](mobile/android/README_TR.md#windows-bilgisayarda-apk-üret)

## Android'de öne çıkanlar

- Dokunmaya uygun adres ve arama alanı, çoklu sekme, geri/ileri, sayfada bul, iki parmakla yakınlaştırma ve yerel video tam ekranı.
- Yerel ve kalıcı yer imleri, oturumluk geçmiş, son kapatılan sekmeyi yeniden açma ve onaylı indirme.
- Uygulamayla gelen ağ ve CSS reklam kuralları, siteye özel açma ve kapama, üç YouTube alan adına özel oynatıcı kuralları.
- Boş sekmelerde yerel Android görünümü, en çok dört sayfa WebView'ı ve en çok üç sekme için isteğe bağlı bellekte tutma.

## Android'de ilk kullanım

Üstteki **Adres veya arama** alanından gezin. Alt çubukta **+** yeni sekme açar, sayı düğmesi açık sekmeleri gösterir ve **⋯** tarayıcı menüsünü açar. Reklam filtresini ve engellenen istek sayısını adresin solundaki **Site bilgisi** düğmesinden kontrol et. Yer imi eklemek için **⋯ → Bu sayfayı yer imine ekle** yolunu kullan.

Android 14 emülatöründeki yerel WebView testi reklam hedefinin engellenmesini, gezinme ve sekme davranışını ve yer imi işlemlerini doğruladı. Canlı YouTube oynatma ve fiziksel cihaz kabulü bekliyor. Android’de Chrome Web Mağazası kurulumu destek dışı. [Reklam filtresi denemesi](mobile/android/README_TR.md#reklam-filtresini-dene) · [Android doğrulaması](mobile/android/VALIDATION_TR.md) · [Mobil kaynak envanteri](mobile/INVENTORY_TR.md)

## Masaüstü Browser Core

Masaüstü uygulaması Electron, React ve TypeScript tabanlıdır. Chromium sayfaları ayrı `WebContentsView` içinde çalışır.

**Masaüstü sürümü** V1.0.17.0 · **Temel plan** BrowserPlan V1.0.1.0

### V1.0.17.0 — Yer imleri

**☰ → Yer imleri → Yer imi ekle** açık sayfanın başlığını ve adresini forma doldurur. Boş sekmede adres elle girilebilir. Listeden yer imini açabilir, başlığını ve adresini değiştirebilir veya silmeyi onaylayabilirsiniz. Kayıtlar bu kurulumda uygulama yeniden başlatıldığında korunur. [Doğrulama](docs/validation/V1.0.17.0.md)

### V1.0.16.0 — Tarayıcı menüsü

Adres çubuğunun sağındaki **☰** üzerinden Ayarlar, Geçmiş, İndirmeler, Parolalar, Eklentiler ve Veritabanını gör açılır. Ayarlar etkin sekmenin izinlerine, reklam engeline ve uyutma tercihine erişir. Geçmişteki ziyaretler yeni sekmede açılabilir. **ⓘ** mevcut Bilgi panelini açar.

**Veritabanını gör** ekranında veri getirme ve ekleme için bağlantı noktaları vardır. Servis bağlanana kadar işlemler bağlantı durumunu bildirir. Göz simgesi yalnız sunum için kullanılan örnek değeri gösterir. Parola kasası ve eklenti kurulumu bekleyen işlerdir.

### V1.0.15.2 — Yahoo arama uyumluluğu

JavaScript ile başka bir arama hizmetine geçen, `action` adresi belirtmeyen GET arama kontrolleri tanınır. Yahoo ana sayfasından sonuçlara geçiş taze oturumda popup izni vermeden doğrulandı. Native etkileşim, tek açılış, reklam hedefi ve yönlendirme denetimleri korunur; siteye genel popup izni verilmez. [Neden ve testler](docs/validation/V1.0.15.2.md).

### V1.0.15.1 — ilk yükleme uyumluluğu

İlk yüklemedeki gereksiz popup engelleri azaltıldı; Yandex aramasının ilk açılışta yeni sekmeye geçişi elle doğrulandı. Gerçek JavaScript düğmeleri ve küçük fare hareketleri de desteklenir. Reklam hedefi filtresi ve tek etkileşimde tek açılış korunur. **Bilinen eksik:** Yahoo araması hâlâ popup olarak bekletilip sağ panelden izin gerektirebiliyor; bu akış için uyumluluk işi açık. [Kapsam ve testler](docs/validation/V1.0.15.1.md).

### V1.0.15.0 — popup denetimi

Yeni sekme hedefleri ve ilk HTTP yönlendirmeleri reklam filtresinden geçirilir. Normal bağlantılar ve GET arama formları açılır; bağlantıyla ilgisiz veya otomatik açılışlar inceleme için bekletilir. Adres alanındaki **Popup ayarları** simgesi üzerinden hedef origin görülebilir, bir kez açılabilir veya o siteye bu oturumda tıklamayla açılış izni verilebilir. İzin aynı panelden kaldırılır; reklam filtresi ayrı kalır.

Mevcut sabit listelerdeki popup kuralları kullanılır; ek indirme veya bağımlılık yoktur. Denetim yalnız açılış isteğinde yapılır, sürekli sayfa taraması eklenmez. Sayfa içine çizilmiş reklam katmanları mevcut kozmetik kurallara bağlıdır. [Kapsam ve doğrulama](docs/validation/V1.0.15.0.md).

### V1.0.14.1 değişikliği

Yandex sonuçları ve Yahoo araması gibi başka bir alan adına yeni sekme açan bağlantılardaki gereksiz aynı kaynak kısıtı kaldırıldı. Kullanıcı tıklaması veya Enter ile açılan HTTP(S) GET hedefleri kontrollü sekmelerde açılır; orta tuş arka plan sekmesini korur. Otomatik popup engeli, tek etkileşimde tek açılış ve site izolasyonu devam eder. Arayüzdeki mevcut karakter/tema eklemeleri korunur; yeni bağımlılık veya sürekli arka plan kontrolü eklenmez.

Tip kontrolü, üretim derlemesi, beş yeni popup senaryosu, üç mevcut güvenlik/popup kontrolü ve bağımsız Windows paket açılışı doğrulandı. Yandex ve Yahoo akışları gerçek sitelerde elle de kontrol edildi. POST formları ve opener gerektiren özel giriş pencereleri ayrı destek gerektirir. [Ayrıntılı doğrulama](docs/validation/V1.0.14.1.md).

## Hızlı başlangıç

Bu bölüm, masaüstü Browser Core’u Windows x64’te kurup çalıştırmak içindir.

### Gereklilikler

| Araç | Gereklilik |
| --- | --- |
| [Node.js](https://nodejs.org/en/download) | **24 LTS** dalından **24.16.0 veya daha güncel bir 24.x** sürüm; projenin aralığı `>=24.16.0 <25` |
| npm | [Node kurulumuyla birlikte gelir](https://docs.npmjs.com/downloading-and-installing-node-js-and-npm/); projede kayıtlı referans sürüm **11.13.0** |
| [Git](https://git-scm.com/install/windows) | Klonlama, güncelleme ve değişiklik gönderme için |
| [PowerShell 7](https://learn.microsoft.com/en-us/powershell/scripting/install/installing-powershell-on-windows) | Yalnız Windows paketleme/export komutları için; geliştirme penceresini açmak için gerekmez |

Node indirme sayfasında **24.x** dalını seçin. Kurulumdan sonra yeni bir terminal açıp `node --version`, `npm --version` ve `git --version` ile araçların erişilebilir olduğunu kontrol edin. Özel depolarda GitHub okuma erişimi de gerekir.

### İndir ve ilk kez çalıştır

CMD veya bir terminalde:

```shell
git clone --config core.autocrlf=false https://github.com/irmak-b/Browser-v0.1.git
cd Browser-v0.1
npm ci
npm run setup:electron
npm run dev
```

Klon komutundaki ayar, hash ile doğrulanan filtre dosyalarının satır sonlarını korur ve yalnız bu depo için geçerlidir.

Git yerine GitHub'da **Code → Download ZIP** ile de indirilebilir. ZIP'i tamamen çıkarın; `package.json` bulunan klasörde terminal açıp yukarıdaki **son üç komutu** çalıştırın. Git, daha sonra güncelleme ve katkı göndermek için kullanılabilir.

İlk kurulum npm bağımlılıklarını ve [Electron runtime'ını](https://www.electronjs.org/docs/latest/tutorial/installation) indirir; internet gerekir. React, TypeScript ve Electron proje bağımlılıklarıdır; ayrıca global kurulum gerekmez. Mevcut Core'u açmak için Neon hesabı, veritabanı kurulumu veya `.env` gerekmez.

Electron masaüstü penceresi açıldığında adres alanından gezinilebilir. **ⓘ → Test sayfasını aç** yerel kontrol sayfasını açar. Geliştirme terminalini açık tutun; durdurmak için terminalde **Ctrl+C** kullanın.

### Sonraki açılışlar

Proje klasöründe `npm run dev` yeterlidir. Git ile klonlanan kopyayı güncellemek için çalışma değişikliklerini önce kaydedip `git pull --ff-only` kullanın. `package-lock.json` değişmişse sırayla `npm ci` ve `npm run setup:electron` çalıştırın.

### Sık karşılaşılan durumlar

- **`npm.ps1` çalıştırılamıyor:** CMD kullanın veya npm komutlarını `npm.cmd ci`, `npm.cmd run setup:electron`, `npm.cmd run dev` şeklinde çalıştırın.
- **Electron çalışma dosyaları eksik:** `npm run setup:electron` komutunu tamamlayıp yeniden açın.
- **5173 portu kullanımda:** Bu projeye ait açık diğer geliştirme sunucusunu terminalinden kapatın; ardından yeniden başlatın.

## Modüller nereye eklenecek?

| Alan | Konum ve bağlantı |
| --- | --- |
| UI / Tailwind / tema / maskot | Mevcut örnek `src/renderer/dev/`; renderer giriş dosyası `src/renderer/index.html`. Nihai UI, `window.browser` API'sini tüketir |
| Backend / auth / Neon | Ayrı servis için `backend/` önerilir. Veritabanı ekranının bağlantı noktaları `database-service.ts`, ziyaret yazma bağlantısı `HistorySink` |
| TOTP / kasa | Masaüstü modülü için `src/main/security/` önerilir; server tarafındaki MFA/auth işlemleri backend servisinde kalır. UI bağlantısı dar preload/IPC sözleşmesiyle yapılır |
| Browser Core | `src/main/browser/`, `src/preload/`, `src/shared/` ve ilgili `tests/` dosyaları |

`backend/` ve `src/main/security/` henüz mevcut değildir; yeni modüller için önerilen konumlardır. Yeni kaynak kökleri eklenince `scripts/build-github-inventory.mjs` ve ilgili build/export kapsamı da güncellenmelidir.

Modül çalışmaları için ayrı Git dalları kullanılması önerilir. Başlangıç sözleşmesi: [`src/shared/contracts.ts`](src/shared/contracts.ts). Ayrıntılı [modül ve değiştirme noktaları](docs/GITHUB_DEVIR_TR.md) rehberde açıklanır. Ortak DB parolası veya kasa sırları renderer'a eklenmez.

## Masaüstündeki mevcut özellikler

- Çoklu sekme; adres ve Google araması; geri/ileri, yenileme ve durdurma.
- Kapatılan sekmeyi geri açma, sekme sesi ve susturma.
- Sayfada arama, yakınlaştırma, sağ tık menüsü ve video tam ekranı.
- Site izinleri, kontrollü popup ve boyut onaylı indirme.
- Ağ, CSS ve scriptlet tabanlı reklam filtresi.
- Hafif boş sekmeler, korumalı uyutma/dondurma ve önbellek.
- Kompakt sekme/adres alanı ve açılıp kapanabilen Bilgi paneli.
- Tarayıcı menüsü, oturum geçmişi ve mevcut indirmelere erişim.
- Yerelde kalıcı yer imleri ve ekleme, düzenleme, silme işlemleri.

## Proje durumu

Browser Core ve geçici DevShell çalışır. Geçmiş servisi bellekte tutulur. Nihai React/Tailwind arayüzü, gerçek kimlik doğrulama, backend API, Neon PostgreSQL ve TOTP/kasa entegrasyonları henüz tamamlanmamıştır.

## Yapılacaklar

### Veritabanı ekranını backend'e bağlama

[Veritabanı ekranı](src/renderer/dev/DatabasePanel.tsx), [servis modülündeki](src/renderer/dev/database-service.ts) iki boş fonksiyonu çağırır. Şu anda ikisi de bağlantı olmadığını belirten `null` döndürür.

| Fonksiyon | Backend hazır olduğunda eklenecek iş |
| --- | --- |
| `fetchDatabaseRecords()` | Oturuma ait kayıtları yetkili API'den getir. Sunum için yer imleriyle başlanabilir. Başarılı boş listeyi `[]` olarak döndür. |
| `addDatabaseRecord(record)` | Form verisini API'ye gönder. Sunucu girdiyi ve kayıt sahipliğini doğruladıktan sonra oluşan kaydı kimliğiyle döndür. |

Backend ekibi API sözleşmesini, oturum doğrulamasını, kayıt sahipliğini, Neon şemasını ve sunucudaki PostgreSQL bağlantısını hazırlar. UI ekibi bu paneli nihai arayüze taşır ve form alanlarını API sözleşmesine göre düzenler. Tarayıcı ekibi, gerekiyorsa API'yi dar bir main/preload adaptöründen çağırır. Ziyaretlerin yazılması için [`HistorySink`](src/main/browser/history.ts) kullanılır. [Mimari plan](docs/browser-plan/ARCH.md)

### Yer imlerini backend'e bağlama

[`BookmarkStore`](src/main/browser/bookmarks.ts), yer imlerinin listelenmesi, eklenmesi, düzenlenmesi ve silinmesi için bağlantı noktasıdır. Şimdiki uygulama kayıtları profil başına yerel JSON dosyasında saklar. Backend ekibi aynı işlemleri gerçek oturumla yetkilendiren bir API adaptörü sağlayabilir. Kayıt sahipliği sunucuda doğrulanmalı ve mevcut yerel kayıtların hesaba aktarımı için ayrı bir akış tanımlanmalıdır. Menü mevcut `window.browser` sözleşmesini kullanmaya devam edebilir. [UI–Core sözleşmesi](docs/browser-plan/SOZLESME.md)

### Sonraki özellikler

- **Sunum akışı:** Yer imlerini API'ye bağladıktan sonra aynı hesabın iki cihazında ekleme, güncelleme ve silmeyi doğrulama.
- **Geçmiş:** Arama, tarih filtresi ve kullanıcı tercihine bağlı eşitleme.
- **Parolalar:** Güvenlik ekibinin kasası üzerinden, kilit açıldıktan sonra tek kaydı gösterme. Genel veritabanı liste API'si yalnız hassas olmayan alanları döndürür.
- **Eklentiler:** Uyumlu açılmış eklentileri ayrı bir kalıcı oturumda incele. Mevcut site oturumları bellektedir. Electron Chrome eklenti API'lerinin bir alt kümesini destekler. Web Mağazası'ndan kurulum bu kapsamda kullanılamaz. [Electron eklenti desteği](https://www.electronjs.org/docs/latest/api/extensions)

## Belgeler

- [Modüller, ekleme/değiştirme noktaları ve kaynak kapsamı](docs/GITHUB_DEVIR_TR.md)
- [Özellikler ve eksikler](docs/CORE_DURUM_TR.md)
- [Başlangıç planı ve aşamalar](docs/browser-plan/PLAN.md)
- [Mimari](docs/browser-plan/ARCH.md)
- [UI–Core sözleşmesi](docs/browser-plan/SOZLESME.md)
- [Geliştirme ve çalıştırma](README_TR.md)
- [Test planı](docs/browser-plan/TEST.md) · [Sürüm doğrulaması](docs/validation/V1.0.17.0.md)

## Teknik sınırlar

Tarayıcı durumu main sürecindedir. React yalnız komut gönderir ve snapshot gösterir. Uzak sayfalar Node, SQL veya uygulama köprüsüne erişemez. Ortak PostgreSQL parolası istemciye gömülmez.

Filtre kaynakları ve [üçüncü taraf lisansları](docs/third-party/adblock/NOTICE.txt) korunur. Projenin kendi lisansı henüz tanımlanmamıştır.
