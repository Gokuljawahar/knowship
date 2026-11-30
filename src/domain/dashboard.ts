import type { Check, Understanding } from './types';

export interface AreaRow {
  area: string;
  checks: number;
  understood: number;
  debt: number;
  open: number;
  /** People who verified understanding of this area within the window. */
  verifiers: number;
  lastVerifiedAt: string | null;
  /** 0 = nobody verified, 1 = single point of failure, 2+ = shared understanding. */
  risk: 'unverified' | 'single-person' | 'shared';
}

export interface Dashboard {
  windowDays: number;
  totals: {
    checks: number;
    cleared: number;
    understood: number;
    debt: number;
    open: number;
    /** Share of checks that needed no question, i.e. how rarely KnowShip interrupts. */
    silentRate: number;
  };
  areas: AreaRow[];
  /** One row per (week, outcome) for a stacked chart. */
  weekly: Array<{ week: string; outcome: 'Understood' | 'Debt' | 'Cleared'; count: number }>;
  hotspots: AreaRow[];
  recentDebt: Array<Pick<Check, 'id' | 'issueKey' | 'accountId' | 'area' | 'question' | 'createdAt'>>;
  hasDemoData: boolean;
}

const DAY_MS = 86_400_000;

/** Monday of the ISO week containing `iso`, as YYYY-MM-DD. */
export function weekStart(iso: string): string {
  const d = new Date(iso);
  const day = (d.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
  return monday.toISOString().slice(0, 10);
}

function riskOf(verifiers: number): AreaRow['risk'] {
  if (verifiers === 0) return 'unverified';
  if (verifiers === 1) return 'single-person';
  return 'shared';
}

export function buildDashboard(checks: Check[], understandings: Understanding[], now: Date, windowDays: number): Dashboard {
  const since = now.getTime() - windowDays * DAY_MS;
  const inWindow = checks.filter((c) => Date.parse(c.createdAt) >= since);
  const recentUnderstanding = understandings.filter((u) => Date.parse(u.lastVerifiedAt) >= since);

  const count = (status: Check['status']) => inWindow.filter((c) => c.status === status).length;
  const cleared = count('clear');

  const areaMap = new Map<string, AreaRow>();
  for (const c of inWindow) {
    const row = areaMap.get(c.area) ?? {
      area: c.area, checks: 0, understood: 0, debt: 0, open: 0, verifiers: 0, lastVerifiedAt: null, risk: 'unverified',
    };
    row.checks += 1;
    if (c.status === 'understood') row.understood += 1;
    if (c.status === 'debt') row.debt += 1;
    if (c.status === 'asked' || c.status === 'retry') row.open += 1;
    areaMap.set(c.area, row);
  }

  for (const row of areaMap.values()) {
    const people = recentUnderstanding.filter((u) => u.area === row.area);
    row.verifiers = new Set(people.map((u) => u.accountId)).size;
    row.lastVerifiedAt = people.map((u) => u.lastVerifiedAt).sort().pop() ?? null;
    row.risk = riskOf(row.verifiers);
  }

  // Only areas where questions were actually asked count towards understanding risk.
  const areas = [...areaMap.values()]
    .filter((a) => a.understood + a.debt + a.open > 0)
    .sort((a, b) => b.debt - a.debt || a.verifiers - b.verifiers || b.checks - a.checks);

  const weeklyMap = new Map<string, number>();
  const outcomeOf = (c: Check): Dashboard['weekly'][number]['outcome'] | null =>
    c.status === 'understood' ? 'Understood' : c.status === 'debt' ? 'Debt' : c.status === 'clear' ? 'Cleared' : null;
  for (const c of inWindow) {
    const outcome = outcomeOf(c);
    if (!outcome) continue;
    const key = `${weekStart(c.createdAt)}|${outcome}`;
    weeklyMap.set(key, (weeklyMap.get(key) ?? 0) + 1);
  }
  const weekly = [...weeklyMap.entries()]
    .map(([key, n]) => {
      const [week, outcome] = key.split('|') as [string, Dashboard['weekly'][number]['outcome']];
      return { week, outcome, count: n };
    })
    .sort((a, b) => a.week.localeCompare(b.week) || a.outcome.localeCompare(b.outcome));

  return {
    windowDays,
    totals: {
      checks: inWindow.length,
      cleared,
      understood: count('understood'),
      debt: count('debt'),
      open: inWindow.filter((c) => c.status === 'asked' || c.status === 'retry').length,
      silentRate: inWindow.length ? Math.round((cleared / inWindow.length) * 100) : 0,
    },
    areas,
    weekly,
    hotspots: areas.filter((a) => a.debt > 0 || a.risk !== 'shared').slice(0, 5),
    recentDebt: inWindow
      .filter((c) => c.status === 'debt')
      .slice(0, 10)
      .map(({ id, issueKey, accountId, area, question, createdAt }) => ({ id, issueKey, accountId, area, question, createdAt })),
    hasDemoData: checks.some((c) => c.demo),
  };
}
