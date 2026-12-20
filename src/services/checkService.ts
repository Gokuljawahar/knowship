import { CONFIG } from '../config';
import { isExpired, isOpen, isSkip, nextStatus, publicView, shouldAsk, summarizeIssue, type PublicCheck } from '../domain/checkFlow';
import { summarizeDiff } from '../domain/diff';
import { toSlug } from '../domain/slug';
import { fail, ok, type Briefing, type Channel, type Check, type IssueSummary, type Policy, type Result, type Understanding } from '../domain/types';
import { publishCheck } from '../integrations/teamworkGraph';
import { getCheck, listChecksForIssue, listChecksSince, newCheckId, saveCheck } from '../repositories/checkRepo';
import { getIssueAsUser, getSiteUrl, setIssueSummary } from '../repositories/jiraRepo';
import { getPolicy } from '../repositories/policyRepo';
import { knownAreas, recentAreasFor, recordUnderstanding, searchUnderstanding } from '../repositories/understandingRepo';
import { assessChange, type Assessment } from './assessor';
import { assessStory } from './storyAssessor';
import { gradeAnswer } from './grader';

export interface StartCheckInput {
  issueKey: string;
  diff: string;
  aiGenerated: boolean;
  force: boolean;
  accountId: string;
  channel: Channel;
}

export interface StartCheckOutput {
  checkId: string;
  status: Check['status'];
  message: string;
  riskScore?: number;
  reasons?: string[];
  briefing?: Briefing;
  question?: string;
  instructions?: string;
}

export interface AnswerOutput {
  checkId: string;
  status: Check['status'];
  verdict?: string;
  feedback?: string;
  whatGoodLooksLike?: string[];
  concepts: string[];
  message: string;
  issueStatus: IssueSummary['status'];
}

const RELAY_INSTRUCTIONS =
  'First show the consequence briefing (summary, affected, could break) as written. Then show this question to the developer exactly as written and wait for THEIR answer. ' +
  'Do not answer it yourself or give hints. Then call submit-knowship-answer with their words.';

async function refreshIssue(issueKey: string): Promise<IssueSummary> {
  const summary = summarizeIssue(await listChecksForIssue(issueKey));
  await setIssueSummary(issueKey, summary);
  return summary;
}

function newCheck(input: StartCheckInput, stats: Check['diffStats']): Check {
  const now = new Date().toISOString();
  return {
    id: newCheckId(),
    issueKey: input.issueKey,
    accountId: input.accountId,
    channel: input.channel,
    createdAt: now,
    updatedAt: now,
    status: 'unassessed',
    area: 'general',
    riskScore: 0,
    reasons: [],
    aiGenerated: input.aiGenerated,
    diffStats: stats,
    question: '',
    keyPoints: [],
    concepts: [],
    attempts: [],
  };
}

export async function startCheck(input: StartCheckInput): Promise<Result<StartCheckOutput>> {
  const issue = await getIssueAsUser(input.issueKey);
  if (!issue) return fail(`Issue ${input.issueKey} was not found, or you don't have permission to view it.`);

  const diff = summarizeDiff(input.diff, CONFIG.maxDiffChars);
  const policy = await getPolicy();
  const [areas, recent] = await Promise.all([
    knownAreas(),
    recentAreasFor(input.accountId, policy.familiarityWindowDays),
  ]);
  const check = newCheck(input, diff.stats);
  return runAssessment(check, policy, input.force, 'change', () => assessChange({
    diff, issue, policy, aiGenerated: input.aiGenerated, knownAreas: areas, recentlyVerifiedAreas: recent,
  }));
}

/**
 * Checks the story itself: an issue's description and acceptance criteria, often AI-written,
 * with the person who wrote or owns it. Same ledger, grading and debt rules as code checks.
 */
export async function startStoryCheck(input: {
  issueKey: string; accountId: string; channel: Channel; force: boolean;
}): Promise<Result<StartCheckOutput>> {
  const issue = await getIssueAsUser(input.issueKey);
  if (!issue) return fail(`Issue ${input.issueKey} was not found, or you don't have permission to view it.`);
  const policy = await getPolicy();
  const check: Check = {
    ...newCheck({ ...input, diff: '', aiGenerated: false }, { files: 0, additions: 0, deletions: 0 }),
    kind: 'story',
  };
  return runAssessment(check, policy, input.force, 'story', async () => assessStory({ issue, policy, knownAreas: await knownAreas() }));
}

