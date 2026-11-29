import { useLayoutEffect, useRef, type FocusEvent } from 'react';

/** Move focus to the relevant heading if a refreshed snapshot removes the focused control. */
export function useRemovedControlFocus(defaultHeading: string) {
  const lastFocus = useRef<{ control: HTMLElement; heading: string } | null>(null);
  useLayoutEffect(() => {
    const previous = lastFocus.current;
    if (!previous || previous.control.isConnected || document.activeElement !== document.body) return;
    lastFocus.current = null;
    const heading = document.getElementById(previous.heading) ?? document.getElementById(defaultHeading);
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    }
  });
  return (event: FocusEvent<HTMLElement>) => {
    const control = event.target;
    const heading = control.closest<HTMLElement>('[data-focus-heading]')?.dataset.focusHeading ?? defaultHeading;
    lastFocus.current = { control, heading };
  };
}
