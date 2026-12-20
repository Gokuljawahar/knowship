import { z } from 'zod';
import { CONFIG } from '../config';
import { callTool } from './llm';

export const GradeSchema = z.object({
  verdict: z.enum(['covered', 'partial', 'gap']),
  feedback: z.string().min(1).max(700)
    .describe('2-3 sentences to the author: what was right, and a concrete explanation of anything missed.'),
  concepts: z.array(z.string().max(60)).max(3)
    .describe('Engineering concepts the author demonstrated or has now been taught.'),
});
export type Grade = z.infer<typeof GradeSchema>;

const SYSTEM = `You grade a person's answer to a question about their own work: a code change, or a Jira story they wrote.
Be strict and kind.
- covered: identifies the real risk or reason AND its consequence or how the code handles it. Wording need not match.
- partial: a correct idea, but missing the consequence, the reason, or a key point.
- gap: vague, wrong, missing, "should be fine", "I don't know", or off-topic.
Feedback teaches: if anything is missing, explain it concretely so the developer learns it now. No emojis.`;

export function gradeAnswer(input: { question: string; keyPoints: string[]; answer: string }): Promise<Grade> {
  return callTool({
    model: CONFIG.gradeModel,
    system: SYSTEM,
    user: `Question: ${input.question}\nA good answer covers: ${input.keyPoints.join(' | ')}\nDeveloper's answer: ${input.answer.slice(0, 3000)}`,
    toolName: 'record_grade',
    toolDescription: 'Record the grade and feedback for the answer.',
    schema: GradeSchema,
    maxTokens: 500,
  });
}
