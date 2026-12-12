import { useEffect, useState } from 'react';
import type { AccountState } from '../../shared/contracts';

export function AccountButton({ onOpen, refreshKey }: { onOpen(): void; refreshKey?: unknown }) {
  const [account, setAccount] = useState<AccountState>();

  useEffect(() => {
    let mounted = true;
    void window.browser.getAccount()
      .then(result => { if (mounted && result.ok) setAccount(result.data); })
      .catch(() => undefined);
    return () => { mounted = false; };
  }, [refreshKey]);

  const email = account?.email;
  return <button type="button" className="account-button"
    aria-label={email ? `Hesap: ${email}` : 'Giriş yap'} title={email ?? 'Giriş yap'} onClick={onOpen}>
    {email
      ? <span className="account-avatar" aria-hidden="true" />
      : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="2" />
          <path d="M4 21c0-4 4-6 8-6s8 2 8 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>}
  </button>;
}