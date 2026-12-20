import type { Policy, Strictness } from './domain/types';

export const CONFIG = {
  /** Forge LLM models (Atlassian-hosted). */
  assessModel: 'claude-sonnet-5-5',
  gradeModel: 'claude-haiku-5-5',
  /** Characters of diff sent to the model; the rest is summarised as file stats. */
  maxDiffChars: 24_000,
  /** Answers allowed before an unanswered check becomes comprehension debt. */
  maxAttempts: 2,
  /** Checks kept per issue in the panel and API. */
  issueHistoryLimit: 50,
  /** Known areas offered to the model so names stay consistent across checks. */
  knownAreasLimit: 60,
  /** Hours an unanswered question stays open before it is logged as comprehension debt. */
  openCheckExpiryHours: 24,
  /** How far back the hourly expiry job looks for open checks. */
  expiryScanDays: 30,
} as const;

/** Minimum risk score (0-100) at which a developer is asked a question. */
export const ASK_THRESHOLD: Record<Strictness, number> = {
  relaxed: 70,
  balanced: 50,
  strict: 30,
};

export const DEFAULT_POLICY: Policy = {
  strictness: 'balanced',
  criticalAreas:
    'Authentication, authorisation and session handling. Payments and billing. ' +
    'Database schema changes and migrations. Anything that changes a public API contract.',
  ignoredAreas: 'Generated code, snapshots, documentation and formatting-only changes.',
  familiarityWindowDays: 30,
};
