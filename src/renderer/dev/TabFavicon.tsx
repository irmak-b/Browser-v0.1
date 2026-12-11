import { useEffect, useState } from 'react';
import type { TabSnapshot } from '../../shared/contracts';

export function TabFavicon({ tab }: { tab: TabSnapshot }) {
  const { tabId, faviconRevision } = tab;
  const [icon, setIcon] = useState<{ revision: number; src: string }>();
  useEffect(() => {
    let current = true;
    if (faviconRevision !== undefined) {
      void window.browser.getTabFavicon(tabId, faviconRevision).then(result => {
        if (current && result.ok && result.data) setIcon({ revision: faviconRevision, src: result.data });
      }).catch(() => {});
    } else setIcon(undefined);
    return () => { current = false; };
  }, [tabId, faviconRevision]);

  const fallback = tab.status === 'sleeping' ? '☾' : tab.frozen ? '❄' : tab.loading ? '◌' : '◇';
  const visibleIcon = !tab.loading && icon?.revision === faviconRevision && icon;
  return <span className="tab-favicon" aria-hidden="true">
    {visibleIcon ? <img src={visibleIcon.src} alt="" width={16} height={16}
      onError={() => setIcon(current => current === visibleIcon ? undefined : current)} /> : fallback}
  </span>;
}
