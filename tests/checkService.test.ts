import type { Check } from '../src/domain/types';

// Forge storage, Jira and the model are mocked: these tests cover the orchestration in checkService.
jest.mock('../src/repositories/checkRepo', () => ({
  getCheck: jest.fn(),
  saveCheck: jest.fn(),
  listChecksForIssue: jest.fn(),
  listChecksSince: jest.fn(),
  newCheckId: () => 'new-check',
}));
jest.mock('../src/repositories/jiraRepo', () => ({
  getIssueAsUser: jest.fn(),
  setIssueSummary: jest.fn(),
  getSiteUrl: jest.fn(async () => 'https://site.example'),
}));
jest.mock('../src/repositories/policyRepo', () => ({ getPolicy: jest.fn() }));
jest.mock('../src/repositories/understandingRepo', () => ({
  knownAreas: jest.fn(async () => []),
  recentAreasFor: jest.fn(async () => []),
  recordUnderstanding: jest.fn(),
  searchUnderstanding: jest.fn(),
}));
jest.mock('../src/integrations/teamworkGraph', () => ({ publishCheck: jest.fn() }));
jest.mock('../src/services/assessor', () => ({ assessChange: jest.fn() }));
jest.mock('../src/services/grader', () => ({ gradeAnswer: jest.fn() }));
jest.mock('../src/services/storyAssessor', () => ({ assessStory: jest.fn() }));

import { DEFAULT_POLICY } from '../src/config';
import { publishCheck } from '../src/integrations/teamworkGraph';
import { getCheck, listChecksForIssue, listChecksSince, saveCheck } from '../src/repositories/checkRepo';
import { getIssueAsUser, setIssueSummary } from '../src/repositories/jiraRepo';
import { getPolicy } from '../src/repositories/policyRepo';
import { recordUnderstanding } from '../src/repositories/understandingRepo';
import { assessChange } from '../src/services/assessor';
import { expireOpenChecks, startCheck, startStoryCheck, submitAnswer } from '../src/services/checkService';
import { assessStory } from '../src/services/storyAssessor';
import { gradeAnswer } from '../src/services/grader';

const m = <T extends (...args: never[]) => unknown>(fn: T) => fn as unknown as jest.Mock;

const check = (overrides: Partial<Check> = {}): Check => ({
  id: 'c1', issueKey: 'PAY-1', accountId: 'dev', channel: 'mcp',
  createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
  status: 'asked', area: 'payments', riskScore: 70, reasons: [], aiGenerated: true,
  diffStats: { files: 1, additions: 5, deletions: 1 },
  question: 'What if the webhook fires twice?', keyPoints: ['idempotency key'], concepts: [], attempts: [],
  ...overrides,
});

const startInput = { issueKey: 'PAY-1', diff: 'diff --git a/x b/x', aiGenerated: true, force: false, accountId: 'dev', channel: 'mcp' as const };
const assessment = (riskScore: number) => ({
  area: 'Payments', riskScore, reasons: ['touches billing'], concept: 'idempotency',
  question: 'What if the webhook fires twice?', keyPoints: ['idempotency key'],
  briefing: {
    summary: 'Webhook handler now retries failed charges.',
    affected: ['Payment provider webhooks'],
    couldBreak: ['Customers charged twice'],
  },
});

beforeEach(() => {
  jest.clearAllMocks();
  m(getPolicy).mockResolvedValue(DEFAULT_POLICY);
  m(getIssueAsUser).mockResolvedValue({ key: 'PAY-1', summary: 'Retry webhooks', description: '' });
  m(listChecksForIssue).mockResolvedValue([]);
});

describe('startCheck', () => {
  it('refuses issues the user cannot see', async () => {
    m(getIssueAsUser).mockResolvedValue(null);
    const res = await startCheck(startInput);
    expect(res.ok).toBe(false);
    expect(saveCheck).not.toHaveBeenCalled();
  });

  it('fails open when the model is unavailable', async () => {
    m(assessChange).mockRejectedValue(new Error('LLM down'));
    const res = await startCheck(startInput);
    expect(res).toMatchObject({ ok: true, data: { status: 'unassessed' } });
    expect(m(saveCheck).mock.calls[0][0].status).toBe('unassessed');
  });

  it('clears low-risk changes without a question', async () => {
    m(assessChange).mockResolvedValue(assessment(10));
    const res = await startCheck(startInput);
    expect(res).toMatchObject({ ok: true, data: { status: 'clear' } });
    expect(res.ok && res.data.question).toBeFalsy();
    expect(res.ok && res.data.briefing?.couldBreak).toEqual(['Customers charged twice']);
  });

  it('stores the consequence briefing and returns it with the question', async () => {
    m(assessChange).mockResolvedValue(assessment(80));
    const res = await startCheck(startInput);
    expect(res.ok && res.data.briefing?.summary).toBe('Webhook handler now retries failed charges.');
    expect(m(saveCheck).mock.calls[0][0].briefing.affected).toEqual(['Payment provider webhooks']);
  });

  it('asks one question on risky changes, without leaking key points', async () => {
    m(assessChange).mockResolvedValue(assessment(80));
    const res = await startCheck(startInput);
    expect(res).toMatchObject({ ok: true, data: { status: 'asked', question: 'What if the webhook fires twice?' } });
    expect(JSON.stringify(res)).not.toContain('idempotency key');
    expect(m(saveCheck).mock.calls[0][0]).toMatchObject({ area: 'payments', status: 'asked' });
    expect(setIssueSummary).toHaveBeenCalled();
  });

  it('asks on low risk when the developer forces it', async () => {
    m(assessChange).mockResolvedValue(assessment(5));
    const res = await startCheck({ ...startInput, force: true });
    expect(res).toMatchObject({ ok: true, data: { status: 'asked' } });
  });
});

