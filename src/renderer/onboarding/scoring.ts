import { CHARACTER_TYPES, type CharacterType } from '../../shared/character';

interface Question {
  prompt: string;
  options: ReadonlyArray<{ character: CharacterType; label: string }>;
}

export const PERSONA_QUESTIONS = [
  {
    prompt: 'Tarayıcıyı en çok hangi iş için açarsın?',
    options: [
      { character: 'developer', label: 'Teknik doküman okumak ve bir şey geliştirmek.' },
      { character: 'creational', label: 'İlham toplamak, araştırmak veya içerik üretmek.' },
      { character: 'cyber', label: 'Bilgileri doğrulamak ve çevrimiçi hesaplarımı yönetmek.' },
    ],
  },
  {
    prompt: 'Kalabalık bir sekme oturumunda seni en çok ne rahatlatır?',
    options: [
      { character: 'cyber', label: 'Hangi siteleri açtığımı ve hangilerine izin verdiğimi görebilmek.' },
      { character: 'developer', label: 'İşime yarayan sayfalara hızlıca dönüp kaldığım yerden devam edebilmek.' },
      { character: 'creational', label: 'Farklı fikirleri yan yana açık tutup aralarında gezebilmek.' },
    ],
  },
  {
    prompt: 'Yeni bir konu araştırırken ilk hangisini yaparsın?',
    options: [
      { character: 'creational', label: 'Örnekleri, görselleri ve farklı bakış açılarını toplarım.' },
      { character: 'cyber', label: 'Kaynağın güvenilirliğini ve bilgiyi kimin yayımladığını kontrol ederim.' },
      { character: 'developer', label: 'Belgeleri, adım adım anlatımları veya uygulanabilir örnekleri ararım.' },
    ],
  },
  {
    prompt: 'Bir web sayfası beklediğin gibi çalışmadığında ilk merakın ne olur?',
    options: [
      { character: 'developer', label: 'Takıldığı adımı bulup ne olduğunu anlamak.' },
      { character: 'cyber', label: 'Sitenin adresini, izinlerini ve beklenmedik istekleri kontrol etmek.' },
      { character: 'creational', label: 'Aynı içeriği daha rahat kullanabileceğim bir kaynak bulmak.' },
    ],
  },
  {
    prompt: 'Yeni sekmede hangi görünüm sana daha yakın?',
    options: [
      { character: 'creational', label: 'Sıcak renkler, görsel bir arka plan ve karakterli detaylar.' },
      { character: 'developer', label: 'Sade, mavi tonlu ve odaklanması kolay bir çalışma alanı.' },
      { character: 'cyber', label: 'Belirgin kontrast, yeşil vurgular ve net durum işaretleri.' },
    ],
  },
  {
    prompt: 'Tanımadığın bir siteyi ilk kez açtığında önce neye bakarsın?',
    options: [
      { character: 'cyber', label: 'Alan adına ve benden istediği bilgilere.' },
      { character: 'creational', label: 'Nasıl göründüğüne ve içeriğin nasıl sunulduğuna.' },
      { character: 'developer', label: 'Aradığım işlevi yapıp yapmadığına ve ne kadar hızlı açıldığına.' },
    ],
  },
  {
    prompt: 'Yer imlerine en sık neyi eklersin?',
    options: [
      { character: 'developer', label: 'Teknik kılavuzları, referansları ve sık kullandığım araçları.' },
      { character: 'creational', label: 'İlham veren sayfaları, görsel arşivleri ve konu fikirlerini.' },
      { character: 'cyber', label: 'Resmî giriş sayfalarını ve doğrulanmış kaynakları.' },
    ],
  },
  {
    prompt: 'Tarayıcıdaki bir ayar sana hangi konuda en çok yardımcı olmalı?',
    options: [
      { character: 'cyber', label: 'Site izinleri ve gizlilik tercihlerimi yönetmekte.' },
      { character: 'developer', label: 'Sık yaptığım işlemlere daha kısa yoldan ulaşmakta.' },
      { character: 'creational', label: 'Çalışma alanının görünümünü kişiselleştirmekte.' },
    ],
  },
  {
    prompt: 'Bir saat boyunca tarayıcıda hangisini yapmayı seçerdin?',
    options: [
      { character: 'creational', label: 'Yeni bir fikir için örnekler toplayıp bir taslak çıkarmayı.' },
      { character: 'cyber', label: 'Hesaplarımın güvenlik ayarlarını ve paylaştığım izinleri gözden geçirmeyi.' },
      { character: 'developer', label: 'Yeni bir araç öğrenip küçük bir deneme yapmayı.' },
    ],
  },
  {
    prompt: 'Sana göre iyi bir tarayıcı deneyimi önce ne hissettirmeli?',
    options: [
      { character: 'developer', label: 'Araçlar elimin altında, işimi hızlıca sürdürebiliyorum.' },
      { character: 'cyber', label: 'Neye izin verdiğimi biliyorum ve karar verebiliyorum.' },
      { character: 'creational', label: 'Burası bana ait bir çalışma alanı gibi hissettiriyor.' },
    ],
  },
] as const satisfies readonly Question[];

export function recommendPersonas(answers: readonly CharacterType[]): CharacterType[] {
  const scores: Record<CharacterType, number> = { creational: 0, cyber: 0, developer: 0 };
  for (const answer of answers) scores[answer] += 1;
  const highest = Math.max(...Object.values(scores));
  return CHARACTER_TYPES.filter(character => scores[character] === highest);
}
