# Maskot asistanı

Masaüstünde yeni sekmedeki maskota tıklayınca ona bağlı bir sohbet kutusu açılır. Yeni sekmede maskotu sürükleyebilir, yanındaki çarpıyla gizleyebilir ve tarayıcı menüsünden geri getirebilirsiniz. Açık web sayfalarında menü sohbet kutusunu sayfanın üzerinde açar. Gönderilen mesaj hemen sohbete eklenir. İlk yanıt gelene kadar “Düşünüyor…” görünür. Electron ana süreci son sohbet mesajlarını ve kaydedilmiş persona tercihini Cloudflare Worker'ın `/chat` yoluna HTTPS ile gönderir. Security doğrulama adımlarına, Developer uygulama ayrıntılarına, Yaratıcı benzetme ve farklı fikirlere ağırlık verir. Sohbet kutusu kapanıp yeniden açıldığında mesajlar ve kaynaklar görünür. **Sohbeti sıfırla** bekleyen yanıtı iptal eder ve bellekteki sohbeti temizler. Tarayıcı kapandığında oturum sona erer.

Worker eşleşen katalog belgelerinin özetlerini modele verir. Güncel ve araştırma gerektiren bilgi sorularında Exa'nın `web_search_exa` aracı otomatik çalışır. Masaüstü güncel ve açık arama isteklerinde bu aracı doğrudan kullanır, diğer bilgi sorgularını Worker arayabilir. Gemma 4 bulunan kaynakların alıntılarını kullanarak yanıt verir. Bağlantılar yeni sekmede açılır. Arama aracı son sorudan alınan sorguyu alır. Güncel sorularda Türkiye saatiyle tarih eklenir. [Exa MCP](https://exa.ai/docs/get-started/exa-mcp)

Özel demoda Exa'nın anahtarsız, limitli araması denenir. Ekip kendi Exa anahtarını kullanacaksa Worker'a `MASCOT_EXA_API_KEY` sırrı olarak ekleyebilir. Arama sonuç vermezse zamandan bağımsız bilgi sorularına Wikipedia kullanılabilir. Güncel soruda güvenilir sonuç yoksa maskot bunu kısa şekilde belirtir. Yetkili başarılı model çağrıları model ve Worker sürelerini milisaniye cinsinden döndürür. Akışta süreler son mesajda, tek parça yanıtta `Server-Timing` başlığındadır. [Exa arama erişimi](https://exa.ai/docs/get-started/exa-mcp#authentication)

Yeni bir kaynak eklemek için belgeyi doğrulayıp başlığını ve HTTPS adresini `src/shared/mascot-sources.ts` içine girin. `workers/mascot/prompt.ts` içindeki konu eşlemesine aynı kimliği ve yanıt için gerekli kısa bilgileri ekleyin.

Varsayılan model desteklenen Gemma 4 26B sürümüdür. Dağıtım, yetkisiz isteğin reddedilmesi ve Windows EXE'sinden gerçek bir Türkçe yanıt 9 Aralık 2026'da doğrulandı. [Model belgesi](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/)

## Özel demo bağlantısı

1. Demo için bir Cloudflare Workers hesabı kullanın. Worker yapılandırmasını bu klasördeki `wrangler.toml` ile dağıtın. Workers AI ve istek sınırlama bağları bu dosyadadır. Wrangler 4.36.0 veya üzeri gerekir. [Wrangler dağıtımı](https://developers.cloudflare.com/workers/wrangler/commands/workers/#deploy) · [Workers AI ücretleri ve ücretsiz kota](https://developers.cloudflare.com/workers-ai/platform/pricing/)
2. 32 rastgele baytı 64 karakterlik onaltılık metne çevirerek bir demo anahtarı oluşturun. Worker ayarlarında bunu **Secret** türünde `MASCOT_ACCESS_TOKEN` olarak ekleyin. [Worker sırları](https://developers.cloudflare.com/workers/configuration/secrets/)
3. Demo bilgisayarındaki Electron ana sürecine Worker'ın HTTPS kök adresini `BROWSER_CORE_MASCOT_URL`, demo anahtarını `BROWSER_CORE_MASCOT_TOKEN` ortam değişkeni olarak verin. Windows'ta kullanıcı ortam değişkenlerini bir kez tanımlayıp Wizuard'ı yeniden başlatabilirsiniz. Anahtarı Git'e veya dağıtılan pakete eklemeyin.

Ekip paketinde Worker'a hesap sunucusu bağlanır. Wizuard oturumu ve erişim listesi sunucuda doğrulanır. [Ekip için hesap sunucusu ayarları](../../backend/README.md#ekip-için-maskot-erişimi)

Mevcut demo sınırı Cloudflare konumu başına yaklaşık 10 istek/dakikadır. Bir faturalama tavanı olarak kullanılamaz. [Cloudflare istek sınırlaması](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
