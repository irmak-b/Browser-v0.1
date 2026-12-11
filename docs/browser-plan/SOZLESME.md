# Wizuard UI–çekirdek sözleşmesi

**ProtocolVersion:** 1. Asıl tip kaynağı [contracts.ts](../../src/shared/contracts.ts) dosyasıdır. Sabit komut köprüsü [preload](../../src/preload/index.ts) üzerinden sunulur.

## Komut grupları

| Alan | API |
| --- | --- |
| Durum | getState, onStateChanged |
| Görünüm | setThemePreference(preference) |
| Sekme | openTab, activateTab, closeTab, restoreClosedTab |
| Yer imi | listBookmarks(contextEpoch), saveBookmark(contextEpoch, draft, id?), removeBookmark(contextEpoch, id) |
| Gezinme | navigate, goBack, goForward, reload, stop |
| Yerleşim/odak | setViewport, onFocusAddress, onFocusFind |
| Sayfa | openFind, findInPage, closeFind, zoom |
| Ses | setTabMuted |
| Politikalar | setAdBlocking, resetSitePermissions, setTabKeepAwake |
| Popup | resolvePopup(tabId, requestId, action), resetPopupPermission(tabId) |
| İndirme | approveDownload, cancelDownload, onDownloadChanged |
| Kurtarma | forceCloseUnresponsive, exitFullscreen |
| Tanı | getResources |
| Geliştirme | switchDevelopmentIdentity, setDevelopmentHistoryMode, retryHistory |

Geliştirme kimlik ve servis simülasyonu kontrolleri paketli üretim akışında kapalıdır. `setThemePreference` normal ayarlarda kullanılabilir. Snapshot, kaydedilen `themePreference` değerini (`system`, `light`, `dark`) ve çözümlenmiş `theme` değerini (`light`, `dark`) taşır.

## Sonuç ve snapshot

Komut sonucu requestId, contextEpoch ve ok alanlarını taşır. Başarı data, hata errorCode/message içerir. Arayüz eski contextEpoch sonuçlarını uygulamaz.

Snapshot revision ile sıralanır. İlk getState yanıtı daha yeni bir olayın üzerine yazamaz. Arka plan sekmesi adres alanını değiştiremez. Dinleyici kayıtları kaldırılabilir unsubscribe işlevi döndürür.

Popup snapshot'ı yalnız etkin sayfanın kaynak origin'ini, engelleme sayısını, tıklama iznini ve tek inceleme isteğinin kimliği/hedef origin/neden bilgisini taşır. Tam hedef URL main'de kalır. `resolvePopup` eylemleri `open-once`, `allow-site`, `dismiss`'tir; eski belge veya kullanılmış requestId reddedilir. Site izni bu bağlama/oturuma aittir ve yalnız yakın native etkileşimli açılışları kolaylaştırır; otomatik açılışı veya reklam filtresini geçersiz kılmaz.

## Viewport, modal ve odak

Viewport görünürlük, x/y/width/height ve artan revision içerir. Sonuç native Bounds değeridir. Girdiler güvenli tam sayı ve pencere sınırları içinde doğrulanır.

Mevcut kalıcı üst sınır84DIP; isteğe bağlı panel272DIP, find satırı42DIP'tir. Nihai UI bu ölçüleri main ile birlikte güncellemelidir. CSS değişikliği tek başına main güven alanını değiştirmez. Modalda native sayfa gizlenir; kapanışta odak doğru kontrole döner.

## Geçmiş adaptörü

[HistorySink](../../src/main/browser/history.ts) iki işlem tanımlar:

- recordVisit(visit, signal)
- updateVisitMetadata(profileKey, eventId, title, signal)

PageVisit; eventId, profileKey, navigationToken, url, title, visitedAtUtc, source ve developmentFixture alanlarını içerir.

Başarılı main-frame tamamlanması bir ziyaret üretir. Redirect final sayfada tek kayıttır. Geri/ileri/reload ayrı tamamlanan gezinmeler olarak kaydedilir. İptal/başarısız/kapanan gezinme kaydedilmez. Aynı-belge hash/SPA değişimi yeni ziyaret oluşturmaz; geç başlık aynı eventId'yi günceller.

API adaptörü; iptal, offline/timeout/401/403, eventId tekilleştirme ve kayıt sahipliğini doğrulamalıdır. Bellek kuyruğu kalıcı sync değildir.

## Yer imleri

Yer imi kaydı `id`, `title` ve `url` alanlarından oluşur. `saveBookmark` kimlik verilmediğinde ekler, verildiğinde mevcut kaydı düzenler. `removeBookmark` aynı bağlamın kaydını siler. Komutlar başarılı olunca güncel listeyi döndürür. Main bağlamı, IPC gönderenini ve HTTP(S) adresini doğrular. Geçerli sorgu ve sayfa içi konumları yer imi URL'sinde korunur. Dosya yolu ya da sahiplik kimliği UI'dan alınmaz.

Başlangıç önerilerinde main tarafından eklenen `starterId` bulunur. Arayüz önerileri etkin personaya göre filtreler. Düzenleme bu kimliği korur. Yerel depo daha önce eklenen persona paketlerini hatırlar, böylece silinen öneriler yalnız açık ekleme komutuyla geri gelir. Hesap eşitlemesine ilk aşamada kişisel yer imleri girer.

[`BookmarkStore`](../../src/main/browser/bookmarks.ts) yerel depolamanın yerine bir API adaptörü bağlamak için kullanılır. Test-A/B yerel dosyaları ayrı tutar. Gerçek kullanıcı sahipliği sunucuda doğrulanır.

## Güvenlik ve genişletme

Yeni API önce tip ve runtime doğrulamasına, sonra main/preload uygulamasına eklenir. Kimlik, session/partition veya sahiplik UI tarafından keyfî belirlenmez. Uzak sayfalara BrowserApi açılmaz.
