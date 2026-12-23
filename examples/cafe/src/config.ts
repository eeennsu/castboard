import { Platform } from 'react-native';
import { z } from 'zod';

const API_PORT = 4750;
// 안드로이드 에뮬레이터에서 PC의 127.0.0.1은 10.0.2.2다
const host = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';

export const config = {
  mode: z.enum(['development', 'production']).optional().parse(process.env.EXPO_PUBLIC_MODE),
  apiUrl: `http://${host}:${API_PORT}`,
};
