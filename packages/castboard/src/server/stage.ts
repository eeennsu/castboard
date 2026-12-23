import {
  CLOSE_REPLACED,
  type AppCommand,
  type AppMessage,
  type DeviceStatus,
  type DeviceView,
  type Login,
  type Place,
  type WebCommand,
  type WebMessage,
} from '../protocol';
import {
  addCard,
  cardsIn,
  NOT_FOUND,
  overwriteCard,
  refreshCard,
  removeCard,
  renameCard,
  type Drawer,
  type Result,
} from './drawers';

export const SWITCH_TIMEOUT_MS = 30_000;

export type AppLink = {
  send: (command: AppCommand) => void;
  close: (code: number, reason: string) => void;
};

export type Stage = {
  hello: (link: AppLink, message: Extract<AppMessage, { type: 'hello' }>) => void;
  login: (link: AppLink, login: Login | null) => void;
  applyFailed: (link: AppLink, reason: string) => void;
  closed: (link: AppLink) => void;
  run: (command: WebCommand) => Result<null>;
  view: () => Extract<WebMessage, { type: 'state' }>;
};

type Device = Place &
  Pick<DeviceView, 'key' | 'name' | 'platform'> & {
    link: AppLink | null;
    bootId: string;
    login: Login | null;
    status: DeviceStatus;
    // 마지막으로 보낸 전환. 카드가 그 뒤에 바뀌어도 보낸 계정으로 확인한다
    sent: { accountId: string | null; isRetry: boolean } | null;
    timer: ReturnType<typeof setTimeout> | undefined;
  };

type Target = Pick<Extract<AppCommand, { type: 'apply' }>, 'accountId' | 'data'>;

const IDLE: DeviceStatus = { kind: 'idle' };
const LOGGED_OUT: Target = { accountId: null, data: null };
const DONE: Result<null> = { ok: true, value: null };

const reject = (reason: string) => ({ ok: false, reason }) as const;

const isOnTarget = ({ login, sent }: Device) =>
  sent !== null && (login?.accountId ?? null) === sent.accountId;

const settle = (device: Device, status: DeviceStatus) => {
  clearTimeout(device.timer);
  device.status = status;
};

const viewDevice = ({
  key,
  app,
  env,
  name,
  platform,
  link,
  login,
  status,
}: Device): DeviceView => ({
  key,
  app,
  env,
  name,
  platform,
  connected: link !== null,
  login: login && { accountId: login.accountId, expiresAt: login.expiresAt },
  status,
});

