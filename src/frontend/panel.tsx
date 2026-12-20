import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, Em, Heading, Inline, List, ListItem, Lozenge, SectionMessage, Spinner, Stack, Strong, Text, TextArea, User,
} from '@forge/react';
import { call } from './api';
import type { PublicCheck } from '../domain/checkFlow';
import type { Briefing, IssueSummary } from '../domain/types';

type LozengeAppearance = 'default' | 'success' | 'removed' | 'inprogress' | 'moved';

const LABELS: Record<string, { label: string; appearance: LozengeAppearance }> = {
  none: { label: 'No checks yet', appearance: 'default' },
  clear: { label: 'Low risk', appearance: 'success' },
  unassessed: { label: 'Not assessed', appearance: 'default' },
  understood: { label: 'Understood', appearance: 'success' },
  pending: { label: 'Check pending', appearance: 'inprogress' },
  asked: { label: 'Question open', appearance: 'inprogress' },
  retry: { label: 'Second try', appearance: 'inprogress' },
  debt: { label: 'Comprehension debt', appearance: 'removed' },
};

interface PanelData {
  issueKey: string;
  me: string;
  summary: IssueSummary;
  checks: PublicCheck[];
}

interface AnswerResult {
  ok: boolean;
  error?: string;
}

interface StartResult {
  ok: boolean;
  error?: string;
  data?: { status: string; message: string };
}

function BriefingView({ briefing }: { briefing: Briefing }) {
  return (
    <Stack space="space.050">
      <Text><Strong>What changes:</Strong> {briefing.summary}</Text>
      <Text><Strong>Affected</Strong></Text>
      <List type="unordered">
        {briefing.affected.map((item) => <ListItem key={item}>{item}</ListItem>)}
      </List>
      <Text><Strong>Could break</Strong></Text>
      <List type="unordered">
        {briefing.couldBreak.map((item) => <ListItem key={item}>{item}</ListItem>)}
      </List>
    </Stack>
  );
}

const labelFor = (status: string) => LABELS[status] ?? LABELS.none;
const formatDate = (iso: string) => new Date(iso).toLocaleDateString();

function OpenQuestion({ check, onAnswered }: { check: PublicCheck; onAnswered: () => void }) {
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastAttempt = check.attempts[check.attempts.length - 1];

  const submit = async (text: string) => {
    setBusy(true);
    setError(null);
    const result = await call<AnswerResult>('submitAnswer', { checkId: check.checkId, answer: text });
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? 'Something went wrong.');
      return;
    }
    setAnswer('');
    onAnswered();
  };

  return (
    <SectionMessage
      appearance="discovery"
      title={check.kind === 'story' ? 'Quick check before this story goes to development' : 'Quick check before you ship'}
    >
      <Stack space="space.100">
        {check.briefing && <BriefingView briefing={check.briefing} />}
        <Text><Strong>{check.question}</Strong></Text>
        <Text><Em>Why: {check.reasons.join(' · ')}</Em></Text>
        {check.status === 'retry' && lastAttempt && <Text>{lastAttempt.feedback}</Text>}
        {error && <Text>{error}</Text>}
        {/* Uncontrolled: a controlled UI Kit field round-trips each keystroke and drops fast typing.
            Keyed by attempt count so it clears after each answer. */}
        <TextArea
          key={`answer-${check.attempts.length}`}
          placeholder="Answer in a sentence or two, in your own words"
          defaultValue=""
          onChange={(e) => setAnswer(e.target.value)}
        />
        <Inline space="space.100">
          <Button appearance="primary" isDisabled={busy || !answer.trim()} onClick={() => submit(answer)}>
            {busy ? 'Checking…' : 'Submit answer'}
          </Button>
          <Button appearance="subtle" isDisabled={busy} onClick={() => submit('skip')}>
            Skip (log as debt)
          </Button>
        </Inline>
      </Stack>
    </SectionMessage>
  );
}

