import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

type TokenKind = 'access' | 'refresh';
type TokenPayload = { sub: string; kind: TokenKind; exp: number; jti: string };

// 개발용 비밀값이다. 서버를 다시 띄워도 옛 토큰이 통하도록 소스에 고정한다
const SECRET = 'cafe-dev-secret';

const sign = (encoded: string) => createHmac('sha256', SECRET).update(encoded).digest();

export const issueToken = (sub: string, kind: TokenKind, exp: number) => {
  const payload: TokenPayload = { sub, kind, exp, jti: randomUUID() };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${encoded}.${sign(encoded).toString('base64url')}`;
};

const readPayload = (encoded: string) => {
  try {
    return JSON.parse(Buffer.from(encoded, 'base64url').toString()) as TokenPayload | null;
  } catch {
    return null;
  }
};

export const verifyToken = (token: string, kind: TokenKind) => {
  const [encoded = '', signature = ''] = token.split('.');
  const actual = Buffer.from(signature, 'base64url');
  const expected = sign(encoded);
  // timingSafeEqual은 길이가 다르면 던진다
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return undefined;

  const payload = readPayload(encoded);
  if (payload?.kind !== kind || typeof payload.sub !== 'string') return undefined;
  return payload.exp > Date.now() ? payload : undefined;
};
