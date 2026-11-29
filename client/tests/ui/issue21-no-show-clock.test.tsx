import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { NoShowControl } from '../../src/components/TerminationControl';

const renders = vi.hoisted(() => [] as boolean[]);
vi.mock('../../src/components/ui', async importOriginal => {
  const actual = await importOriginal<typeof import('../../src/components/ui')>();
  return { ...actual, Button: (props: ComponentProps<typeof actual.Button>) => {
    if (props.children === 'Mark no-show') renders.push(Boolean(props.disabled));
    return <actual.Button {...props} />;
  } };
});
afterEach(() => { cleanup(); renders.length = 0; });

test('S2-TEST-10/26: a refreshed earlier server clock never renders no-show enabled using the previous snapshot', () => {
  const calledAt = '2026-11-29T10:00:00Z';
  const props = { entry: { id: 'entry', displayNumber: 'R-0001', calledAt }, onUnauthenticated: vi.fn(), onRefresh: vi.fn(), onSuccess: vi.fn(), onFailure: vi.fn() };
  const view = render(<NoShowControl {...props} serverTime={() => Date.parse(calledAt) + 300000} />);
  expect(renders.at(-1)).toBe(false);
  renders.length = 0;
  view.rerender(<NoShowControl {...props} serverTime={() => Date.parse(calledAt)} />);
  expect(renders.length).toBeGreaterThan(0);
  expect(renders.every(disabled => disabled)).toBe(true);
});
