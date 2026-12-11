import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, MouseEvent } from 'react';
import { AuthError, authRequest, home, isUnauthenticated, isPublicBoard, routeAccess } from './auth-api';
import { bindPrivateAccount, sessionChangeKey } from './api-client';
import { OperatorDesk } from './OperatorDesk';
import { Register } from './Register';
import { Profile } from './Profile';
import { ManagerUsers } from './ManagerUsers';
import { ManagerActivity } from './ManagerActivity';
import { ManagerIcon } from './components/ManagerIcon';
import { AppHeader } from './AppHeader';
import { CustomerHistory } from './CustomerHistory';
import { CustomerQueues } from './CustomerQueues';
import { PublicQueueDisplay } from './PublicQueueBoard';
import type { User } from './auth-api';
import { boardBackPath } from './board-navigation';
import { AppShell, BackLink, Button, Card, ErrorState, FormField, InlineNotice } from './components/ui';

function navigate(path: string) { window.history.replaceState({}, '', path); }

function isGuestPage(path: string) { return path === '/login' || path === '/register' || isPublicBoard(path); }
function plainLinkClick(event: MouseEvent<HTMLAnchorElement>) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

function Login({ onLogin, onRegister, registered, sessionNotice }: {
  onLogin: (user: User) => void;
  onRegister: (event: MouseEvent<HTMLAnchorElement>) => void;
  registered: boolean;
  sessionNotice: string;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const confirmation = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (registered || sessionNotice) confirmation.current?.focus(); }, [registered, sessionNotice]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    const errors: Record<string, string> = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length > 254) errors.email = 'Enter a valid email address.';
    if (!password || password.length > 256) errors.password = 'Enter a password (up to 256 characters).';
    setFields(errors); setMessage('');
    if (Object.keys(errors).length) {
      document.getElementById(errors.email ? 'email' : 'password')?.focus();
      return;
    }
    submitting.current = true; setPending(true);
    try {
      const user = await authRequest('login', { email: email.trim(), password });
      setPassword('');
      if (user) onLogin(user);
    } catch (error) {
      setPassword('');
      if (error instanceof AuthError && error.status === 422) setFields(error.fields);
      else setMessage(isUnauthenticated(error) ? 'Invalid email or password.' : 'Unable to sign in. Please try again.');
    } finally { submitting.current = false; setPending(false); }
  }
  return <Card className="card login-card" aria-labelledby="login-title" title="Sign in" titleId="login-title" badge="R">
    <p className="ui-card-description">Use your restaurant account to continue.</p>
    {(registered || sessionNotice) && <p className="ui-notice registration-success" role="status" tabIndex={-1} ref={confirmation}>{sessionNotice || 'Account created. Please sign in.'}</p>}
    <form onSubmit={submit} noValidate aria-busy={pending}>
      <FormField id="email" label="Email" error={fields.email}>
      <input id="email" name="email" type="email" placeholder="customer@example.com" autoComplete="username" required maxLength={254} value={email}
        onChange={event => setEmail(event.target.value)} disabled={pending} aria-invalid={Boolean(fields.email)} aria-describedby={fields.email ? 'email-error' : undefined} />
      </FormField>
      <FormField id="password" label="Password" error={fields.password}>
      <input id="password" name="password" type={showPassword ? 'text' : 'password'} placeholder="Enter your password" autoComplete="current-password" required maxLength={256} value={password}
        onChange={event => setPassword(event.target.value)} disabled={pending} aria-invalid={Boolean(fields.password)} aria-describedby={fields.password ? 'password-error' : undefined} />
      </FormField>
      <Button variant="secondary" type="button" className="secondary password-toggle" disabled={pending} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? 'Hide password' : 'Show password'}</Button>
      {fields.form && <InlineNotice>{fields.form}</InlineNotice>}
      {message && <InlineNotice>{message}</InlineNotice>}
      <Button type="submit" disabled={pending} pending={pending}>{pending ? 'Signing in…' : 'Sign in'}</Button>
      <span role="status">{pending ? 'Signing in. Please wait.' : ''}</span>
    </form>
    <a className="ui-ghost-link" href="/register" onClick={onRegister}>Create account</a>
  </Card>;
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [restoreError, setRestoreError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const sessionRevision = useRef(0);
  const checkingSession = useRef(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const logoutPending = useRef(false);
  const [path, setPath] = useState(window.location.pathname);
  const [registered, setRegistered] = useState(false);
  const [sessionNotice, setSessionNotice] = useState('');
  const [passwordRetryAt, setPasswordRetryAt] = useState(0);
  const [registrationRetryAt, setRegistrationRetryAt] = useState(0);
  const revalidateSession = useCallback(() => {
    sessionRevision.current++;
    checkingSession.current = true;
    bindPrivateAccount(null);
    setPasswordRetryAt(0);
    setLogoutError('');
    setUser(null);
    setLoading(true);
    setRestoreError(false);
    setAttempt(value => value + 1);
  }, []);
  function signedIn(value: User) {
    sessionRevision.current++;
    checkingSession.current = false;
    bindPrivateAccount(value.id);
    setLoading(false);
    setSessionNotice('');
    navigate(home(value)); setPath(home(value)); setUser(value);
  }
  function signedOut(notice = '') {
    sessionRevision.current++;
    checkingSession.current = false;
    bindPrivateAccount(null);
    setLoading(false);
    setSessionNotice(notice); setPasswordRetryAt(0);
    navigate('/login'); setPath('/login'); setUser(null); setLogoutError('');
  }
  useEffect(() => {
    let active = true;
    const revision = sessionRevision.current;
    const current = () => active && revision === sessionRevision.current;
    void authRequest('me').then(value => {
      if (!current()) return;
      bindPrivateAccount(value?.id ?? null);
      if (value) {
        setUser(value);
        if (['/', '/login', '/register'].includes(window.location.pathname)) { navigate(home(value)); setPath(home(value)); }
      } else if (!isGuestPage(window.location.pathname)) signedOut();
    }).catch(error => {
      if (!current()) return;
      if (isUnauthenticated(error)) {
        bindPrivateAccount(null);
        setUser(null);
        if (!isGuestPage(window.location.pathname)) signedOut();
      } else setRestoreError(true);
    }).finally(() => {
      if (current()) {
        checkingSession.current = false;
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [attempt]);
  useEffect(() => {
    function resume() {
      if (!checkingSession.current && !isGuestPage(window.location.pathname)) revalidateSession();
    }
    function visibilityChanged() {
      if (document.visibilityState === 'visible') resume();
    }
    function pageShown(event: PageTransitionEvent) {
      if (event.persisted) resume();
    }
    function sessionChanged(event: StorageEvent) {
      if (event.key === sessionChangeKey && event.newValue === 'changed') revalidateSession();
    }
    window.addEventListener('focus', resume);
    window.addEventListener('pageshow', pageShown);
    window.addEventListener('storage', sessionChanged);
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => {
      window.removeEventListener('focus', resume);
      window.removeEventListener('pageshow', pageShown);
      window.removeEventListener('storage', sessionChanged);
      document.removeEventListener('visibilitychange', visibilityChanged);
      bindPrivateAccount();
    };
  }, [revalidateSession]);
  useEffect(() => {
    const updatePath = () => { setRegistered(false); setSessionNotice(''); setPath(window.location.pathname); };
    window.addEventListener('popstate', updatePath);
    return () => window.removeEventListener('popstate', updatePath);
  }, []);
  async function logout() {
    if (logoutPending.current) return;
    logoutPending.current = true; setLoggingOut(true); setLogoutError('');
    try { await authRequest('logout', {}); signedOut(); }
    catch (error) {
      if (isUnauthenticated(error)) signedOut();
      else setLogoutError('Unable to log out. Please try again.');
    } finally { logoutPending.current = false; setLoggingOut(false); }
  }
  const publicBoard = isPublicBoard(path);
  const access = user ? routeAccess(user, path) : null;
  useEffect(() => {
    if (path !== '/login') { setRegistered(false); setSessionNotice(''); }
    if (loading || restoreError) return;
    if (!user && !isGuestPage(path)) signedOut();
    if (user && path === '/register') {
      const destination = home(user);
      navigate(destination); setPath(destination);
    }
  }, [path, user, loading, restoreError]);
  function openGuestPage(event: MouseEvent<HTMLAnchorElement>, destination: '/login' | '/register') {
    if (!plainLinkClick(event)) return;
    event.preventDefault();
    setRegistered(false); setSessionNotice('');
    window.history.pushState({}, '', destination);
    setPath(destination);
  }
  function registrationComplete() {
    navigate('/login'); setPath('/login'); setRegistered(true);
  }
  function openBoard(event: MouseEvent<HTMLAnchorElement>) {
    if (!plainLinkClick(event)) return;
    event.preventDefault();
    window.history.pushState({ publicBoardPrevious: window.location.pathname }, '', '/board');
    setPath('/board');
  }
  function backFromBoard() {
    const destination = boardBackPath(user);
    navigate(destination); setPath(destination);
  }
  const signInScreen = !publicBoard && !user && !loading && !restoreError;
  const customerStatusPage = !publicBoard && user?.role === 'CUSTOMER' && path === '/my-queue';
  const managerPage = !publicBoard && user?.role === 'MANAGER' && path.startsWith('/manager/');
  const boardNavigation = <nav className="workspace-navigation" aria-label={managerPage ? 'Manager navigation' : 'Public display'}>
    <a className="workspace-board-link" href="/board" onClick={openBoard}><ManagerIcon name="board" />Public board<ManagerIcon name="external" /></a>
    {managerPage ? <a href={path === '/manager/activity' ? '/manager/users' : '/manager/activity'}>{path === '/manager/activity' ? 'Back to Accounts' : <><ManagerIcon name="history" />Activity log</>}</a>
      : user && path === '/account/profile' && user.role !== 'MANAGER' && <a className="ui-ghost-link" href={home(user)}>Back to home</a>}
  </nav>;

  const backButton = <Button variant="ghost" type="button" className="secondary board-back" onClick={backFromBoard} disabled={loading}>
      <BackLink>Back</BackLink>
    </Button>;
  const variant = publicBoard ? 'public' : customerStatusPage ? 'customer-status' : user?.role === 'CUSTOMER' ? 'customer' : user?.role === 'OPERATOR' ? 'operator' : signInScreen ? 'login' : 'default';
  return <AppShell variant={variant} className={publicBoard ? 'public-display-page' : customerStatusPage ? 'customer-status-page' : signInScreen ? 'auth-shell' : user && path === '/customer/history' ? 'history-content' : user && path === '/account/profile' ? 'profile-content' : managerPage ? 'manager-workspace' : undefined} header={<AppHeader user={user} publicPage={publicBoard} statusPage={customerStatusPage} path={path} loggingOut={loggingOut} onLogout={logout} />}>
    {!publicBoard && boardNavigation}
    {publicBoard ? <PublicQueueDisplay key={path} queueId={path.split('/')[2] || undefined} backButton={backButton} /> : loading ? <Card><p role="status">Restoring your session…</p></Card> : restoreError ? <ErrorState title="Unable to restore your session. Please try again." onRetry={revalidateSession} /> : user ? <>
      {logoutError && <InlineNotice>{logoutError}</InlineNotice>}
      {loggingOut && <p role="status">Logging out…</p>}
      {access === 'forbidden' ? <Card title="Access denied"><p>You do not have permission to view this page.</p><a className="ui-ghost-link" href={home(user)}>Back to your account</a></Card> : access === 'missing' ? <Card title="Page not found"><a className="ui-ghost-link" href={home(user)}>Back to your account</a></Card> : path === '/account/profile' ? <Profile key={user.id} user={user}
        onIdentity={identity => setUser(current => current?.id === identity.id ? identity : current)}
        onSignIn={signedOut} retryAt={passwordRetryAt} onRateLimit={setPasswordRetryAt} />
        : path === '/manager/activity' ? <ManagerActivity key={user.id} userId={user.id} onUnauthenticated={revalidateSession} />
        : path === '/manager/users' ? <ManagerUsers key={user.id} onUnauthenticated={revalidateSession} />
        : path === '/customer/history' ? <CustomerHistory key={user.id} onUnauthenticated={revalidateSession} />
        : user.role === 'CUSTOMER' ? <CustomerQueues key={path} myQueue={path === '/my-queue'} onUnauthenticated={signedOut} /> : user.role === 'OPERATOR' ? <OperatorDesk onUnauthenticated={signedOut} /> : null}
    </> : path === '/register'
      ? <Register onRegistered={registrationComplete} onSignIn={event => openGuestPage(event, '/login')}
        retryAt={registrationRetryAt} onRateLimit={setRegistrationRetryAt} />
      : <Login onLogin={signedIn} registered={registered} sessionNotice={sessionNotice} onRegister={event => openGuestPage(event, '/register')} />}
  </AppShell>;
}
