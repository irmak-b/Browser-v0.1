import { useEffect, useState, type FormEvent } from 'react';
import { addDatabaseRecord, fetchDatabaseRecords, type DatabaseRecord } from './database-service';

interface VaultEntryItem {
  id: string;
  label: string;
  hint: string;
}

export function DemoPassword() {
  const [hasMaster, setHasMaster] = useState(false);
  const [masterInput, setMasterInput] = useState('');
  const [entries, setEntries] = useState<VaultEntryItem[]>([]);
  const [revealedMap, setRevealedMap] = useState<Record<string, string>>({});
  const [labelInput, setLabelInput] = useState('');
  const [secretInput, setSecretInput] = useState('');
  const [statusText, setStatusText] = useState('');
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const status = await window.vault.status();
      setHasMaster(status.hasMaster);
      setEntries(await window.vault.list());
    })();
  }, []);

  async function handleSetupMaster(event: FormEvent) {
    event.preventDefault();
    try {
      await window.vault.setupMaster(masterInput);
      setHasMaster(true);
      setStatusText('Master Key oluşturuldu.');
    } catch {
      setStatusText('Master Key en az 6 karakter olmalı.');
    }
  }

  async function handleAddEntry(event: FormEvent) {
    event.preventDefault();
    try {
      const created = await window.vault.add({
        label: labelInput,
        secret: secretInput,
        masterKey: masterInput,
      });
      setEntries((prev) => [created, ...prev]);
      setLabelInput('');
      setSecretInput('');
      setStatusText('Parola AES-256 ile şifrelenip kasaya eklendi.');
    } catch {
      setStatusText('Kayıt eklenemedi. Master Key doğrulamasını kontrol edin.');
    }
  }
  async function handleGenerateAndSave() {
    try {
      const created = await window.vault.generateAndSave(masterInput);
      setEntries((prev) => [created, ...prev]);
      setStatusText(`Güçlü şifre üretildi, forma dolduruldu ve kaydedildi (${created.label}).`);
    } catch {
      setStatusText('Şifre üretilemedi/kaydedilemedi. Master Key ve aktif sekmeyi kontrol edin.');
    }
  }

  async function handleToggleReveal(id: string) {
    if (revealedMap[id]) {
      setRevealedMap((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      return;
    }

    try {
      const result = await window.vault.reveal({ id, masterKey: masterInput });
      setRevealedMap((prev) => ({ ...prev, [id]: result.secret }));
      setStatusText('');
    } catch {
      setStatusText('Master Key yanlış, şifre çözülemedi.');
    }
  }

  async function handleConfirmDelete(id: string) {
    if (!masterInput) {
      setStatusText('Parola silmek için önce Master Key girin.');
      return;
    }

    try {
      await window.vault.delete({ id, masterKey: masterInput });
      setEntries((prev) => prev.filter((item) => item.id !== id));
      setRevealedMap((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setConfirmingDeleteId(null);
      setStatusText('Parola kasadan silindi.');
    } catch {
      setStatusText('Master Key yanlış veya parola silinemedi.');
    }
  }

  if (!hasMaster) {
    return (
      <form className="database-form" onSubmit={(event) => void handleSetupMaster(event)}>
        <label>
          Master Key Belirle (min 6 karakter)
          <input
            type="password"
            value={masterInput}
            onChange={(event) => setMasterInput(event.target.value)}
            required
          />
        </label>
        <button type="submit">Kasayı Başlat</button>
        {statusText && <p role="status">{statusText}</p>}
      </form>
    );
  }

  return (
    <div>
      <label>
        Master Key (Kilit Açma Anahtarı)
        <input
          type="password"
          value={masterInput}
          onChange={(event) => setMasterInput(event.target.value)}
          placeholder="Master Key girin"
        />
      </label>

      <form className="database-form" onSubmit={(event) => void handleAddEntry(event)}>
        <label>
          Site / Hesap Adı
          <input
            value={labelInput}
            onChange={(event) => setLabelInput(event.target.value)}
            placeholder="Örn: Netflix"
            required
          />
        </label>
        <label>
          Parola
          <input
            type="password"
            value={secretInput}
            onChange={(event) => setSecretInput(event.target.value)}
            placeholder="Şifrelenecek parola"
            required
          />
        </label>
        <button type="submit">Şifrele ve Ekle</button>
        <button type="button" onClick={() => void handleGenerateAndSave()}>
    Şifre Üret ve Kaydet
  </button>
      </form>

      {entries.length === 0 ? (
        <p>Kasada henüz kayıtlı parola yok.</p>
      ) : (
        entries.map((entry) => {
          const revealed = revealedMap[entry.id];
          return (
            <div key={entry.id} className="tools-password">
              <div>
                <span>{entry.label}</span>
                <code>{revealed ?? entry.hint}</code>
              </div>
              <button
                type="button"
                className="tools-icon"
                aria-label={revealed ? 'Parolayı gizle' : 'Parolayı çöz'}
                onClick={() => void handleToggleReveal(entry.id)}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  aria-hidden="true"
                >
                  <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" />
                  <circle cx="12" cy="12" r="2.5" />
                  {revealed && <path d="m3 3 18 18" />}
                </svg>
              </button>

              <button
                type="button"
                aria-label="Parolayı sil"
                onClick={() => {
                  if (!masterInput) {
                    setStatusText('Parola silmek için önce Master Key girin.');
                    return;
                  }
                  setStatusText('');
                  setConfirmingDeleteId(entry.id);
                }}
              >
                Sil
              </button>
            </div>
          );
        })
      )}

      {confirmingDeleteId && (
        <div role="dialog" aria-label="Silme onayı">
          <p>Emin misiniz?</p>
          <p>
            <strong>
              {entries.find((item) => item.id === confirmingDeleteId)?.label ?? ''}
            </strong>{' '}
            kaydı kasadan kalıcı olarak silinecek.
          </p>
          <div>
            <button
              type="button"
              onClick={() => void handleConfirmDelete(confirmingDeleteId)}
            >
              Sil
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDeleteId(null)}
            >
              Vazgeç
            </button>
          </div>
        </div>
      )}

      {statusText && <p role="status">{statusText}</p>}
    </div>
  );
}
export function DatabasePanel() {
  const [records, setRecords] = useState<DatabaseRecord[] | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('Veri servisi henüz bağlanmadı.');

  async function readRecords() {
    setPending(true);
    setMessage('');
    try {
      const result = await fetchDatabaseRecords();
      setRecords(result);
      if (!result) setMessage('Veritabanı bağlı değil. Veri alınamadı.');
    } catch {
      setMessage('Kayıtlar alınamadı. Yeniden deneyin.');
    } finally {
      setPending(false);
    }
  }

  async function addRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const label = String(fields.get('label') ?? '').trim();
    const value = String(fields.get('value') ?? '').trim();
    if (!label || !value) {
      setMessage('Başlık ve değer girin.');
      return;
    }

    setPending(true);
    setMessage('');
    try {
      const result = await addDatabaseRecord({ label, value });
      if (!result) {
        setMessage('Veritabanı bağlı değil. Kayıt eklenmedi.');
        return;
      }
      setRecords((previous) => [result, ...(previous ?? []).filter((record) => record.id !== result.id)]);
      form.reset();
      setMessage('Kayıt eklendi.');
    } catch {
      setMessage('Kayıt eklenemedi. Yeniden deneyin.');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <p>Formu örnek verilerle deneyebilirsiniz.</p>
      <button type="button" className="tools-action" disabled={pending} onClick={() => void readRecords()}>
        Verileri getir
      </button>
      {records && (records.length ? (
        <ul className="tools-list">
          {records.map((record) => (
            <li key={record.id}>
              <strong>{record.label}</strong>
              <span>{record.value}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p>Kayıt bulunamadı.</p>
      ))}
      <form className="database-form" onSubmit={(event) => void addRecord(event)} autoComplete="off">
        <label>
          Başlık
          <input name="label" maxLength={80} required />
        </label>
        <label>
          Değer
          <input name="value" maxLength={300} required />
        </label>
        <button type="submit" disabled={pending}>
          Veri ekle
        </button>
      </form>
      {message && <p role="status">{message}</p>}
      <DemoPassword />
    </>
  );
}