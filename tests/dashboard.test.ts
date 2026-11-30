import { buildDashboard, weekStart } from '../src/domain/dashboard';
import { buildDemoData, SAMPLE_DIFF } from '../src/domain/samples';
import { summarizeDiff } from '../src/domain/diff';
import type { Check, Understanding } from '../src/domain/types';

const NOW = new Date('2026-11-25T12:00:00.000Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

const check = (overrides: Partial<Check>): Check => ({
  id: Math.random().toString(36),
  issueKey: 'PAY-1',
  accountId: 'a1',
  channel: 'mcp',
  createdAt: daysAgo(1),
  updatedAt: daysAgo(1),
  status: 'clear',
  area: 'payments',
  riskScore: 10,
  reasons: [],
  aiGenerated: false,
  diffStats: { files: 1, additions: 1, deletions: 0 },
  question: '',
  keyPoints: [],
  concepts: [],
  attempts: [],
  ...overrides,
});

const understanding = (accountId: string, area: string, days: number): Understanding => ({
  accountId, area, concepts: [], searchText: area, passes: 1, lastVerifiedAt: daysAgo(days), issues: [],
});

describe('weekStart', () => {
  it('returns the Monday of the week', () => {
    expect(weekStart('2026-11-25T12:00:00.000Z')).toBe('2026-11-23'); // Wednesday -> Monday
    expect(weekStart('2026-11-23T00:00:00.000Z')).toBe('2026-11-23');
    expect(weekStart('2026-11-29T23:00:00.000Z')).toBe('2026-11-23'); // Sunday
  });
});

describe('buildDashboard', () => {
  it('counts outcomes and the silent rate inside the window only', () => {
    const checks = [
      check({ status: 'clear' }),
      check({ status: 'clear' }),
      check({ status: 'understood', area: 'payments' }),
      check({ status: 'debt', area: 'auth' }),
      check({ status: 'debt', area: 'auth', createdAt: daysAgo(90) }), // outside window
    ];
    const d = buildDashboard(checks, [], NOW, 30);
    expect(d.totals).toEqual({ checks: 4, cleared: 2, understood: 1, debt: 1, open: 0, silentRate: 50 });
  });

  it('classifies areas by how many people verified them', () => {
    const checks = [
      check({ status: 'debt', area: 'auth' }),
      check({ status: 'understood', area: 'payments' }),
      check({ status: 'understood', area: 'search' }),
    ];
    const people = [
      understanding('a1', 'payments', 2),
      understanding('a1', 'search', 2),
      understanding('a2', 'search', 3),
      understanding('a3', 'search', 200), // too old, ignored
    ];
    const d = buildDashboard(checks, people, NOW, 30);
    const byArea = Object.fromEntries(d.areas.map((a) => [a.area, a]));
    expect(byArea.auth.risk).toBe('unverified');
    expect(byArea.payments.risk).toBe('single-person');
    expect(byArea.search).toMatchObject({ risk: 'shared', verifiers: 2 });
    expect(d.areas[0].area).toBe('auth'); // most debt first
    expect(d.hotspots.map((h) => h.area)).toEqual(['auth', 'payments']);
  });

  it('ignores areas where only low-risk changes happened', () => {
    const d = buildDashboard([check({ status: 'clear', area: 'docs' })], [], NOW, 30);
    expect(d.areas).toEqual([]);
  });

  it('builds weekly rows for the chart', () => {
    const d = buildDashboard([check({ status: 'debt', createdAt: daysAgo(0) }), check({ status: 'debt', createdAt: daysAgo(1) })], [], NOW, 30);
    expect(d.weekly).toEqual([{ week: '2026-11-23', outcome: 'Debt', count: 2 }]);
  });
});

describe('demo data', () => {
  it('is labelled and produces a populated dashboard', () => {
    const { checks, understandings } = buildDemoData('me', NOW);
    expect(checks.every((c) => c.demo && c.issueKey.startsWith('DEMO-'))).toBe(true);
    expect(understandings.every((u) => u.demo)).toBe(true);
    const d = buildDashboard(checks, understandings, NOW, 30);
    expect(d.totals.debt).toBeGreaterThan(0);
    expect(d.totals.understood).toBeGreaterThan(0);
    expect(d.hasDemoData).toBe(true);
  });

  it('the sample diff is a valid unified diff', () => {
    const summary = summarizeDiff(SAMPLE_DIFF, 10_000);
    expect(summary.isUnifiedDiff).toBe(true);
    expect(summary.files[0]).toMatchObject({ path: 'src/auth/middleware.ts', additions: 2, deletions: 2 });
  });
});
