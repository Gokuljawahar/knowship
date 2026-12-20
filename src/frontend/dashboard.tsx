import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, DynamicTable, EmptyState, Heading, Inline, Lozenge, SectionMessage, Spinner, Stack,
  StackBarChart, Text, User, xcss,
} from '@forge/react';
import { call } from './api';
import type { AreaRow, Dashboard } from '../domain/dashboard';

const tileStyle = xcss({
  padding: 'space.200',
  borderRadius: 'radius.medium',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  minWidth: '160px',
});

function Tile({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return (
    <Box xcss={tileStyle}>
      <Stack space="space.050">
        <Text>{label}</Text>
        <Heading as="h2">{String(value)}</Heading>
        <Text>{hint}</Text>
      </Stack>
    </Box>
  );
}

const RISK_LOZENGE: Record<AreaRow['risk'], { label: string; appearance: 'removed' | 'moved' | 'success' }> = {
  unverified: { label: 'Nobody verified', appearance: 'removed' },
  'single-person': { label: 'One person', appearance: 'moved' },
  shared: { label: 'Shared', appearance: 'success' },
};

const AREA_HEAD = {
  cells: [
    { key: 'area', content: 'Area', isSortable: true },
    { key: 'risk', content: 'Understanding' },
    { key: 'debt', content: 'Debt', isSortable: true },
    { key: 'understood', content: 'Understood', isSortable: true },
    { key: 'verifiers', content: 'People', isSortable: true },
    { key: 'last', content: 'Last verified' },
  ],
};

function areaRows(areas: AreaRow[]) {
  return areas.map((a) => ({
    key: a.area,
    cells: [
      { key: 'area', content: a.area },
      { key: 'risk', content: <Lozenge appearance={RISK_LOZENGE[a.risk].appearance}>{RISK_LOZENGE[a.risk].label}</Lozenge> },
      { key: 'debt', content: a.debt },
      { key: 'understood', content: a.understood },
      { key: 'verifiers', content: a.verifiers },
      { key: 'last', content: a.lastVerifiedAt ? new Date(a.lastVerifiedAt).toLocaleDateString() : '—' },
    ],
  }));
}

function App() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    call<Dashboard>('getDashboard').then(setData);
  }, []);
  useEffect(load, [load]);

  const runDemo = async (key: 'loadDemoData' | 'clearDemoData') => {
    setBusy(true);
    await call(key);
    setBusy(false);
    load();
  };

  if (!data) return <Spinner />;
  const { totals } = data;

  if (totals.checks === 0) {
    return (
      <EmptyState
        header="No KnowShip checks yet"
        description="Checks appear here when developers run KnowShip from Claude Code or Cursor (MCP), the KnowShip Guide agent in Rovo, or the KnowShip panel on any Jira issue. Load demo data to see what the dashboard looks like."
        primaryAction={<Button appearance="primary" isDisabled={busy} onClick={() => runDemo('loadDemoData')}>Load demo data</Button>}
      />
    );
  }

  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center">
        <Heading as="h1">Comprehension debt</Heading>
        {data.hasDemoData
          ? <Button isDisabled={busy} onClick={() => runDemo('clearDemoData')}>Clear demo data</Button>
          : null}
      </Inline>
      {data.hasDemoData && (
        <SectionMessage appearance="information">
          <Text>This dashboard includes labelled demo records (issue keys DEMO-…). Clear them before real use.</Text>
        </SectionMessage>
      )}
      <Text>Stories and code that moved on without a person verifying they understand it, over the last {data.windowDays} days.</Text>

      <Inline space="space.200" shouldWrap>
        <Tile label="Comprehension debt" value={totals.debt} hint="checks skipped or missed" />
        <Tile label="Understood" value={totals.understood} hint="risky changes explained" />
        <Tile label="No question needed" value={`${totals.silentRate}%`} hint="of changes cleared silently" />
        <Tile label="Open questions" value={totals.open} hint="waiting for an answer" />
      </Inline>

      {data.weekly.length > 0 && (
        <StackBarChart
          title="Checks per week"
          data={data.weekly}
          xAccessor="week"
          yAccessor="count"
          colorAccessor="outcome"
        />
      )}

      <Stack space="space.100">
        <Heading as="h3">Where understanding is thin</Heading>
        <Text>Areas where questions were asked, ranked by debt and by how few people have verified them.</Text>
        <DynamicTable head={AREA_HEAD} rows={areaRows(data.areas)} rowsPerPage={10} emptyView={<Text>No risky areas yet</Text>} />
      </Stack>

      {data.recentDebt.length > 0 && (
        <Stack space="space.100">
          <Heading as="h3">Recent comprehension debt</Heading>
          {data.recentDebt.map((d) => (
            <Inline key={d.id} space="space.100" alignBlock="center">
              <Lozenge appearance="removed">{d.issueKey}</Lozenge>
              <User accountId={d.accountId} />
              <Text>{d.area}: {d.question}</Text>
            </Inline>
          ))}
        </Stack>
      )}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
