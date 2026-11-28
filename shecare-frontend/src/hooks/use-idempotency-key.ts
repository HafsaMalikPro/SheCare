'use client';

import { useCallback, useState } from 'react';
import { newIdempotencyKey } from '@/lib/api';

/**
 * One Idempotency-Key per create form session (§16.1). Retries and accidental double submits reuse it, so the API
 * replays the first result instead of creating a duplicate health record. Call `renew()` after a successful save.
 */
export function useIdempotencyKey(): [string, () => void] {
  const [key, setKey] = useState(newIdempotencyKey);
  const renew = useCallback(() => setKey(newIdempotencyKey()), []);
  return [key, renew];
}
