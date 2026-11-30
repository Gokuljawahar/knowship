import { z } from 'zod';

const chat = jest.fn();
jest.mock('@forge/llm', () => ({ chat: (...args: unknown[]) => chat(...args) }));

import { callTool, LlmError } from '../src/services/llm';
import { AssessmentSchema } from '../src/services/assessor';
import { GradeSchema } from '../src/services/grader';

const schema = z.object({ verdict: z.enum(['covered', 'gap']), feedback: z.string() });
const request = {
  model: 'test-model',
  system: 'sys',
  user: 'user',
  toolName: 'record_grade',
  toolDescription: 'desc',
  schema,
  maxTokens: 100,
};

const toolResponse = (args: unknown) => ({
  choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: '', tool_calls: [
    { id: '1', type: 'function', index: 0, function: { name: 'record_grade', arguments: args } },
  ] } }],
});

beforeEach(() => chat.mockReset());
jest.spyOn(console, 'warn').mockImplementation(() => undefined);

describe('callTool', () => {
  it('returns validated tool arguments and forces the tool', async () => {
    chat.mockResolvedValue(toolResponse({ verdict: 'covered', feedback: 'Good' }));
    await expect(callTool(request)).resolves.toEqual({ verdict: 'covered', feedback: 'Good' });

    const sent = chat.mock.calls[0][0];
    expect(sent.tool_choice).toEqual({ type: 'function', function: { name: 'record_grade' } });
    expect(sent.tools[0].function.parameters).not.toHaveProperty('$schema');
    expect(sent.tools[0].function.parameters.properties).toHaveProperty('verdict');
  });

  it('accepts arguments returned as a JSON string', async () => {
    chat.mockResolvedValue(toolResponse(JSON.stringify({ verdict: 'gap', feedback: 'Missed it' })));
    await expect(callTool(request)).resolves.toEqual({ verdict: 'gap', feedback: 'Missed it' });
  });

  it('retries once, then throws LlmError on invalid arguments', async () => {
    chat.mockResolvedValue(toolResponse({ verdict: 'maybe' }));
    await expect(callTool(request)).rejects.toBeInstanceOf(LlmError);
    expect(chat).toHaveBeenCalledTimes(2);
  });

  it('recovers when the retry succeeds', async () => {
    chat
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(toolResponse({ verdict: 'covered', feedback: 'ok' }));
    await expect(callTool(request)).resolves.toMatchObject({ verdict: 'covered' });
  });
});

describe('tool schemas', () => {
  it.each([['assessment', AssessmentSchema], ['grade', GradeSchema]])('%s schema converts to JSON Schema', (_name, s) => {
    const json = z.toJSONSchema(s) as { type: string; required: string[] };
    expect(json.type).toBe('object');
    expect(json.required.length).toBeGreaterThan(0);
  });

  it('rejects an out-of-range risk score', () => {
    const result = AssessmentSchema.safeParse({
      riskScore: 140, reasons: ['x'], area: 'auth', question: 'What happens when the token expires?', keyPoints: ['a'], concept: 'auth',
    });
    expect(result.success).toBe(false);
  });
});
