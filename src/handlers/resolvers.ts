import Resolver from '@forge/resolver';
import { publicView, summarizeIssue } from '../domain/checkFlow';
import { SAMPLE_DIFF } from '../domain/samples';
import { listChecksForIssue } from '../repositories/checkRepo';
import { getPolicy, savePolicy } from '../repositories/policyRepo';
import { startCheck, startStoryCheck, submitAnswer } from '../services/checkService';
import { clearDemoData, getDashboard, loadDemoData } from '../services/dashboardService';

const issueKeyOf = (extension: unknown): string => (extension as { issue: { key: string } }).issue.key;
const errorMessage = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong');

// ── Jira issue panel ────────────────────────────────────────────────────
const panel = new Resolver();

panel.define('getStatus', async ({ context }) => {
  const issueKey = issueKeyOf(context.extension);
  const checks = await listChecksForIssue(issueKey);
  return { issueKey, me: context.accountId, summary: summarizeIssue(checks), checks: checks.map(publicView) };
});

/** Lets anyone run a check from Jira with no coding-tool setup: paste a diff or use the sample. */
panel.define('startCheck', async ({ payload, context }) => {
  const { diff, useSample } = payload as { diff?: string; useSample?: boolean };
  const text = useSample ? SAMPLE_DIFF : (diff ?? '').trim();
  if (!text) return { ok: false, error: 'Paste a diff or the code you changed.' };
  return startCheck({
    issueKey: issueKeyOf(context.extension),
    diff: text,
    aiGenerated: false,
    force: Boolean(useSample),
    accountId: context.accountId as string,
    channel: 'jira',
  });
});

/** Checks the story itself (description + acceptance criteria) with whoever runs it, usually its author. */
panel.define('startStoryCheck', async ({ context }) => startStoryCheck({
  issueKey: issueKeyOf(context.extension),
  accountId: context.accountId as string,
  channel: 'jira',
  force: true,
}));

panel.define('submitAnswer', async ({ payload, context }) => {
  const { checkId, answer } = payload as { checkId: string; answer: string };
  return submitAnswer({ checkId, answer, accountId: context.accountId as string });
});

export const panelHandler = panel.getDefinitions();

// ── Comprehension debt dashboard ────────────────────────────────────────
const dashboard = new Resolver();

dashboard.define('getDashboard', async () => getDashboard());

dashboard.define('loadDemoData', async ({ context }) => {
  try {
    await loadDemoData(context.accountId as string);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
});

dashboard.define('clearDemoData', async () => {
  try {
    return { ok: true, removed: await clearDemoData() };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
});

export const dashboardHandler = dashboard.getDefinitions();

// ── Admin settings page (only Jira admins can open it) ──────────────────
const admin = new Resolver();

admin.define('getPolicy', async () => getPolicy());

admin.define('savePolicy', async ({ payload, context }) => {
  try {
    return { ok: true, policy: await savePolicy(payload, context.accountId as string) };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
});

export const adminHandler = admin.getDefinitions();
