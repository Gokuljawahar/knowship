import type { Check, Understanding } from './types';

/** A small, realistic risky change used by the "Try a sample change" button. */
export const SAMPLE_DIFF = `diff --git a/src/auth/middleware.ts b/src/auth/middleware.ts
index 8f2a3b1..9c4d5e2 100644
--- a/src/auth/middleware.ts
+++ b/src/auth/middleware.ts
@@ -10,15 +10,15 @@ export const authMiddleware = (req: Request, res: Response, next: NextFunction) => {
   const token = req.headers.authorization?.split(' ')[1];

   if (!token) {
-    return res.status(401).json({ message: 'Unauthorized' });
+    return res.status(403).json({ message: 'Forbidden' });
   }

   try {
     const decoded = jwt.verify(token, process.env.JWT_SECRET!);
     req.user = decoded;
     next();
   } catch (error) {
-    return res.status(401).json({ message: 'Invalid token' });
+    return res.status(403).json({ message: 'Invalid token' });
   }
 };`;

const DEMO_AREAS = [
  { area: 'auth-session', question: 'What does a client do differently when it gets 403 instead of 401 for an expired token?', concept: 'HTTP auth semantics' },
  { area: 'payments-webhooks', question: 'What happens if the payment provider delivers the same webhook twice?', concept: 'idempotency' },
  { area: 'search-indexing', question: 'Why is the reindex batched by 500, and what breaks if a batch fails halfway?', concept: 'partial failure' },
  { area: 'billing-invoices', question: 'How does the new rounding interact with invoices already issued this month?', concept: 'monetary rounding' },
  { area: 'notifications', question: 'What stops a user getting the digest twice if the job is retried?', concept: 'at-least-once delivery' },
];

type Outcome = 'understood' | 'debt' | 'clear';

/**
 * Clearly labelled sample records (demo: true) so a new site or a judge sees a populated
 * dashboard immediately. They are attributed to the person who loads them and can be cleared.
 */
export function buildDemoData(accountId: string, now: Date): { checks: Check[]; understandings: Understanding[] } {
  const plan: Array<[number, number, Outcome]> = [
    // [area index, days ago, outcome]
    [0, 2, 'debt'], [0, 9, 'debt'], [1, 3, 'understood'], [1, 12, 'understood'], [1, 20, 'clear'],
    [2, 5, 'understood'], [2, 16, 'clear'], [3, 6, 'debt'], [3, 25, 'clear'], [4, 8, 'understood'],
    [4, 1, 'clear'], [2, 27, 'clear'], [1, 14, 'clear'], [0, 22, 'clear'], [4, 18, 'clear'],
  ];

  const checks: Check[] = plan.map(([areaIndex, daysAgo, outcome], i) => {
    const sample = DEMO_AREAS[areaIndex];
    const at = new Date(now.getTime() - daysAgo * 86_400_000).toISOString();
    const asked = outcome !== 'clear';
    return {
      id: `demo-${i}`,
      issueKey: `DEMO-${100 + i}`,
      accountId,
      channel: i % 2 ? 'mcp' : 'rovo',
      createdAt: at,
      updatedAt: at,
      status: outcome,
      area: sample.area,
      riskScore: asked ? 55 + (i % 4) * 10 : 10 + (i % 3) * 5,
      reasons: [asked ? `Changes behaviour in ${sample.area}` : 'Formatting and copy only'],
      aiGenerated: i % 3 === 0,
      diffStats: { files: 1 + (i % 3), additions: 12 + i, deletions: 3 + (i % 5) },
      question: asked ? sample.question : '',
      keyPoints: asked ? [`Explains the effect on ${sample.area}`] : [],
      concepts: asked ? [sample.concept] : [],
      attempts: asked
        ? [{ answer: '(demo)', verdict: outcome === 'understood' ? 'covered' : 'gap', feedback: 'Demo record.', at }]
        : [],
      demo: true,
    };
  });

  const understandings: Understanding[] = checks
    .filter((c) => c.status === 'understood')
    .map((c) => ({
      accountId,
      area: c.area,
      concepts: c.concepts,
      searchText: `${c.area} ${c.concepts.join(' ')}`.toLowerCase(),
      passes: 1,
      lastVerifiedAt: c.createdAt,
      issues: [c.issueKey],
      demo: true,
    }));

  return { checks, understandings };
}
