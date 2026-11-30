import { buildDashboard, type Dashboard } from '../domain/dashboard';
import { buildDemoData } from '../domain/samples';
import { deleteDemoChecks, listChecksSince, saveCheck } from '../repositories/checkRepo';
import { getPolicy } from '../repositories/policyRepo';
import {
  deleteDemoUnderstanding, listUnderstandingSince, saveDemoUnderstanding,
} from '../repositories/understandingRepo';

/** The dashboard always looks back at least 30 days, or the team's familiarity window if longer. */
async function windowDays(): Promise<number> {
  const policy = await getPolicy();
  return Math.max(30, policy.familiarityWindowDays);
}

export async function getDashboard(now = new Date()): Promise<Dashboard> {
  const days = await windowDays();
  const since = new Date(now.getTime() - days * 86_400_000).toISOString();
  const [checks, understandings] = await Promise.all([listChecksSince(since), listUnderstandingSince(since)]);
  return buildDashboard(checks, understandings, now, days);
}

export async function loadDemoData(accountId: string): Promise<void> {
  const { checks, understandings } = buildDemoData(accountId, new Date());
  await Promise.all(checks.map(saveCheck));
  await saveDemoUnderstanding(understandings);
}

export async function clearDemoData(): Promise<{ checks: number; understandings: number }> {
  const [checks, understandings] = await Promise.all([deleteDemoChecks(), deleteDemoUnderstanding()]);
  return { checks, understandings };
}
