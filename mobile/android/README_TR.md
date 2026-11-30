# Browser Core Android

Android kaynakları GitHub'daki `android` dalında, `mobile/android/` altında. **V1.0.18.0** yerel Java arayüzünü ve cihazdaki Android System WebView sağlayıcısını kullanır. Telefon veya emülatör için alt sınır Android 10 (API 29). WebView, ilk web sayfası açıldığında oluşturulur.

## Telefona kur

1. Ekipten **Browser Core debug APK’sını** al veya aşağıdaki adımlarla üret.
2. APK’yı telefona aktar ve dosya yöneticisinden aç. Android izin isterse APK’yı açtığın uygulama için yükleme iznini onayla.
3. Kurulumdan sonra uygulama listesinden **Browser Core**’u aç. Mevcut kurulumun üzerine güncellemek için aynı imzayı taşıyan APK’yı kullan.

İstersen SDK Platform-Tools içindeki ADB’yi kullan. Telefonda USB hata ayıklamayı aç, bilgisayarı telefondaki istemden onayla ve aşağıdaki komutları `mobile/android/` dizininden çalıştır. Ekipten aldığın APK için son komuttaki yolu kendi dosya yolunla değiştir. [ADB belgeleri](https://developer.android.com/tools/adb)

```powershell
adb devices
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

## Temiz kaynaktan debug APK üret

| Araç | Gereklilik |
| --- | --- |
| Java | JDK 17. `JAVA_HOME` JDK kökünü göstermeli. [Temurin JDK 17](https://adoptium.net/temurin/releases/?version=17) |
| Gradle | **9.1.0**. Dağıtımın `bin` dizinini `PATH`’e ekle. Proje Android Gradle Plugin **9.0.0** ve AndroidX WebKit **1.12.1** kullanır. [Gradle 9.1.0](https://docs.gradle.org/9.1.0/release-notes.html) |
| Android SDK | SDK Manager’dan Platform **36** ve Build Tools **36.0.0** kur. ADB kullanacaksan Platform-Tools’u da seç. `ANDROID_HOME` SDK kökünü göstermeli. [SDK Manager](https://developer.android.com/studio/intro/update#sdk-manager) |
| Git ve Node.js | Git kaynakları almak için kullanılır. Filtreleri yeniden üretmek ve JavaScript testleri için Node.js 20 veya üzeri gerekir. |

```shell
git clone --branch android --single-branch --config core.autocrlf=false https://github.com/irmak-b/Browser-v0.1.git
cd Browser-v0.1/mobile/android
gradle :app:assembleDebug
```

Klon ayarı, filtre kaynaklarının hash değerlerini doğrulamak için satır sonlarını korur. İlk Gradle derlemesi sabitlenmiş bağımlılıkları indirir. Önbellek hazırsa `--offline` kullanabilirsin. Gradle standart debug anahtarıyla imzalar ve `app/build/outputs/apk/debug/app-debug.apk` dosyasını üretir.

Yüklü Unity Android araç takımında Gradle 9.1.0 bulunuyorsa ve `gradle.bat` kullanılabilir değilse, `BROWSERCORE_GRADLE_HOME` ile Gradle dağıtım kökünü belirtip başlatıcı JAR’ı çağırabilirsin.

```powershell
& "$env:JAVA_HOME/bin/java.exe" -classpath "$env:BROWSERCORE_GRADLE_HOME/lib/gradle-launcher-9.1.0.jar" org.gradle.launcher.GradleMain --no-daemon :app:assembleDebug
```

### Filtreleri yeniden üret

`blocker.json`, YouTube kuralları ve lisans bildirimleri dalda hazır gelir. Ağ ve CSS kurallarını yeniden üretmek için aşağıdaki komutları **depo kökünden** çalıştır. Derleyici, repodaki 28 Ekim 2026 filtre listelerinin boyut ve SHA-256 değerlerini kontrol eder ve Android varlıklarını yerelde yazar. [Mobil filtre derleyicisi](../shared/README_TR.md)

```shell
node --test mobile/shared/compile-filters.test.mjs
node mobile/shared/compile-filters.mjs android
```

## Günlük kullanım

| İşlem | Nereden yapılır |
| --- | --- |
| Gezinme | Üstteki **Adres veya arama** alanına adres veya arama yazıp klavyedeki git düğmesine bas. Üst sağdaki **↻** yeniler. Yükleme sürerken aynı düğme **×** olur ve yüklemeyi durdurur. Alttaki **‹** / **›** geri ve ileri gider. |
| Sekmeler | Alttaki **+** yeni sekme açar. Açık sekme sayısını gösteren düğmeden sekme seç veya yanındaki **×** ile kapat. **Son kapatılan sekmeyi aç** sekme listesinden ve **⋯** menüsünden açılır. |
| Bağlantı veya görsel | Desteklenen bağlantı veya görsele uzun basınca **Yeni sekmede aç**, **Adresi kopyala** ve **Paylaş** seçenekleri görünür. |
| Yer imleri | **⋯ → Bu sayfayı yer imine ekle** ile başlığı ve adresi kaydet. **⋯ → Yer imleri** listesinden bir kaydı yeni sekmede aç. Kaydın yanındaki **⋯** ile **Düzenle** veya **Sil** işlemini yap. |
| Geçmiş | **⋯ → Geçmiş** üzerinden oturum ziyaretlerini aç veya temizle. Yer imleri cihazda kalır, geçmiş oturum belleğinde tutulur. |
| Sayfa ve video araçları | İki parmakla yakınlaştır. **⋯ → Sayfada bul** eşleşmeler arasında gezinir, **⋯ → Metin boyutu** yazıyı ayarlar. Aynı menüden **Sayfa medyasının sesini kapat** seçilebilir. Video tam ekranından **×** veya Android’in geri düğmesiyle çık. |
| İndirme | Uygun dosya için boyut görünen istemden **İndir**’i seç. **⋯ → İndirmeler** bölümünde ilerlemeyi izle, **İptal et** veya dosya hazır olduğunda **Hedef seç**. |
| Site ve görünüm | Adresin solundaki **Site bilgisi** düğmesinden filtreyi kontrol et. **⋯ → Ayarlar → Tema** yolunda **Creational**, **Security** ve **Developer** var. **Sekmeyi bellekte tut** ayarı açık bir web sekmesine uygulanabilir. |
| Parolalar, Eklentiler ve Veritabanı | **Parolalar** ekranında kurgusal, maskeli örnek var. **Veritabanını gör** bağlantısız örnek veri formunu açar. **Eklentiler** Android System WebView kapsamını gösterir. Chrome Web Mağazası kurulumu destek dışı. |

## Reklam filtresini dene

1. Filtre açıkken adres alanına `https://doubleclick.com/` yaz. Beklenen durum **Adres reklam filtresi tarafından engellendi.** iletisidir. Yerel Android smoke testi aynı engelli hedefi sınar.
2. Normal bir sitede **Site bilgisi → Bu sitede reklam filtresini kapat** adımını dene. **Site bilgisi** panelinde filtre durumu ve engellenen istek sayısı görünür. Denemeden sonra **Bu sitede reklam filtresini aç** ile tercihi geri al.

Uygulamayla gelen filtreler alan adı son eki, alan adına özel CSS ve üç YouTube HTTPS alan adına özel oynatıcı kurallarını kapsar. Alt kaynak yönlendirmelerinin sonraki adımları ile service worker, WebSocket ve blob isteklerinin tamamı WebView filtresinin kapsamı dışındadır. Canlı YouTube oynatma ve reklam sonucu WebView sürümü, site ve oturuma göre değişebilir. [Android doğrulama kaydı](VALIDATION_TR.md)

## Model ve WebView testleri

Komutları `mobile/android/` dizininden çalıştır. WebView smoke testi için test APK’sı da derlenip kurulur. Test, emülatör veya telefonda yerel bir HTTP sunucusu ve test verileri kullanır.

```powershell
gradle :app:assembleDebug :app:assembleDebugAndroidTest :app:lintDebug
& .\tests\model.ps1 -JavaHome $env:JAVA_HOME
node tests/youtube.cjs
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb install -t -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w dev.browsercore.mobile.test/dev.browsercore.mobile.SmokeInstrumentation
```

Elle kabulde küçük ekran ve ekran döndürme, normal arama ve bağlantılar, reklam filtresi açma ve kapama, YouTube oynatma ve tam ekran, kamera/mikrofon/konum istemi ve desteklenen bir dosyanın indirilmesi denenir.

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