async function runAssessment(
  check: Check, policy: Policy, force: boolean, noun: 'change' | 'story', assess: () => Promise<Assessment>,
): Promise<Result<StartCheckOutput>> {
  let assessment: Assessment;
  try {
    assessment = await assess();
  } catch {
    // Fail open: never block anyone because the model is unavailable.
    await saveCheck(check);
    await refreshIssue(check.issueKey);
    return ok({ checkId: check.id, status: check.status, message: `KnowShip could not assess this ${noun} right now. Nothing is blocked.` });
  }

  Object.assign(check, {
    area: toSlug(assessment.area),
    riskScore: assessment.riskScore,
    reasons: assessment.reasons,
    concepts: assessment.concept ? [assessment.concept] : [],
    briefing: assessment.briefing,
  });

  if (!shouldAsk(assessment.riskScore, policy.strictness, force)) {
    check.status = 'clear';
    await saveCheck(check);
    await refreshIssue(check.issueKey);
    return ok({
      checkId: check.id, status: check.status, riskScore: check.riskScore, reasons: check.reasons,
      briefing: check.briefing,
      message: `Low-risk ${noun} — no question needed ✅`,
    });
  }

  Object.assign(check, { status: 'asked', question: assessment.question, keyPoints: assessment.keyPoints });
  await saveCheck(check);
  await refreshIssue(check.issueKey);
  return ok({
    checkId: check.id, status: check.status, riskScore: check.riskScore, reasons: check.reasons,
    briefing: check.briefing, question: check.question, instructions: RELAY_INSTRUCTIONS,
    message: noun === 'story' ? 'One quick question before this story goes to development.' : 'One quick question before you ship.',
  });
}

const STATUS_MESSAGE: Partial<Record<Check['status'], string>> = {
  understood: 'Understood ✅',
  retry: 'Not quite — one more try. Answer again, or say "skip" to log it as comprehension debt.',
  debt: 'Logged as comprehension debt. Nothing is blocked — review the explanation when you can.',
};

export async function submitAnswer(input: { checkId: string; answer: string; accountId: string }): Promise<Result<AnswerOutput>> {
  const check = await getCheck(input.checkId);
  if (!check) return fail(`No KnowShip check with id ${input.checkId}.`);
  if (check.accountId !== input.accountId) return fail('Only the developer who made this change can answer its question.');
  if (!isOpen(check.status)) {
    return ok({
      checkId: check.id, status: check.status, concepts: check.concepts,
      message: `This check is already finished (${check.status}).`,
      issueStatus: summarizeIssue(await listChecksForIssue(check.issueKey)).status,
    });
  }

  const skipped = isSkip(input.answer);
  const now = new Date().toISOString();
  let verdict: 'covered' | 'partial' | 'gap' = 'gap';
  let feedback = 'Skipped — logged as comprehension debt so the team knows this area could use a walkthrough.';
  let concepts: string[] = [];

  if (!skipped) {
    try {
      ({ verdict, feedback, concepts } = await gradeAnswer({ question: check.question, keyPoints: check.keyPoints, answer: input.answer }));
    } catch {
      return fail('KnowShip could not grade the answer right now. Please try again in a moment.');
    }
  }

  check.attempts.push({ answer: skipped ? '(skipped)' : input.answer.trim(), verdict, feedback, at: now });
  check.concepts = [...new Set([...check.concepts, ...concepts])].slice(0, 5);
  check.status = nextStatus(verdict, skipped, check.attempts.length, CONFIG.maxAttempts);
  check.updatedAt = now;
  await saveCheck(check);

  const summary = await refreshIssue(check.issueKey);
  if (check.status === 'understood') {
    await recordUnderstanding({ accountId: check.accountId, area: check.area, concepts: check.concepts, issueKey: check.issueKey });
  }
  if (check.status === 'understood' || check.status === 'debt') {
    await publishCheck(check, await getSiteUrl());
  }

  return ok({
    checkId: check.id,
    status: check.status,
    verdict,
    feedback,
    whatGoodLooksLike: check.status === 'debt' ? check.keyPoints : undefined,
    concepts: check.concepts,
    message: STATUS_MESSAGE[check.status] ?? '',
    issueStatus: summary.status,
  });
}

/**
 * Turns questions nobody answered into visible comprehension debt, so walking away
 * from a question is never a silent pass. Run hourly by a scheduled trigger.
 */
export async function expireOpenChecks(now = new Date()): Promise<{ expired: number; issues: string[] }> {
  const since = new Date(now.getTime() - CONFIG.expiryScanDays * 86_400_000).toISOString();
  const stale = (await listChecksSince(since, 5000))
    .filter((c) => !c.demo && isExpired(c, now.getTime(), CONFIG.openCheckExpiryHours));
  if (!stale.length) return { expired: 0, issues: [] };

  const siteUrl = await getSiteUrl();
  const at = now.toISOString();
  for (const check of stale) {
    check.status = 'debt';
    check.updatedAt = at;
    await saveCheck(check);
    await publishCheck(check, siteUrl);
  }

  const issues = [...new Set(stale.map((c) => c.issueKey))];
  for (const issueKey of issues) await refreshIssue(issueKey);
  return { expired: stale.length, issues };
}

export async function getIssueStatus(issueKey: string): Promise<Result<{ issueKey: string; summary: IssueSummary; checks: PublicCheck[] }>> {
  if (!(await getIssueAsUser(issueKey))) return fail(`Issue ${issueKey} was not found, or you can't view it.`);
  const checks = await listChecksForIssue(issueKey);
  return ok({ issueKey, summary: summarizeIssue(checks), checks: checks.map(publicView) });
}

export async function findWhoUnderstands(query: string): Promise<Result<{ query: string; people: Understanding[]; message?: string }>> {
  const people = await searchUnderstanding(query);
  return ok({
    query,
    people,
    message: people.length ? undefined : 'Nobody has verified understanding of this yet — it may be carrying comprehension debt.',
  });
}
