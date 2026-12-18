# Hesap ve eşitleme servisi

Servis PostgreSQL üzerinde hesap, oturum, geçmiş ve kişisel yer imi kayıtlarını yönetir. İstemci, `/api/v1` isteklerini kendi oturumuyla yapar. Hesap kimliği sunucuda oturumdan belirlenir.

1. Node.js 24 ile repo kökünde `npm ci --prefix backend` çalıştırın.
2. Neon SQL Editor'de [`schema.sql`](schema.sql) dosyasının **tamamını** çalıştırın. Dosya mevcut `browser_sync` verilerini korur ve idempotent biçimde `browser_sync.vault_master_keys` ile `browser_sync.vault_entries` tablolarını ekler. Önceki sürümün `user_id` tabanlı `vault_master_keys` tablosu varsa dosya onu `vault_master_keys_legacy_user_id` adıyla korur; eski kasa kayıtları yeni hesap kasasına otomatik aktarılmaz. Güncelleme kurulumlarında gereken migration budur. Backend rolüne `browser_sync` tabloları için gereken okuma/yazma yetkilerini verin.
3. Yerel kullanımda [`backend/.env.example`](.env.example) dosyasını `backend/.env` konumuna kopyalayın ve `DATABASE_URL` değerini kendi ortamınızda doldurun; sunucu `.env` dosyasını çalışma dizininden bağımsız olarak `backend/.env` yolundan okur. Varsayılan port `3000`, isteğe bağlı ayarı `PORT` değişkenidir. Yeni hesap açma varsayılan olarak kapalıdır; yalnız yerel geliştirme/test için `BROWSER_CORE_ALLOW_SIGNUP=1` kullanın. Bu bayrağı herkese açık sunucuda açmayın. Sunucuyu uzaktan kullanımda HTTPS üzerinden erişilebilir kılın. Başlangıç, hesap ve kasa tablolarının varlığını doğrular.
4. Geliştirme modunda istemci, `BROWSER_CORE_SYNC_URL` verilmediyse otomatik `http://127.0.0.1:3000` kullanır. Başka bir sunucu seçmek için bu değişkeni sunucunun kök adresine ayarlayın. Paketlenmiş istemcide `BROWSER_CORE_SYNC_URL` verilmediyse `app-version.json` içindeki üretim adresi kullanılır. Neon bağlantı bilgileri yalnız backend ortamında kalır.

Hesap parolaları scrypt ile özetlenir. Giriş ve kayıt yanıtı `{ id, email, token, expiresAt }`; durum yanıtı `{ signup }` biçimindedir. Oturumlar 24 saat geçerlidir, ana süreçte bellekte tutulur ve süre dolmadan yenilenir; çıkış sunucudaki token'ı iptal eder. Uygulama yeniden başlatıldığında yeniden giriş gerekir. API hataları HTTP durumunu ve güvenli hata kodu/mesajını içerir. **Geçmişi bu hesapla eşitle** seçeneği her yeni oturumda kapalı başlar. Mevcut yerel kayıtlar otomatik aktarılmaz.

Eski `/api/users` ve `/api/history` yolları `410` döndürür. Sunum için iki test hesabında geçmiş ve yer imlerinin birbirine görünmediğini, ardından aynı hesabın iki tarayıcıda ortak yer imlerini gördüğünü doğrulayın.

## Neon parola kasası

Parolalar ayrı `/api/v1/vault` uçlarıyla eşitlenir ve oturumdaki `account_id` ile kapsamlandırılır. İlk girişte **Menü → Parolalar** ekranından bu hesaba özel Master Key oluşturun. Ana süreç parolayı AES-256-GCM ile şifreler; backend'e yalnızca etiket, sabit `********` ipucu ve `{ version, salt, iv, authTag, ciphertext }` zarfı gönderilir. `vault_master_keys` yalnızca hesap kimliği, türetilmiş `salt` ve `key_hash` doğrulayıcısını tutar. Ham Master Key ve düz metin parola backend'e veya veritabanına gönderilmez. İki hesap birbirinin kasa anahtarlarını ve kayıtlarını okuyamaz veya silemez.

Kontrol için A hesabında Master Key belirleyip parola kaydedin, çıkış yapıp yeniden giriş yapın ve aynı Master Key ile kaydı açın. Ardından B hesabına geçin: A'nın kaydı görünmemeli. SQL Editor'de `vault_master_keys` için yalnızca doğrulayıcı alanlarının, `vault_entries` için ise ciphertext zarfının bulunduğunu kontrol edin.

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
