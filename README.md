# Wizuard
## 🏗️ Sistem Mimarisi (System Architecture)

Wizuard (`Browser-v0.1`); arayüz izolasyonu, güvenli süreçler arası iletişim (IPC) ve sunucusuz bulut veri tabanı senkronizasyonu üzerine kurulu **5 katmanlı** bir mimariye sahiptir.

```mermaid
flowchart TB
    subgraph Client ["1. İstemci & Arayüz Katmanı (Electron Renderer - React + TS)"]
        UI["Ana Tarayıcı Kabuğu<br/>(Sekmeler, Adres Çubuğu, İndirmeler, Ayarlar)"]
        PersonaForm["Giriş & Karakter Analiz Formu<br/>(Persona Onboarding)"]
        ThemeEngine["ThemeProvider & Maskot Motoru<br/>(Default, Creational, Cyber, Developer)"]
        SecurityUI["Hesap, Parola Kasası (Vault) & Asistan Paneli"]
        WebArea["WebContentsView<br/>(Gömülü Chromium Render Alanı)"]
    end

    subgraph IPC ["2. Güvenli Köprü (Electron Preload & IPC Kanalları)"]
        Bridge["window.browser API<br/>(ipcRenderer.invoke ⇄ ipcMain.handle)"]
    end

    subgraph Main ["3. Masaüstü Çekirdeği (Electron Main Process - Node.js)"]
        Controller["BrowserController<br/>(Sekme, Popup, Reklam Engelleme, İzolasyon)"]
        SyncAcc["SyncAccount & Persona Cache<br/>(Oturum & Bulut Senkronizasyon İstemcisi)"]
        LocalStore["Yerel Depolama & Güvenlik<br/>(CredentialVault, Yerel Yer İmleri, Pano Temizleyici)"]
    end

    subgraph Backend ["4. Sunucu & API Katmanı (Node.js / Express - backend/app.js)"]
        AuthMW["Oturum & Token Doğrulama<br/>(Bearer Token & Hesap Kilidi)"]
        Routes["REST API Uç Noktaları<br/>(/me/persona, /bookmarks, /history, /mascot)"]
    end

    subgraph DB ["5. Bulut Veri Tabanı Katmanı (Neon.tech Serverless PostgreSQL)"]
        Accounts[("browser_sync.accounts<br/>(id, email, password_hash)")]
        Profiles[("browser_sync.profiles<br/>(account_id, persona, answers JSONB)")]
        Sessions[("browser_sync.sessions<br/>(token_hash, account_id, expires_at)")]
        History[("browser_sync.history<br/>(account_id, event_id, url, title)")]
        Bookmarks[("browser_sync.bookmarks<br/>(account_id, id, title, url)")]
    end

    UI & PersonaForm & SecurityUI <-->|"IPC İstek / Yanıt"| Bridge
    Bridge <--> Controller & SyncAcc & LocalStore
    Controller -->|"Doğrudan Kontrol"| WebArea
    PersonaForm -->|"Seçim & Tema Değişimi"| ThemeEngine

    SyncAcc <-->|"HTTPS / REST JSON"| AuthMW
    AuthMW --> Routes
    Routes <-->|"SQL Sorguları (SSL/TLS)"| Accounts & Profiles & Sessions & History & Bookmarks
```

### 🔄 Katmanların Çalışma Mantığı

1. **İstemci & Arayüz Katmanı (`src/renderer` — React + TypeScript):**
   * **Ayrık Render İzolasyonu:** Tarayıcı kabuğu (sekmeler, adres çubuğu, yan paneller) React ile çizilirken, açılan web siteleri güvenlik için doğrudan Chromium tabanlı `WebContentsView` içinde çalışır.
   * **Dinamik Tema & Maskot (`ThemeProvider`):** Kullan

Electron, React ve TypeScript tabanlı masaüstü tarayıcı çekirdeği. Chromium sayfaları ayrı `WebContentsView` içinde çalışır.

**Sürüm:** V1.0.27.1 · **Temel plan:** BrowserPlan V1.0.1.0

## Sürüm notları

