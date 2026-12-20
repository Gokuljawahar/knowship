import { z } from 'zod';
import { CONFIG } from '../config';
import { describeFiles, type DiffSummary } from '../domain/diff';
import type { Policy } from '../domain/types';
import type { IssueContext } from '../repositories/jiraRepo';
import { callTool } from './llm';

export const AssessmentSchema = z.object({
  riskScore: z.number().int().min(0).max(100)
    .describe('Comprehension risk, 0-100, using the rubric in the instructions.'),
  reasons: z.array(z.string().max(160)).min(1).max(4)
    .describe('Short, specific reasons for the score, each naming what in the change drives it.'),
  area: z.string().min(2).max(60)
    .describe('Short name for the part of the system this change belongs to. Reuse a known area when one fits.'),
  question: z.string().min(10).max(400)
    .describe('ONE question for the author about the riskiest aspect of this change.'),
  keyPoints: z.array(z.string().max(200)).min(1).max(3)
    .describe('What a good answer must cover. Never shown to the author before they answer.'),
  concept: z.string().max(60)
    .describe('The engineering concept the question exercises, 2-4 words.'),
  briefing: z.object({
    summary: z.string().min(10).max(300)
      .describe('What behaves differently after this change, in one or two plain sentences.'),
    affected: z.array(z.string().max(120)).min(1).max(3)
      .describe('Who or what is affected: callers, clients, stored data, users, background jobs.'),
    couldBreak: z.array(z.string().max(160)).min(1).max(3)
      .describe('Concrete things that could go wrong in production because of this change.'),
  }).describe('Consequence briefing shown to the author BEFORE the question. Must not answer the question.'),
});
export type Assessment = z.infer<typeof AssessmentSchema>;

const SYSTEM = `You assess how important it is that the human author of a code change can explain it
before it ships, and you write the single question that best checks that.

Score comprehension risk 0-100 by the consequence of the author NOT understanding the change:
- 0-20   cosmetic or mechanical: formatting, renames, copy, docs, tests only, dependency bumps with no API change.
- 21-49  ordinary logic with a contained blast radius.
- 50-74  behaviour that other code or users rely on: API/contract changes, error handling, state, concurrency,
         data shape, caching, retries, anything that is easy to get subtly wrong.
- 75-100 security, money, data integrity or irreversible operations, or a large change mostly written by AI.

Adjust using the team policy. Code matching the team's critical areas scores at least 60.
Code matching the team's ignored areas scores at most 20 unless it clearly changes behaviour.
If the author recently verified understanding of the same area, lower the score by about 15.
Judge the actual behaviour change, not file names alone. Work for any language or repository layout.

The question:
- Is about THIS change and answerable in one or two sentences.
- Targets the riskiest behaviour: failure modes, edge cases, effect on callers, why this approach.
- Cannot be answered by reading a single line aloud. No trivia. Does not contain or hint at the answer.

The consequence briefing (always write one, even for low-risk changes):
- Explains, in plain language a reviewer would understand, what behaves differently after this change,
  who or what depends on that behaviour, and what could realistically break in production.
- Is concrete about THIS change: name the endpoint, field, job, or caller. No generic advice.
- Points at consequences without explaining them away: it must NOT contain the answer to the question
  or the key points. Say "clients that refresh tokens on 401 are affected", not why or how they react.`;

export interface AssessInput {
  diff: DiffSummary;
  issue: IssueContext;
  policy: Policy;
  aiGenerated: boolean;
  knownAreas: string[];
  recentlyVerifiedAreas: string[];
}

export function assessChange(input: AssessInput): Promise<Assessment> {
  const { diff, issue, policy } = input;
  const user = [
    `Team policy — critical areas: ${policy.criticalAreas || '(none given)'}`,
    `Team policy — ignored areas: ${policy.ignoredAreas || '(none given)'}`,
    `Known areas in this codebase: ${input.knownAreas.join(', ') || '(none yet)'}`,
    `Areas this author verified recently: ${input.recentlyVerifiedAreas.join(', ') || '(none)'}`,
    `Mostly AI-generated: ${input.aiGenerated ? 'yes' : 'no / unknown'}`,
    `Jira issue ${issue.key}: ${issue.summary}`,
    issue.description ? `Issue description:\n${issue.description.slice(0, 1500)}` : '',
    `Files (${diff.stats.files} files, +${diff.stats.additions} -${diff.stats.deletions}):\n${describeFiles(diff.files)}`,
    `Change:\n${diff.excerpt}`,
  ].filter(Boolean).join('\n\n');

  return callTool({
    model: CONFIG.assessModel,
    system: SYSTEM,
    user,
    toolName: 'record_assessment',
    toolDescription: 'Record the comprehension-risk assessment and the question for this change.',
    schema: AssessmentSchema,
    maxTokens: 1400,
  });
}
