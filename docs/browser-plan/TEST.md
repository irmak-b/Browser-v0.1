# Test planı

## V1.0.27.0 — Girişsiz maskot

[YAPILDI] Windows üzerinde npm run typecheck, npm test (98), Vite derlemesi, npm run package:windows ve npm run postbuild çıkış 0. npm run test:packaged -- windows.spec.ts canlı seçenekle iki testi geçti. Temiz profilde SHA-256 sorusunun kaynaklı yanıtı tek ölçümde 6161 ms sürdü. İlk Electron turunda sürükleme ölçümü başarısız oldu. Konum kontrolü arayüzün güncellenmesini bekleyecek şekilde düzeltildi. npm run test:electron -- tests/electron/mascot.spec.ts tests/electron/vault.spec.ts --repeat-each=2 çıkış 0 (6/6). Hesap geçişi test sunucusuyla, girişsiz yanıt canlı Worker ile sınandı.

## V1.0.23.1 — Wizuard adı

[YAPILDI] Windows `npm run typecheck`, 96 birim testi, `npm run build` ve `npm run package:windows` çıkış 0. Sabit ve sürüm numaralı Windows paketleri doğrulandı. Yer imi, persona ve kasa yollarının önceki paketle eşleştiği birim testinde doğrulandı.

[YAPILDI] 23 hedefli Electron testi geçti. Site izni testleri Bilgi panelini açarak tekrar çalıştırıldı. `npm run test:packaged -- windows.spec.ts` çıkış 0. EXE adı, uygulama başlığı ve paket bilgileri Wizuard gösterdi. Canlı maskot da tarayıcının adını Wizuard olarak yanıtladı.

## V1.0.23.0 — Maskot sohbet oturumu

[YAPILDI] Windows `npm run typecheck`, 95 unit testi, `electron-vite build` ve `npm run package:windows` çıkış 0. 110 dosyalık Windows paketi doğrulandı.

[YAPILDI] `npm run test:electron -- mascot.spec.ts` çıkış 0. Yanıt tamamlanırken kutuyu kapatma, sohbet geçmişiyle takip sorusu, yeniden açılan kaynak, sıfırlama sırasında iptal, gecikmiş yanıtın düşmesi ve tarayıcı yeniden başlatma sınandı. Bağımsız EXE'de kontrollü yanıtla yeniden açma ve sıfırlama doğrulandı.

## V1.0.22.2 — Doğrudan bağlantı istekleri

[YAPILDI] `npm run typecheck`, `npm test`, Windows paketlemesi ve canlı EXE testi çıkış 0. 95 unit testi. Worker revizyonu `226eef56-6085-4d1a-ac17-0fd1d234cc55`. GitHub profil sorusunun sonucu bir bağlantı olarak döndü ve yeni sekmede açıldı.

## V1.0.22.1 — Maskot web araması

