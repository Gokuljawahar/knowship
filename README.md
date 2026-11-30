# KnowShip

**Know it before you ship it.** A comprehension-debt ledger for teams that ship AI-written code.

AI now writes much of our code. It passes tests and review, then breaks in production and nobody can
explain it. That gap between what the codebase contains and what any human understands is
**comprehension debt**. KnowShip makes it visible and keeps it small, without slowing anyone down.

- **One question, only when it matters.** When a developer finishes a change, an Atlassian-hosted model
  assesses comprehension risk for *this* change, guided by the team's own policy. Most changes are cleared
  silently. Risky ones get one specific question, asked in the AI coding tool the developer already uses (MCP).
- **A ledger of who understands what.** Each answer is recorded per Jira issue and per area of the system.
- **Never blocks work.** A missed or skipped question becomes visible debt, not a gate.
- **See where understanding is thin.** A Jira dashboard (Apps → KnowShip) shows comprehension debt by area,
  which areas nobody — or only one person — has verified, and the weekly trend.

## What's different

| Existing tools | What they do | What KnowShip adds |
|---|---|---|
| Atlassian Code Reviewer, CodeRabbit, Korekt, Bito | Review the **code** | Checks that a **human** understands it |
| Commit Comprehension Gate (GitHub Action) | Quizzes the author, blocks the merge | Risk-gated, never blocks, keeps a **team ledger** |
| CodeScene knowledge maps | Who **wrote** the code | Who has **verified understanding** of it |

## Codegeist prize fit

| Prize | How |
|---|---|
| Apps for Software Teams | Ship with confidence; context on every issue |
| Best Agents | `rovo:agent` KnowShip Guide, reusable `rovo:skill`, 5 `action`s |
| Best app with MCP | `rovo:mcp` exposes the actions as tools; open-source `agent-skills/knowship/SKILL.md` |
| Teamwork Graph | `graph:connector` publishes understanding records, owned by the developer and linked to the issue |
| Marketplace | Single-product Jira app |
| Runs on Atlassian | Forge LLMs + Forge storage only, no egress |

## Design

```
src/
  index.ts                 Forge entry points only
  handlers/                Input validation (zod) and context → service calls
  services/
    checkService.ts        Orchestrates a check end to end
    assessor.ts            Risk + question via forced function calling, schema-validated
    grader.ts              Answer grading via forced function calling, schema-validated
    llm.ts                 Typed tool-call wrapper with retry
  domain/                  Pure logic: diff parsing, check state machine, summaries (unit tested)
  repositories/            Forge custom entities (indexed), KVS policy, Jira REST
  integrations/            Teamwork Graph connector
  frontend/                UI Kit: issue panel, comprehension-debt dashboard, admin settings page
```

Principles:
- **Model judges, code decides.** The model scores risk with a published rubric; `shouldAsk()` applies the team's
  strictness threshold. No file-name patterns, so it works for any language or repository layout.
- **Team-configurable without code.** Jira admins describe critical and ignored areas in plain English
  (Apps → KnowShip settings) and choose Relaxed / Balanced / Strict.
- **Fail open.** If the model is unavailable, the check is recorded as "not assessed" and nothing is blocked.
- **Least privilege and identity from context.** Issues are read as the calling user; only the change's author
  can answer its question; expected key points stay server-side until the check is finished.
- **Indexed storage.** Custom entities with `by-issue`, `by-account`, `by-area` and `by-recent` indexes, no key scans.

## Develop

```bash
npm install
npm run typecheck
npm test
forge lint
forge deploy
forge install --upgrade --demo-site
```

**MCP (one time, site admin):** enable external MCP access for the KnowShip installation, then:

```bash
claude mcp add --transport http knowship https://mcp.atlassian.com/forge/10692f14-cf62-4015-a8a9-a320e5cc1634
```

Copy `agent-skills/knowship/` into your coding agent's skills folder (Claude Code: `.claude/skills/knowship/`).

**Teamwork Graph (one time, admin):** connect "KnowShip understanding records" from the connectors admin page.

**JQL:** `issue.property[knowship].status = "debt"`

## Try it in two minutes (no setup)

1. Open any Jira issue → **KnowShip** panel → **Try a sample change**. Answer the question.
2. Open **Apps → KnowShip** → **Load demo data** to see a populated dashboard (records are labelled DEMO-…; clear them anytime).
3. In Rovo, ask **KnowShip Guide**: "Where is our comprehension debt?"

## Demo script (under 3 minutes)

1. Jira admin opens KnowShip settings and writes "Anything touching token handling" as a critical area.
2. In Claude Code, the AI changes auth middleware from 401 to 403. KnowShip asks one question in the terminal.
3. Answer badly; KnowShip explains what clients do with 401 vs 403. Answer again and pass.
4. A README change is cleared with no question.
5. Jira: the issue panel shows the history; JQL lists issues with debt.
6. Rovo: "Who understands token handling?"

## Roadmap

- Bitbucket companion app (a separate Forge app, since one app can't hold Jira and Bitbucket scopes):
  run on PR open and show a non-blocking merge check.
- Team view of comprehension debt by area and sprint.