function RunCheck({ onStarted }: { onStarted: () => void }) {
  const [diff, setDiff] = useState('');
  const [resetKey, setResetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const run = async (useSample: boolean, story = false) => {
    setBusy(true);
    setNotice(null);
    const result = story
      ? await call<StartResult>('startStoryCheck')
      : await call<StartResult>('startCheck', { diff, useSample });
    setBusy(false);
    if (!result.ok) {
      setNotice(result.error ?? 'Something went wrong.');
      return;
    }
    setDiff('');
    setResetKey((k) => k + 1);
    if (result.data?.status !== 'asked') setNotice(result.data?.message ?? null);
    onStarted();
  };

  return (
    <Stack space="space.100">
      <Heading as="h5">Check this story</Heading>
      <Text>
        Wrote this story with AI? See what it will cause, who it affects and what developers and QA will have to
        guess, then answer one question to confirm you understand it.
      </Text>
      <Inline space="space.100">
        <Button appearance="primary" isDisabled={busy} onClick={() => run(false, true)}>
          {busy ? 'Assessing…' : 'Check this story'}
        </Button>
      </Inline>
      <Heading as="h5">Check a code change</Heading>
      <Text>
        Paste a diff (or the code you changed). Most developers run this automatically from their AI coding tool
        through MCP; this is the no-setup way.
      </Text>
      <TextArea
        key={`diff-${resetKey}`}
        isMonospaced
        placeholder="Paste the output of git diff"
        defaultValue=""
        onChange={(e) => setDiff(e.target.value)}
      />
      {notice && <Text>{notice}</Text>}
      <Inline space="space.100">
        <Button appearance="primary" isDisabled={busy || !diff.trim()} onClick={() => run(false)}>
          {busy ? 'Assessing…' : 'Run check'}
        </Button>
        <Button appearance="default" isDisabled={busy} onClick={() => run(true)}>
          Try a sample change
        </Button>
      </Inline>
    </Stack>
  );
}

function CheckRow({ check }: { check: PublicCheck }) {
  const { label, appearance } = labelFor(check.status);
  const lastAttempt = check.attempts[check.attempts.length - 1];
  const finished = check.status === 'understood' || check.status === 'debt';

  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance={appearance}>{label}</Lozenge>
        <Lozenge>{check.kind === 'story' ? 'Story' : 'Code'}</Lozenge>
        <User accountId={check.accountId} />
        <Text>{check.area} · risk {check.riskScore} · {formatDate(check.createdAt)} · via {check.channel}</Text>
      </Inline>
      {check.briefing && <BriefingView briefing={check.briefing} />}
      {check.question && <Text><Em>Q: {check.question}</Em></Text>}
      {finished && lastAttempt && <Text>{lastAttempt.feedback}</Text>}
      {check.status === 'debt' && check.whatGoodLooksLike.length > 0 && (
        <List type="unordered">
          {check.whatGoodLooksLike.map((point) => <ListItem key={point}>{point}</ListItem>)}
        </List>
      )}
      {check.concepts.length > 0 && <Text>Concepts: {check.concepts.join(', ')}</Text>}
    </Stack>
  );
}

function App() {
  const [data, setData] = useState<PanelData | null>(null);
  const load = useCallback(() => {
    call<PanelData>('getStatus').then(setData);
  }, []);
  useEffect(load, [load]);

  if (!data) return <Spinner />;

  const { label, appearance } = labelFor(data.summary.status);
  const myOpenChecks = data.checks.filter((c) => c.accountId === data.me && (c.status === 'asked' || c.status === 'retry'));

  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance={appearance} isBold>{label}</Lozenge>
        <Text>{data.summary.understood} understood · {data.summary.debtCount} debt · {data.summary.open} open</Text>
      </Inline>

      {myOpenChecks.map((c) => <OpenQuestion key={c.checkId} check={c} onAnswered={load} />)}
      {myOpenChecks.length === 0 && <RunCheck onStarted={load} />}

      {data.checks.length === 0 ? (
        <Text>No changes checked on this issue yet. Low-risk changes are cleared without a question.</Text>
      ) : (
        <Stack space="space.200">
          <Heading as="h5">History</Heading>
          {data.checks.map((c) => <CheckRow key={c.checkId} check={c} />)}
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
