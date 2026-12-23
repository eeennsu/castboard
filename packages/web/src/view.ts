import type { CardView, DeviceView, Place } from 'castboard/protocol';

import { copy } from './copy';
import type { StateMessage } from './useCastboard';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export type Column = {
  device: DeviceView;
  cards: CardView[];
  currentCardId: string | null;
  unsaved: boolean;
  usedElsewhere: Set<string>;
};

export const isExpired = (expiresAt: number | null, now: number): boolean =>
  expiresAt !== null && expiresAt <= now;

export const expiryLabel = (expiresAt: number | null, now: number): string => {
  if (expiresAt === null) return copy.expiry.unknown;
  if (isExpired(expiresAt, now)) return copy.expiry.expired;
  const left = expiresAt - now;
  if (left >= DAY_MS) return copy.expiry.days(Math.floor(left / DAY_MS));
  if (left >= HOUR_MS) return copy.expiry.hours(Math.floor(left / HOUR_MS));
  return copy.expiry.soon;
};

const isSamePlace = (a: Place, b: Place) => a.app === b.app && a.env === b.env;

export const columnsOf = ({ devices, drawers }: StateMessage): Column[] =>
  devices.map((device) => {
    const cards = drawers.find((drawer) => isSamePlace(drawer, device))?.cards ?? [];
    const currentCard = cards.find(({ accountId }) => accountId === device.login?.accountId);
    const otherAccounts = devices
      .filter((other) => other.key !== device.key && isSamePlace(other, device))
      // 끊긴 실패 칸은 앱이 꺼졌을 수 있다. 전환 중인 칸은 곧 다시 붙는다
      .filter(({ connected, status }) => connected || status.kind === 'switching')
      .map(({ login }) => login?.accountId);
    const sharedCards = cards.filter(({ accountId }) => otherAccounts.includes(accountId));

    return {
      device,
      cards,
      currentCardId: currentCard?.id ?? null,
      unsaved: device.login !== null && !currentCard,
      usedElsewhere: new Set(sharedCards.map(({ id }) => id)),
    };
  });
