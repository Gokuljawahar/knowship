import { kvs } from '@forge/kvs';
import { z } from 'zod';
import { DEFAULT_POLICY } from '../config';
import type { Policy } from '../domain/types';

const KEY = 'knowship:policy';

export const PolicyInputSchema = z.object({
  strictness: z.enum(['relaxed', 'balanced', 'strict']),
  criticalAreas: z.string().max(2000),
  ignoredAreas: z.string().max(2000),
  familiarityWindowDays: z.number().int().min(0).max(365),
});

export async function getPolicy(): Promise<Policy> {
  const stored = await kvs.get<Policy>(KEY);
  return { ...DEFAULT_POLICY, ...(stored ?? {}) };
}

export async function savePolicy(input: unknown, accountId: string): Promise<Policy> {
  const parsed = PolicyInputSchema.parse(input);
  const policy: Policy = { ...parsed, updatedAt: new Date().toISOString(), updatedBy: accountId };
  await kvs.set(KEY, policy);
  return policy;
}