### V1.0.27.1 — Persona ve hesap görünümü

Misafir seçimi cihazda saklanır. Maskot ve başlangıç yer imleri arayüzde seçilen personayı kullanır. Persona değiştiğinde önceki mesajlar ekranda kalır, yeni soruyla birlikte önceki personanın cevapları modele gönderilmez. Teknik açıklamalarda Security risk ve doğrulama adımına, Developer uygulama örneğine, Yaratıcı ise gündelik bir benzetmeye odaklanır. Kısa bilgi ve bağlantı sorularında yanıtlar benzer olabilir.

Giriş yaptıktan sonra **☰ → Ayarlar → Persona** üzerinden karakteri değiştirebilirsiniz. Profil servisi kaydı onaylamazsa seçim bu cihazda ilgili hesaba özel tutulur. Bağlantı düzeldiğinde **Eşitlemeyi tekrar dene** ile hesaba aktarabilirsiniz. **Tema** menüsündeki Sistem, Açık ve Koyu seçenekleri cihaz ayarıdır.

Sunucu tarafında “Varsayılan” değerini desteklemek için güncel [profil şeması](backend/schema.sql) ve `/api/v1/me/persona` uç noktası gerekir. Masaüstü derlemesi veritabanını güncellemez.

### V1.0.27.0 — Girişsiz maskot

Yeni sekmede maskota tıklayıp doğrudan soru sorabilirsiniz. Masaüstü uygulaması Gemma 4'e Cloudflare Worker üzerinden ulaşır. Hesap, e-posta listesi ve yerel anahtar gerekmez. Persona, web araştırması ve tıklanabilir kaynaklar korunur. Hesap değiştiğinde sohbet temizlenir. Render ve Neon hesap, geçmiş ve yer imi eşitlemesini yürütür. [Kullanım sınırları ve teknik ayrıntılar](workers/mascot/README_TR.md)

### V1.0.26.1 — Masaüstü hesap bağlantısı

