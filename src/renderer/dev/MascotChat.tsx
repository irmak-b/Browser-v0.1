import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MASCOT_QUESTION_LIMIT, type MascotConversation, type MascotPopupApi } from '../../shared/mascot';
import { MASCOT_SOURCES } from '../../shared/mascot-sources';
import './mascot-chat.css';

const GREETING = 'Merhaba! Ben Browser Core maskotu. Bana bir soru sorabilirsin.';

export function MascotChat({ mascot, api }: { mascot: string; api: MascotPopupApi }) {
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const [conversation, setConversation] = useState<MascotConversation>();
  const [draft, setDraft] = useState('');
  const [progress, setProgress] = useState<{ id: string; text: string }>();
  const [commandPending, setCommandPending] = useState(false);
  const [error, setError] = useState('');
  const latest = conversation?.turns.at(-1);
  const pending = !!latest && !latest.reply && !latest.error;
  const preview = progress && progress.id === latest?.id ? progress.text : conversation?.preview;

  useLayoutEffect(() => { input.current?.focus({ preventScroll: true }); }, []);

  useEffect(() => {
    let active = true;
    const unsubscribeConversation = api.onConversation(setConversation);
    const unsubscribeProgress = api.onMascotProgress((id, text) => setProgress({ id, text }));
    void api.conversation().then(result => {
      if (!active) return;
      if (result.ok) setConversation(current => current ?? result.data);
      else setError(result.message);
    }).catch(() => { if (active) setError('Sohbet yüklenemedi.'); });
    return () => {
      active = false;
      unsubscribeConversation();
      unsubscribeProgress();
    };
  }, [api]);

  useEffect(() => { log.current?.scrollTo(0, log.current.scrollHeight); }, [conversation, preview]);

  async function submit() {
    const question = draft.trim();
    if (!question || !conversation || pending || commandPending) return;
    setCommandPending(true);
    setError('');
    try {
      const result = await api.askMascot(question);
      if (result.ok) setDraft(current => current === draft ? '' : current);
      else setError(result.message);
    } catch {
      setError('Asistan bağlantısı kurulamadı.');
    } finally {
      setCommandPending(false);
      input.current?.focus();
    }
  }

  async function reset() {
    setCommandPending(true);
    setError('');
    try {
      const result = await api.resetConversation();
      if (result.ok) {
        setDraft('');
        setProgress(undefined);
      } else setError(result.message);
    } catch {
      setError('Sohbet sıfırlanamadı.');
    } finally {
      setCommandPending(false);
      input.current?.focus();
    }
  }

  async function openSource(id: string) {
    try {
      const result = await api.openSource(id);
      if (!result.ok) setError(result.message);
    } catch {
      setError('Kaynak açılamadı.');
    }
  }

  return <section id="mascot-chat" className="mascot-chat" role="complementary" aria-labelledby="mascot-chat-title" onKeyDown={event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    api.close();
  }}>
    <header className="mascot-chat-header">
      <img src={mascot} alt="" />
      <h2 id="mascot-chat-title">Maskot asistanı</h2>
      <div className="mascot-chat-actions">
        <button type="button" disabled={commandPending || !conversation || (!conversation.turns.length && !draft)}
          onClick={() => void reset()}>Sohbeti sıfırla</button>
        <button type="button" aria-label="Asistanı kapat" onClick={() => api.close()}>×</button>
      </div>
    </header>
    <div ref={log} className="mascot-chat-log" role="log" aria-label="Sohbet">
      <p>{GREETING}</p>
      {conversation?.turns.map(({ id, question, reply, error: turnError }) => <div key={id} className="mascot-chat-turn">
        <div className="mascot-chat-message mascot-chat-user"><strong>Sen</strong><span>{question}</span></div>
        {reply ? <div className="mascot-chat-message">
          <strong>Maskot</strong><span>{reply.text}</span>
          {!!reply.sourceIds.length && <ul className="mascot-chat-sources" aria-label="Doğrulanmış kaynaklar">
          {reply.sourceIds.map(id => <li key={id}>
            <a href={MASCOT_SOURCES[id].url} onClick={event => {
              event.preventDefault();
              void openSource(id);
            }} onAuxClick={event => {
              if (event.button !== 1) return;
              event.preventDefault();
              void openSource(id);
            }}>{MASCOT_SOURCES[id].title}</a>
          </li>)}
          </ul>}
          {!!reply.webSources?.length && <ul className="mascot-chat-sources" aria-label="Çevrimiçi kaynaklar">
            {reply.webSources.map(source => <li key={source.url}><a href={source.url} onClick={event => {
              event.preventDefault();
              void openSource(source.url);
            }} onAuxClick={event => {
              if (event.button !== 1) return;
              event.preventDefault();
              void openSource(source.url);
            }}>{source.title}</a></li>)}
          </ul>}
        </div> : turnError
          ? <div className="mascot-chat-message mascot-chat-error" role="alert">{turnError}</div>
          : preview
            ? <div className="mascot-chat-message mascot-chat-preview" aria-hidden="true"><strong>Maskot</strong>{preview}</div>
            : <div className="mascot-chat-message mascot-chat-thinking" role="status">
              <span>Düşünüyor…</span>
              <div className="mascot-chat-skeleton" aria-hidden="true"><i /><i /><i /></div>
            </div>}
      </div>)}
    </div>
    <form onSubmit={event => { event.preventDefault(); void submit(); }}>
      {error && <p className="mascot-chat-error" role="alert">{error}</p>}
      <label htmlFor="mascot-question">Mesajın</label>
      <div className="mascot-chat-compose">
        <input id="mascot-question" ref={input} value={draft}
          maxLength={MASCOT_QUESTION_LIMIT} onChange={event => setDraft(event.target.value)} autoComplete="off" />
        <button className="primary" type="submit" disabled={!conversation || commandPending || pending || !draft.trim()}>Gönder</button>
      </div>
    </form>
  </section>;
}
