import { CONFIG } from '../config';
import type { Policy } from '../domain/types';
import type { IssueContext } from '../repositories/jiraRepo';
import { AssessmentSchema, type Assessment } from './assessor';
import { callTool } from './llm';

const SYSTEM = `AI now writes many Jira stories and acceptance criteria. You check whether the human who owns a story
understands what it will cause before developers and QA build on it, and you write the single question that best checks that.

Score comprehension risk 0-100 by the consequence of the story author NOT understanding their story:
- 0-20   clear, small, self-contained: copy changes, obvious bug with expected behaviour stated.
- 21-49  ordinary feature work with contained impact and testable acceptance criteria.
- 50-74  changes behaviour users, other teams or systems rely on; vague or untestable acceptance criteria;
         unstated edge cases (existing data, permissions, errors, rollout); generic AI-sounding text that commits to little.
- 75-100 money, security, privacy, legal or irreversible effects, migrations of existing customers or data,
         or contradictory requirements.

Code-related team policy still applies: stories that touch the team's critical areas score at least 60.

The question goes to the story author (often a BA or PM), not a developer:
- About THIS story, answerable in one or two sentences, in product language, no code knowledge needed.
- Targets the riskiest gap: what happens to existing users or data, the failure case, who is affected, what "done" means.
- Does not contain or hint at the answer.

The consequence briefing (always write one):
- summary: what will behave differently for users or systems once this story ships.
- affected: who or what is impacted: user groups, other teams, integrations, reports, stored data.
- couldBreak: what development and QA will have to guess, and what goes wrong in production if they guess wrong.
- Concrete about THIS story. It must NOT answer the question or reveal the key points.

area: the product area the story belongs to. reasons: what in the story drives the score.`;

/** Same output shape as a code assessment, so story checks reuse the ledger, grading and UI. */
export function assessStory(input: { issue: IssueContext; policy: Policy; knownAreas: string[] }): Promise<Assessment> {
  const { issue, policy } = input;
  const user = [
    `Team policy — critical areas: ${policy.criticalAreas || '(none given)'}`,
    `Known areas in this product: ${input.knownAreas.join(', ') || '(none yet)'}`,
    `Jira issue ${issue.key}: ${issue.summary}`,
    `Story description and acceptance criteria:\n${issue.description.slice(0, 6000) || '(empty — no description written)'}`,
  ].join('\n\n');

  return callTool({
    model: CONFIG.assessModel,
    system: SYSTEM,
    user,
    toolName: 'record_assessment',
    toolDescription: 'Record the comprehension-risk assessment, briefing and question for this story.',
    schema: AssessmentSchema,
    maxTokens: 1400,
  });
}
