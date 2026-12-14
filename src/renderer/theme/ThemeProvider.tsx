import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { PersonaPreference } from '../../shared/character';
import { THEMES } from './themes';

interface CharacterContext {
  preference: PersonaPreference | null;
  loading: boolean;
  loadFailed: boolean;
  saving: boolean;
  localOnly: boolean;
  saveError: string;
  retry(): void;
  choose(preference: PersonaPreference, starterContextEpoch?: string): Promise<boolean>;
  useDefaultForSession(): void;
  reload(): void;
}
const Context = createContext<CharacterContext | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<PersonaPreference | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [localOnly, setLocalOnly] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    let active = true;
    void window.browser.getPersona().then(result => {
      if (!active) return;
      if (result.ok) { setPreference(result.data); setLocalOnly(!!result.localOnly); }
      else setLoadFailed(true);
    }).catch(() => { if (active) setLoadFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    const root = document.documentElement;
    if (!preference || preference === 'default') {
      delete root.dataset.character;
      root.style.removeProperty('--wallpaper');
      return;
    }
    const theme = THEMES[preference];
    root.dataset.character = preference;
    root.style.setProperty('--wallpaper', `url("${theme.background}")`);
  }, [preference]);

  async function choose(next: PersonaPreference, starterContextEpoch?: string) {
    setSaving(true);
    setSaveError('');
    let startersSaved = false;
    try {
      if (starterContextEpoch !== undefined && next !== 'default') {
        const starters = await window.browser.addStarterBookmarks(starterContextEpoch, next);
        if (!starters.ok) { setSaveError(starters.message); return false; }
        startersSaved = true;
      }
      const result = await window.browser.savePersona(next);
      if (!result.ok) throw new Error(result.message);
      setLocalOnly(!!result.localOnly);
      setPreference(result.data);
      return true;
    } catch {
      setSaveError(startersSaved ? 'Öneriler kaydedildi. Görünüm kaydedilemedi, tekrar deneyebilirsin.'
        : 'Tercihlerin kaydedilemedi. Tekrar deneyebilirsin.');
      return false;
    } finally {
      setSaving(false);
    }
  }

  function retry() {
    setLoading(true);
    setLoadFailed(false);
    setAttempt(value => value + 1);
  }

  function reload() { setSaveError(''); setLocalOnly(false); retry(); }

  function useDefaultForSession() {
    setLoadFailed(false);
    setSaveError('');
    setPreference('default');
  }

  return <Context.Provider value={{ preference, localOnly, loading, loadFailed, saving, saveError, retry, choose, useDefaultForSession, reload }}>
    {children}
  </Context.Provider>;
}

export function useCharacter(): CharacterContext {
  const value = useContext(Context);
  if (!value) throw new Error('useCharacter ThemeProvider içinde kullanılmalı.');
  return value;
}