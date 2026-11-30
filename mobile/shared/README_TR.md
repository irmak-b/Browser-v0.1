# Yerel mobil filtre derleyicisi

Bu araç, repoda zaten bulunan 28 Ekim 2026 filtre anlık görüntüsünü çevrimdışı işler. Kaynak listeleri ve her liste için beklenen byte sayısı/SHA-256, `src/main/browser/filter-data/20261028/manifest.json` içinde sabitlenmiştir. Derleyici her çalıştırmada hash ve boyutları doğrular; ağdan liste indirmez ve paket kurmaz.

## Çalıştırma

Node.js 20 veya üzeri gerekir. Komutlar uygulama kökünden, her iki iş ağacında da aynıdır:

```powershell
node --test mobile/shared/compile-filters.test.mjs
node mobile/shared/compile-filters.mjs android
```

Android komutu yalnız `mobile/android/app/src/main/assets/blocker.json` üretir. iOS iş ağacında şu komut yalnız WKContentRuleList girdilerini üretir:

```powershell
node mobile/shared/compile-filters.mjs ios
```

Çıktılar `mobile/ios/Sources/BrowserCore/Resources/blocker-network-NNN.json` ve `blocker-cosmetics-NNN.json` dosyalarıdır; her dosyada en fazla 8.000 WebKit kuralı bulunur. Her hedef için yeniden üretim açıkça o platform komutuyla yapılır; Android komutu iOS varlığı, iOS komutu Android varlığı yazmaz. JSON anahtarları/dizi sırası sabittir. Her iki hedefin varlık dizini üç ilgili GPL lisans metnini ve snapshot kaynak/tarih bildirimini içerir. Ghostery/Node paket lisansları native listeler kullanılmadığı için kopyalanmaz.

## Kaynaklar ve lisanslar

Pinned list snapshot girdileri `list-0.txt`–`list-12.txt` dosyalarıdır: [EasyList](https://easylist.to/easylist/easylist.txt), Peter Lowe listesi, uBlock Origin badware/filters/quick-fixes/resource-abuse/unbreak listeleri ve AdGuard Turkish filter. Kaynak URL'lerinin ve SHA-256 değerlerinin tam kaydı manifesttedir. EasyList ve AdGuard lisans bildirimleri `docs/third-party/adblock/` altında; uBlock Origin lisans bildirimi de aynı dizinde yer alır. Bu çıktı kaynakların yerini almaz ve canlı/güncel liste olduğunu iddia etmez.

Yerel `browser-core.txt` özeti, pinned SHA-256 `c38f666ece1b2667162bca2998891614f5a9048d5f2bb4af411be3ca887e170d`; `youtube-early.json` pinned SHA-256 `d71d27c1ec2cdba532b4ce6a72af2e1bc8c9e0437d6f0fe35bc84e89dfd91c08` değerleriyle doğrulanır. Bunlar JavaScript scriptlet/yanıt dönüştürme verisidir; native ağ kuralı veya güvenli CSS seçicisi değildir ve mobil çıktıya taşınmaz. `resources.json` da scriptlet kaynak deposudur; WK/Android kuralı olarak çalıştırılmaz.

## Kapsam ve güvenli eksiltmeler

28 Ekim 2026 snapshot'ında derleyici 41.670 yalın host blok adayı buldu; istisna örtüşmeleri ve `badfilter` çıkarıldıktan sonra 40.333 host kaldı. 1.656 kapsamlı, 1.857 başka karmaşık ağ istisnası bulundu. İstisna host'u ve kendi üst/alt alan adları genel native blok listesinden çıkarılır; kardeş alan adlar etkilenmez. Örneğin `child.ads.test` için istisna varsa `child.ads.test` ve daha genel `ads.test` düşer, `banner.news.test` kalır. Tek bir genel host istisnası `allowedHosts` listesine girdi. 34 `$important`, 12.638 seçenek içeren ağ kuralı ve 9.196 desteklenmeyen ağ sözdizimi taşınmadı. Seçenekler URL yolu, kaynak türü, birinci/üçüncü taraf, yönlendirme ve benzeri kapsamı etkileyebildiği için host geneline genişletilmez.

Cosmetic tarafta 10.923 adaydan güvenli class/ID biçimindeki 17.350 benzersiz seçici 9.482 domainde üretildi; aynı seçicinin üst/alt alan adındaki istisnası ilgili kapsamı düşürür. Güvenli global/negatif scope istisnası aynı class/ID'yi tüm olası domain çıktılarından kaldırır; çözümlenemeyen exception seçicileri geniş hide kuralı üretmez. `$elemhide`, `$generichide` ve `$document` istisnaları etkilenen host ailesindeki kozmetik kuralları atlatır. Global/negatif domain scope'lu aday seçiciler, `:has`, `:style`, scriptlet ve karmaşık CSS seçicileri atlanır. Örnek olarak DonanımHaber için `.dh-inline-ad`, `.dh-comments-ad` ve `#primeContainerDetail` üretilir; `:has(...)` tabanlı seçiciler üretilmez.

Host engelleme, kaynak kuralının yol/tür/ilk taraf kapsamını koruyamaz; örneğin bir yalın `||host^` kuralı o host altındaki tüm HTTP(S) isteklerine genişler. Bu nedenle derleyici seçenekli blokları, karmaşık host istisnası bulunan hostları ve önemli kuralları çıkarır. Bu filtre seti ağ güvenlik duvarı, phishing koruması, scriptlet eşdeğeri veya reklam engelleme tamlığı olarak sunulamaz.

YouTube video-medya kuralı `*_ad_$media,domain=youtube.com,3p` host kuralına çevrilmez; `youtube.com` ve `googlevideo.com` genel blok hostları oluşmaz. `googlevideo.com/initplayback` üzerindeki seçenekli kurallar da kapsam korunamadığı için atılır. Bu, normal YouTube video aktarımının host listesiyle engellenmesini önler; player içi reklam veya scriptlet davranışına eşitlik sağlamaz.

## Browser Core ile uyum kontrolü

- [ ] Masaüstü kapsam ve kabul durumu için `docs/CORE_DURUM_TR.md`'yi kontrol et; mobil portu masaüstü Electron/WebContentsView uygulamasıyla aynı paket sayma.
- [ ] Android WebView ve iOS WKWebView yaşam döngüsü, izin, indirme ve sekme davranışını platforma özgü test et.
- [ ] Native filtre çıktısını değiştirirken fixture negatiflerini, parent/child exception testlerini, YouTube medya testini ve kaynak hash doğrulamasını çalıştır.
- [ ] Tam uyumluluk iddiası yerine doğrulanmış native alt kümeyi ve atlanan scriptlet/kural türlerini raporla.
