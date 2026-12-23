const CONNECT_EXAMPLE = `// castboard.ts
import { connectCastboard } from 'castboard';

connectCastboard({
  app: 'cafe',
  env: 'development',
  allowedEnvs: ['development'],
  device: { id, name },
  session: {
    read: () => ({ accountId, expiresAt, data }),
    apply: (data) => {},
    subscribe: (onChange) => () => {},
  },
});

// index.js
if (__DEV__) require('./castboard');`;

export const copy = {
  title: 'castboard',
  online: '서버 연결됨',
  connecting: '서버에 연결하는 중',
  offline: '서버와 끊겼다. 다시 연결하는 중',
  disconnected: '서버와 끊겼다',
  invalidName: '카드 이름은 1자부터 40자까지 쓸 수 있다',
  loading: '기기를 불러오는 중',
  empty: {
    title: '연결된 기기가 없다',
    guide: '앱에 아래 코드를 넣고 다시 켜면 기기가 여기에 나타난다.',
    example: CONNECT_EXAMPLE,
    condition: '개발 빌드이면서 env가 allowedEnvs에 있을 때만 켜진다.',
  },
  platform: { ios: 'iOS', android: 'Android' },
  status: {
    switching: '다시 켜는 중',
    switched: '전환됨',
    failed: '전환하지 못했다',
  },
  retry: '다시 시도',
  dismiss: '닫기',
  accounts: '계정',
  loggedOut: '로그아웃 상태',
  usedElsewhere: '다른 기기에서도 사용',
  revive: '같은 계정으로 다시 로그인하면 되살아난다',
  expiry: {
    unknown: '만료일 모름',
    expired: '만료',
    soon: '1시간 안에 만료',
    hours: (count: number) => `${count}시간 남음`,
    days: (count: number) => `${count}일 남음`,
  },
  cardName: '카드 이름',
  save: '저장',
  cancel: '취소',
  unsaved: {
    title: '저장 안 한 계정',
    warning: '지금 계정은 서랍에 없어서 버리고 전환하면 다시 로그인해야 한다.',
    saveAndSwitch: '이름 붙여 저장하고 전환',
    discardAndSwitch: '버리고 전환',
  },
  menu: {
    label: (name: string) => `${name} 메뉴`,
    rename: '이름 바꾸기',
    overwrite: '지금 로그인으로 덮어쓰기',
    remove: '삭제',
  },
  remove: {
    title: '카드 삭제',
    warning: (name: string) => `"${name}" 카드를 삭제하면 저장한 로그인도 지워지고 되돌릴 수 없다.`,
  },
};
