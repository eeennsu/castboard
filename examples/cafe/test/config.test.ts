import { expect, test, vi } from 'vitest';

const platform = vi.hoisted(() => ({ OS: 'ios', constants: { Fingerprint: '' } }));
vi.mock('react-native', () => ({ Platform: platform }));

test.each([
  ['ios', '', 'http://127.0.0.1:4750'],
  [
    'android',
    'google/sdk_gphone64_arm64/emu64a:16/BP22/1:user/release-keys',
    'http://10.0.2.2:4750',
  ],
  ['android', 'samsung/q4qksx/q4q:16/BP2A/1:user/release-keys', 'http://127.0.0.1:4750'],
])('기기마다 로그인 서버 주소가 다르다: %s %s', async (os, fingerprint, apiUrl) => {
  platform.OS = os;
  platform.constants.Fingerprint = fingerprint;
  vi.resetModules();
  const { config } = await import('../src/config');
  expect(config.apiUrl).toBe(apiUrl);
});
