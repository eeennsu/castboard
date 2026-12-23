import { registerRootComponent } from 'expo';

import { App } from './App';
import { refresh } from './src/session';

// 이 모양이어야 릴리스 번들에 castboard가 실리지 않는다
if (__DEV__) require('./src/castboard');

// 실패하면 홈 화면이 내 정보를 부르다 오류를 보인다
refresh().catch(() => undefined);

registerRootComponent(App);
