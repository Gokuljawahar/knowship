import { expireOpenChecks } from '../services/checkService';

/** Hourly scheduled trigger. Never throws: a failed run is retried on the next hour. */
export async function expireOpenChecksTrigger(): Promise<void> {
  try {
    const { expired, issues } = await expireOpenChecks();
    if (expired) console.log(`KnowShip: ${expired} unanswered check(s) logged as debt on ${issues.join(', ')}`);
  } catch (err) {
    console.error('KnowShip expiry run failed', err instanceof Error ? err.message : err);
  }
}
