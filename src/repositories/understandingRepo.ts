import { kvs, Filter, FilterConditions, Sort, WhereConditions } from '@forge/kvs';
import { CONFIG } from '../config';
import type { Understanding } from '../domain/types';

const ENTITY = 'knowship-understanding';
const store = () => kvs.entity<Understanding>(ENTITY);
const keyOf = (accountId: string, area: string) => `${accountId}::${area}`;

export async function recordUnderstanding(input: {
  accountId: string;
  area: string;
  concepts: string[];
  issueKey: string;
}): Promise<Understanding> {
  const existing = await store().get(keyOf(input.accountId, input.area));
  const concepts = [...new Set([...input.concepts, ...(existing?.concepts ?? [])])].slice(0, 15);
  const record: Understanding = {
    accountId: input.accountId,
    area: input.area,
    concepts,
    searchText: `${input.area} ${concepts.join(' ')}`.toLowerCase(),
    passes: (existing?.passes ?? 0) + 1,
    lastVerifiedAt: new Date().toISOString(),
    issues: [...new Set([input.issueKey, ...(existing?.issues ?? [])])].slice(0, 10),
  };
  await store().set(keyOf(input.accountId, input.area), record);
  return record;
}

/** Areas this person verified within the window (by-account index). */
export async function recentAreasFor(accountId: string, windowDays: number): Promise<string[]> {
  const since = new Date(Date.now() - windowDays * 86_400_000).toISOString();
  const page = await store()
    .query()
    .index('by-account', { partition: [accountId] })
    .where(WhereConditions.greaterThan(since))
    .limit(20)
    .getMany();
  return page.results.map((r) => r.value.area);
}

/** Distinct area names seen recently, so the model reuses consistent names. */
export async function knownAreas(): Promise<string[]> {
  const page = await store().query().index('by-recent').sort(Sort.DESC).limit(100).getMany();
  return [...new Set(page.results.map((r) => r.value.area))].slice(0, CONFIG.knownAreasLimit);
}

/** People who verified understanding of an area or concept, most recent first. */
export async function searchUnderstanding(query: string, limit = 20): Promise<Understanding[]> {
  const term = query.trim().toLowerCase();
  let builder = store().query().index('by-recent').sort(Sort.DESC).limit(limit);
  if (term) builder = builder.filters(new Filter<Understanding>().or('searchText', FilterConditions.contains(term)));
  const page = await builder.getMany();
  return page.results.map((r) => r.value);
}

/** Understanding records verified since a date (by-recent index). */
export async function listUnderstandingSince(sinceIso: string, max = 1000): Promise<Understanding[]> {
  const out: Understanding[] = [];
  let cursor: string | undefined;
  do {
    let query = store().query().index('by-recent').where(WhereConditions.greaterThan(sinceIso)).sort(Sort.DESC).limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    out.push(...page.results.map((r) => r.value));
    cursor = page.nextCursor;
  } while (cursor && out.length < max);
  return out.slice(0, max);
}

/** Demo records use their own key space so they never overwrite real understanding. */
export async function saveDemoUnderstanding(records: Understanding[]): Promise<void> {
  await Promise.all(records.map((r) => store().set(`demo::${keyOf(r.accountId, r.area)}`, r)));
}

export async function deleteDemoUnderstanding(): Promise<number> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    let query = store()
      .query()
      .index('by-recent')
      .filters(new Filter<Understanding>().and('demo', FilterConditions.equalTo(true)))
      .limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    keys.push(...page.results.map((r) => r.key));
    cursor = page.nextCursor;
  } while (cursor);
  // Delete only after paging finishes: deleting mid-scan can move the cursor and skip records.
  await Promise.all(keys.map((key) => store().delete(key)));
  return keys.length;
}
