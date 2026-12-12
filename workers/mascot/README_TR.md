# Maskot asistanı

Masaüstünde yeni sekmedeki maskota tıklayınca ona bağlı bir sohbet kutusu açılır. Yeni sekmede maskotu sürükleyebilir, yanındaki çarpıyla gizleyebilir ve tarayıcı menüsünden geri getirebilirsiniz. Açık web sayfalarında menü sohbet kutusunu sayfanın üzerinde açar. Gönderilen mesaj hemen sohbete eklenir. İlk yanıt gelene kadar “Düşünüyor…” görünür. Electron ana süreci son sohbet mesajlarını ve kaydedilmiş persona tercihini Cloudflare Worker'ın `/v1/chat` yoluna HTTPS ile gönderir. Security doğrulama adımlarına, Developer uygulama ayrıntılarına, Yaratıcı benzetme ve farklı fikirlere ağırlık verir. Sohbet kutusu kapanıp yeniden açıldığında mesajlar ve kaynaklar görünür. **Sohbeti sıfırla** bekleyen yanıtı iptal eder ve bellekteki sohbeti temizler. Tarayıcı kapandığında oturum sona erer.

Worker eşleşen katalog belgelerinin özetlerini modele verir. Güncel ve araştırma gerektiren bilgi sorularında Exa'nın `web_search_exa` aracı otomatik çalışır. Masaüstü güncel ve açık arama isteklerinde bu aracı doğrudan kullanır, diğer bilgi sorgularını Worker arayabilir. Gemma 4 bulunan kaynakların alıntılarını kullanarak yanıt verir. Bağlantılar yeni sekmede açılır. Arama aracı son sorudan alınan sorguyu alır. Güncel sorularda Türkiye saatiyle tarih eklenir. [Exa MCP](https://exa.ai/docs/get-started/exa-mcp)

Varsayılan yapılandırmada Exa'nın anahtarsız, limitli araması denenir. Ekip kendi Exa anahtarını kullanacaksa Worker'a `MASCOT_EXA_API_KEY` sırrı olarak ekleyebilir. Arama sonuç vermezse zamandan bağımsız bilgi sorularına Wikipedia kullanılabilir. Güncel soruda güvenilir sonuç yoksa maskot bunu kısa şekilde belirtir. Başarılı model çağrıları model ve Worker sürelerini milisaniye cinsinden döndürür. Akışta süreler son mesajda, tek parça yanıtta `Server-Timing` başlığındadır. [Exa arama erişimi](https://exa.ai/docs/get-started/exa-mcp#authentication)

Yeni bir kaynak eklemek için belgeyi doğrulayıp başlığını ve HTTPS adresini `src/shared/mascot-sources.ts` içine girin. `workers/mascot/prompt.ts` içindeki konu eşlemesine aynı kimliği ve yanıt için gerekli kısa bilgileri ekleyin.

Varsayılan model desteklenen Gemma 4 26B sürümüdür. Dağıtım, yetkisiz isteğin reddedilmesi ve Windows EXE'sinden gerçek bir Türkçe yanıt 9 Aralık 2026'da doğrulandı. [Model belgesi](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/)

## Girişsiz masaüstü erişimi

V1.0.27.0 ve sonrasında kurulum gerekmez. Wizuard ana süreci Worker'a doğrudan bağlanır. Hesap oturumu, çerez ve erişim anahtarı göndermez. Render ve Neon hesap ve eşitleme işlemleri için kullanılır. Eski sürümlerdeki /chat yolu kendi anahtar denetimini korur.

Worker bakımında bu klasördeki wrangler.toml ile dağıtım yapın. AI ve iki istek sınırı bağını koruyun. Girişsiz uç nokta herkese açıktır. Web sayfalarından gelen Origin başlıklı istekler reddedilir. İstemci başlığı kimlik doğrulaması sağlamaz. IP başına dakikada yaklaşık 8 istek, iki yolun toplamında Cloudflare konumu başına dakikada yaklaşık 10 istek kabul edilir. Aynı ağdaki kişiler IP sınırını paylaşabilir. Bu sınırlar günlük kotayı garanti etmez. [Cloudflare istek sınırlaması](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)

Windows paketinde canlı testi çalıştırmak için PowerShell'de WIZUARD_LIVE_MASCOT ortam değişkenini 1 olarak ayarlayıp npm run test:packaged -- windows.spec.ts komutunu çalıştırın. Test tek bir örnek soru gönderir.
