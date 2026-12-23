import { z } from 'zod';

export const PORT = 4747;
export const APP_PATH = '/app';
export const WEB_PATH = '/web';
export const CLOSE_REPLACED = 4001; // 같은 기기의 새 연결이 옛 연결을 밀어냈다

const CARD_NAME_MAX = 40;

const jsonSchema = z.json();
const idSchema = z.string().min(1);
export const cardNameSchema = z.string().trim().min(1).max(CARD_NAME_MAX);
const platformSchema = z.enum(['ios', 'android']);
export const placeSchema = z.object({ app: idSchema, env: idSchema });

export const loginSchema = z.object({
  accountId: idSchema,
  expiresAt: z.number().nullable(),
  data: jsonSchema.refine((data) => data !== null, 'null이 아니어야 한다'),
});

export type Json = z.infer<typeof jsonSchema>;
export type Login = z.infer<typeof loginSchema>;
export type Place = z.infer<typeof placeSchema>;

// 앱 → 서버
export const appMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('hello'),
    ...placeSchema.shape,
    bootId: idSchema,
    platform: platformSchema,
    device: z.object({ id: idSchema, name: z.string() }),
    login: loginSchema.nullable(),
  }),
  z.object({ type: z.literal('login'), login: loginSchema.nullable() }),
  z.object({ type: z.literal('applyFailed'), reason: z.string() }),
]);
export type AppMessage = z.infer<typeof appMessageSchema>;

// 서버 → 앱
export const appCommandSchema = z.discriminatedUnion('type', [
  // accountId는 대상 계정이다. 앱의 지금 계정과 같으면 앱은 저장소를 건드리지 않고 재시작만 한다
  z.object({ type: z.literal('apply'), accountId: idSchema.nullable(), data: jsonSchema }),
  z.object({ type: z.literal('error'), reason: z.string() }),
]);
export type AppCommand = z.infer<typeof appCommandSchema>;

// 웹 → 서버. target은 카드 ID, null이면 로그아웃 상태
const targetSchema = z.string().nullable();
const webCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('switch'),
    deviceKey: z.string(),
    target: targetSchema,
    discardUnsaved: z.boolean(),
  }),
  z.object({ type: z.literal('save'), deviceKey: z.string(), name: cardNameSchema }),
  z.object({ type: z.literal('overwrite'), deviceKey: z.string(), cardId: z.string() }),
  z.object({ type: z.literal('rename'), cardId: z.string(), name: cardNameSchema }),
  z.object({ type: z.literal('remove'), cardId: z.string() }),
  z.object({ type: z.literal('dismiss'), deviceKey: z.string() }),
]);
export type WebCommand = z.infer<typeof webCommandSchema>;

export const webRequestSchema = z.object({ id: z.number(), command: webCommandSchema });
export type WebRequest = z.infer<typeof webRequestSchema>;

// 서버 → 웹
const cardViewSchema = z.object({
  id: z.string(),
  name: cardNameSchema,
  accountId: idSchema,
  expiresAt: z.number().nullable(),
  savedAt: z.number(),
});
export type CardView = z.infer<typeof cardViewSchema>;

const drawerViewSchema = placeSchema.extend({ cards: z.array(cardViewSchema) });
export type DrawerView = z.infer<typeof drawerViewSchema>;

const deviceStatusSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('idle') }),
  z.object({ kind: z.enum(['switching', 'switched']), target: targetSchema }),
  z.object({ kind: z.literal('failed'), target: targetSchema, reason: z.string() }),
]);
export type DeviceStatus = z.infer<typeof deviceStatusSchema>;

const deviceViewSchema = placeSchema.extend({
  key: z.string(),
  name: z.string(),
  platform: platformSchema,
  connected: z.boolean(),
  login: loginSchema.omit({ data: true }).nullable(),
  status: deviceStatusSchema,
});
export type DeviceView = z.infer<typeof deviceViewSchema>;

export const webMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('state'),
    devices: z.array(deviceViewSchema),
    drawers: z.array(drawerViewSchema),
  }),
  z.discriminatedUnion('ok', [
    z.object({ type: z.literal('result'), id: z.number(), ok: z.literal(true) }),
    z.object({
      type: z.literal('result'),
      id: z.number(),
      ok: z.literal(false),
      reason: z.string(),
    }),
  ]),
]);
export type WebMessage = z.infer<typeof webMessageSchema>;

const readJson = (text: string): { value: unknown } | null => {
  try {
    return { value: JSON.parse(text) };
  } catch {
    return null;
  }
};

const validate = <T>(schema: z.ZodType<T>, value: unknown) => {
  try {
    return schema.safeParse(value);
  } catch {
    // 깊게 중첩된 값이면 z.json()이 재귀하다 RangeError를 던진다
    return null;
  }
};

export const parseMessage = <T>(
  schema: z.ZodType<T>,
  text: string,
): { ok: true; value: T } | { ok: false; reason: string } => {
  const json = readJson(text);
  if (!json) return { ok: false, reason: 'JSON이 아니다' };
  const result = validate(schema, json.value);
  if (!result) return { ok: false, reason: '메시지를 읽지 못했다' };
  if (result.success) return { ok: true, value: result.data };
  const reason = result.error.issues
    .map(({ path, message }) => (path.length > 0 ? `${path.join('.')}: ${message}` : message))
    .join(', ');
  return { ok: false, reason };
};
