import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { home, roleLabel, type User } from './auth-api';
import { AccountAvatar, AccountIcon } from './components/account-icons';

function AccountDropdown({ user, loggingOut, onLogout, statusPage, path }: {
  user: User;
  loggingOut: boolean;
  onLogout: () => void;
  statusPage: boolean;
  path: string;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const homeLink = useRef<HTMLAnchorElement>(null);
  const profile = useRef<HTMLAnchorElement>(null);
  const history = useRef<HTMLAnchorElement>(null);
  const activity = useRef<HTMLAnchorElement>(null);
  const logout = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const actions = [homeLink.current, profile.current, history.current, activity.current, logout.current?.disabled ? null : logout.current]
      .filter((action): action is HTMLAnchorElement | HTMLButtonElement => action !== null);
    const index = actions.findIndex(action => action === document.activeElement);
    const last = actions.length - 1;
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? last :
      event.key === 'ArrowDown' ? (index + 1) % actions.length :
      index <= 0 ? last : index - 1;
    setOpen(true);
    // The panel stays mounted so it can receive focus after React reveals it.
    requestAnimationFrame(() => actions[target]?.focus());
  }

  return <div ref={container} className={`header-account ${statusPage ? 'customer-user-chip' : 'account-identity'}`}
    onKeyDown={keyboard} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button ref={trigger} type="button" className="account-trigger" aria-label={`Account: ${user.displayName}, ${roleLabel[user.role]}`}
      aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
      <AccountAvatar name={user.displayName} />
      <span className="customer-user-details"><strong>{user.displayName}</strong><span className="customer-user-role">{roleLabel[user.role]}</span></span>
      <span className="account-chevron"><AccountIcon name="chevron" /></span>
    </button>
    <div className="account-dropdown" id={panelId} hidden={!open}>
      <a ref={homeLink} href={home(user)} aria-current={path === home(user) ? 'page' : undefined}
        onClick={() => setOpen(false)}><AccountIcon name="home" />Home</a>
      <a ref={profile} href="/account/profile" aria-current={path === '/account/profile' ? 'page' : undefined} onClick={() => setOpen(false)}><AccountIcon name="profile" />My Profile</a>
      {user.role === 'CUSTOMER' && <a ref={history} href="/customer/history" aria-current={path === '/customer/history' ? 'page' : undefined}
        onClick={() => setOpen(false)}><AccountIcon name="history" />My History</a>}
      {user.role === 'MANAGER' && <a ref={activity} href="/manager/activity" aria-current={path === '/manager/activity' ? 'page' : undefined}
        onClick={() => setOpen(false)}><AccountIcon name="history" />Activity log</a>}
      <button ref={logout} type="button" onClick={onLogout} disabled={loggingOut} aria-busy={loggingOut}>
        <AccountIcon name="logout" />{loggingOut ? 'Logging out…' : 'Log out'}
      </button>
    </div>
  </div>;
}

export function AppHeader({ user, loggingOut, onLogout, statusPage = false, publicPage = false, path = '/' }: {
  user?: User | null;
  loggingOut: boolean;
  onLogout: () => void;
  statusPage?: boolean;
  publicPage?: boolean;
  path?: string;
}) {
  const Brand = user ? 'a' : 'div';
  const wordmark: ReactNode = statusPage ? <span className="customer-wordmark app-wordmark">Nai Cha Restaurant Queue</span> : <h1 className="app-wordmark">Nai Cha Restaurant Queue</h1>;
  return <header className={`app-header${!publicPage && user?.role === 'MANAGER' && path.startsWith('/manager/') ? ' app-header--manager' : ''}`}>
    <div className="app-header-inner">
      <Brand className="app-brand" href={user ? home(user) : undefined}>
        <svg className="app-logo" aria-hidden="true" width="48" height="48" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m24 2 19 11v22L24 46 5 35V13Z"/><path d="M15 13v9c0 5 8 5 8 0v-9m-4 0v23m14-23c-5 5-7 10-7 15h7m0-15v23"/></svg>
        {wordmark}
      </Brand>
      {!publicPage && user && <AccountDropdown user={user} loggingOut={loggingOut} onLogout={onLogout} statusPage={statusPage} path={path} />}
    </div>
  </header>;
}
