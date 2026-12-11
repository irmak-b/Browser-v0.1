import { useLayoutEffect, useRef, useState } from 'react';
import { CHARACTER_TYPES, type CharacterType } from '../../shared/character';
import { STARTER_BOOKMARKS } from '../../shared/starter-bookmarks';
import { useCharacter } from '../theme/ThemeProvider';
import { THEMES } from '../theme/themes';
import { PERSONA_QUESTIONS, recommendPersonas } from './scoring';

export function CharacterForm({ firstRun, contextEpoch, onClose }: { firstRun: boolean; contextEpoch?: string; onClose(): void }) {
  const { choose, saving, saveError, useDefaultForSession } = useCharacter();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<CharacterType[]>([]);
  const [chosen, setChosen] = useState<CharacterType>();
  const [addSuggestions, setAddSuggestions] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const question = PERSONA_QUESTIONS[step];
  const recommendation = question ? [] : recommendPersonas(answers);

  useLayoutEffect(() => { heading.current?.focus(); }, [step]);

  return <form onSubmit={event => {
    event.preventDefault();
    if (!question) {
      if (chosen && !saving && (!addSuggestions || contextEpoch)) {
        void choose(chosen, addSuggestions ? contextEpoch : undefined).then(saved => { if (saved) onClose(); });
      }
      return;
    }
    if (!answers[step]) return;
    if (step === PERSONA_QUESTIONS.length - 1) {
      const best = recommendPersonas(answers);
      setChosen(best.length === 1 ? best[0] : undefined);
    }
    setStep(step + 1);
  }}>
    <div className="persona-intro">
      <h2 id="persona-title">Tarayıcı görünümünü seç</h2>
      <p>Yanıtlarına göre bir tema ve maskot öneriyoruz. Tercihini Ayarlar’dan her zaman değiştirebilirsin.</p>
    </div>
    {question ? <>
      <div className="persona-progress">
        <span>Soru {step + 1} / {PERSONA_QUESTIONS.length}</span>
        <progress aria-label="Anket ilerlemesi" value={step + 1} max={PERSONA_QUESTIONS.length} />
      </div>
      <h3 id="persona-question" ref={heading} tabIndex={-1}>{question.prompt}</h3>
      <div className="persona-options" role="radiogroup" aria-labelledby="persona-question">
        {question.options.map(option => <label className="persona-option" key={option.character}>
          <input type="radio" name="persona-answer" value={option.character}
            checked={answers[step] === option.character}
            onChange={() => setAnswers(previous => {
              const next = [...previous];
              next[step] = option.character;
              return next;
            })} />
          <span>{option.label}</span>
        </label>)}
      </div>
    </> : <>
      <h3 id="persona-question" ref={heading} tabIndex={-1}>{recommendation.length > 1
        ? 'Birden fazla tema sana uyuyor' : `Önerimiz ${THEMES[recommendation[0]!].label}`}</h3>
      <p>{recommendation.length > 1 ? 'Önerilen temalar aynı puanı aldı. Kullanmak istediğin görünümü seç.' : 'Öneriyi onaylayabilir veya aşağıdan başka bir görünüm seçebilirsin.'}</p>
      <div className="persona-preview-grid" role="radiogroup" aria-labelledby="persona-question">
        {CHARACTER_TYPES.map(character => {
          const theme = THEMES[character];
          return <label className="persona-option persona-preview" key={character}>
            <span className="persona-preview-art">
              <img className="persona-preview-background" src={theme.background} alt="" />
              <img className="persona-preview-mascot" src={theme.mascot} alt="" />
            </span>
            <span className="persona-preview-label">
              <input type="radio" name="persona-result" value={character} checked={chosen === character}
                disabled={saving} onChange={() => { setChosen(character); setAddSuggestions(false); }} />
              <span>{theme.label}{recommendation.includes(character) && <small>Önerilen</small>}</span>
            </span>
          </label>;
        })}
      </div>
      {chosen && <div className="persona-starter-bookmarks">
        <label><input type="checkbox" checked={addSuggestions} disabled={saving || !contextEpoch}
          onChange={event => setAddSuggestions(event.currentTarget.checked)} /> {THEMES[chosen].label} için önerilen 5 yer imini ekle</label>
        <details>
          <summary>Önerilen bağlantıları gör</summary>
          <ul>{STARTER_BOOKMARKS[chosen].map(entry => <li key={entry.starterId}>{entry.title}</li>)}</ul>
        </details>
      </div>}
    </>}
    {saveError && <p role="alert" className="persona-error">{saveError}</p>}
    <div className="persona-actions">
      {firstRun
        ? <button type="button" disabled={saving} onClick={() => void choose('default').then(saved => { if (saved) onClose(); })}>Anketi atla</button>
        : <button type="button" disabled={saving} onClick={onClose}>Vazgeç</button>}
      {saveError && firstRun && <button type="button" onClick={() => { useDefaultForSession(); onClose(); }}>Bu oturum için devam et</button>}
      <div className="persona-actions-next">
        {step > 0 && <button type="button" disabled={saving} onClick={() => { setStep(step - 1); setAddSuggestions(false); }}>Geri</button>}
        <button className="primary" type="submit" disabled={saving || (question ? !answers[step] : !chosen || (addSuggestions && !contextEpoch))}>
          {question ? (step === PERSONA_QUESTIONS.length - 1 ? 'Sonucu gör' : 'Sonraki') : (saving ? 'Kaydediliyor…' : 'Temayı uygula')}
        </button>
      </div>
    </div>
  </form>;
}
