import api, { route } from '@forge/api';
import type { IssueSummary } from '../domain/types';

export interface IssueContext {
  key: string;
  summary: string;
  description: string;
}

interface AdfNode {
  type?: string;
  text?: string;
  content?: AdfNode[];
}

const BLOCK_NODES = new Set(['paragraph', 'heading', 'listItem', 'codeBlock', 'blockquote']);

function adfToText(node: AdfNode | null | undefined): string {
  if (!node) return '';
  if (node.type === 'text') return node.text ?? '';
  const inner = (node.content ?? []).map(adfToText).join('');
  return node.type && BLOCK_NODES.has(node.type) ? `${inner}\n` : inner;
}

/** Reads the issue as the calling user, so Jira permissions are enforced. Null if not visible. */
export async function getIssueAsUser(issueKey: string): Promise<IssueContext | null> {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,description`);
  if (!res.ok) return null;
  const body = (await res.json()) as { key: string; fields: { summary: string; description?: AdfNode } };
  return { key: body.key, summary: body.fields.summary, description: adfToText(body.fields.description).trim() };
}

/** Indexed by the jira:entityProperty module, so JQL can find issues with debt. */
export async function setIssueSummary(issueKey: string, summary: IssueSummary): Promise<void> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/knowship`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(summary),
  });
  if (!res.ok) console.warn(`Could not update knowship property on ${issueKey}: HTTP ${res.status}`);
}

let cachedBaseUrl: string | undefined;
export async function getSiteUrl(): Promise<string> {
  if (cachedBaseUrl) return cachedBaseUrl;
  const res = await api.asApp().requestJira(route`/rest/api/3/serverInfo`);
  cachedBaseUrl = res.ok ? ((await res.json()) as { baseUrl: string }).baseUrl : '';
  return cachedBaseUrl;
}
