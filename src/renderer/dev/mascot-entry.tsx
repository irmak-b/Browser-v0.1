import { useEffect, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import type { MascotPlacement, MascotPopupApi } from '../../shared/mascot';
import { THEMES } from '../theme/themes';
import './style.css';
import '../theme/tokens.css';
import './mascot-chat.css';
import { MascotChat } from './MascotChat';

declare global { interface Window { mascotPopup: MascotPopupApi } }
type Appearance = Extract<Awaited<ReturnType<MascotPopupApi['appearance']>>, { ok: true }>['data'];

function Popup() {
  const [appearance, setAppearance] = useState<Appearance>();
  const [placement, setPlacement] = useState<MascotPlacement>();
  useEffect(() => {
    const popup = window.mascotPopup;
    const unsubscribe = popup.onPlacement(setPlacement);
    let mounted = true;
    void popup.appearance().then(result => {
      if (!mounted) return;
      if (result.ok) setAppearance(result.data);
      else popup.close();
    }).catch(() => { if (mounted) popup.close(); });
    return () => { mounted = false; unsubscribe(); };
  }, []);
  if (!appearance) return null;
  const { persona, theme } = appearance;
  const { edge, tail } = placement ?? appearance.placement;
  const mascot = THEMES[persona === 'default' ? 'creational' : persona].mascot;
  return <div className="mascot-popup-frame" data-character={persona} data-theme={theme} data-tail={edge}
    style={{ '--mascot-tail': `${tail}px` } as CSSProperties}>
    <MascotChat api={window.mascotPopup} mascot={mascot} />
  </div>;
}

createRoot(document.getElementById('root')!).render(<Popup />);
