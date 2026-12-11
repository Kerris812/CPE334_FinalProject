import { useEffect, useId, useRef, useState } from 'react';
import { HttpError, requestData } from '../api-client';
import { Button, FormField } from './ui';

type Action = 'customer-cancel' | 'operator-cancel' | 'no-show';

export function TerminationControl({ action, entry, disabled, beginMutation, onUnauthenticated, onRefresh, onScopeChanged, onSuccess, onFailure }: {
  action: Action;
  entry: { id: string; displayNumber: string; counterName?: string };
  disabled?: boolean;
  beginMutation?: () => (() => void) | null;
  onUnauthenticated: () => void;
  onRefresh: () => void;
  onScopeChanged?: () => void;
  onSuccess: (message: string) => void;
  onFailure: (message: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const sending = useRef(false);
  const [pending, setPending] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const id = useId();
  const noShow = action === 'no-show';
  const operatorReason = action === 'operator-cancel';
  const reasonMessage = 'Enter a single-line reason of 1–200 characters with no control characters.';

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || disabled) return;
    const trimmed = reason.trim();
    if (operatorReason && (!trimmed || [...trimmed].length > 200 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(reason))) {
      setError(reasonMessage);
      return;
    }
    const release = beginMutation?.();
    if (release === null) return;
    sending.current = true;
    setPending(true);
    setError('');
    let refresh: (() => void) | undefined = onRefresh;
    try {
      const role = action === 'customer-cancel' ? 'customer' : 'operator';
      await requestData(`/${role}/entries/${entry.id}/${noShow ? 'no-show' : 'cancel'}`, operatorReason ? { reason: trimmed } : {});
      setReason('');
      dialog.current?.close();
      onSuccess(noShow ? `${entry.displayNumber} marked no-show.` : `${entry.displayNumber} cancelled.`);
    } catch (failure) {
      if (failure instanceof HttpError && failure.status === 422 && operatorReason) {
        refresh = undefined;
        setError(failure.fields.reason ?? failure.fields.form ?? reasonMessage);
        return;
      }
      dialog.current?.close();
      if (failure instanceof HttpError && failure.status === 401) {
        refresh = undefined;
        onUnauthenticated();
      } else {
        if (failure instanceof HttpError && failure.status === 403) refresh = onScopeChanged ?? onRefresh;
        const early = failure instanceof HttpError && failure.code === 'NO_SHOW_TOO_EARLY';
        const eligibleAt = early && failure.eligibleAt ? new Date(failure.eligibleAt).toLocaleTimeString() : null;
        onFailure(early ? (eligibleAt ? `No-show is available at ${eligibleAt}.` : 'No-show is not yet available.') :
          failure instanceof HttpError && failure.status === 403 ? 'You no longer have permission for this action.' :
          failure instanceof HttpError && failure.code === 'CONCURRENT_UPDATE' ? 'The queue changed. Review the refreshed entry before confirming again.' :
          failure instanceof HttpError && failure.status === 409 ? 'The entry changed. Check its refreshed status.' :
          'Unable to confirm the update. Check refreshed status before trying again.');
      }
    } finally {
      try { refresh?.(); }
      finally {
        release?.();
        sending.current = false;
        setPending(false);
      }
    }
  }

  function keepFocusInDialog(event: React.KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return;
    const controls = event.currentTarget.querySelectorAll<HTMLElement>('input:enabled, button:enabled');
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (!first || !last) {
      event.preventDefault();
    } else if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  return <>
    <Button variant="secondary" className={action === 'customer-cancel' ? 'customer-cancel' : undefined} disabled={disabled || pending} onClick={() => {
      setError('');
      dialog.current?.showModal();
    }}>{noShow ? 'Mark no-show' : operatorReason ? 'Cancel waiting entry' : 'Cancel Queue'}</Button>
    <dialog className="termination-dialog" ref={dialog} aria-labelledby={`${id}-title`} onKeyDown={keepFocusInDialog} onCancel={event => { if (sending.current) event.preventDefault(); }}>
      <form onSubmit={submit} aria-busy={pending}>
        <h3 id={`${id}-title`}>{noShow ? 'Mark' : 'Cancel'} {entry.displayNumber}{noShow ? ' as no-show' : ''}?</h3>
        <p>{noShow ? (entry.counterName ? `This releases ${entry.counterName}.` : 'This releases the current service slot.') : operatorReason ? 'This removes the entry from the waiting queue.' : 'You will lose your current position in the queue.'}</p>
        {operatorReason && <FormField id={`${id}-reason`} label="Cancellation reason" error={error} errorId={`${id}-error`}>
          <input autoFocus id={`${id}-reason`} value={reason} disabled={pending} onChange={event => setReason(event.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} />
        </FormField>}
        <div className="ui-action-row">
          <Button variant="secondary" disabled={pending} onClick={() => dialog.current?.close()} type="button">Back</Button>
          <Button type="submit" disabled={disabled || pending} pending={pending}>{noShow ? 'Confirm no-show' : 'Confirm cancellation'}</Button>
        </div>
      </form>
    </dialog>
  </>;
}

export function NoShowControl({ entry, serverTime, ...props }: Omit<React.ComponentProps<typeof TerminationControl>, 'action'> & {
  entry: { id: string; displayNumber: string; calledAt?: string | null };
  serverTime: () => number;
}) {
  const [, setTick] = useState(0);
  const clock = serverTime();
  useEffect(() => {
    const tick = () => setTick(value => value + 1);
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [serverTime]);
  const eligibleAt = entry.calledAt ? Date.parse(entry.calledAt) + 300_000 : NaN;
  return <>
    {Number.isFinite(eligibleAt) && <p>No-show available from <time dateTime={new Date(eligibleAt).toISOString()}>{new Date(eligibleAt).toLocaleTimeString()}</time>.</p>}
    <TerminationControl {...props} entry={entry} action="no-show" disabled={props.disabled || !(clock >= eligibleAt)} />
  </>;
}
