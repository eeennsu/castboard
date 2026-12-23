# 추적 파일을 바꾸지 않고 연결하기

팀 레포에 castboard를 커밋하지 않고 내 컴퓨터에서만 연결하는 방법이다. git에서 제외한 파일 세 개를 앱 루트에 두고, Metro를 별도 설정으로 켠다. 그러면 Metro가 앱의 진입 파일 대신 로컬 진입 파일을 싣고, 이 파일이 castboard를 연결한 뒤 원래 진입 파일을 부른다.

React Native CLI로 만든 앱에서 Metro가 주는 번들까지 확인했다. 앱을 시뮬레이터에 띄워 보지는 않았고, Expo에서는 시험하지 않았다. 자세한 범위는 [시험한 범위](#시험한-범위)에 있다.

## 1. 패키지를 설치한다

castboard 레포에서 타르볼을 만든다. 파일은 castboard 레포 루트에 생긴다.

```sh
pnpm install
pnpm build
pnpm --filter castboard pack
```

`pnpm build`는 레포 루트에서 실행한다. castboard 패키지만 빌드하면 웹 화면이 타르볼에서 빠진다.

앱 루트에서는 `--no-save`를 붙여 설치한다.

```sh
npm install --no-save <castboard 레포 경로>/castboard-0.1.0.tgz
```

`--no-save`를 붙이면 `package.json`과 `package-lock.json`이 바뀌지 않는다. castboard가 쓰는 `zod`와 `ws`도 함께 설치된다. 다만 나중에 `npm install`을 실행하면 npm이 castboard를 지우므로 그때마다 위 명령을 다시 실행한다.

yarn과 pnpm으로는 시험하지 않았다.

## 2. 로컬 파일을 git에서 제외한다

`.gitignore`는 추적 파일이라 고치지 않는다. 대신 내 컴퓨터에만 적용되는 `.git/info/exclude`에 아래 세 줄을 더한다. 앱이 레포의 하위 폴더에 있어도 그대로 쓸 수 있다.

```
castboard.local.js
index.castboard.js
metro.castboard.config.js
```

워크트리에서는 `.git`이 폴더가 아니므로 `git rev-parse --git-path info/exclude`로 파일 위치를 찾는다.

## 3. 파일 세 개를 앱 루트에 만든다

진입 파일이 `index.js`이고 Metro 설정이 객체를 내보내는 `metro.config.js`인 앱을 기준으로 썼다.

### `castboard.local.js`

앱의 로그인을 읽고 쓰는 어댑터다. 아래는 최소 모양이라 그대로는 돌지 않는다. `앱에 맞게 바꿀 곳`이라고 적은 자리를 앱의 코드로 채운다.

```js
import { connectCastboard } from 'castboard';

// 앱에 맞게 바꿀 곳: 앱 설정과, 저장해 둔 기기 ID와 기기 이름을 돌려주는 함수
import { config } from './src/config';
import { getDeviceId, getDeviceName } from './src/device';

connectCastboard({
  // 앱에 맞게 바꿀 곳: 앱 이름
  app: 'my-app',
  // 앱에 맞게 바꿀 곳: 앱이 지금 쓰는 서버 환경
  env: config.mode,
  // 앱에 맞게 바꿀 곳: castboard를 켜도 되는 환경의 이름
  allowedEnvs: ['development'],
  device: { id: getDeviceId(), name: getDeviceName() },
  // 앱에 맞게 바꿀 곳: 로그인을 저장하는 방식
  session: {
    // 저장된 로그인을 { accountId, expiresAt, data }로 돌려준다. 로그아웃 상태면 null이다
    read: () => null,
    // data를 앱 저장소에 쓴다. null이면 로그인을 지운다
    apply: (data) => {},
    // 저장된 로그인이 바뀔 때 onChange를 부르고, 구독을 푸는 함수를 돌려준다
    subscribe: (onChange) => () => {},
  },
});
```

- `env`는 앱 설정에서 읽는다. castboard는 이 값이 `allowedEnvs`에 있을 때만 켜진다. `'development'`처럼 문자열로 적으면 앱의 서버를 운영으로 바꿔도 castboard가 켜져 운영 계정의 토큰까지 다루게 된다.
- `device.id`는 앱 저장소에 한 번 만들어 두고 계속 쓰는 값이어야 한다. 고정 문자열로 적으면 기기 두 대를 켰을 때 ID가 같아져, 나중에 붙은 기기가 먼저 붙은 기기의 연결을 끊는다. 만드는 방법은 아래 예제 파일의 `getDeviceId`에 있다.

`read`와 `apply`를 포함해 나머지 항목을 채울 때는 README의 [항목마다 지킬 것](../../README.md#항목마다-지킬-것)을 따른다.

실제로 채운 예는 예제 앱의 [`examples/cafe/src/castboard.ts`](../../examples/cafe/src/castboard.ts)에 있다. 토큰을 재발급하는 중에 전환하는 경우도 이 파일에서 다룬다.

### `index.castboard.js`

```js
if (__DEV__) require('./castboard.local');
require('./index.js');
```

`./index.js`에서 확장자를 빼면 안 된다. Metro는 부른 파일의 폴더와 요청한 이름으로 해석 결과를 캐시하는데, `./index`는 서버가 진입 파일을 찾을 때 쓰는 이름과 같다. 그래서 `./index`가 `index.castboard.js` 자신으로 풀리고 원래 앱은 번들에 실리지 않는다.

### `metro.castboard.config.js`

```js
const path = require('path');
const base = require('./metro.config');

const entry = path.resolve(__dirname, 'index.js');
const localEntry = path.resolve(__dirname, 'index.castboard.js');

module.exports = {
  ...base,
  resolver: {
    ...base.resolver,
    resolveRequest: (context, moduleName, platform) => {
      const resolve = base.resolver?.resolveRequest ?? context.resolveRequest;
      const found = resolve(context, moduleName, platform);
      const isEntry = found.type === 'sourceFile' && found.filePath === entry;
      return isEntry && context.originModulePath !== localEntry
        ? { type: 'sourceFile', filePath: localEntry }
        : found;
    },
  },
};
```

## 4. 서버와 Metro를 켠다

castboard 레포에서 서버를 켜고 브라우저로 `http://127.0.0.1:4747`을 연다. 서버는 켜 둔 채로 둔다.

```sh
pnpm castboard
```

앱 루트에서는 다른 터미널로 Metro를 켠다.

```sh
npx react-native start --config metro.castboard.config.js
```

그다음 앱을 시뮬레이터나 에뮬레이터에서 실행한다. 앱이 연결되면 웹 화면에 기기가 나타난다.

Metro는 앱보다 먼저 켠다. RN CLI 소스를 보면 `npx react-native run-ios`와 `run-android`는 Metro가 꺼져 있을 때 `--config` 없이 새로 켠다. 그러면 castboard가 번들에 실리지 않는다. 이 동작은 소스만 읽었고 직접 돌려 보지는 않았다.

castboard 없이 개발하려면 평소처럼 `--config` 없이 Metro를 켠다.

## 릴리스 빌드

릴리스 빌드는 이 설정을 읽지 않는다. RN의 iOS 빌드 스크립트는 `BUNDLE_CONFIG` 환경 변수가 있을 때만, Android Gradle 플러그인은 `bundleConfig`가 있을 때만 별도 Metro 설정을 쓰는데 RN CLI 기본 앱은 둘 다 정하지 않는다. 앱에서 이 값을 쓰고 있다면 `metro.castboard.config.js`를 가리키지 않는지 확인한다.

네이티브 릴리스 빌드를 직접 돌려 보지는 않았다. `npx react-native bundle --dev false`로 만든 iOS 번들에 castboard 코드가 없는 것까지 확인했다.

## 시험한 범위

2026-12-24에 새로 만든 RN CLI 앱으로 macOS에서 시험했다. 이 앱에는 로그인이 없어 `castboard.local.js`의 `env`, `device.id`, `device.name`에 고정 문자열을 넣고 시험했다. 나머지 두 파일은 위에 적은 그대로다.

| 항목                        | 버전    |
| --------------------------- | ------- |
| React Native                | 0.86.3  |
| @react-native-community/cli | 20.1.0  |
| Metro                       | 0.84.6  |
| castboard                   | 0.1.0   |
| Node.js                     | 24.23.0 |
| npm                         | 11.21.3 |

확인한 것은 다음과 같다.

- iOS와 Android 개발 번들이 `index.castboard.js`에서 시작하고, `castboard.local.js`를 `index.js`보다 먼저 부른다. 원래 앱도 번들에 있다.
- `--config` 없이 켠 Metro의 번들에는 castboard 코드가 없다.
- 설치하고 번들을 받은 뒤에도 처음에 있던 파일은 `node_modules`를 빼고 모두 그대로다. 로컬 파일 세 개만 늘었다.
- castboard 서버를 켜면 `http://127.0.0.1:4747`이 웹 화면의 HTML을 돌려준다.

확인하지 않은 것은 다음과 같다.

- 시뮬레이터나 에뮬레이터에서 앱을 실행해 castboard 서버에 연결하고 로그인을 전환하는 것
- 네이티브 릴리스 빌드
- Expo, yarn, pnpm, 윈도우
