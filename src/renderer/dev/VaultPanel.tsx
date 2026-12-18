import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { AccountState, PasswordGenerationOptions, VaultState } from '../../shared/contracts';

interface CloudEntry {
  id: string;
  label: string;
  hint: string;
}

const GENERATED_PASSWORD_LABEL = '__auto-generated-password__';

function isGeneratedPassword(entry: CloudEntry) {
  return entry.label === GENERATED_PASSWORD_LABEL;
}

function CloudVaultPanel({ onAccountPage }: { onAccountPage(): void }) {
  const [account, setAccount] = useState<AccountState>();
  const [ready, setReady] = useState(false);
  const [hasMaster, setHasMaster] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [entries, setEntries] = useState<CloudEntry[]>([]);
  const [masterKey, setMasterKey] = useState('');
  const [label, setLabel] = useState('');
  const [secret, setSecret] = useState('');
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [generationOptions, setGenerationOptions] = useState<PasswordGenerationOptions>({
    length: 16,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
  });
  const [confirmDelete, setConfirmDelete] = useState<string>();
  const generation = useRef(0);
  const autoEntries = entries.filter(isGeneratedPassword);
  const savedEntries = entries.filter(entry => !isGeneratedPassword(entry));
  const selectedGroups = [generationOptions.uppercase, generationOptions.lowercase,
    generationOptions.numbers, generationOptions.symbols].filter(Boolean).length;
  const canGenerate = generationOptions.length >= 8 && generationOptions.length <= 64
    && selectedGroups > 0 && selectedGroups <= generationOptions.length;

  const load = useCallback(async () => {
    const current = ++generation.current;
    setBusy(true);
    setNotice('');
    setAccount(undefined);
    setReady(false);
    setHasMaster(false);
    setMasterKey('');
    setUnlocked(false);
    setEntries([]);
    setRevealed({});
    setConfirmDelete(undefined);
    try {
      const result = await window.browser.getAccount();
      if (!result.ok) throw new Error(result.message);
      if (current !== generation.current) return;
      setAccount(result.data);
      if (result.data.email) {
        const status = await window.vault.status();
        if (current !== generation.current) return;
        setHasMaster(status.hasMaster);
        const state = await window.vault.list();
        if (current !== generation.current) return;
        setEntries(state);
      } else {
        setHasMaster(false);
      }
      if (current === generation.current) setReady(true);
    } catch (error) {
      if (current === generation.current) setNotice(error instanceof Error ? error.message : 'Neon kasası yüklenemedi.');
    } finally {
      if (current === generation.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = window.browser.onAccountChanged(() => { void load(); });
    void load();
    return unsubscribe;
  }, [load]);

  async function setup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      await window.vault.setupMaster(masterKey);
      setHasMaster(true);
      setUnlocked(true);
      setNotice('Hesap için Master Key oluşturuldu.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Master Key oluşturulamadı.');
    } finally {
      setBusy(false);
    }
  }

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      await window.vault.unlock(masterKey);
      setUnlocked(true);
      setNotice('Neon kasası açıldı.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Kasa açılamadı.');
    } finally {
      setBusy(false);
    }
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      const created = await window.vault.add({ label, secret, masterKey });
      setEntries(previous => [created, ...previous]);
      setLabel('');
      setSecret('');
      setNotice('Parola şifrelenerek Neon kasasına eklendi.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Parola eklenemedi.');
    } finally {
      setBusy(false);
    }
  }

  async function generateForSignup() {
    setBusy(true);
    setNotice('');
    try {
      await window.vault.generateAndFill(generationOptions);
      setNotice('Otomatik parola yeni hesap formuna dolduruldu. Kayıt tamamlanınca parolanın kaydedilmesi sorulacak.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Otomatik parola forma doldurulamadı.');
    } finally {
      setBusy(false);
    }
  }

  async function reveal(entry: CloudEntry) {
    if (revealed[entry.id]) {
      setRevealed(previous => {
        const next = { ...previous };
        delete next[entry.id];
        return next;
      });
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const value = await window.vault.reveal({ id: entry.id, masterKey });
      setRevealed(previous => ({ ...previous, [entry.id]: value.secret }));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Parola çözülemedi.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(entry: CloudEntry) {
    setBusy(true);
    setNotice('');
    try {
      await window.vault.delete({ id: entry.id, masterKey });
      setEntries(previous => previous.filter(item => item.id !== entry.id));
      setConfirmDelete(undefined);
      setRevealed(previous => {
        const next = { ...previous };
        delete next[entry.id];
        return next;
      });
      setNotice('Parola Neon kasasından silindi.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Parola silinemedi.');
    } finally {
      setBusy(false);
    }
  }

  return <section aria-label="Neon parola kasası">
    <h3>Neon parola kasası</h3>
    {!ready ? <div>
      <p>{busy ? 'Neon kasası yükleniyor…' : 'Kasa durumu alınamadı.'}</p>
      {!busy && <button type="button" className="tools-action" onClick={() => void load()}>Yeniden dene</button>}
    </div> : !account?.configured ? <p>Hesap eşitleme sunucusu yapılandırılmadı.</p> : !account.email ? <>
      <p>Kişisel, şifreli kasanıza erişmek için hesabınıza giriş yapın.</p>
      <button type="button" className="tools-action" onClick={onAccountPage}>Hesap ve eşitlemeye git</button>
    </> : !hasMaster ? <form className="tools-form" onSubmit={event => void setup(event)}>
      <p>Bu hesapta henüz kasa yok. İlk parola kaydınızdan önce bir Master Key belirleyin.</p>
      <label>Master Key belirle (en az 6 karakter)
        <input type="password" value={masterKey} minLength={6} maxLength={512} required
          onChange={event => setMasterKey(event.target.value)} autoComplete="new-password" />
      </label>
      <button type="submit" disabled={busy}>Kasayı başlat</button>
    </form> : !unlocked ? <form className="tools-form" onSubmit={event => void unlock(event)}>
      <p>{entries.length ? `${entries.length} şifreli kayıt bu hesaba ait.` : 'Bu hesapta kayıtlı parola yok.'}</p>
      <label>Master Key
        <input type="password" value={masterKey} maxLength={512} required
          onChange={event => setMasterKey(event.target.value)} autoComplete="current-password" />
      </label>
      <button type="submit" disabled={busy}>Kasayı aç</button>
    </form> : <>
      <p>Parolalar Neon PostgreSQL'e AES-256-GCM ile şifrelenerek eşitlenir.</p>
      <label>Master Key
        <input type="password" value={masterKey} maxLength={512}
          onChange={event => setMasterKey(event.target.value)} autoComplete="current-password" />
      </label>
      <fieldset className="tools-settings" disabled={busy}>
        <legend>Otomatik şifre ayarları</legend>
        <label>Uzunluk
          <input type="number" min={8} max={64} value={generationOptions.length}
            onChange={event => setGenerationOptions(previous => ({ ...previous, length: Number(event.target.value) }))} />
        </label>
        <label><input type="checkbox" checked={generationOptions.uppercase}
          onChange={event => setGenerationOptions(previous => ({ ...previous, uppercase: event.target.checked }))} /> Büyük harfler</label>
        <label><input type="checkbox" checked={generationOptions.lowercase}
          onChange={event => setGenerationOptions(previous => ({ ...previous, lowercase: event.target.checked }))} /> Küçük harfler</label>
        <label><input type="checkbox" checked={generationOptions.numbers}
          onChange={event => setGenerationOptions(previous => ({ ...previous, numbers: event.target.checked }))} /> Rakamlar</label>
        <label><input type="checkbox" checked={generationOptions.symbols}
          onChange={event => setGenerationOptions(previous => ({ ...previous, symbols: event.target.checked }))} /> Semboller</label>
      </fieldset>
      <button type="button" disabled={busy || !canGenerate} onClick={() => void generateForSignup()}>
        Kayıt için şifre üret ve doldur
      </button>
      <form className="tools-form" onSubmit={event => void add(event)} autoComplete="off">
        <label>Site / Hesap adı
          <input value={label} maxLength={256} required onChange={event => setLabel(event.target.value)} />
        </label>
        <label>Parola
          <input type="password" value={secret} maxLength={9000} required
            onChange={event => setSecret(event.target.value)} autoComplete="new-password" />
        </label>
        <button type="submit" disabled={busy || !masterKey}>Şifrele ve ekle</button>
      </form>
      <section aria-labelledby="auto-passwords-heading">
        <h4 id="auto-passwords-heading">Otomatik Şifreler</h4>
        {autoEntries.length ? <ul className="tools-list" aria-label="Otomatik Şifreler">
          {autoEntries.map(entry => <li key={entry.id}>
            <strong>Otomatik şifre</strong><span>{revealed[entry.id] ?? entry.hint}</span>
            {confirmDelete === entry.id ? <div className="vault-delete-confirm" role="alertdialog" aria-labelledby={`auto-password-delete-${entry.id}`}>
              <p id={`auto-password-delete-${entry.id}`}>Bu otomatik şifre silinsin mi? Bu işlem geri alınamaz.</p>
              <div className="bookmark-actions">
                <button type="button" disabled={busy} onClick={() => setConfirmDelete(undefined)}>İptal</button>
                <button type="button" disabled={busy} onClick={() => void remove(entry)}>Sil</button>
              </div>
            </div> : <div className="bookmark-actions">
              <button type="button" disabled={busy || !masterKey || !!confirmDelete}
                onClick={() => void reveal(entry)}>{revealed[entry.id] ? 'Gizle' : 'Göster'}</button>
              <button type="button" disabled={busy || !masterKey || !!confirmDelete}
                onClick={() => setConfirmDelete(entry.id)}>Sil</button>
            </div>}
          </li>)}
        </ul> : <p>Henüz otomatik şifre yok.</p>}
      </section>
      {savedEntries.length ? <ul className="tools-list">
        {savedEntries.map(entry => <li key={entry.id}>
          <strong>{entry.label}</strong><span>{revealed[entry.id] ?? entry.hint}</span>
          {confirmDelete === entry.id ? <div className="vault-delete-confirm" role="alertdialog" aria-labelledby={`saved-password-delete-${entry.id}`}>
            <p id={`saved-password-delete-${entry.id}`}>Bu parola silinsin mi? Bu işlem geri alınamaz.</p>
            <div className="bookmark-actions">
              <button type="button" disabled={busy} onClick={() => setConfirmDelete(undefined)}>İptal</button>
              <button type="button" disabled={busy} onClick={() => void remove(entry)}>Sil</button>
            </div>
          </div> : <div className="bookmark-actions">
            <button type="button" disabled={busy || !masterKey || !!confirmDelete} onClick={() => void reveal(entry)}>
              {revealed[entry.id] ? 'Gizle' : 'Göster'}
            </button>
            <button type="button" disabled={busy || !masterKey || !!confirmDelete} onClick={() => setConfirmDelete(entry.id)}>Sil</button>
          </div>}
        </li>)}
      </ul> : entries.length === 0 ? <p>Kasada henüz kayıtlı parola yok.</p> : null}
      <button type="button" disabled={busy} onClick={() => { setMasterKey(''); setUnlocked(false); setRevealed({}); }}>
        Kasayı kilitle
      </button>
    </>}
    {notice && <p role="alert">{notice}</p>}
  </section>;
}

export function VaultPanel({ contextEpoch, onAccountPage }: { contextEpoch: string; onAccountPage(): void }) {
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
    <CloudVaultPanel onAccountPage={onAccountPage} />
    <h3>Bu cihazdaki kayıtlı parolalar</h3>
    <p>Otomatik doldurma için bu cihazın şifreli kasasında saklanır.</p>
    {vault && (!vault.available ? <p>Cihazda güvenli depolama kullanılamıyor.</p> : vault.records.length ? <ul className="tools-list">
      {vault.records.map(row => <li key={row.id}>
        <strong>{row.origin}</strong><span>{row.username}</span>
        {confirm === row.id ? <div className="vault-delete-confirm" role="alertdialog" aria-labelledby={`device-password-delete-${row.id}`}>
          <p id={`device-password-delete-${row.id}`}>Bu parolayı silmek istediğinizden emin misiniz? Bu işlem geri alınamaz.</p>
          <div className="bookmark-actions">
            <button type="button" disabled={busy} onClick={() => void act(row.id, true)}>Silmeyi onayla</button>
            <button type="button" disabled={busy} onClick={() => setConfirm(undefined)}>Vazgeç</button>
          </div>
        </div> : <div className="bookmark-actions">
            <button type="button" disabled={busy || !!confirm} aria-label={`Parolayı kopyala: ${row.origin}`} onClick={() => void act(row.id, false)}>Kopyala</button>
            <button type="button" disabled={busy || !!confirm} aria-label={`Parolayı sil: ${row.origin}`} onClick={() => setConfirm(row.id)}>Sil</button>
        </div>}
      </li>)}
    </ul> : <p>Henüz kayıtlı parola yok.</p>)}
    {notice && <p role="status">{notice}</p>}
  </>;
}