Wizuard artık [hesap sunucusuna](https://wizuard-account.onrender.com/api/v1/status) ek ayar gerektirmeden bağlanır. **☰ → Hesap ve eşitleme** bölümünden önceden oluşturulmuş bir hesapla giriş yapılır. Herkese açık kayıt kapalıdır. Maskot için sunucuda Cloudflare anahtarı ve ekip erişim listesi ayrıca tanımlanmalıdır.

### V1.0.26.0 — Maskot için ekip hesabıyla erişim

Sunucu yöneticisi için [Render kurulum şablonu](render.yaml) eklendi. Şablon tek bir ücretsiz web servisi tanımlar. Ekip üyeleri kendi bilgisayarlarında sunucu kurmaz.

Maskot, Wizuard hesabıyla açılan oturumu kullanır. Ekip erişim listesi ve Cloudflare anahtarı hesap sunucusunda saklanır. Dağıtımın tamamlanması için ekip sunucusu HTTPS üzerinden yayımlanır ve adresi Windows paketine tanımlanır. [Hesap sunucusu kurulumu](backend/README.md#ekip-için-maskot-erişimi)

### V1.0.25.0 — Wizuard tema tercihi

**Ayarlar → Görünüm → Tema** altında **Sistem**, **Açık** ve **Koyu** seçilebilir. Sistem seçeneği Windows görünümünü izler. Açık ve Koyu, Wizuard arayüzüne uygulanır. Tercih bu kurulumda saklanır ve yeniden açılışta uygulanır.

### V1.0.24.1 — Koyu araç çubuğu ve simge düzeltmeleri

- Sekme ve adres çubuğu Windows’un açık veya koyu temasını izler. Adres alanı yazarken okunabilir kalır.
- Sekme simgesi eksik olduğunda Wizuard sitenin kendi alanındaki standart simge adresini dener. Pusula görev çubuğunda daha büyük görünür.

### V1.0.24.0 — Wizuard logosu ve site simgeleri

- Mor-altın sihirli pusula Wizuard’ın Windows ve uygulama simgesi oldu.
- Sekmelerde sitelerin küçük simgeleri başlık yanında görünür. Boş sekmeler ve kullanılabilir simgesi olmayan sayfalar varsayılan göstergeyi kullanır.

### V1.0.23.1 — Wizuard adı

Masaüstü uygulaması, maskot, izin pencereleri, Windows paketi ve belgeler Wizuard adını kullanır. Aynı üst klasördeki V1.0.23.0 kurulumu ile yer imleri, persona tercihi ve şifreli kasa korunur. Sabit paket ile sürüm numaralı paket kendi kurulum verilerini kullanır.

### V1.0.23.0 — Maskot sohbeti oturum boyunca sürer

Maskot kutusunu kapatıp yeniden açınca sohbet kaldığı yerden devam eder. Açık istek tamamlanınca yanıt sohbete eklenir. **Sohbeti sıfırla** geçmişi temizler ve bekleyen yanıtı iptal eder. Geçmiş tarayıcı oturumunun belleğinde tutulur.

### V1.0.22.2 — Maskotta doğrudan bağlantı istekleri

“Profil linkini ver” ve “site adresini bul” gibi istekler otomatik web aramasını başlatır. Arama, hesabın tam kullanıcı adıyla eşleşmesini hedefler.

### V1.0.22.1 — Maskotta otomatik web araması

- Maskot güncel ve araştırma gerektiren sorularda web’i otomatik arar, bulduğu kaynaklardan yanıt oluşturur ve bağlantıları sohbet içinde gösterir. [Maskot kurulum rehberi](workers/mascot/README_TR.md)
- Sohbetten Wikipedia seçeneği, sesli okuma ve servis bildirimi kaldırıldı.

### V1.0.21.0 — Şifreli parola kasası, hesap eşitlemesi ve maskot kaynakları

- Desteklenen HTTPS girişlerinde **Parola kaydedilsin mi?** sorusu gelir. Onaylanan kayıt Windows'un şifreleme altyapısıyla cihazda saklanır. **Parolalar** menüsünden kopyalanabilir veya silinebilir.
- **Hesap ve eşitleme** menüsü, doğrulanmış oturumla kişisel yer imlerini ve izin verilirse yeni ziyaretleri PostgreSQL API’sine bağlar. Neon kurulumu için sunucu yapılandırması ve ekip veritabanında şema kurulumu gerekir. [Backend kurulum rehberi](backend/README.md)
- Maskotun **Wikipedia’da ara** seçeneği, Türkçe ve gerektiğinde İngilizce Wikipedia’da kaynak arar. Katalog ve arama bağlantıları yeni sekmede açılır. [Maskot kurulum rehberi](workers/mascot/README_TR.md)

### V1.0.20.1 — Personaya göre yer imleri ve kompakt liste

Başlangıç önerileri etkin personaya göre görüntülenir. Yeni kurulumlarda önerilere bir kez izin verildiğinde, her personanın paketi ilk açılışta hazırlanır. Daha önce sunulmuş ve silinmiş öneriler geri dönmez. Eski kayıtlarda eksik öneriler **Eksik önerileri ekle** düğmesiyle eklenebilir. Kişisel yer imleri ortaktır. Her kayıt tek satırda başlık ve **Sil** düğmesiyle görünür. Düzenlemek için başlığa sağ tıklayın veya `F2` kullanın.

### V1.0.20.0 — Personaya özel başlangıç yer imleri

Anket sonucunda seçilen persona için beş öneri önizlenebilir ve isteğe bağlı olarak eklenebilir. Kayıtlar **☰ → Yer imleri → Başlangıç önerileri** grubunda görünür. Silinen öneriler yeniden açılışta veya persona değişiminde geri gelmez. Kullanıcı hazır bağlantıları **Eksik önerileri ekle** düğmesiyle yeniden ekleyebilir.

### V1.0.19.1 — Maskota bağlı sohbet kutusu

Sohbet, maskotun konumuna göre bir konuşma kutusu olarak açılır. Web sayfası mevcut genişliğini korur. Gönderilen soru hemen sohbette görünür ve yazma alanı boşalır. İlk metne kadar **Düşünüyor…** yükleme göstergesi gösterilir. Kaynak bağlantıları yanıt doğrulandıktan sonra eklenir.

### V1.0.19.0 — Sürüklenebilir maskot ve akışlı yanıt

Yeni sekmedeki çerçevesiz maskot sürüklenebilir, çarpısıyla gizlenebilir ve **☰ → Maskotu geri getir** ile yeniden gösterilebilir. Bu sürümde sohbet sağ panelde açılır. Gemma 4 yanıtları parça parça görünür ve kaynak bağlantıları tamamlanan yanıta eklenir.

### V1.0.18.0 — Persona yanıtları ve kaynak bağlantıları

Gemma 4, Security için doğrulama adımlarına, Developer için teknik örneklere ve Yaratıcı için benzetmelere ağırlık verir. NIST, MDN ve OWASP gibi katalog kaynakları yeni sekmede açılan bağlantılar olarak gösterilir. Canlı web araması bu sürümün kapsamında değildir.

### V1.0.17.0 — Yer imleri

**☰ → Yer imleri → Yer imi ekle** açık sayfanın başlığını ve adresini forma doldurur. Boş sekmede adres elle girilebilir. Listeden yer imini açabilir, başlığını ve adresini değiştirebilir veya silmeyi onaylayabilirsiniz. Kayıtlar bu kurulumda uygulama yeniden başlatıldığında korunur. [Doğrulama](docs/validation/V1.0.17.0.md)

### V1.0.16.0 — Tarayıcı menüsü ve ilk açılış anketi

**8 Aralık 2026 · Masaüstü persona anketi.** İlk açılıştaki 10 soruluk anket Security, Developer veya Yaratıcı görünümünü önerir. Kullanıcı tercihini **☰ → Ayarlar** üzerinden değiştirebilir ya da anketi yeniden çözebilir. Windows'ta `npm run build`, çift tıklanabilir EXE klasörünü günceller. Bu değişiklikle uygulama sürüm numarası değişmedi. [Persona ve Windows derleme değişikliği](https://github.com/irmak-b/Browser-v0.1/commit/f837d2fdc36a8b1aff992a6949b73298088a563d)

**30 Kasım 2026 · Arayüz ve backend.** Persona arka planları ve tema stilleri güncellendi. Neon bağlantısı içeren `backend/` servis kodu `main` dalına alındı. Masaüstündeki **Veritabanını gör** ekranının servise bağlanması bekliyor. [Arayüz değişikliği](https://github.com/irmak-b/Browser-v0.1/commit/8e5a288f4d6aaa086e0c6feaf7be485141279fd0) · [Backend birleştirmesi](https://github.com/irmak-b/Browser-v0.1/pull/1)

Adres çubuğunun sağındaki **☰** üzerinden Ayarlar, Geçmiş, İndirmeler, Parolalar, Eklentiler ve Veritabanını gör açılır. Ayarlar etkin sekmenin izinlerine, reklam engeline ve uyutma tercihine erişir. Geçmişteki ziyaretler yeni sekmede açılabilir. **ⓘ** mevcut Bilgi panelini açar.

**Veritabanını gör** ekranında veri getirme ve ekleme için bağlantı noktaları vardır. Servis bağlanana kadar işlemler bağlantı durumunu bildirir. Göz simgesi yalnız sunum için kullanılan örnek değeri gösterir. Parola kasası ve eklenti kurulumu bekleyen işlerdir.

### V1.0.15.2 — Yahoo arama uyumluluğu

JavaScript ile başka bir arama hizmetine geçen, `action` adresi belirtmeyen GET arama kontrolleri tanınır. Yahoo ana sayfasından sonuçlara geçiş taze oturumda popup izni vermeden doğrulandı. Native etkileşim, tek açılış, reklam hedefi ve yönlendirme denetimleri korunur; siteye genel popup izni verilmez. [Neden ve testler](docs/validation/V1.0.15.2.md).

### V1.0.15.1 — İlk yükleme uyumluluğu

İlk yüklemedeki gereksiz popup engelleri azaltıldı; Yandex aramasının ilk açılışta yeni sekmeye geçişi elle doğrulandı. Gerçek JavaScript düğmeleri ve küçük fare hareketleri de desteklenir. Reklam hedefi filtresi ve tek etkileşimde tek açılış korunur. **Bilinen eksik:** Yahoo araması hâlâ popup olarak bekletilip sağ panelden izin gerektirebiliyor; bu akış için uyumluluk işi açık. [Kapsam ve testler](docs/validation/V1.0.15.1.md).

### V1.0.15.0 — Popup denetimi

Yeni sekme hedefleri ve ilk HTTP yönlendirmeleri reklam filtresinden geçirilir. Normal bağlantılar ve GET arama formları açılır; bağlantıyla ilgisiz veya otomatik açılışlar inceleme için bekletilir. Adres alanındaki **Popup ayarları** simgesi üzerinden hedef origin görülebilir, bir kez açılabilir veya o siteye bu oturumda tıklamayla açılış izni verilebilir. İzin aynı panelden kaldırılır; reklam filtresi ayrı kalır.

Mevcut sabit listelerdeki popup kuralları kullanılır; ek indirme veya bağımlılık yoktur. Denetim yalnız açılış isteğinde yapılır, sürekli sayfa taraması eklenmez. Sayfa içine çizilmiş reklam katmanları mevcut kozmetik kurallara bağlıdır. [Kapsam ve doğrulama](docs/validation/V1.0.15.0.md).

### V1.0.14.1 — Arama bağlantıları

Yandex sonuçları ve Yahoo araması gibi başka bir alan adına yeni sekme açan bağlantılardaki gereksiz aynı kaynak kısıtı kaldırıldı. Kullanıcı tıklaması veya Enter ile açılan HTTP(S) GET hedefleri kontrollü sekmelerde açılır; orta tuş arka plan sekmesini korur. Otomatik popup engeli, tek etkileşimde tek açılış ve site izolasyonu devam eder. Arayüzdeki mevcut karakter/tema eklemeleri korunur; yeni bağımlılık veya sürekli arka plan kontrolü eklenmez.

Tip kontrolü, üretim derlemesi, beş yeni popup senaryosu, üç mevcut güvenlik/popup kontrolü ve bağımsız Windows paket açılışı doğrulandı. Yandex ve Yahoo akışları gerçek sitelerde elle de kontrol edildi. POST formları ve opener gerektiren özel giriş pencereleri ayrı destek gerektirir. [Ayrıntılı doğrulama](docs/validation/V1.0.14.1.md).

## Hızlı başlangıç

### Gereklilikler

Bu rehberde doğrulanan hedef **Windows x64**'tür.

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

### Windows'ta çift tıklayarak açma

Windows'ta `npm run build` tamamlandığında `artifacts/Wizuard/Wizuard.exe` güncellenir. Sonraki açılışlarda bu dosyaya çift tıklayın. Yeni bir derleme almadan önce bu klasörden açtığınız Wizuard'ı kapatın. EXE'yi çalışma dosyalarıyla aynı klasörde tutun. İsterseniz masaüstüne EXE'nin kısayolunu ekleyin.

### Sık karşılaşılan durumlar

- **`npm.ps1` çalıştırılamıyor:** CMD kullanın veya npm komutlarını `npm.cmd ci`, `npm.cmd run setup:electron`, `npm.cmd run dev` şeklinde çalıştırın.
- **Electron çalışma dosyaları eksik:** `npm run setup:electron` komutunu tamamlayıp yeniden açın.
- **5173 portu kullanımda:** Bu projeye ait açık diğer geliştirme sunucusunu terminalinden kapatın; ardından yeniden başlatın.

## Modüller nereye eklenecek?

| Alan | Konum ve bağlantı |
| --- | --- |
| UI / Tailwind / tema / maskot | Mevcut örnek `src/renderer/dev/`; renderer giriş dosyası `src/renderer/index.html`. Nihai UI, `window.browser` API'sini tüketir |
| Backend / auth / Neon | `backend/` oturum ve PostgreSQL API’sini sağlar. Masaüstü `src/main/browser/account.ts` üzerinden bağlanır. [Kurulum](backend/README.md) |
| Veritabanı ekranı ve geçmiş | Sunum panelinin servis bağlantıları `database-service.ts` dosyasındadır. Ziyaretler `HistorySink` üzerinden işlenir. |
| Yerel kasa ve TOTP | Cihaz kasası `src/main/browser/vault.ts` içinde. Hesap MFA/TOTP katmanı backend tarafına eklenebilir. |
| Maskot asistanı | `workers/mascot/` model ve arama servisini içerir. [Kurulum](workers/mascot/README_TR.md) |
| Tarayıcı çekirdeği | `src/main/browser/`, `src/preload/`, `src/shared/` ve ilgili `tests/` dosyaları |

Yeni kaynak kökleri eklenince `scripts/build-github-inventory.mjs` ve ilgili build/export kapsamı da güncellenmelidir.

Modül çalışmaları için ayrı Git dalları kullanılması önerilir. Başlangıç sözleşmesi: [`src/shared/contracts.ts`](src/shared/contracts.ts). Ayrıntılı [modül ve değiştirme noktaları](docs/GITHUB_DEVIR_TR.md) rehberde açıklanır. Ortak DB parolası veya kasa sırları renderer'a eklenmez.

## Mevcut özellikler

- Çoklu sekme; adres ve Google araması; geri/ileri, yenileme ve durdurma.
- Kapatılan sekmeyi geri açma, sekme sesi ve susturma.
- Sayfada arama, yakınlaştırma, sağ tık menüsü ve video tam ekranı.
- Site izinleri, kontrollü popup ve boyut onaylı indirme.
- Ağ, CSS ve scriptlet tabanlı reklam filtresi.
- Hafif boş sekmeler, korumalı uyutma/dondurma ve önbellek.
- Kompakt sekme/adres alanı ve açılıp kapanabilen Bilgi paneli.
- Tarayıcı menüsü, oturum geçmişi ve mevcut indirmelere erişim.
- Yerelde kalıcı yer imleri ve ekleme, düzenleme, silme işlemleri.
- İlk açılışta persona anketi ve Ayarlar'dan görünümü değiştirme.
- Persona uyumlu maskot sohbeti, otomatik web araması, tıklanabilir kaynaklar ve oturum boyunca sohbet geçmişi.
- Desteklenen HTTPS girişlerinde yerel şifreli kasa ve kaydetme onayı.

## Proje durumu

Wizuard'ın masaüstü çekirdeği ve geliştirme arayüzü çalışır. Hesap doğrulaması, geçmiş ve yer imi API’si yerel PostgreSQL motoruyla sınandı. Canlı Neon kurulumu ve iki cihaz eşitleme doğrulaması bekliyor. TOTP ve nihai React/Tailwind arayüzü sonraki entegrasyonlar arasında. [Özellikler ve eksikler](docs/CORE_DURUM_TR.md)

## Yapılacaklar

### Veritabanı ekranını backend'e bağlama

[Veritabanı ekranı](src/renderer/dev/DatabasePanel.tsx), [servis modülündeki](src/renderer/dev/database-service.ts) iki boş fonksiyonu çağırır. Şu anda ikisi de bağlantı olmadığını belirten `null` döndürür.

| Fonksiyon | Backend hazır olduğunda eklenecek iş |
| --- | --- |
| `fetchDatabaseRecords()` | Oturuma ait kayıtları yetkili API'den getir. Sunum için yer imleriyle başlanabilir. Başarılı boş listeyi `[]` olarak döndür. |
| `addDatabaseRecord(record)` | Form verisini API'ye gönder. Sunucu girdiyi ve kayıt sahipliğini doğruladıktan sonra oluşan kaydı kimliğiyle döndür. |

Bu panel, sunum verileri için boş servis bağlantısını gösterir. Gerçek hesap işlemleri **Hesap ve eşitleme**, **Yer imleri** ve **Geçmiş** ekranlarında yapılır. [Mimari plan](docs/browser-plan/ARCH.md)

### Yer imlerini backend'e bağlama

[`BookmarkStore`](src/main/browser/bookmarks.ts) yerel kayıtları ve persona önerilerini saklar. [`SyncAccount`](src/main/browser/account.ts) oturum açıldığında hesaba ait kişisel yer imlerini HTTPS API üzerinden yönetir. Mevcut yerel kayıtlar oturum kapandığında tekrar görünür. Hesaba aktarma akışı bekliyor. [UI–Core sözleşmesi](docs/browser-plan/SOZLESME.md)

### Hesaba bağlı eşitleme ve parola kaydetme

| Veri | Hesap eşitlemesi |
| --- | --- |
| Kişisel yer imleri | Hesap oturumu varken ekleme, düzenleme ve silme PostgreSQL API’sinden yapılır. Persona önerileri yereldir. |
| Geçmiş | Yeni ziyaretler kullanıcının seçimiyle eşitlenir. Test ziyaretleri ve adreslerdeki sorgu parametreleri ile `#` bölümü hariç tutulur. |
| Uzantılar | Kurulum ve eşitleme bekliyor. |
| Site parolaları | Yalnız cihazdaki şifreli kasada saklanır. |

Backend hesap kimliğini doğrulanmış oturumdan alır ve her veri işleminde kayıt sahipliğini denetler. Neon bağlantısı yalnız backend’de kurulur ve TLS sertifikası doğrulanır. Canlı Neon kabulü için ekip veritabanıyla bir kurulum gerekir. [Backend kurulum rehberi](backend/README.md)

Parola kaydetme, kullanıcı tarafından gönderilen aynı kaynaklı HTTPS giriş formlarında desteklenir. Formun mevcut parola alanını `autocomplete="current-password"` ile belirtmesi ve başarılı gezinmeden sonra parola alanının görünmemesi gerekir. Tek sayfalı uygulamaların arka plan istekleri veya başka bir alan adına giden tek oturum açma akışları kapsam dışındadır. [Electron `safeStorage`](https://www.electronjs.org/docs/latest/api/safe-storage)

### Sonraki özellikler

- **Sunum akışı:** Neon ile aynı hesabın iki cihazında yer imi ekleme, güncelleme ve silmeyi doğrulama.
- **Geçmiş:** Arama ve tarih filtresi.
- **Yer imleri:** Var olan yerel kayıtları isteğe bağlı olarak hesaba aktarma.
- **Eklentiler:** Uyumlu açılmış eklentileri ayrı bir kalıcı oturumda incele. Mevcut site oturumları bellektedir. Electron Chrome eklenti API'lerinin bir alt kümesini destekler. Web Mağazası'ndan kurulum bu kapsamda kullanılamaz. [Electron eklenti desteği](https://www.electronjs.org/docs/latest/api/extensions)

## Belgeler

- [Modüller, ekleme/değiştirme noktaları ve kaynak kapsamı](docs/GITHUB_DEVIR_TR.md)
- [Özellikler ve eksikler](docs/CORE_DURUM_TR.md)
- [Başlangıç planı ve aşamalar](docs/browser-plan/PLAN.md)
- [Mimari](docs/browser-plan/ARCH.md)
- [UI–Core sözleşmesi](docs/browser-plan/SOZLESME.md)
- [Geliştirme ve çalıştırma](README_TR.md)
- [Maskot asistanı ve Worker kurulumu](workers/mascot/README_TR.md)
- [Test planı](docs/browser-plan/TEST.md) · [Sürüm doğrulaması](docs/validation/V1.0.17.0.md)

## Teknik sınırlar

Tarayıcı durumu main sürecindedir. React yalnız komut gönderir ve snapshot gösterir. Uzak sayfalar Node, SQL veya uygulama köprüsüne erişemez. Ortak PostgreSQL parolası istemciye gömülmez.

Filtre kaynakları ve [üçüncü taraf lisansları](docs/third-party/adblock/NOTICE.txt) korunur. Projenin kendi lisansı henüz tanımlanmamıştır.
