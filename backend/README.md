# Hesap ve eşitleme servisi

Servis PostgreSQL üzerinde hesap, oturum, geçmiş ve kişisel yer imi kayıtlarını yönetir. İstemci, `/api/v1` isteklerini kendi oturumuyla yapar. Hesap kimliği sunucuda oturumdan belirlenir.

1. Node.js 24 ile repo kökünde `npm ci --prefix backend` çalıştırın.
2. Neon test veritabanında [`schema.sql`](schema.sql) dosyasını uygulayın. Dosya `browser_sync` şemasını oluşturur ve mevcut tabloları değiştirmez. Çalışan servis rolüne bu şemanın tablolarında gereken okuma ve yazma yetkilerini verin.
3. Servisin çalışma ortamına `DATABASE_URL` verin ve `node backend/index.js` ile başlatın. Varsayılan port `3000`, isteğe bağlı ayarı `PORT` değişkenidir. Sunucuyu HTTPS üzerinden erişilebilir kılın. Yeni hesap açma varsayılan olarak kapalıdır. Kontrollü testte `BROWSER_CORE_ALLOW_SIGNUP=1` ile açılabilir.
4. Masaüstü istemcisinin ortamında `BROWSER_CORE_SYNC_URL` değerini sunucunun HTTPS kök adresine ayarlayın. Uygulamayı yeniden başlatıp menüden **Hesap ve eşitleme**yi açın. Neon bağlantı bilgileri backend ortamında kalır.

Hesap parolaları scrypt ile özetlenir. Oturumlar 24 saat geçerlidir, tarayıcının ana sürecinde bellekte tutulur ve çıkışta iptal edilir. **Geçmişi bu hesapla eşitle** seçeneği her yeni oturumda kapalı başlar. Mevcut yerel kayıtlar ve site parolaları otomatik olarak aktarılmaz.

Eski `/api/users` ve `/api/history` yolları `410` döndürür. Sunum için iki test hesabında geçmiş ve yer imlerinin birbirine görünmediğini, ardından aynı hesabın iki tarayıcıda ortak yer imlerini gördüğünü doğrulayın.
