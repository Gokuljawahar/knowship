export type Strictness = 'relaxed' | 'balanced' | 'strict';

/** Team policy, edited by a Jira admin on the KnowShip settings page. */
export interface Policy {
  strictness: Strictness;
  /** Plain-English description of code the team considers critical. */
  criticalAreas: string;
  /** Plain-English description of code that never needs a check. */
  ignoredAreas: string;
  /** A recent verified understanding of the same area lowers the risk. */
  familiarityWindowDays: number;
  updatedAt?: string;
  updatedBy?: string;
}

export type Channel = 'mcp' | 'rovo' | 'jira';

/** code: a developer's change. story: an issue's description and acceptance criteria, checked with its author. */
export type CheckKind = 'code' | 'story';

/**
 * clear       low risk, no question asked
 * unassessed  the model was unavailable; nothing blocked, nothing recorded as debt
 * asked       question open, no answer yet
 * retry       first answer missed something; one more try allowed
 * understood  developer showed understanding
 * debt        skipped or still missed after the last attempt
 */
export type CheckStatus = 'clear' | 'unassessed' | 'asked' | 'retry' | 'understood' | 'debt';

export type Verdict = 'covered' | 'partial' | 'gap';

export interface Attempt {
  answer: string;
  verdict: Verdict;
  feedback: string;
  at: string;
}

export interface DiffStats {
  files: number;
  additions: number;
  deletions: number;
}

/** Plain-language consequences of a change, shown before the question. Never contains the answer. */
export interface Briefing {
  /** What behaves differently after this change, in one or two sentences. */
  summary: string;
  /** Who or what is affected: callers, clients, data, users, jobs. */
  affected: string[];
  /** What could go wrong in production if the change is misunderstood. */
  couldBreak: string[];
}

export interface Check {
  id: string;
  issueKey: string;
  accountId: string;
  channel: Channel;
  createdAt: string;
  updatedAt: string;
  status: CheckStatus;
  area: string;
  riskScore: number;
  reasons: string[];
  aiGenerated: boolean;
  diffStats: DiffStats;
  question: string;
  keyPoints: string[];
  concepts: string[];
  attempts: Attempt[];
  /** What was checked: a code change (default, also for older checks) or the issue's story itself. */
  kind?: CheckKind;
  /** Consequence briefing from the assessment. Absent on unassessed and older checks. */
  briefing?: Briefing;
  /** True for sample records created from the dashboard's "Load demo data" button. */
  demo?: boolean;
}

export interface Understanding {
  accountId: string;
  area: string;
  concepts: string[];
  /** Lower-cased area + concepts, used for text search. */
  searchText: string;
  passes: number;
  lastVerifiedAt: string;
  issues: string[];
  demo?: boolean;
}

export interface IssueSummary {
  status: 'none' | 'clear' | 'pending' | 'understood' | 'debt';
  open: number;
  understood: number;
  debtCount: number;
  total: number;
  lastCheckAt: string | null;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };
export const ok = <T>(data: T): Result<T> => ({ ok: true, data });
export const fail = <T = never>(error: string): Result<T> => ({ ok: false, error });
