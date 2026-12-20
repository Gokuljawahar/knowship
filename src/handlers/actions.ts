/**
 * Rovo actions. The same functions are exposed as MCP tools via the rovo:mcp module.
 * Inputs come from an LLM, so they are validated; identity always comes from context.
 */
import { z } from 'zod';
import type { Result } from '../domain/types';
import { findWhoUnderstands, getIssueStatus, startCheck, startStoryCheck, submitAnswer } from '../services/checkService';
import { getDashboard } from '../services/dashboardService';

interface ActionContext {
  principal?: { accountId?: string };
  accountId?: string;
}

interface JiraActionContext {
  context?: { jira?: { issueKey?: string } };
}

const issueKeySchema = z.string().trim().min(2).max(255).transform((s) => s.toUpperCase());

const StartInput = z.object({
  issueKey: issueKeySchema,
  diff: z.string().min(1, 'Pass the output of `git diff` or the changed code.'),
  aiGenerated: z.boolean().optional().default(false),
  force: z.boolean().optional().default(false),
});

const AnswerInput = z.object({ checkId: z.string().min(1), answer: z.string() });
const IssueInput = z.object({ issueKey: issueKeySchema.optional() });
const QueryInput = z.object({ query: z.string().max(200).default('') });

const accountIdOf = (context: ActionContext): string | undefined => context.principal?.accountId ?? context.accountId;

/** Actions return plain objects; errors are returned, not thrown, so agents can relay them. */
function respond<T>(result: Result<T>): T | { error: string } {
  return result.ok ? result.data : { error: result.error };
}

function invalid(error: z.ZodError) {
  return { error: error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ') };
}

export async function startCheckAction(payload: unknown, context: ActionContext) {
  const accountId = accountIdOf(context);
  if (!accountId) return { error: 'Could not identify the user.' };
  const withIssue = { ...(payload as object), issueKey: (payload as { issueKey?: string })?.issueKey ?? (payload as JiraActionContext)?.context?.jira?.issueKey };
  const input = StartInput.safeParse(withIssue);
  if (!input.success) return invalid(input.error);
  const channel = (payload as JiraActionContext)?.context?.jira ? 'rovo' : 'mcp';
  return respond(await startCheck({ ...input.data, accountId, channel }));
}

export async function startStoryCheckAction(payload: unknown, context: ActionContext) {
  const accountId = accountIdOf(context);
  if (!accountId) return { error: 'Could not identify the user.' };
  const input = IssueInput.safeParse(payload ?? {});
  if (!input.success) return invalid(input.error);
  const issueKey = input.data.issueKey ?? (payload as JiraActionContext)?.context?.jira?.issueKey?.toUpperCase();
  if (!issueKey) return { error: 'Which Jira story? Pass issueKey.' };
  const channel = (payload as JiraActionContext)?.context?.jira ? 'rovo' : 'mcp';
  return respond(await startStoryCheck({ issueKey, accountId, channel, force: false }));
}

export async function submitAnswerAction(payload: unknown, context: ActionContext) {
  const accountId = accountIdOf(context);
  if (!accountId) return { error: 'Could not identify the user.' };
  const input = AnswerInput.safeParse(payload);
  if (!input.success) return invalid(input.error);
  return respond(await submitAnswer({ ...input.data, accountId }));
}

export async function getIssueStatusAction(payload: unknown) {
  const input = IssueInput.safeParse(payload);
  if (!input.success) return invalid(input.error);
  const issueKey = input.data.issueKey ?? (payload as JiraActionContext)?.context?.jira?.issueKey?.toUpperCase();
  if (!issueKey) return { error: 'Which Jira issue? Pass issueKey.' };
  return respond(await getIssueStatus(issueKey));
}

export async function whoUnderstandsAction(payload: unknown) {
  const input = QueryInput.safeParse(payload ?? {});
  if (!input.success) return invalid(input.error);
  return respond(await findWhoUnderstands(input.data.query));
}

/** Team-level view for agents: where is comprehension debt concentrated? */
export async function comprehensionDebtAction() {
  const dashboard = await getDashboard();
  const { totals, hotspots, windowDays } = dashboard;
  return {
    windowDays,
    totals,
    hotspots: hotspots.map(({ area, debt, verifiers, risk, lastVerifiedAt }) => ({ area, debt, verifiers, risk, lastVerifiedAt })),
    recentDebt: dashboard.recentDebt,
  };
}
