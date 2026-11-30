import { kvs } from '@forge/kvs';
import { graph, types } from '@forge/teamwork-graph';
import type { Check } from '../domain/types';

const CONNECTION_KEY = 'knowship:twg-connection';

interface ConnectionChangeEvent {
  action?: 'CREATED' | 'UPDATED' | 'DELETED';
  connectionId?: string;
}

export async function handleConnectionChange(event: { body?: ConnectionChangeEvent } & ConnectionChangeEvent): Promise<void> {
  const body = event.body ?? event;
  if (body.action === 'DELETED') await kvs.delete(CONNECTION_KEY);
  else if (body.connectionId) await kvs.set(CONNECTION_KEY, body.connectionId);
}

function toDocument(check: Check, siteUrl: string): types.DocumentObject {
  const verified = check.status === 'understood';
  const title = verified ? 'Verified understanding' : 'Comprehension debt';
  const now = new Date().toISOString();
  return {
    schemaVersion: '2.0',
    id: `knowship-${check.id}`,
    updateSequenceNumber: Date.now(),
    displayName: `KnowShip: ${title} — ${check.area} (${check.issueKey})`,
    url: `${siteUrl}/browse/${check.issueKey}`,
    createdAt: check.createdAt,
    lastUpdatedAt: now,
    owners: [{ accountId: check.accountId }],
    permissions: { accessControls: [{ principals: [{ type: 'ATLASSIAN_WORKSPACE' }] }] },
    associations: {
      lastUpdatedAt: now,
      set: [{ associationType: 'issueIdOrKeys', values: [check.issueKey] }],
    },
    'atlassian:document': {
      type: { category: 'DOCUMENT' },
      content: {
        mimeType: 'text/plain',
        text: [
          `${title}: ${check.area} (${check.issueKey})`,
          `Question: ${check.question}`,
          check.concepts.length ? `Concepts: ${check.concepts.join(', ')}` : '',
        ].filter(Boolean).join('\n'),
      },
      labels: ['knowship', verified ? 'understood' : 'comprehension-debt', check.area],
    },
  };
}

/** Pushes a finished check into Teamwork Graph. Never throws: the graph is an enhancement. */
export async function publishCheck(check: Check, siteUrl: string): Promise<void> {
  const connectionId = await kvs.get<string>(CONNECTION_KEY);
  if (!connectionId) return;

  const document = toDocument(check, siteUrl);
  try {
    let res = await graph.setObjects({ connectionId, objects: [document] });
    if (!res.success || res.results?.rejected?.length) {
      // Retry without the issue association in case that association type is not accepted.
      const { associations: _dropped, ...plain } = document;
      res = await graph.setObjects({ connectionId, objects: [plain] });
    }
    if (!res.success || res.results?.rejected?.length) {
      console.error('Teamwork Graph rejected KnowShip record', JSON.stringify(res.results?.rejected ?? res.error));
    }
  } catch (err) {
    console.error('Teamwork Graph publish failed', err instanceof Error ? err.message : err);
  }
}
