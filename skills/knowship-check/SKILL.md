---
name: knowship-check
description: Run a one-question understanding check on a code change before it ships, and record the result in the KnowShip comprehension ledger for its Jira issue.
---

# KnowShip check

Use this skill when a developer has finished a code change and wants to ship it,
or explicitly asks to be checked on it.

1. Make sure you have the **Jira issue key** and the **diff** (output of `git diff`,
   or the key changed code). Ask only for whichever is missing.
2. Call `start-knowship-check` with `issueKey`, `diff`, and `aiGenerated: true`
   if most of the change was written by an AI assistant.
3. If the result has `status: "clear"`, tell the developer the change is low risk
   and there is nothing to do. Stop.
4. If the result has a `question`:
   - First show the `briefing`: what changes, who is affected, what could break,
     exactly as returned. Do not explain the consequences further yourself.
   - Then show the question **exactly as written**, plus the one-line reason (`why`).
   - Wait for the developer's own answer. **Never answer it yourself, never hint,
     never rephrase it into something easier.**
5. Call `submit-knowship-answer` with the `checkId` and the developer's words
   verbatim. If they want to skip, pass `"skip"`.
6. Show the `feedback` and the `message`. If `status` is `retry`, let them answer
   once more. Do not ask any further questions after that.

Never block the developer's work. A skipped or missed check is logged as
comprehension debt, which is information for the team, not a failure.
