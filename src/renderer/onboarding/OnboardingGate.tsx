import { useLayoutEffect, useRef } from 'react';
import { useCharacter } from '../theme/ThemeProvider';
import { CharacterForm } from './CharacterForm';
import './onboarding.css';

export function OnboardingGate({ firstRun, contextEpoch, onClose }: { firstRun: boolean; contextEpoch?: string; onClose(): void }) {
  const { loadFailed, saving, retry, useDefaultForSession } = useCharacter();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => { element.close(); };
  }, []);

  return <dialog ref={dialog} className="persona-dialog" aria-labelledby="persona-title" onCancel={event => {
    event.preventDefault();
    if (!firstRun && !saving) onClose();
  }}>
    {loadFailed ? <>
      <h2 id="persona-title">Görünüm tercihi okunamadı</h2>
      <p>Tercihi yeniden okumayı deneyebilir veya bu oturum için varsayılan görünümle devam edebilirsin.</p>
      <div className="persona-actions">
        <button type="button" onClick={useDefaultForSession}>Bu oturum için devam et</button>
        <button type="button" className="primary" onClick={retry}>Tekrar dene</button>
      </div>
    </> : <CharacterForm firstRun={firstRun} contextEpoch={contextEpoch} onClose={onClose} />}
  </dialog>;
}
