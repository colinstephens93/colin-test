import { getWriteDb } from '../db/pool.js';
import { flushDigestEmails } from './emailService.js';

const POLL_INTERVAL_MS = 60 * 60 * 1000;

export function runDigestTick(db = getWriteDb()) {
  return flushDigestEmails(db);
}

export function start() {
  const intervalId = setInterval(() => {
    void runDigestTick().catch((err) => {
      console.error('[DigestScheduler] tick failed:', err?.message ?? err);
    });
  }, POLL_INTERVAL_MS);

  return { stop() { clearInterval(intervalId); } };
}