| İşlem | Sonuç |
| --- | --- |
| `npm run typecheck`, `npm test`, `electron-vite build`, `npm run package:windows` | [YAPILDI] Windows, çıkış 0. 94 unit testi ve 110 dosyalık paket doğrulandı. |
| `npm run test:electron -- mascot.spec.ts` | [YAPILDI] Windows Electron, çıkış 0. Sade sohbet ve yeni sekmede kaynak davranışı. |
| Wrangler `deploy --keep-vars` ve paketli Windows uygulaması | [YAPILDI] Worker revizyonu `ef6492fc-1afc-454b-8c88-04ae834eb783`. EXE genel aramadan iki gerçek yanıt gösterdi. Ankara hava durumu için [Meteoroloji Genel Müdürlüğü](https://www.mgm.gov.tr/link/ankaragovtr-sondurum-merkez.aspx) yaklaşık 3,6 saniye, James Webb için [NASA](https://science.nasa.gov/mission/webb/launch/) yaklaşık 3,9 saniye. Bunlar iki tekil örnektir. |

## V1.0.21.0 — Hedefli doğrulama

| İşlem | Sonuç |
| --- | --- |
| `npm run typecheck`, `npm test`, `npm run build` | [YAPILDI] Windows, çıkış 0. 93 unit testi; çalışan Windows klasörünün 110 dosyası doğrulandı. |
| `npm run test:electron -- vault.spec.ts browser-tools.spec.ts mascot.spec.ts bookmarks.spec.ts` | [YAPILDI] Windows Electron, dört test, çıkış 0. Sentetik HTTPS formunda native onay ve şifreli kayıt, yer imi menüsü ve kontrollü maskot bağlantısı sınandı. |
| Express HTTP API ve geçici PGlite `0.3.15` | [YAPILDI] Çıkış 0. Şema iki kez çalıştı, iki hesabın verileri ayrıldı, aynı hesabın iki oturumu veriyi paylaştı. Geçmiş tekrar isteği, silme sonrası eski kayıt, oturum iptali ve süre sonu sınandı. |
| Wrangler `deploy --keep-vars` ve paketli Windows uygulamasında canlı maskot | [YAPILDI] Çıkış 0. Worker revizyonu `da39ca2a-6bd8-41d8-8710-3fabf04e8455`. “SHA-256 nedir?” sorusuna paketli V1.0.21.0, yaklaşık 24,5 saniyede [SHA-2](https://tr.wikipedia.org/wiki/SHA-2) bağlantısını gösterdi. Ayrı tek-parça API çağrısı 200 döndürdü ve Worker 3,04 saniye bildirdi. İki farklı tekil örnek, performans kıyası için yeterli değildir. |
| Ekip Neon veritabanı | [BEKLEME] Dağıtılmış API ile canlı TLS bağlantısı ve iki cihaz eşitlemesi henüz doğrulanmadı. |

## Test katmanları

| Katman | Kapsam |
| --- | --- |
| Unit | Runtime doğrulama, URL/IPC politikası, snapshot, kaynak/geçmiş mantığı |
| Electron | Gerçek WebContentsView, gezinme, izolasyon, izin/indirme, modal/odak, çöküş ve kapanış |
| Windows paket | Runtime bütünlüğü, çıkarılmış ZIP, dış Node/npm olmadan başlangıç, tek örnek |
| Entegrasyon | Nihai UI, gerçek auth/API/Neon ve TOTP/kasa |
| Ölçüm | Sabit yükte CPU/RAM, video kareleri, süreç ve kapanış sayımları |

## Temel doğrulama ölçütleri

- Site Node/uygulama köprüsüne erişemez; yanlış IPC sender/frame/origin reddedilir.
- Site viewport'u güvenilen UI alanını kapatamaz.
- Sekme kapanışı olayları ve WebContents sahipliğini temizler.
- Eski belge/context yanıtı yeni sekme durumunu bozmaz.
- Tema/panel değişimi aynı belge ve session'ı korur.
- İzin ve indirme kararları desteklenen politika içinde uygulanır.
- Servis hatası gezinmeyi durdurmaz; kaydedilmemiş veriye kaydedildi denmez.
- Ziyaretler eventId ile tekilleşir; geç başlık aynı kaydı günceller.
- Windows paketi gerekli runtime ve lisans dosyalarını içerir.

## Hedefli komutlar

```powershell
npm run typecheck
npm test
npm run build
node node_modules/@playwright/test/cli.js test tests/electron/compact-layout.spec.ts
node node_modules/@playwright/test/cli.js test tests/electron/popup-navigation.spec.ts
npm run test:packaged
```

Değişikliğin etkilediği senaryolar seçilir. Test fixture'ları gerçek hesap/profil/sır gerektirmez. Gerçek site performans ölçümü, kontrollü görünürlük ve sabit karşılaştırma koşulları gerektirir.

## Sonuçların kapsamı

Unit başarısı GUI veya gerçek veri entegrasyonu yerine geçmez. Forced device scale testi gerçek Windows OS DPI kabulü değildir. Özel commit, çalışma kümesi, GPU cache ve heap aynı sayaç değildir. Sonuçlarda sürüm, komut, exit code ve çalıştırılmayan kapsam ayrı belirtilir.

[V1.0.14.0 doğrulaması](../validation/V1.0.14.0.md).

V1.0.14.1 popup kontrolü; farklı kaynaklı sonuç bağlantısı/redirect, Enter ile target=_blank GET formu, orta tuş, kullanıcı tıklamasındaki window.open ve otomatik/güvensiz/çoklu popup reddini kapsar. [Doğrulama](../validation/V1.0.14.1.md).

V1.0.15.0 ayrıca bağlantıyla ilgisiz açılışı bekletme, bir kez açma, origin'e bağlı izin/iptal, reklam hedefi ve HTTP yönlendirmesi, eski karar reddi, sınırlı yoğun istek kaydı ve UI'a tam hedef taşımama senaryolarını kapsar. Renderer yanıt vermediğinde intent denetimi süre sınırında reddeder. [Doğrulama](../validation/V1.0.15.0.md).

V1.0.15.1; ilk yüklemede yanıt vermeyen/değişen DOM, GET araması, gerçek script düğmeleri, küçük fare hareketi ve açık shadow-DOM denetimlerini kapsar. Olumsuz niyet ile yanıt alınamaması ayrılır; yeni uyumluluk yolu eski reklam/otomatik açılış korumalarıyla birlikte doğrulanır. [Doğrulama](../validation/V1.0.15.1.md).

V1.0.15.2; action'sız role=search GET başlatıcısını, sorgusuz hizmet açılışını, Enter/düğme gönderimini ve bu formdaki reklam hedefi reddini kapsar. Açık farklı action, sıradan metin formu ve POST yöntemi kapsamı genişletmez. [Doğrulama](../validation/V1.0.15.2.md).

V1.0.16.0 menü yerleşimini, mevcut komutlara erişimi, bağlantısız veritabanı ekranını ve örnek parolanın gösterme/gizleme akışını kapsar. [Doğrulama](../validation/V1.0.16.0.md).

V1.0.17.0 menüden yer imi işlemlerini, yeniden başlatmada kalıcılığı, profil ve eski bağlam reddini, geçersiz adresleri ve bozuk dosyanın korunmasını kapsar. [Doğrulama](../validation/V1.0.17.0.md).

## 8 Aralık 2026 — masaüstü persona doğrulaması

[YAPILDI] Windows'ta `npm run typecheck`, `npm test` (85 test) ve `npm exec --offline -- electron-vite build` çıkış 0.

[YAPILDI] `npm run test:electron -- tests/electron/persona.spec.ts tests/electron/browser-tools.spec.ts tests/electron/bookmarks.spec.ts tests/electron/compact-layout.spec.ts` çıkış 0, 8 test. İlk açılış, eşit puan, atlama, yeniden başlatmada kalıcılık, Ayarlar'dan değiştirme, yeniden anket açılırken native sayfanın gizlenmesi ve aynı sayfanın geri gelmesi doğrulandı.

[YAPILDI] Windows `npm run build` iki kez çıkış 0 ile tamamlandı. İkinci derleme önceki paketi aynı `artifacts/BrowserCore/BrowserCore.exe` adresinde güncelledi. Paket ile çıktı dosyasının SHA-256 değeri eşleşti. İzole EXE çalıştırması Node/npm yolu olmadan ilk açılış anketini gösterdi.

## 9 Aralık 2026 — maskot asistanı

[YAPILDI] `npm run typecheck`, `npm test` (86 test), `npm run build` ve maskot, persona ve yerleşim kapsamındaki 7 Electron testi çıkış 0. Worker'ın istek doğrulaması, yetkilendirmesi, hız sınırı ve bağlayıcı çağrısı simüle edildi. EXE'de sohbet ve yapılandırma hatası görüldü.

[BEKLEME] Özel demo Worker'ının Cloudflare hesabına dağıtımı ve gerçek model cevabı. EXE testinde Windows yerel Türkçe ses bildirmedi.

[YAPILDI] Ayrı `browser-core-mascot` Worker, Workers Free hesabında yayımlandı. Kullanımdan kaldırılan model yerine Gemma 4 kullanıldı. Anahtarsız istek 401 döndürdü. Gerçek API çağrısı 200 döndürdü ve paketli Windows EXE'de Türkçe soru yanıtlandı. Bağlantı ayarı yalnız demo bilgisayarında yapılandırıldı.

## V1.0.24.0 — Windows logosu ve sekme simgeleri

[YAPILDI] Windows x64 ortamında `npm run typecheck`, `npm test` (96 test), `npm run build` ve `npm run test:packaged -- windows.spec.ts` (1 test) çıkış 0. Windows kabuğu EXE’den mor-altın 32×32 şeffaf simgeyi çıkardı. EXE’nin SHA-256 değeri paket manifestiyle eşleşti.

[YAPILDI] `npm run test:electron -- tests/electron/tab-favicon.spec.ts tests/electron/a1.spec.ts tests/electron/tab-audio.spec.ts tests/electron/navigation-cancel.spec.ts tests/electron/persona.spec.ts` çıkış 0, 22 test. Farklı sekmeler kendi simgelerini korudu. Eksik simgede varsayılan gösterge döndü. Simge isteği site çerezi taşımadı. Gerçek YouTube sayfası, bağımsız EXE’de kendi 48×48 ICO dosyasını sekme satırında 16 piksel olarak gösterdi.

## V1.0.24.1 — Açık ve koyu araç çubuğu, okunur simgeler

[YAPILDI] Windows x64 üzerinde `npm run typecheck`, `npm test` (96 test), `npm run build`, hedefli Electron paketi (8 test) ve `npm run test:packaged -- windows.spec.ts` (1 test) çıkış 0. Paketli uygulama işletim sistemi tema olayını aldı. Açık ve koyu temada adres arka planı, yazı rengi ve yazılan metin doğrulandı. 1, 1,25 ve 1,5 ölçeklerinde araç çubuğu yerleşimi ve sayfa gezinmesi doğrulandı.

[YAPILDI] Gerçek YouTube ve Google simgeleri paketli uygulamada 16 piksel olarak görüntülendi. Google, aynı kaynaklı standart simge adresini kullandı. Windows kabuğunun yeni EXE’den çıkardığı şeffaf 32×32 simgenin çizim sınırları 28×28 piksel. Önceki paket 21×22 piksel kullanıyordu. Yeni EXE’nin SHA-256 değeri paket manifestiyle eşleşti.

## V1.0.25.0 — Kalıcı tema tercihi

[YAPILDI] Windows x64 üzerinde `npm run typecheck`, `npm test` (96 test), `npm run build` ve `npm run test:packaged -- windows.spec.ts` (1 test) çıkış 0. Paketli EXE’de iki zıt tema tercihi, Sistem’e dönüş, geçersiz tercih reddi ve uygulamanın yeniden açılmasından sonra kaydın korunması doğrulandı.

[YAPILDI] `npm run test:electron -- tests/electron/a3.spec.ts tests/electron/browser-tools.spec.ts tests/electron/persona.spec.ts` çıkış 0, 17 test. Tema seçimi açık sayfanın WebContents, DOM ve oturum durumunu korudu. Persona seçimleri ve kayıtları çalıştı. Windows EXE’nin SHA-256 değeri paket manifestiyle eşleşti.

## V1.0.26.0 — Maskot için ekip erişimi

[YAPILDI] Windows x64 ortamında `npm run typecheck`, `node --check backend/account-server.js`, `npm test` (97 test), yerel Electron derlemesi ve `npm run package:windows` çıkış 0. Gerçek HTTP taşımasıyla yapılan yerel testte temsili PostgreSQL oturumu ve Cloudflare Worker kullanıldı. Yetkisiz ve liste dışı oturumlar Worker'a ulaşmadı. Yetkili oturum NDJSON yanıtını aldı ve çıkıştan sonra yeniden kullanılamadı.

[YAPILDI] `npm run test:electron -- tests/electron/mascot.spec.ts tests/electron/vault.spec.ts` (3 test) ve `npm run test:packaged -- windows.spec.ts` (1 test) çıkış 0. Hesap girişi, çıkışta sohbet temizliği, ayrı maskot köprüsü ve Windows paket açılışı doğrulandı.

[BEKLEME] HTTPS hesap sunucusunun dağıtılması, takım paketinin sunucu adresiyle derlenmesi ve iki izinli hesabın gerçek Worker üzerinden doğrulanması.
