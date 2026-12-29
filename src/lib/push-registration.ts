import type { DevicePlatform } from '../../shared/feed-alerts';
import type { FeedDevice } from './feed-device';
import type { PushAnswer } from './push-status';

export interface PushRegistration extends PushAnswer {
  // False when the server keeps no devices.
  readonly isKept: boolean;
}

// Tells the server where to send. A push service can end a browser's subscription without the
// browser knowing; the server then refuses it, and `renew` makes another.
export async function registerPush(device: Pick<FeedDevice, 'register'>, platform: DevicePlatform, answer: PushAnswer, renew: () => Promise<PushAnswer>): Promise<PushRegistration> {
  const send = ({ token }: PushAnswer) => device.register({ platform, ...(token ? { pushToken: token } : {}) });
  const result = await send(answer);
  if (result !== 'stale') return { ...answer, isKept: result === 'kept' };
  const renewed = await renew();
  const next = await send(renewed);
  if (next === 'stale') throw new Error('The push service ended the new subscription too');
  return { ...renewed, isKept: next === 'kept' };
}
