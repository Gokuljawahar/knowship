---
name: knowship
description: Before committing, pushing or opening a PR for a change linked to a Jira issue, run a KnowShip understanding check so the human developer verifies they understand risky code (especially code you wrote for them).
---

# KnowShip — don't ship code nobody understands

This skill is for AI coding agents (Claude Code, Cursor, Rovo Dev CLI, etc.)
connected to the **KnowShip** MCP server:
`https://mcp.atlassian.com/forge/10692f14-cf62-4015-a8a9-a320e5cc1634`

## When to run it

Run it **once per task**, at the moment the developer is about to commit, push or
open a pull request, or says the work is done. Do not run it for every edit.

Skip it entirely when there is no Jira issue for the work.

## Steps

1. Find the Jira issue key: the branch name (`PAY-42-retry-webhook`), the commit
   message, or the conversation. If unknown, ask once; if there is none, skip.
2. Get the diff: `git diff` against the base branch (include staged changes).
3. Call the `start-knowship-check` tool with:
   - `issueKey`
   - `diff`
   - `aiGenerated: true` if you (the AI) wrote most of the change.
4. If the result is `status: "clear"`: say "KnowShip: low-risk change, nothing to
   check ✅" in one line and continue.
5. If the result contains a `question`:
   - First show the `briefing` as written: **What changes** (`summary`), **Affected**,
     **Could break**. Do not add your own explanation of the consequences.
   - Then show the question **verbatim**, with the `why` line.
   - **Do not answer it yourself. Do not hint. Do not look up the answer for them.**
     The point is that the human understands the code.
   - Wait for their reply, then call `submit-knowship-answer` with `checkId` and
     their exact words (or `"skip"` if they choose to skip).
6. Show the `feedback`. If `status` is `retry`, allow one more answer. Then continue
   with the commit/push regardless of the result — KnowShip never blocks work.

## Tone

One short question, then get out of the way. A missed answer is logged as
comprehension debt for the team to see; it is not a failure.
