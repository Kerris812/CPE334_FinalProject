import type { ReactNode } from 'react';

const shapes: Record<string, ReactNode> = {
  chevron: <path d="m6 9 6 6 6-6" />,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2"/></>,
  home: <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>,
  history: <><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></>,
  profile: <><circle cx="12" cy="8" r="3"/><path d="M5 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2"/></>,
  logout: <path d="M10 3H5v18h5m-1-9h12m-4-4 4 4-4 4"/>,
  eye: <><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/></>,
  eyeOff: <><path d="m3 3 18 18M10 6.2c.7-.1 1.3-.2 2-.2 6 0 10 6 10 6a17 17 0 0 1-3.1 3.2M6 7.9A17 17 0 0 0 2 12s4 6 10 6c1.2 0 2.3-.2 3.3-.6"/></>,
};

export function AccountIcon({ name }: { name: 'chevron' | 'lock' | 'home' | 'history' | 'profile' | 'logout' | 'eye' | 'eyeOff' }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{shapes[name]}</svg>;
}

export function AccountAvatar({ name }: { name: string }) {
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase() || '?';
  return <span className="account-avatar" aria-hidden="true">{initials}</span>;
}
