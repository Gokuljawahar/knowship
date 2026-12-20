import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, Heading, Label, RadioGroup, SectionMessage, Spinner, Stack, Text, TextArea, Textfield,
} from '@forge/react';
import { call } from './api';
import type { Policy, Strictness } from '../domain/types';

const STRICTNESS_OPTIONS = [
  { name: 'strictness', value: 'relaxed', label: 'Relaxed — only clearly high-risk changes get a question' },
  { name: 'strictness', value: 'balanced', label: 'Balanced (recommended)' },
  { name: 'strictness', value: 'strict', label: 'Strict — most non-trivial changes get a question' },
];

interface SaveResult {
  ok: boolean;
  error?: string;
}

function App() {
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ appearance: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    call<Policy>('getPolicy').then(setPolicy);
  }, []);

  if (!policy) return <Spinner />;

  const update = (patch: Partial<Policy>) => setPolicy({ ...policy, ...patch });

  const save = async () => {
    setSaving(true);
    const { strictness, criticalAreas, ignoredAreas, familiarityWindowDays } = policy;
    const result = await call<SaveResult>('savePolicy', { strictness, criticalAreas, ignoredAreas, familiarityWindowDays });
    setSaving(false);
    setMessage(result.ok
      ? { appearance: 'success', text: 'Saved. New checks use these settings immediately.' }
      : { appearance: 'error', text: result.error ?? 'Could not save.' });
  };

  return (
    <Stack space="space.200">
      <Heading as="h2">KnowShip settings</Heading>
      <Text>
        Describe your codebase in plain English. KnowShip's AI uses this to decide which changes need a
        quick understanding check, so it works for any language or repository layout.
      </Text>

      <Stack space="space.050">
        <Label labelFor="strictness">How often should developers be asked?</Label>
        <RadioGroup
          name="strictness"
          options={STRICTNESS_OPTIONS}
          value={policy.strictness}
          onChange={(e) => update({ strictness: e.target.value as Strictness })}
        />
      </Stack>

      <Stack space="space.050">
        <Label labelFor="criticalAreas">Critical areas (always worth a question)</Label>
        <TextArea
          id="criticalAreas"
          defaultValue={policy.criticalAreas}
          onChange={(e) => update({ criticalAreas: e.target.value })}
          placeholder="e.g. Anything in the billing service. Token refresh. The public REST API."
        />
      </Stack>

      <Stack space="space.050">
        <Label labelFor="ignoredAreas">Ignored areas (never need a question)</Label>
        <TextArea
          id="ignoredAreas"
          defaultValue={policy.ignoredAreas}
          onChange={(e) => update({ ignoredAreas: e.target.value })}
          placeholder="e.g. Generated GraphQL types. Storybook stories. Marketing copy."
        />
      </Stack>

      <Stack space="space.050">
        <Label labelFor="familiarityWindowDays">Trust recent understanding for (days)</Label>
        <Textfield
          id="familiarityWindowDays"
          type="number"
          value={String(policy.familiarityWindowDays)}
          onChange={(e) => update({ familiarityWindowDays: Number(e.target.value) || 0 })}
        />
      </Stack>

      {message && <SectionMessage appearance={message.appearance}><Text>{message.text}</Text></SectionMessage>}
      <Button appearance="primary" isDisabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save settings'}</Button>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
