import parseDiff from 'parse-diff';
import type { DiffStats } from './types';

export interface DiffFile {
  path: string;
  additions: number;
  deletions: number;
  status: 'added' | 'deleted' | 'modified' | 'renamed';
}

export interface DiffSummary {
  files: DiffFile[];
  stats: DiffStats;
  /** Text to send to the model, cut to a budget. */
  excerpt: string;
  truncated: boolean;
  /** False when the input was pasted code rather than a unified diff. */
  isUnifiedDiff: boolean;
}

const SNIPPET_PATH = '(pasted code)';

function fileStatus(f: parseDiff.File): DiffFile['status'] {
  if (f.new) return 'added';
  if (f.deleted) return 'deleted';
  if (f.from && f.to && f.from !== f.to) return 'renamed';
  return 'modified';
}

/** Structural facts about a change. All judgement about risk is left to the model. */
export function summarizeDiff(raw: string, maxChars: number): DiffSummary {
  const text = raw.trim();
  const parsed = parseDiff(text);

  const files: DiffFile[] = parsed.length
    ? parsed.map((f) => ({
        path: (f.to && f.to !== '/dev/null' ? f.to : f.from) ?? SNIPPET_PATH,
        additions: f.additions,
        deletions: f.deletions,
        status: fileStatus(f),
      }))
    : [{
        path: SNIPPET_PATH,
        additions: text.split('\n').filter((line) => line.trim().length > 0).length,
        deletions: 0,
        status: 'modified',
      }];

  const stats: DiffStats = {
    files: files.length,
    additions: files.reduce((n, f) => n + f.additions, 0),
    deletions: files.reduce((n, f) => n + f.deletions, 0),
  };

  const truncated = text.length > maxChars;
  return {
    files,
    stats,
    excerpt: truncated ? `${text.slice(0, maxChars)}\n… (diff truncated)` : text,
    truncated,
    isUnifiedDiff: parsed.length > 0,
  };
}

export function describeFiles(files: DiffFile[], limit = 40): string {
  const lines = files.slice(0, limit).map((f) => `- ${f.path} (${f.status}, +${f.additions} -${f.deletions})`);
  if (files.length > limit) lines.push(`- … and ${files.length - limit} more files`);
  return lines.join('\n');
}
