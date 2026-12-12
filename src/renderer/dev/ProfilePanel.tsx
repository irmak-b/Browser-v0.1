import { useEffect, useState } from 'react';
import { CHARACTER_TYPES, type CharacterType, type PersonaPreference } from '../../shared/character';
import type { AccountState } from '../../shared/contracts';
import { THEMES } from '../theme/themes';

interface Summary {
  account: AccountState;
  persona: PersonaPreference | null;
  bookmarks: number | null;
  visits: number | null;
}

// PersonaPreference'ın gerçek alan adına göre düzelt (shared/character.ts)
function characterOf(preference: PersonaPreference | null): CharacterType | null {
  const value = (preference as { persona?: unknown } | null)?.persona;
  return CHARACTER_TYPES.includes(value as CharacterType) ? (value as CharacterType) : null;
}

export function ProfilePanel({ contextEpoch, openAccount }: { contextEpoch: string; openAccount(): void }) {
  const [summary, setSummary] = useState<Summary>();
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const account = await window.browser.getAccount();
        if (!account.ok) { if (mounted) setNotice(account.message); return; }
        const persona = await window.browser.getPersona();
        const [bookmarks, visits] = account.data.email
          ? await Promise.all([window.browser.listBookmarks(contextEpoch), window.browser.listAccountHistory()])
          : [null, null];
        if (!mounted) return;
        setSummary({
          account: account.data,
          persona: persona.ok ? persona.data : null,
          bookmarks: bookmarks?.ok ? bookmarks.data.length : null,
          visits: visits?.ok ? visits.data.length : null,
        });
      } catch { if (mounted) setNotice('Profil bilgisi alınamadı.'); }
    })();
    return () => { mounted = false; };
  }, [contextEpoch]);

  if (!summary) return <p role="status">{notice || 'Yükleniyor…'}</p>;
  const { account } = summary;
  const character = characterOf(summary.persona);

  return <section aria-label="Profil">
    <h3>Profil</h3>
    <dl>
      <dt>Hesap</dt><dd>{account.email ?? 'Giriş yapılmadı'}</dd>
      <dt>Karakter</dt><dd>{character ? THEMES[character].label : 'Henüz seçilmedi'}</dd>
      <dt>Yer imleri</dt><dd>{summary.bookmarks ?? '—'}</dd>
      <dt>Hesap geçmişi</dt><dd>{summary.visits === null ? '—' : `${summary.visits} kayıt (en fazla 100 gösterilir)`}</dd>
      <dt>Geçmiş eşitleme</dt><dd>{account.history ? 'Açık' : 'Kapalı'}</dd>
    </dl>
    {!account.email && <button type="button" onClick={openAccount}>Giriş yap</button>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}