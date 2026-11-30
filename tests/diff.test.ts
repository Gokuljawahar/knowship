import { describeFiles, summarizeDiff } from '../src/domain/diff';

const UNIFIED = `diff --git a/src/auth/middleware.ts b/src/auth/middleware.ts
index 8f2a3b1..9c4d5e2 100644
--- a/src/auth/middleware.ts
+++ b/src/auth/middleware.ts
@@ -12,3 +12,3 @@ export const authMiddleware = () => {
     if (!token) {
-      return res.status(401).json({ message: 'Unauthorized' });
+      return res.status(403).json({ message: 'Forbidden' });
     }
diff --git a/docs/README.md b/docs/README.md
new file mode 100644
--- /dev/null
+++ b/docs/README.md
@@ -0,0 +1,2 @@
+# Docs
+Hello`;

describe('summarizeDiff', () => {
  it('parses a multi-file unified diff into per-file stats', () => {
    const summary = summarizeDiff(UNIFIED, 10_000);
    expect(summary.isUnifiedDiff).toBe(true);
    expect(summary.files).toEqual([
      { path: 'src/auth/middleware.ts', additions: 1, deletions: 1, status: 'modified' },
      { path: 'docs/README.md', additions: 2, deletions: 0, status: 'added' },
    ]);
    expect(summary.stats).toEqual({ files: 2, additions: 3, deletions: 1 });
    expect(summary.truncated).toBe(false);
  });

  it('treats pasted code (not a diff) as one snippet', () => {
    const summary = summarizeDiff('const a = 1;\n\nconst b = 2;\n', 10_000);
    expect(summary.isUnifiedDiff).toBe(false);
    expect(summary.files).toHaveLength(1);
    expect(summary.stats.additions).toBe(2);
  });

  it('truncates the excerpt to the character budget', () => {
    const summary = summarizeDiff(UNIFIED, 50);
    expect(summary.truncated).toBe(true);
    expect(summary.excerpt.startsWith(UNIFIED.slice(0, 50))).toBe(true);
    expect(summary.excerpt).toContain('diff truncated');
  });
});

describe('describeFiles', () => {
  it('caps long file lists', () => {
    const files = Array.from({ length: 5 }, (_, i) => ({ path: `f${i}.ts`, additions: 1, deletions: 0, status: 'modified' as const }));
    const text = describeFiles(files, 3);
    expect(text.split('\n')).toHaveLength(4);
    expect(text).toContain('and 2 more files');
  });
});
