# Wizuard — özellikler ve eksikler

**Uygulama:** V1.0.26.0

| Alan | Mevcut kapsam |
| --- | --- |
| Görünüm | Sistem, açık ve koyu tema tercihi ile persona seçimi. Tercihler yerelde saklanır. |
| Sekme ve gezinme | Aç/seç/kapat, geri/ileri, adres/Google araması, durdur/yenile ve klavye kısayolları |
| Sekme geri açma | Son 10 kapalı adres ve mute tercihi; kapalı sayfa süreçleri tutulmaz |
| Ses | Native ses etkinliği göstergesi ve sekme başına mute; sessiz sayfada simge yok |
| Sayfa araçları | Arama, eşleşmeler, yakınlaştırma ve sağ tık menüsü |
| Video | Native tam ekran, kısa Esc bildirimi ve çıkış |
| İzinler | Desteklenen ana HTTPS sayfaları için kamera/mikrofon/konum/bildirim kararı |
| Popup | Reklam hedefi/yönlendirme ve bağlantı niyeti denetimi; tek inceleme isteği, bir kez açma, oturumluk origin izni/iptal |
| İndirme | Bilinen boyutlu GET, boyut onayı, hedef, ilerleme ve iptal |
| Reklam filtresi | Ağ/CSS/scriptlet ve site tercihi; bütün reklamlara karşı garanti yok |
| Kaynak yönetimi | Hafif boş sekmeler, korumalı uyutma/dondurma, cache ve kapanış temizliği |
| Hata yönetimi | İptal/geç olay koruması, çöküş ve uzun donma uyarısı/toparlanma |
| Arayüz | 84DIP sekme/adres alanı, isteğe bağlı 272DIP Bilgi paneli ve tarayıcı menüsü |
| Veritabanı ekranı | Listeleme ve ekleme için bağlantısız servis fonksiyonları; maskeli örnek parola |
| Geçmiş | Gerçek main-frame olayları, eventId tekilleştirme, oturumluk bellek servisi ve isteğe bağlı hesap eşitlemesi |
| Yer imleri | Menüde ekleme, düzenleme, silme ve yeni sekmede açma. Yerel JSON, hesap eşitlemesi ve personaya göre başlangıç önerileri |
| Maskot | Persona uyumlu yanıt, web araması, tıklanabilir kaynaklar ve oturum açan ekip üyeleri için sunucu üzerinden AI erişimi |
| Kasa | Desteklenen HTTPS girişlerinde parola kaydetme onayı ve cihazda şifreli saklama |
| Dağıtım | Ayrı Windows klasör/ZIP paketi ve yerel paket testleri |

## Tarayıcı çekirdeğinde kalan işler

- Ekip Neon ve HTTPS API kurulumundan sonra iki cihazda geçmiş ve yer imi eşitlemesini doğrulamak. [Backend rehberi](../backend/README.md)
- Ekip hesap sunucusunu HTTPS üzerinden yayımlamak ve maskotu izinli iki ekip hesabıyla canlı doğrulamak. [Maskot erişimi](../backend/README.md#ekip-için-maskot-erişimi)
- Var olan yerel yer imlerini isteğe bağlı olarak hesaba aktarmak.
- Uyumlu eklentiler için kurulum, izin ve kaldırma akışını tamamlamak.
- Farklı Windows cihazlarında DPI ve paket açılışını doğrulamak. Ön planda video oynatma ve uzun gezinmede CPU, RAM ve sekme kapanışı ölçümlerini güncel pakette tekrarlamak.

## Ekip entegrasyonları

- Nihai React/Tailwind arayüzünün Core sözleşmesine bağlanması.
- Hesap oturumuna TOTP eklenmesi.

## Bilinen sınırlar

Yandex ilk açılış araması V1.0.15.1'de doğrulandı. Yahoo'nun action'sız JavaScript arama başlatıcısı V1.0.15.2'de düzeltildi; taze oturumda canlı sonuçlara popup izni vermeden ulaşıldı. Bölgesel/oturum varyantları için ayrıca kullanıcı kontrolü gerekir.

Bellek geçmişi uygulama kapanınca silinir. Geliştirme A/B ayrımı gerçek auth değildir. Tam OAuth/opener, bütün indirme türleri, kalıcı offline sync ve tam eklenti sistemi desteklenmez.

Aralıklı YouTube oynatıcı durmasının nedeni kesinleşmemiştir; sonraki sınırlı denemelerde tekrarlanmaması genel çözüm kanıtı değildir. Sabit yükteki GPU bellek platosu da bütün sitelerde sızıntısızlık garantisi vermez. V1.0.14.0 için genel CPU/RAM üstünlüğü ölçülmemiştir.

[Modül ve genişletme rehberi](GITHUB_DEVIR_TR.md) · [Plan](browser-plan/PLAN.md) · [Test planı](browser-plan/TEST.md)
