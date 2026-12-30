# castboard

castboard는 iOS 시뮬레이터, Android 에뮬레이터, USB로 연결한 Android 실기기에서 도는 React Native 앱의 로그인 상태를 PC에 이름 붙여 저장하는 개발 도구다. 저장한 계정은 웹 화면에서 한 번 눌러 바꿀 수 있어서, 계정마다 다른 화면을 볼 때 로그아웃과 로그인을 반복하지 않아도 된다.

![기기 두 대가 나란히 있고, 기기마다 저장한 계정 목록과 지금 쓰는 계정이 표시된 웹 화면](docs/assets/web.png)

위 그림은 실제 기기 대신 테스트용 가짜 앱 두 개를 castboard 서버에 연결하고 웹 화면을 찍은 것이다.

| 하려는 일                 | 볼 곳                                               |
| ------------------------- | --------------------------------------------------- |
| 쓰는 순서를 먼저 훑어본다 | [사용 방법](#사용-방법)                             |
| 준비된 앱으로 써 본다     | [예제 앱으로 해 보기](#예제-앱으로-해-보기)         |
| 내 앱에 붙인다            | [내 앱에 연결하기](#내-앱에-연결하기)               |
| 웹 화면에 기기가 안 뜬다  | [기기가 나타나지 않을 때](#기기가-나타나지-않을-때) |
| 토큰이 어디에 남는지 본다 | [토큰을 두는 곳](#토큰을-두는-곳)                   |
| 안 되는 것을 확인한다     | [알려진 한계](#알려진-한계)                         |

## 사용 방법

앱을 [한 번 연결해 두면](#내-앱에-연결하기) 그 뒤로는 이 순서로 쓴다.

1. castboard 레포에서 `pnpm castboard`로 서버를 켜고 브라우저로 `http://127.0.0.1:4747`을 연다.
2. 시뮬레이터나 에뮬레이터에서 앱을 개발 빌드로 켠다. 웹 화면에 기기가 나타난다. Android 실기기를 쓴다면 먼저 [USB로 연결한다](#android-실기기를-연결하기).
3. 앱에서 로그인한 뒤 웹 화면의 "저장 안 한 계정"에 이름을 적고 저장한다. 저장한 로그인 하나를 카드라고 부른다.
4. 계정을 더 저장하려면 웹 화면에서 "로그아웃 상태"를 누르고, 앱에서 다른 계정으로 로그인해 똑같이 저장한다.
5. 웹 화면에서 카드를 누른다. 앱이 다시 켜지면서 그 계정으로 바뀐다.

4번에서 앱의 로그아웃 버튼은 쓰지 않는다. 로그아웃할 때 토큰을 무효로 만드는 서버라면 방금 저장한 카드도 못 쓰게 된다.

### 웹 화면에서 할 수 있는 일

| 하려는 일            | 방법                                     |
| -------------------- | ---------------------------------------- |
| 계정 바꾸기          | 카드를 누른다                            |
| 로그인 화면 보기     | "로그아웃 상태"를 누른다                 |
| 지금 로그인 저장하기 | "저장 안 한 계정"에 이름을 적고 저장     |
| 카드 이름 바꾸기     | 카드 옆 `⋯` → "이름 바꾸기"              |
| 카드 내용 바꾸기     | 카드 옆 `⋯` → "지금 로그인으로 덮어쓰기" |
| 카드 지우기          | 카드 옆 `⋯` → "삭제"                     |

저장하지 않은 계정을 쓰다가 카드를 누르면 저장하고 전환할지, 버리고 전환할지 묻는다. "전환됨"은 다시 켜진 앱이 알려 준 계정 ID가 고른 카드와 같을 때만 표시된다.

### Android 실기기를 연결하기

폰에서 USB 디버깅을 켜고 케이블로 PC에 연결한 뒤 다음 명령을 실행한다. 폰의 4747 포트를 PC의 castboard 서버로 이어 준다.

```sh
adb reverse tcp:4747 tcp:4747
```

케이블을 뽑거나 폰을 다시 켜면 연결이 풀리니 그때마다 다시 실행한다. 폰이나 에뮬레이터가 여러 대 켜져 있으면 `adb devices`로 일련번호를 보고 `adb -s <일련번호> reverse tcp:4747 tcp:4747`로 폰을 고른다.

예제 앱을 실기기에서 쓰려면 로그인 서버의 포트도 `adb reverse tcp:4750 tcp:4750`으로 이어 준다.

## 예제 앱으로 해 보기

카페 주문 앱과 이 앱이 쓰는 로그인 서버가 레포에 들어 있다. 다음 도구가 필요하다.

- Node.js 22.18 이상
- pnpm
- iOS 시뮬레이터를 쓰려면 Xcode, Android 에뮬레이터를 쓰려면 Android Studio

Xcode나 Android Studio를 처음 설치한다면 [Expo의 개발 환경 안내](https://docs.expo.dev/get-started/set-up-your-environment/)에서 development build를 로컬에서 만드는 방법을 따른다. 예제 앱은 네이티브 모듈인 MMKV를 쓰기 때문에 Expo Go에서는 돌지 않는다.

### 1. 설치하고 빌드한다

이 레포를 clone한 폴더에서 실행한다.

```sh
pnpm install
pnpm build
```

예제 앱이 빌드 결과인 `packages/castboard/dist`를 불러오므로 `pnpm build`가 꼭 필요하다. 처음 설치할 때 나오는 `Failed to create bin` 경고는 빌드하기 전이라 생기는 것이니 무시한다.

### 2. 터미널 세 개를 켠다

레포 루트에서 터미널마다 하나씩 실행하고 켜 둔다.

| 터미널 | 명령                                                       | 하는 일                                                   |
| ------ | ---------------------------------------------------------- | --------------------------------------------------------- |
| 1      | `pnpm castboard`                                           | castboard 서버. 브라우저로 `http://127.0.0.1:4747`을 연다 |
| 2      | `pnpm cafe-server`                                         | 예제 앱의 로그인 서버                                     |
| 3      | `pnpm --filter cafe android` 또는 `pnpm --filter cafe ios` | 예제 앱을 빌드하고 실행한다. 처음에는 오래 걸린다         |

앱이 켜지면 웹 화면에 기기가 나타난다. iOS에서는 전환이 되는지 아직 확인하지 못했다.

### 3. 계정을 저장하고 전환한다

앱의 로그인 화면에서 테스트 계정을 누르면 이메일과 비밀번호가 채워진다. 비밀번호는 모두 `cafe1234`다.

| 계정       | 이메일              | 홈 화면                          |
| ---------- | ------------------- | -------------------------------- |
| 신규 회원  | `new@cafe.test`     | 0P, 쿠폰 0장, 주문 없음          |
| 포인트 0원 | `zero@cafe.test`    | 0P, 쿠폰 1장, 최근 주문 3건      |
| 단골       | `regular@cafe.test` | 12,400P, 쿠폰 5장, 최근 주문 8건 |

1. 앱에서 신규 회원으로 로그인하고 웹 화면에서 이름을 적어 저장한다.
2. 웹 화면에서 "로그아웃 상태"를 누른다. 앱이 다시 켜지고 로그인 화면이 나온다.
3. 단골로 로그인하고 같은 방법으로 저장한다.
4. 웹 화면에서 신규 회원 카드를 누른다. 앱이 다시 켜지고 로그인 없이 신규 회원의 홈이 나오면 성공이다.

카페 서버에는 문제 상황을 재현하는 옵션이 있다. `pnpm cafe-server --refresh-delay=5000 --rotate`로 켜면 토큰 재발급 응답이 5초 늦어지고, 재발급할 때 옛 리프레시 토큰이 무효가 된다.

## 내 앱에 연결하기

### 패키지 설치

castboard는 아직 npm에 없어서 이 레포에서 타르볼을 만들어 설치한다. 타르볼은 레포 루트에 생긴다.

```sh
pnpm install
pnpm build
pnpm --filter castboard pack
```

앱 루트에서 타르볼을 설치한다.

```sh
npm install --no-save <castboard 레포 경로>/castboard-0.1.0.tgz
```

지금까지 확인한 설치 방법은 이 명령뿐이다. `--no-save`를 붙였으므로 `package.json`은 바뀌지 않지만, 나중에 `npm install`을 실행하면 castboard가 지워져서 다시 설치해야 한다.

팀 레포라서 진입 파일을 고칠 수 없다면 아래의 진입 파일 단계만 [추적 파일을 바꾸지 않고 연결하기](docs/guides/local-only-setup.md)로 대신한다. 연결 코드를 채울 때는 똑같이 [항목마다 지킬 것](#항목마다-지킬-것)을 따른다.

### 진입 파일

앱의 진입 파일에서 연결 코드를 부른다.

```ts
if (__DEV__) require('./src/castboard');
```

`import`로 바꾸면 릴리스 번들에도 castboard가 실리므로 이 모양을 그대로 쓴다.

### 연결 코드

아래는 MMKV를 쓰는 예제 앱의 [`examples/cafe/src/castboard.ts`](examples/cafe/src/castboard.ts)를 줄인 것이다. `castboard`에서 가져오는 것은 `connectCastboard`뿐이고, 나머지는 앱에 있는 코드로 바꾼다.

```ts
// src/castboard.ts
import { connectCastboard } from 'castboard';

import { config } from './config';
import { getDeviceId, getDeviceName } from './device';
import {
  freezeSession,
  parseSaved,
  pendingRefresh,
  SESSION_KEY,
  storage,
  unfreezeSession,
} from './session';

connectCastboard({
  app: 'my-app',
  env: config.mode,
  allowedEnvs: ['development'],
  device: { id: getDeviceId(), name: getDeviceName() },
  session: {
    read: async () => {
      // 진행 중인 토큰 재발급을 기다린다
      await pendingRefresh()?.catch(() => undefined);
      const data = storage.getString(SESSION_KEY);
      if (data === undefined) return null;
      // 저장된 값이 깨졌으면 던지지 않고 null을 돌려주는 함수다
      const session = parseSaved(data);
      if (!session) return null;
      return { accountId: session.accountId, expiresAt: session.refreshExpiresAt, data };
    },
    apply: (data) => {
      if (data !== null && typeof data !== 'string') throw new TypeError('data가 글이 아니다');
      // 재시작할 때까지 재발급과 스토어의 저장을 멈춘다
      freezeSession();
      try {
        // 앱의 로그아웃이 계정별 캐시도 지운다면 여기서 함께 지운다
        if (data === null) storage.remove(SESSION_KEY);
        else storage.set(SESSION_KEY, data);
      } catch (error) {
        unfreezeSession();
        throw error;
      }
    },
    subscribe: (onChange) => {
      const listener = storage.addOnValueChangedListener((key) => {
        if (key === SESSION_KEY) onChange();
      });
      return () => listener.remove();
    },
  },
});
```

`freezeSession`과 `pendingRefresh`를 만드는 방법은 [`examples/cafe/src/session.ts`](examples/cafe/src/session.ts)에, `getDeviceId`와 `parseSaved`는 위의 예제 앱 파일에 있다. `getDeviceName`은 같은 파일의 `device.name`에 적힌 식을 함수로 옮기면 된다.

### 항목마다 지킬 것

**`app`과 `env`**

- 카드는 `app`과 `env`의 짝마다 따로 저장된다.
- `env`는 앱 설정에서 읽는다. `'development'`처럼 문자열로 적으면 앱의 서버를 운영으로 바꿔도 castboard가 켜진다.

**`device`**

- `id`는 앱을 다시 켜도 같고 기기마다 달라야 한다. 앱 저장소에 한 번 만들어 두고 계속 쓴다. 두 기기의 ID가 같으면 나중에 연결된 기기가 먼저 연결된 기기를 끊는다.
- `name`은 웹 화면에 표시할 이름이다. 기기마다 다르게 주어야 여러 대를 켰을 때 구분하기 쉽다. 예제 앱은 `expo-device`의 `deviceName`을 쓰고, 이 값이 없으면 `modelName`을 쓴다.

**`session.read`**: 저장된 로그인을 돌려준다. Promise를 돌려줘도 된다.

- `accountId`와 토큰은 한 값에서 꺼낸다. 저장소의 한 키에 함께 저장하거나 토큰에서 ID를 뽑으면 된다. 따로 저장하면 둘이 어긋나도 castboard가 알아채지 못하고 "전환됨"을 표시한다.
- `expiresAt`은 다시 로그인해야 하는 시각(epoch ms)이고, 모르면 `null`이다. 보통 리프레시 토큰의 만료 시각을 쓴다. `null`로 주면 castboard가 어느 토큰이 최신인지 만료일로 비교하지 못해, 오래 꺼져 있던 기기가 옛 토큰으로 최신 카드를 덮을 수 있다.
- `data`는 `null`이 아닌 JSON 값이어야 한다. castboard는 내용을 해석하지 않고 보관했다가 `apply`에 그대로 넘긴다.
- 토큰을 재발급하는 중이면 끝날 때까지 기다린 뒤 읽는다. 재발급할 때 옛 토큰을 무효로 만드는 서버에서는 기다리지 않고 전환하면 카드에 못 쓰는 토큰이 남을 수 있다.
- 기다리는 재발급에는 시간 제한을 둔다. `read`가 끝나지 않으면 castboard가 그 뒤에 할 일도 모두 멈춘다. 전환은 30초가 지나면 실패로 처리되므로 제한은 그보다 짧아야 한다. 예제 앱은 15초로 두었다.
- 로그아웃 상태면 `null`을 돌려준다. `accountId`를 빈 문자열로 주면 서버가 메시지를 거절한다.
- 저장된 값이 깨져서 읽을 수 없을 때도 오류를 던지지 말고 `null`을 돌려준다.

**`session.apply`**: 받은 `data`를 저장소에 쓴다. `null`을 받으면 로그아웃 상태로 만든다. Promise를 돌려줘도 되고, 끝나면 castboard가 앱을 다시 불러온다.

- 상태 관리 스토어를 거치지 않고 저장소에 직접 쓴다. 재발급 도중에 스토어를 바꾸면 늦게 온 응답이 새 계정의 ID와 옛 계정의 토큰을 섞어 저장할 수 있다.
- 앱의 로그아웃이 기기에서 지우는 것(계정별 캐시 등)을 똑같이 지운다. 남겨 두면 옛 계정의 데이터가 새 계정의 화면에 나올 수 있다. 서버의 로그아웃 API는 부르지 않는다. 그 API가 토큰을 무효로 만들면 저장한 카드도 쓸 수 없다.
- 앱이 재시작할 때까지 토큰 재발급과 스토어의 저장을 멈춘다. 메모리에 남은 옛 계정이 방금 쓴 로그인을 덮을 수 있기 때문이다.
- 저장에 실패하면 멈춘 것을 되돌리고 오류를 던진다. 이때 castboard는 앱을 다시 불러오지 않고 웹 화면에 실패를 표시한다.

**`session.subscribe`**: 저장된 로그인이 바뀔 때마다 `onChange`를 부르고, 구독을 푸는 함수를 돌려준다.

- 로그인과 로그아웃뿐 아니라 토큰을 재발급받았을 때도 불러야 한다. castboard는 이때 같은 계정의 카드를 새 토큰으로 고친다.

### 켜고 확인하기

castboard 레포에서 서버를 켜고 브라우저로 `http://127.0.0.1:4747`을 연다.

```sh
pnpm castboard
```

그다음 앱을 개발 빌드로 다시 켜면 웹 화면에 기기가 나타난다. 추적 파일을 바꾸지 않는 방법으로 연결했다면 [가이드 4절](docs/guides/local-only-setup.md#4-서버와-metro를-켠다)대로 Metro를 `--config`와 함께 먼저 켠다. 나타나지 않으면 [기기가 나타나지 않을 때](#기기가-나타나지-않을-때)를 본다.

## 기기가 나타나지 않을 때

위에서부터 차례로 확인한다.

1. castboard 서버가 켜져 있고 웹 화면 오른쪽 위에 "서버 연결됨"이 보이는지 확인한다.
2. 앱의 개발 콘솔에 `castboard: 허용한 서버 환경이 아니라 켜지 않는다`로 시작하는 줄이 있는지 본다. 있으면 `env` 값이 `allowedEnvs`에 없는 것이다.
3. 예제 앱이라면 `examples/cafe/.env`에 `EXPO_PUBLIC_MODE=development`가 있는지 확인한다. 값을 고쳤다면 Metro를 끄고 `pnpm --filter cafe start --clear`로 다시 켠 뒤 앱을 다시 연다.
4. 추적 파일을 바꾸지 않는 방법으로 연결했다면 Metro를 [`--config`와 함께](docs/guides/local-only-setup.md#4-서버와-metro를-켠다) 켰는지 확인한다.
5. Android 실기기라면 `adb reverse --list`에 `tcp:4747`이 있는지 본다. 없으면 [USB 연결 명령](#android-실기기를-연결하기)을 다시 실행한다.

## 켜지는 조건

castboard는 개발 빌드(`__DEV__`)이면서 `env`가 `allowedEnvs`에 있을 때만 서버에 연결한다. `env`가 `undefined`이거나 `allowedEnvs`가 비어 있으면 켜지지 않는다. 개발 빌드인데 환경 때문에 켜지지 않았다면 콘솔에 `castboard: 허용한 서버 환경이 아니라 켜지 않는다`로 시작하는 줄이 남는다.

`allowedEnvs`에는 테스트 계정만 쓰는 서버 환경을 적는다. 운영 환경은 테스트 전용 계정으로만 로그인할 때 넣는다. 저장한 토큰이 PC에 암호화되지 않은 채 남으므로 실제 고객 계정은 저장하지 않는다.

castboard 서버가 꺼져 있으면 앱은 평소처럼 돌면서 3초마다 다시 연결을 시도한다.

## 토큰을 두는 곳

저장한 로그인은 토큰까지 포함해 `~/.castboard/drawers.json`에 암호화하지 않고 저장한다. macOS에서는 폴더 권한을 0700, 파일 권한을 0600으로 두어 다른 사용자가 읽지 못하게 한다. 윈도우에서는 사용자 폴더의 권한을 그대로 따른다.

- 서버는 `127.0.0.1`에만 열리고, 다른 웹사이트에서 온 WebSocket 연결을 거절한다.
- 웹 화면과 서버 로그에는 토큰을 보내거나 남기지 않는다.
- **같은 PC 사용자로 실행한 다른 프로그램은 막지 않는다.** 그런 프로그램은 파일을 읽을 수도 있고 서버에 연결할 수도 있다.

저장한 로그인을 모두 지우려면 서버를 끄고 이 파일을 삭제한다.

## 알려진 한계

- 전환까지 확인한 환경은 macOS에 연결한 Android 에뮬레이터 한 대와 Android 실기기 한 대(Galaxy Z Fold4, Android 16)다. iOS 시뮬레이터에서는 예제 앱의 빌드와 설치까지만 됐고 전환은 확인하지 못했다. 윈도우에서는 확인하지 못했다.
- 타르볼로 설치한 앱에서는 React Native CLI 앱의 번들에 castboard가 실리는 것까지만 확인했다. 그 앱을 띄워 전환해 보지는 않았다.
- iOS 실기기는 지원하지 않는다.
- 폰이 잠겨 있으면 전환이 실패할 수 있으니 잠금을 풀고 화면을 켜 둔 채로 쓴다.
- 저장소는 MMKV로만 확인했다. `read`와 `apply`가 Promise를 돌려줄 수 있어 비동기 저장소도 연결할 수 있게 만들었지만 시험하지는 않았다.
- 포인트나 주문 같은 서버의 계정 상태는 되돌리지 않는다. 카드 이름은 직접 붙인 메모라서 계정 상태가 바뀌어도 그대로다.
- 만료된 카드로는 전환할 수 없다. 앱에서 같은 계정으로 다시 로그인하면 카드가 되살아난다.
- 재발급할 때 옛 토큰을 무효로 만드는 서버에서는 다음 두 경우에 로그아웃될 수 있다.
  - 한 계정을 두 기기에서 쓰면 한쪽이 재발급받을 때 다른 쪽의 토큰이 무효가 된다.
  - 재발급 도중에 개발자가 직접 앱을 다시 불러오면 새 토큰을 받지 못한다. castboard로 전환할 때는 `read`가 재발급을 기다리므로 이 문제가 생기지 않는다.
- 포트는 4747로 고정되어 있다. 서버는 PC에 하나만 켜고 여러 앱이 함께 쓴다.

## 개발

```sh
pnpm check
```

빌드, 타입 검사, 린트, 포맷 검사, 테스트를 차례로 실행한다.

| 폴더                   | 내용                                     |
| ---------------------- | ---------------------------------------- |
| `packages/castboard`   | 앱에서 불러오는 클라이언트와 PC 서버     |
| `packages/web`         | 웹 화면. 빌드하면 `castboard`에 들어간다 |
| `examples/cafe`        | Expo 예제 앱                             |
| `examples/cafe-server` | 예제 로그인 서버                         |

## 라이선스

[MIT](LICENSE)
