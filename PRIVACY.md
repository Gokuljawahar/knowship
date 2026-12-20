# KnowShip privacy policy

_Last updated: 20 December 2026_

KnowShip is an Atlassian Forge app for Jira. It runs entirely on Atlassian's platform ("Runs on Atlassian").

## What KnowShip stores
In Forge storage on your own Atlassian site:
- **Checks:** the Jira issue key, the Atlassian account ID of the person who ran the check, the assessed area and risk score,
  the consequence briefing, the question, the person's answers and the feedback, and summary statistics of the diff (file and line counts).
- **Understanding records:** an account ID, a code or product area, concepts, and when understanding was last verified.
- **Team policy:** the settings a Jira admin enters on the KnowShip settings page.

KnowShip also writes a small summary (status and counts) to a Jira issue property, so JQL can find issues with comprehension debt.
If an admin connects the Teamwork Graph connector, finished checks are published to Teamwork Graph within your Atlassian site.

## How it is processed
Issue text, diffs and answers are sent to Atlassian-hosted models through Forge LLM to assess risk, write the briefing and question,
and grade answers. KnowShip does not send data to any service outside Atlassian, and it does not sell or share data.
The full diff text is not stored, only its statistics.

## Access and deletion
Data is readable through the app by users of your Jira site, subject to Jira permissions for issues.
Uninstalling KnowShip removes its Forge storage according to Atlassian's Forge data retention rules.
For questions or deletion requests, contact the app's support contact listed in the Atlassian developer console.
