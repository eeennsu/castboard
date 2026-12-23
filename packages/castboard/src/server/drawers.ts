import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import type { Login, Place } from '../protocol';

export type Card = Login & { id: string; name: string; savedAt: number };
export type Drawer = Place & { cards: Card[] };
export type Result<T> = { ok: true; value: T } | { ok: false; reason: string };

export const NOT_FOUND = { ok: false, reason: '카드를 찾지 못했다' } as const;

const taken = (card: Card) =>
  ({ ok: false, reason: `이미 "${card.name}" 카드에 있는 계정이다` }) as const;

const isAt = (drawer: Drawer, { app, env }: Place) => drawer.app === app && drawer.env === env;

const replaceCard = (drawers: Drawer[], cardId: string, replacement: Card[]): Drawer[] =>
  drawers.map((drawer) => ({
    ...drawer,
    cards: drawer.cards.flatMap((card) => (card.id === cardId ? replacement : [card])),
  }));

export const cardsIn = (drawers: Drawer[], place: Place): Card[] =>
  drawers.find((drawer) => isAt(drawer, place))?.cards ?? [];

export const findCard = (drawers: Drawer[], cardId: string): Card | undefined =>
  drawers.flatMap(({ cards }) => cards).find(({ id }) => id === cardId);

export const addCard = (
  drawers: Drawer[],
  place: Place,
  name: string,
  { accountId, expiresAt, data }: Login,
): Result<Drawer[]> => {
  const sameAccount = cardsIn(drawers, place).find((card) => card.accountId === accountId);
  if (sameAccount) return taken(sameAccount);

  const card = { id: randomUUID(), name, accountId, expiresAt, savedAt: Date.now(), data };
  if (!drawers.some((drawer) => isAt(drawer, place))) {
    const { app, env } = place;
    return { ok: true, value: [...drawers, { app, env, cards: [card] }] };
  }
  return {
    ok: true,
    value: drawers.map((drawer) =>
      isAt(drawer, place) ? { ...drawer, cards: [...drawer.cards, card] } : drawer,
    ),
  };
};

export const overwriteCard = (
  drawers: Drawer[],
  place: Place,
  cardId: string,
  { accountId, expiresAt, data }: Login,
): Result<Drawer[]> => {
  const cards = cardsIn(drawers, place);
  const card = cards.find(({ id }) => id === cardId);
  if (!card) return NOT_FOUND;
  const sameAccount = cards.find((other) => other.id !== cardId && other.accountId === accountId);
  if (sameAccount) return taken(sameAccount);

  const overwritten = { ...card, accountId, expiresAt, savedAt: Date.now(), data };
  return { ok: true, value: replaceCard(drawers, cardId, [overwritten]) };
};

export const renameCard = (drawers: Drawer[], cardId: string, name: string): Result<Drawer[]> => {
  const card = findCard(drawers, cardId);
  if (!card) return NOT_FOUND;
  return { ok: true, value: replaceCard(drawers, cardId, [{ ...card, name }]) };
};

export const removeCard = (drawers: Drawer[], cardId: string): Result<Drawer[]> =>
  findCard(drawers, cardId) ? { ok: true, value: replaceCard(drawers, cardId, []) } : NOT_FOUND;

export const refreshCard = (
  drawers: Drawer[],
  place: Place,
  { accountId, expiresAt, data }: Login,
): Drawer[] => {
  const card = cardsIn(drawers, place).find((item) => item.accountId === accountId);
  if (!card) return drawers;
  const isOlder = expiresAt !== null && card.expiresAt !== null && expiresAt < card.expiresAt;
  const isSame = expiresAt === card.expiresAt && isDeepStrictEqual(data, card.data);
  if (isOlder || isSame) return drawers;
  return replaceCard(drawers, card.id, [{ ...card, expiresAt, data }]);
};
