import { ASK_THRESHOLD } from '../config';
import type { Check, CheckStatus, IssueSummary, Strictness, Verdict } from './types';

const OPEN: ReadonlySet<CheckStatus> = new Set(['asked', 'retry']);
const FINISHED: ReadonlySet<CheckStatus> = new Set(['understood', 'debt', 'clear', 'unassessed']);

export const isOpen = (status: CheckStatus): boolean => OPEN.has(status);
export const isFinished = (status: CheckStatus): boolean => FINISHED.has(status);

/** The only place the ask/skip decision is made: model judges, policy decides. */
export function shouldAsk(riskScore: number, strictness: Strictness, force: boolean): boolean {
  return force || riskScore >= ASK_THRESHOLD[strictness];
}

export function isSkip(answer: string): boolean {
  const normalised = answer.trim().toLowerCase();
  return normalised === '' || normalised === 'skip' || normalised === 'skip.';
}

/** Status after an answer has been graded. `attempts` includes the new attempt. */
export function nextStatus(verdict: Verdict, skipped: boolean, attempts: number, maxAttempts: number): CheckStatus {
  if (!skipped && verdict === 'covered') return 'understood';
  if (skipped || attempts >= maxAttempts) return 'debt';
  return 'retry';
}

/** An open check untouched for `expiryHours` becomes debt: a missed question is made visible, never a gate. */
export function isExpired(check: Check, nowMs: number, expiryHours: number): boolean {
  return isOpen(check.status) && nowMs - Date.parse(check.updatedAt) >= expiryHours * 3_600_000;
}

export function summarizeIssue(checks: Check[]): IssueSummary {
  const count = (status: CheckStatus) => checks.filter((c) => c.status === status).length;
  const open = checks.filter((c) => isOpen(c.status)).length;
  const debtCount = count('debt');
  const understood = count('understood');

  let status: IssueSummary['status'] = 'none';
  if (debtCount > 0) status = 'debt';
  else if (open > 0) status = 'pending';
  else if (understood > 0) status = 'understood';
  else if (checks.length > 0) status = 'clear';

  return { status, open, understood, debtCount, total: checks.length, lastCheckAt: checks[0]?.createdAt ?? null };
}

/** What clients may see. Key points stay hidden until the check is finished. */
export function publicView(check: Check) {
  const finished = isFinished(check.status);
  return {
    checkId: check.id,
    issueKey: check.issueKey,
    accountId: check.accountId,
    channel: check.channel,
    createdAt: check.createdAt,
    status: check.status,
    area: check.area,
    riskScore: check.riskScore,
    reasons: check.reasons,
    question: check.question || null,
    attempts: check.attempts.map(({ verdict, feedback, at }) => ({ verdict, feedback, at })),
    concepts: check.concepts,
    briefing: check.briefing ?? null,
    kind: check.kind ?? 'code',
    whatGoodLooksLike: finished ? check.keyPoints : [],
  };
}

export type PublicCheck = ReturnType<typeof publicView>;
