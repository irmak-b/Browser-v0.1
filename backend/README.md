# Hesap ve eşitleme servisi

Servis PostgreSQL üzerinde hesap, oturum, geçmiş ve kişisel yer imi kayıtlarını yönetir. İstemci, `/api/v1` isteklerini kendi oturumuyla yapar. Hesap kimliği sunucuda oturumdan belirlenir.

1. Node.js 24 ile repo kökünde `npm ci --prefix backend` çalıştırın.
2. Neon test veritabanında [`schema.sql`](schema.sql) dosyasını uygulayın. Dosya `browser_sync` şemasını oluşturur ve mevcut tabloları değiştirmez. Çalışan servis rolüne bu şemanın tablolarında gereken okuma ve yazma yetkilerini verin.
3. Servisin çalışma ortamına `DATABASE_URL` verin ve `node backend/account-server.js` ile başlatın. Varsayılan port `3000`, isteğe bağlı ayarı `PORT` değişkenidir. Sunucuyu HTTPS üzerinden erişilebilir kılın. Yeni hesap açma varsayılan olarak kapalıdır. Kontrollü yerel testte `BROWSER_CORE_ALLOW_SIGNUP=1` ile açılabilir.
4. Masaüstü istemcisinin ortamında `BROWSER_CORE_SYNC_URL` değerini sunucunun HTTPS kök adresine ayarlayın. Uygulamayı yeniden başlatıp menüden **Hesap ve eşitleme**yi açın. Neon bağlantı bilgileri backend ortamında kalır.

Hesap parolaları scrypt ile özetlenir. Oturumlar 24 saat geçerlidir, tarayıcının ana sürecinde bellekte tutulur ve çıkışta iptal edilir. **Geçmişi bu hesapla eşitle** seçeneği her yeni oturumda kapalı başlar. Mevcut yerel kayıtlar ve site parolaları otomatik olarak aktarılmaz.

Eski `/api/users` ve `/api/history` yolları `410` döndürür. Sunum için iki test hesabında geçmiş ve yer imlerinin birbirine görünmediğini, ardından aynı hesabın iki tarayıcıda ortak yer imlerini gördüğünü doğrulayın.

## Ekip için maskot erişimi

**V1.0.27.0 ve sonrası** masaüstü maskotu doğrudan Cloudflare'a bağlanır. Render'da yalnız hesap ve eşitleme için `DATABASE_URL` gereklidir. Şablondaki üç `MASCOT_*` alanını boş bırakın. Eski sürümler için aşağıdaki hesap aracılı bağlantı isteğe bağlıdır.

Sunucu yöneticisi önce Neon'da `browser_sync` şemasını kontrol eder. Şema eksikse yukarıdaki ikinci adımı uygular. Ardından [Render kurulumunu açar](https://render.com/deploy?repo=https://github.com/irmak-b/Browser-v0.1). Şablon mevcut Neon veritabanını kullanır. Dört değeri yalnız Render paneline girin. Otomatik dağıtım kapalıdır. Sonraki sunucu güncellemelerini inceleyip Render üzerinden elle dağıtın.

Render'da Node **Web Service** oluştururken kök dizini `backend`, derleme komutunu `npm ci`, başlangıç komutunu `node account-server.js` olarak ayarlayın. `DATABASE_URL` ile birlikte aşağıdaki değişkenleri sunucunun **Environment** ayarlarına girin. Dağıtımın ardından `/api/v1/status`, hesap servisinin durumunu döndürür.

| Değişken | Değer |
| --- | --- |
| `MASCOT_WORKER_URL` | Dağıtılmış Cloudflare Worker'ın HTTPS kök adresi |
| `MASCOT_WORKER_TOKEN` | Cloudflare Worker'daki `MASCOT_ACCESS_TOKEN` sırrının değeri |
| `MASCOT_ALLOWED_EMAILS` | Ekip üyelerinin Wizuard hesap e-postaları, virgülle ayrılmış |

Ekip üyelerinin mevcut Wizuard hesaplarını kullanın. Yeni hesap gerekiyorsa kayıt ayarını yalnız internete açılmamış yerel backend'de geçici olarak etkinleştirip hesapları hazırlayın. E-posta sahipliği doğrulanmadığı için yayımlanan sunucuda hesap kaydı kapalı kalsın. Maskot, oturumu ve ekip listesine üyeliği her istekte doğrular. Cloudflare sırrı sunucuda kalır.

Takım paketinde `app-version.json` içindeki `accountEndpoint` alanına yalnız hesap sunucusunun herkese açık HTTPS kök adresini yazın ve Windows paketini derleyin. Ardından Wizuard'da **☰ → Hesap ve eşitleme** üzerinden giriş yapıp maskota bir mesaj gönderin.
