import { isSkip, nextStatus, publicView, shouldAsk, summarizeIssue } from '../src/domain/checkFlow';
import { toSlug } from '../src/domain/slug';
import type { Check } from '../src/domain/types';

const baseCheck = (overrides: Partial<Check> = {}): Check => ({
  id: 'c1',
  issueKey: 'PAY-1',
  accountId: 'acc-1',
  channel: 'mcp',
  createdAt: '2026-11-25T10:00:00.000Z',
  updatedAt: '2026-11-25T10:00:00.000Z',
  status: 'asked',
  area: 'payments',
  riskScore: 60,
  reasons: ['Changes retry behaviour'],
  aiGenerated: true,
  diffStats: { files: 1, additions: 10, deletions: 2 },
  question: 'What happens if the webhook fires twice?',
  keyPoints: ['Idempotency key prevents double charge'],
  concepts: ['idempotency'],
  attempts: [],
  ...overrides,
});

describe('shouldAsk', () => {
  it.each([
    ['relaxed', 69, false], ['relaxed', 70, true],
    ['balanced', 49, false], ['balanced', 50, true],
    ['strict', 29, false], ['strict', 30, true],
  ] as const)('%s with score %i -> %s', (strictness, score, expected) => {
    expect(shouldAsk(score, strictness, false)).toBe(expected);
  });

  it('always asks when forced', () => {
    expect(shouldAsk(0, 'relaxed', true)).toBe(true);
  });
});

describe('nextStatus', () => {
  it('marks a covered answer as understood', () => {
    expect(nextStatus('covered', false, 1, 2)).toBe('understood');
  });
  it('allows a retry after a first miss', () => {
    expect(nextStatus('partial', false, 1, 2)).toBe('retry');
  });
  it('records debt after the last attempt', () => {
    expect(nextStatus('gap', false, 2, 2)).toBe('debt');
  });
  it('records debt immediately when skipped', () => {
    expect(nextStatus('gap', true, 1, 2)).toBe('debt');
  });
});

describe('isSkip', () => {
  it.each(['', '  ', 'skip', 'SKIP', 'Skip.'])('treats %p as a skip', (answer) => {
    expect(isSkip(answer)).toBe(true);
  });
  it('does not treat a real answer as a skip', () => {
    expect(isSkip('skipping the retry would double charge')).toBe(false);
  });
});

describe('summarizeIssue', () => {
  it('reports none when there are no checks', () => {
    expect(summarizeIssue([]).status).toBe('none');
  });
  it('debt outranks open and understood', () => {
    const checks = [baseCheck({ status: 'debt' }), baseCheck({ status: 'asked' }), baseCheck({ status: 'understood' })];
    expect(summarizeIssue(checks)).toMatchObject({ status: 'debt', debtCount: 1, open: 1, understood: 1, total: 3 });
  });
  it('clear when every check was low risk', () => {
    expect(summarizeIssue([baseCheck({ status: 'clear' })]).status).toBe('clear');
  });
});

describe('publicView', () => {
  it('hides key points while the check is open', () => {
    expect(publicView(baseCheck()).whatGoodLooksLike).toEqual([]);
  });
  it('reveals key points once finished', () => {
    expect(publicView(baseCheck({ status: 'debt' })).whatGoodLooksLike).toEqual(['Idempotency key prevents double charge']);
  });
  it('never exposes previous answers', () => {
    const view = publicView(baseCheck({ attempts: [{ answer: 'secret', verdict: 'gap', feedback: 'f', at: 'x' }] }));
    expect(JSON.stringify(view)).not.toContain('secret');
  });
});

describe('toSlug', () => {
  it.each([
    ['Payments / Webhooks', 'payments-webhooks'],
    ['  Auth  ', 'auth'],
    ['***', 'general'],
  ])('%p -> %p', (input, expected) => {
    expect(toSlug(input)).toBe(expected);
  });
});