export const createStage = (options: {
  drawers: Drawer[];
  save: (drawers: Drawer[]) => void; // throw할 수 있다
  onChange: () => void;
  log: (line: string) => void;
}): Stage => {
  const { save, onChange, log } = options;
  let { drawers } = options;
  const devices = new Map<string, Device>();
  // 밀려난 연결의 늦은 로그인도 카드 갱신에 쓰므로 기기와 따로 기억한다
  const origins = new WeakMap<AppLink, Place & { key: string }>();

  const currentDevice = (link: AppLink): Device | undefined => {
    const origin = origins.get(link);
    const device = origin && devices.get(origin.key);
    return device?.link === link ? device : undefined;
  };

  const refresh = (place: Place, login: Login | null) => {
    if (!login) return;
    const refreshed = refreshCard(drawers, place, login);
    if (refreshed === drawers) return;
    drawers = refreshed;
    try {
      save(drawers);
    } catch {
      const card = cardsIn(drawers, place).find(({ accountId }) => accountId === login.accountId);
      log(`갱신한 카드를 서랍 파일에 쓰지 못했다: ${card?.name} (${login.accountId})`);
    }
  };

  const commit = (result: Result<Drawer[]>): Result<null> => {
    if (!result.ok) return result;
    try {
      save(result.value);
    } catch {
      return reject('서랍 파일에 쓰지 못했다');
    }
    drawers = result.value;
    onChange();
    return DONE;
  };

  const sendApply = (
    device: Device,
    target: string | null,
    { accountId, data }: Target,
    isRetry: boolean,
  ) => {
    settle(device, { kind: 'switching', target });
    device.sent = { accountId, isRetry };
    device.timer = setTimeout(() => {
      settle(device, { kind: 'failed', target, reason: '30초 안에 앱이 다시 연결되지 않았다' });
      onChange();
    }, SWITCH_TIMEOUT_MS);
    device.link?.send({ type: 'apply', accountId, data });
  };

  const updateLogin = (device: Device, login: Login | null) => {
    device.login = login;
    if (device.status.kind === 'switched' && !isOnTarget(device)) settle(device, IDLE);
  };

  // 다시 켜진 앱의 계정으로 전환 결과를 정한다
  const judge = (device: Device) => {
    const { status, sent } = device;
    if (status.kind !== 'switching' && status.kind !== 'failed') return;
    const { target } = status;
    if (isOnTarget(device)) return settle(device, { kind: 'switched', target });
    if (status.kind === 'failed') return;
    if (sent?.isRetry) {
      const reason = '다시 켰는데 다른 계정으로 로그인돼 있다';
      return settle(device, { kind: 'failed', target, reason });
    }
    const next =
      target === null ? LOGGED_OUT : cardsIn(drawers, device).find(({ id }) => id === target);
    if (!next)
      return settle(device, { kind: 'failed', target, reason: '전환하던 카드가 지워졌다' });
    sendApply(device, target, next, true);
  };

  const login: Stage['login'] = (link, nextLogin) => {
    const origin = origins.get(link);
    if (!origin) return;
    refresh(origin, nextLogin);
    const device = currentDevice(link);
    if (device) updateLogin(device, nextLogin);
    onChange();
  };

  const hello: Stage['hello'] = (link, message) => {
    if (origins.has(link)) return login(link, message.login);

    const { app, env, bootId, platform } = message;
    const { id, name } = message.device;
    const key = JSON.stringify([app, env, id]);
    origins.set(link, { key, app, env });
    refresh({ app, env }, message.login);

    const known = devices.get(key);
    const oldLink = known?.link;
    if (known) {
      const isRebooted = known.bootId !== bootId;
      Object.assign(known, { name, platform, link, bootId });
      updateLogin(known, message.login);
      if (isRebooted) judge(known);
    } else {
      devices.set(key, {
        key,
        app,
        env,
        name,
        platform,
        link,
        bootId,
        login: message.login,
        status: IDLE,
        sent: null,
        timer: undefined,
      });
    }
    // close가 그 자리에서 closed를 부를 수 있어 새 연결을 넣은 뒤에 닫는다
    oldLink?.close(CLOSE_REPLACED, '같은 기기의 새 연결이 들어왔다');
    onChange();
  };

  const switchDevice = (
    device: Device,
    { target, discardUnsaved }: Extract<WebCommand, { type: 'switch' }>,
  ): Result<null> => {
    const cards = cardsIn(drawers, device);
    const card = cards.find(({ id }) => id === target);
    if (target !== null && !card) return NOT_FOUND;
    if (card && card.expiresAt !== null && card.expiresAt <= Date.now()) {
      return reject('만료된 카드다. 같은 계정으로 다시 로그인하면 되살아난다');
    }
    const accountId = device.login?.accountId;
    const isUnsaved =
      accountId !== undefined && !cards.some((item) => item.accountId === accountId);
    if (isUnsaved && !discardUnsaved) return reject('지금 로그인이 서랍에 없다');
    sendApply(device, target, card ?? LOGGED_OUT, false);
    onChange();
    return DONE;
  };

  const dismiss = (device: Device): Result<null> => {
    if (device.link) settle(device, IDLE);
    else devices.delete(device.key);
    onChange();
    return DONE;
  };

  const run: Stage['run'] = (command) => {
    if (command.type === 'rename') return commit(renameCard(drawers, command.cardId, command.name));
    if (command.type === 'remove') return commit(removeCard(drawers, command.cardId));

    const device = devices.get(command.deviceKey);
    const isDismiss = command.type === 'dismiss';
    if (!device || (!device.link && !isDismiss)) return reject('기기가 연결돼 있지 않다');
    if (device.status.kind === 'switching') return reject('이미 전환하는 중이다');
    if (isDismiss) return dismiss(device);
    if (command.type === 'switch') return switchDevice(device, command);
    if (!device.login) return reject('로그인한 계정이 없다');
    return commit(
      command.type === 'save'
        ? addCard(drawers, device, command.name, device.login)
        : overwriteCard(drawers, device, command.cardId, device.login),
    );
  };

  return {
    hello,
    login,
    applyFailed: (link, reason) => {
      const device = currentDevice(link);
      if (device?.status.kind !== 'switching') return;
      settle(device, { kind: 'failed', target: device.status.target, reason });
      onChange();
    },
    closed: (link) => {
      const device = currentDevice(link);
      if (!device) return;
      const { kind } = device.status;
      if (kind === 'switching' || kind === 'failed') device.link = null;
      else devices.delete(device.key);
      onChange();
    },
    run,
    view: () => ({
      type: 'state',
      devices: [...devices.values()].map(viewDevice),
      drawers: drawers.map(({ app, env, cards }) => ({
        app,
        env,
        cards: cards.map(({ id, name, accountId, expiresAt, savedAt }) => ({
          id,
          name,
          accountId,
          expiresAt,
          savedAt,
        })),
      })),
    }),
  };
};
