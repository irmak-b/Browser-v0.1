# Browser Core Android

Android kaynakları GitHub'daki `android` dalında (`mobile/android/`) tutulur.

Android 10 ve üzeri için yerel Java arayüzü ve cihazdaki Android System WebView kullanılır. Görünür sürüm **V1.0.18.0**. WebView motoru APK ile dağıtılmaz. İlk boş sekme Android görünümüdür ve bu aşamada WebView oluşturulmaz.

## Komut satırından derleme

- JDK 17, Gradle **9.1.0**, Android Gradle Plugin **9.0.0**, Android SDK Platform **36** ve Build Tools **36.0.0** kullan.
- AndroidX WebKit **1.12.1**, sistemin desteklediği belge başlangıcı ve yerel sekme sesi özelliklerine erişir.
- `JAVA_HOME` ve `ANDROID_HOME` kurulu JDK ile SDK köklerini göstermelidir. Özel imzalama anahtarı gerekmez. Kaynak ağacındaki `blocker.json` ve lisanslar APK içine paketlenir. Bağımlılıklar önbellekte varsa `--offline` eklenebilir.

```powershell
Set-Location mobile/android
gradle :app:assembleDebug :app:assembleDebugAndroidTest
& .\tests\model.ps1 -JavaHome $env:JAVA_HOME
node tests/youtube.cjs
```

Yüklü Unity Android araç takımında `gradle.bat` yoksa Gradle 9.1.0 başlatıcı JAR'ı JDK ile çalıştırılabilir.

```powershell
& "$env:JAVA_HOME/bin/java.exe" -classpath "$env:BROWSERCORE_GRADLE_HOME/lib/gradle-launcher-9.1.0.jar" org.gradle.launcher.GradleMain --no-daemon :app:assembleDebug :app:assembleDebugAndroidTest
```

İlk komut imzalı **debug APK** dosyasını `app/build/outputs/apk/debug/app-debug.apk` ve test APK'sını `app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk` konumuna yazar. Test APK'sı ayrı yüklenir. İmzalı mağaza paketi ayrı bir dağıtım adımıdır.

### Telefon veya emülatör

Tarayıcı smoke testi yalnız test kurulumunda ve uygulamanın kendi loopback HTTP sunucusuyla çalışır.

```powershell
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb install -t -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w dev.browsercore.mobile.test/dev.browsercore.mobile.SmokeInstrumentation
```

Elle kabulde küçük ekran ve ekran döndürme, normal arama ve bağlantılar, reklam filtresi aç/kapa, YouTube oynatma ve tam ekran, kamera/mikrofon/konum istemi, boyutu bilinen güvenilir bir HTTP(S) dosyası ve indirme iptali denenir.

## Masaüstü kapsamı ve Android karşılığı

| Alan | Android davranışı |
| --- | --- |
| Sekmeler ve gezinme | Adres/Google araması, geri/ileri, durdur, yenile, önbelleği atlayarak yenile, son 10 kapalı adresi yeniden açma ve bağlı klavye kısayolları. Diskteki Android durum kaydına sorgu ile fragment yazılmaz. |
| Yer imleri ve ziyaretler | SQLite ile cihazda kalıcı ekleme/düzenleme/silme, yeni sekmede açma. Bellek geçmişinde en çok 100 olay. Yalnız başarılı ana sayfa ziyaretini kaydeder ve sorgu/fragmenti atar. URL yolu hassas bilgi içerebilir. |
| Reklam kuralları | APK içindeki kurallar ilk gezinmeden önce belleğe alınır. Tam alan adı son eki, istisna, alana özel CSS ve site başına kalıcı tercih. Android WebView alt kaynak yönlendirmelerinde yalnız ilk isteği bildirir. Service worker, WebSocket, blob ve masaüstündeki bütün gelişmiş filtre koşulları aynı kapsamda değildir. |
| YouTube | Masaüstü oynatıcı verisi için depodaki sabit 5 kural, yalnız `youtube.com`, `www.youtube.com`, `m.youtube.com` için üst HTTPS belgede kullanılır. Güncel WebView'da belge başlangıcında, eski WebView'da ilk sayfa olayında denenir. Site filtresi kapalıysa uygulanmaz. Gerçek oynatma ve reklam davranışı sürüm/oturum/cihaz denemesi gerektirir. |
| Sayfa araçları | Eşleşme sayılı sayfada bul, metin boyutu, çimdikle yakınlaştırma, bağlantı ve görseller için desteklenen uzun basma menüsü. |
| Ses ve video | WebView özelliği varsa yerel sekme sesi kapatma, eski sürümlerde üst sayfadaki HTML ses/video öğeleri için dar kapsamlı kontrol. Yerel video tam ekranı ve çıkış düğmesi. Yerel anlık ses etkinliği göstergesi bulunmuyor. |
| Site izinleri | Ön plandaki HTTPS siteyle aynı origin için kamera, mikrofon ve yaklaşık konum, Android izniyle birlikte ve tek istemle. Android API'si aynı origin alt kareyi ana kareden ayırmaz. Web bildirimleri, dosya seçici ve tanınmayan izinler varsayılan ret. |
| Yeni pencere | Dokunma/tuş jestiyle oluşan GET hedefi yerelde yakalanır. WebView dokunulan normal bağlantıyı hedefle eşleştirebilirse sekme doğrudan açılır. Reklam hedefi reddedilir, diğer uygun istekler için bir kerelik veya oturumluk origin kararı alınır. Yeni pencere hedefli form, opener, POST ve OAuth uyumluluğu sınırlı. Dış protokoller uygulamaya otomatik gönderilmez. |
| İndirmeler | Doğrudan ve boyutu bilinen HTTP(S) GET, 256 MiB sınırı, boyut/başlatma onayı, ilerleme ve iptal. Yeniden GET TLS kontrolüyle, çerez eklemeden, yönlendirme izlemeden doğrulanır. Hazır dosya Android hedef seçicisiyle kaydedilir; APK veya başka dosya otomatik açılmaz. |
| Kaynak ve hata yönetimi | 24 sekme, en çok 4 sayfa WebView'ı ve geçici bir popup yakalayıcısı. Boş sekme WebView açmaz. Arka plan görünümleri duraklatılır, gerektiğinde en eski arka plan WebView'ı bırakılıp bellekten gezinme kaydı geri alınır. Ayarlarda en çok üç sekme buna karşı bellekte tutulabilir. Yeniden yükleme form ve medya durumunu kaybedebilir. WebView çöküşü/yanıt süresi uyarısı görünür. Genel RAM/CPU ölçümü henüz yapılmadı. |
| Tarayıcı menüsü | Ayarlar, Geçmiş, Yer imleri, İndirmeler, Parolalar, Eklentiler ve Veritabanını gör. Veritabanı ekranı örnek başlık/değerle bağlantısız listeleme ve ekleme adaptörünü çağırır. Örnek parola kurgusal ve başlangıçta maskelidir. |
| Tema ve entegrasyon | Creational, Security ve Developer için tema ve ekip maskotları. Değişim sekmeyi yeniden oluşturmaz. Hesap, kimlik ayrımı, gerçek Neon/API, cihaz eşitleme, TOTP/kasa ve eklenti sistemi bekliyor. |

Filtre kaynağı ve lisansları `app/src/main/assets/FILTER-SOURCES.txt` ve eşlik eden lisanslarda bulunur. YouTube kuralı masaüstündeki `src/main/browser/filter-data/youtube-early.json` dosyasından aynı içerikle alınır. Kurallar çalışma zamanında ağdan indirilmez.
