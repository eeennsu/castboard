const LOCAL_HOSTS = ['127.0.0.1', 'localhost'];
// 안드로이드 에뮬레이터가 PC를 부르는 주소
const APP_HOSTS = [...LOCAL_HOSTS, '10.0.2.2'];

// 브라우저는 늘 Origin을 보내므로 없으면 앱이다
export const isAppOrigin = (origin: string | undefined, port: number): boolean =>
  origin === undefined || APP_HOSTS.some((host) => origin === `http://${host}:${port}`);

export const isWebRequest = (
  { origin, host }: { origin?: string; host?: string },
  port: number,
): boolean =>
  LOCAL_HOSTS.some((local) => origin === `http://${local}:${port}`) &&
  LOCAL_HOSTS.some((local) => host === `${local}:${port}`);
