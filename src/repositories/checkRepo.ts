import { kvs, Filter, FilterConditions, Sort, WhereConditions } from '@forge/kvs';
import { CONFIG } from '../config';
import type { Check } from '../domain/types';

const ENTITY = 'knowship-check';
const store = () => kvs.entity<Check>(ENTITY);
const PAGE_SIZE = 100;

export const newCheckId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export async function saveCheck(check: Check): Promise<void> {
  await store().set(check.id, check);
}

export async function getCheck(id: string): Promise<Check | undefined> {
  return store().get(id);
}

/** Newest first, via the by-issue index (partition: issueKey, range: createdAt). */
export async function listChecksForIssue(issueKey: string, limit: number = CONFIG.issueHistoryLimit): Promise<Check[]> {
  const page = await store()
    .query()
    .index('by-issue', { partition: [issueKey] })
    .sort(Sort.DESC)
    .limit(limit)
    .getMany();
  return page.results.map((r) => r.value);
}

/** All checks created since a date, newest first, via the by-created index. Paged, capped at `max`. */
export async function listChecksSince(sinceIso: string, max = 1000): Promise<Check[]> {
  const out: Check[] = [];
  let cursor: string | undefined;
  do {
    let query = store().query().index('by-created').where(WhereConditions.greaterThan(sinceIso)).sort(Sort.DESC).limit(PAGE_SIZE);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    out.push(...page.results.map((r) => r.value));
    cursor = page.nextCursor;
  } while (cursor && out.length < max);
  return out.slice(0, max);
}

export async function deleteDemoChecks(): Promise<number> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    let query = store()
      .query()
      .index('by-created')
      .filters(new Filter<Check>().and('demo', FilterConditions.equalTo(true)))
      .limit(PAGE_SIZE);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    keys.push(...page.results.map((r) => r.key));
    cursor = page.nextCursor;
  } while (cursor);
  // Delete only after paging finishes: deleting mid-scan can move the cursor and skip records.
  await Promise.all(keys.map((key) => store().delete(key)));
  return keys.length;
}