describe('startStoryCheck', () => {
  it('checks the story itself and records it as a story check', async () => {
    m(assessStory).mockResolvedValue(assessment(70));
    const res = await startStoryCheck({ issueKey: 'PAY-1', accountId: 'ba', channel: 'jira', force: false });
    expect(res).toMatchObject({ ok: true, data: { status: 'asked', briefing: { summary: expect.any(String) } } });
    expect(assessChange).not.toHaveBeenCalled();
    expect(m(saveCheck).mock.calls[0][0]).toMatchObject({ kind: 'story', accountId: 'ba', area: 'payments' });
  });

  it('fails open for stories too', async () => {
    m(assessStory).mockRejectedValue(new Error('LLM down'));
    const res = await startStoryCheck({ issueKey: 'PAY-1', accountId: 'ba', channel: 'jira', force: false });
    expect(res).toMatchObject({ ok: true, data: { status: 'unassessed' } });
  });
});

describe('submitAnswer', () => {
  it('only lets the change author answer', async () => {
    m(getCheck).mockResolvedValue(check());
    const res = await submitAnswer({ checkId: 'c1', answer: 'x', accountId: 'someone-else' });
    expect(res.ok).toBe(false);
    expect(gradeAnswer).not.toHaveBeenCalled();
  });

  it('does not regrade a finished check', async () => {
    m(getCheck).mockResolvedValue(check({ status: 'understood' }));
    const res = await submitAnswer({ checkId: 'c1', answer: 'x', accountId: 'dev' });
    expect(res).toMatchObject({ ok: true, data: { status: 'understood' } });
    expect(gradeAnswer).not.toHaveBeenCalled();
    expect(saveCheck).not.toHaveBeenCalled();
  });

  it('records understanding on a covered answer', async () => {
    m(getCheck).mockResolvedValue(check());
    m(gradeAnswer).mockResolvedValue({ verdict: 'covered', feedback: 'Nice', concepts: ['idempotency'] });
    const res = await submitAnswer({ checkId: 'c1', answer: 'The key dedupes it', accountId: 'dev' });
    expect(res).toMatchObject({ ok: true, data: { status: 'understood' } });
    expect(recordUnderstanding).toHaveBeenCalledWith(expect.objectContaining({ accountId: 'dev', area: 'payments' }));
    expect(publishCheck).toHaveBeenCalled();
  });

  it('allows a retry, then logs debt and reveals key points', async () => {
    m(gradeAnswer).mockResolvedValue({ verdict: 'gap', feedback: 'Not quite', concepts: [] });
    m(getCheck).mockResolvedValue(check());
    const first = await submitAnswer({ checkId: 'c1', answer: 'no idea', accountId: 'dev' });
    expect(first).toMatchObject({ ok: true, data: { status: 'retry' } });

    m(getCheck).mockResolvedValue(m(saveCheck).mock.calls[0][0]);
    const second = await submitAnswer({ checkId: 'c1', answer: 'still no idea', accountId: 'dev' });
    expect(second).toMatchObject({ ok: true, data: { status: 'debt', whatGoodLooksLike: ['idempotency key'] } });
    expect(recordUnderstanding).not.toHaveBeenCalled();
  });

  it('logs debt on skip without calling the model', async () => {
    m(getCheck).mockResolvedValue(check());
    const res = await submitAnswer({ checkId: 'c1', answer: 'skip', accountId: 'dev' });
    expect(res).toMatchObject({ ok: true, data: { status: 'debt' } });
    expect(gradeAnswer).not.toHaveBeenCalled();
  });

  it('does not consume an attempt when grading fails', async () => {
    m(getCheck).mockResolvedValue(check());
    m(gradeAnswer).mockRejectedValue(new Error('LLM down'));
    const res = await submitAnswer({ checkId: 'c1', answer: 'answer', accountId: 'dev' });
    expect(res.ok).toBe(false);
    expect(saveCheck).not.toHaveBeenCalled();
  });
});

describe('expireOpenChecks', () => {
  const now = new Date('2026-12-02T12:00:00.000Z');

  it('turns open checks older than the expiry window into debt', async () => {
    m(listChecksSince).mockResolvedValue([
      check({ id: 'old-asked', updatedAt: '2026-12-01T10:00:00.000Z' }),
      check({ id: 'old-retry', status: 'retry', issueKey: 'PAY-2', updatedAt: '2026-12-01T09:00:00.000Z' }),
      check({ id: 'fresh', updatedAt: '2026-12-02T11:00:00.000Z' }),
      check({ id: 'done', status: 'understood', updatedAt: '2026-11-20T10:00:00.000Z' }),
      check({ id: 'demo', demo: true, updatedAt: '2026-11-20T10:00:00.000Z' }),
    ]);
    const res = await expireOpenChecks(now);
    expect(res).toEqual({ expired: 2, issues: ['PAY-1', 'PAY-2'] });
    const saved = m(saveCheck).mock.calls.map((c) => c[0] as Check);
    expect(saved.map((c) => c.id)).toEqual(['old-asked', 'old-retry']);
    expect(saved.every((c) => c.status === 'debt')).toBe(true);
    expect(setIssueSummary).toHaveBeenCalledTimes(2);
    expect(publishCheck).toHaveBeenCalledTimes(2);
  });

  it('does nothing when no check is stale', async () => {
    m(listChecksSince).mockResolvedValue([check({ updatedAt: '2026-12-02T11:30:00.000Z' })]);
    expect(await expireOpenChecks(now)).toEqual({ expired: 0, issues: [] });
    expect(saveCheck).not.toHaveBeenCalled();
  });
});
