import { useEffect, useState } from 'react';
import type { VaultState } from '../../shared/contracts';

export function VaultPanel({ contextEpoch }: { contextEpoch: string }) {
  const [vault, setVault] = useState<VaultState>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string>();

  useEffect(() => {
    let current = true;
    void window.browser.listVault(contextEpoch).then(result => {
      if (current && result.ok) setVault(result.data);
      else if (current && !result.ok) setNotice(result.message);
    }).catch(() => { if (current) setNotice('Parola kasası açılamadı.'); });
    return () => { current = false; };
  }, [contextEpoch]);

  async function act(id: string, remove: boolean) {
    setBusy(true);
    setNotice('');
    try {
      const result = await (remove ? window.browser.removeVault(contextEpoch, id) : window.browser.copyVault(contextEpoch, id));
      if (result.ok) {
        if (result.data) setVault(result.data);
        setConfirm(undefined);
        setNotice(remove ? 'Parola silindi.' : 'Parola panoya kopyalandı.');
      } else setNotice(result.message);
    } catch { setNotice('Parola işlemi tamamlanamadı.'); }
    finally { setBusy(false); }
  }

  return <>
    <p>Parolalar bu cihazın şifreli kasasında saklanır.</p>
    {vault && (!vault.available ? <p>Cihazda güvenli depolama kullanılamıyor.</p> : vault.records.length ? <ul className="tools-list">
      {vault.records.map(row => <li key={row.id}>
        <strong>{row.origin}</strong><span>{row.username}</span>
        <div className="bookmark-actions">
          {confirm === row.id ? <>
            <button type="button" disabled={busy} onClick={() => void act(row.id, true)}>Silmeyi onayla</button>
            <button type="button" disabled={busy} onClick={() => setConfirm(undefined)}>Vazgeç</button>
          </> : <>
            <button type="button" disabled={busy || !!confirm} aria-label={`Parolayı kopyala: ${row.origin}`} onClick={() => void act(row.id, false)}>Kopyala</button>
            <button type="button" disabled={busy || !!confirm} aria-label={`Parolayı sil: ${row.origin}`} onClick={() => setConfirm(row.id)}>Sil</button>
          </>}
        </div>
      </li>)}
    </ul> : <p>Henüz kayıtlı parola yok.</p>)}
    {notice && <p role="status">{notice}</p>}
  </>;
}
