import { chat } from '@forge/llm';
import { z } from 'zod';

export class LlmError extends Error {}

interface ToolCallRequest<S extends z.ZodType> {
  model: string;
  system: string;
  user: string;
  toolName: string;
  toolDescription: string;
  schema: S;
  maxTokens: number;
}

/**
 * Forces the model to answer through a single function call and validates the
 * arguments against a zod schema. Structured output instead of parsing text.
 */
export async function callTool<S extends z.ZodType>(req: ToolCallRequest<S>, retries = 1): Promise<z.infer<S>> {
  const { $schema: _ignored, ...parameters } = z.toJSONSchema(req.schema) as Record<string, unknown>;

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await chat({
        model: req.model,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user },
        ],
        tools: [{ type: 'function', function: { name: req.toolName, description: req.toolDescription, parameters } }],
        tool_choice: { type: 'function', function: { name: req.toolName } },
        max_completion_tokens: req.maxTokens,
      });

      const call = response.choices?.[0]?.message?.tool_calls?.find((c) => c.function.name === req.toolName);
      if (!call) throw new LlmError('Model did not return the expected tool call');

      const raw: unknown = typeof call.function.arguments === 'string'
        ? JSON.parse(call.function.arguments)
        : call.function.arguments;
      const parsed = req.schema.safeParse(raw);
      if (!parsed.success) throw new LlmError(`Invalid tool arguments: ${parsed.error.message}`);
      return parsed.data;
    } catch (err) {
      lastError = err;
      console.warn(`LLM ${req.toolName} attempt ${attempt + 1} failed`, err instanceof Error ? err.message : err);
    }
  }
  throw lastError instanceof LlmError ? lastError : new LlmError('Forge LLM unavailable');
}
