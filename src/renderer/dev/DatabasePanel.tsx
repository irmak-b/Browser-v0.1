import { useState, type FormEvent } from 'react';
import { addDatabaseRecord, fetchDatabaseRecords, type DatabaseRecord } from './database-service';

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
      setRecords(previous => [result, ...(previous ?? []).filter(record => record.id !== result.id)]);
      form.reset();
      setMessage('Kayıt eklendi.');
    } catch {
      setMessage('Kayıt eklenemedi. Yeniden deneyin.');
    } finally {
      setPending(false);
    }
  }

  return <>
    <p>Formu örnek verilerle deneyebilirsiniz.</p>
    <button type="button" className="tools-action" disabled={pending} onClick={() => void readRecords()}>Verileri getir</button>
    {records && (records.length ? <ul className="tools-list">
      {records.map(record => <li key={record.id}><strong>{record.label}</strong><span>{record.value}</span></li>)}
    </ul> : <p>Kayıt bulunamadı.</p>)}
    <form className="tools-form" onSubmit={event => void addRecord(event)} autoComplete="off">
      <label>Başlık <input name="label" maxLength={80} required /></label>
      <label>Değer <input name="value" maxLength={300} required /></label>
      <button type="submit" disabled={pending}>Veri ekle</button>
    </form>
    {message && <p role="status">{message}</p>}
  </>;
}
