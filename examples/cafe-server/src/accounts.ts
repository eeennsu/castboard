type Order = { id: string; menu: string; price: number; orderedAt: string };

export type Profile = {
  accountId: string;
  name: string;
  label: string;
  points: number;
  coupons: number;
  orders: Order[];
};

type Account = { email: string; password: string; profile: Profile };

const PASSWORD = 'cafe1234';

export const ACCOUNTS: Account[] = [
  {
    email: 'new@cafe.test',
    password: PASSWORD,
    profile: {
      accountId: 'user-new',
      name: '김새봄',
      label: '신규 회원',
      points: 0,
      coupons: 0,
      orders: [],
    },
  },
  {
    email: 'zero@cafe.test',
    password: PASSWORD,
    profile: {
      accountId: 'user-zero',
      name: '이가을',
      label: '포인트 0원',
      points: 0,
      coupons: 1,
      orders: [
        { id: 'zero-3', menu: '카페라떼', price: 5000, orderedAt: '2026-12-18T08:40:00+09:00' },
        { id: 'zero-2', menu: '아메리카노', price: 4500, orderedAt: '2026-12-11T12:15:00+09:00' },
        { id: 'zero-1', menu: '유자차', price: 5500, orderedAt: '2026-12-02T15:30:00+09:00' },
      ],
    },
  },
  {
    email: 'regular@cafe.test',
    password: PASSWORD,
    profile: {
      accountId: 'user-regular',
      name: '박여름',
      label: '단골',
      points: 12400,
      coupons: 5,
      orders: [
        { id: 'regular-8', menu: '콜드브루', price: 5000, orderedAt: '2026-12-22T08:10:00+09:00' },
        { id: 'regular-7', menu: '카푸치노', price: 5000, orderedAt: '2026-12-21T09:05:00+09:00' },
        {
          id: 'regular-6',
          menu: '치즈케이크',
          price: 6500,
          orderedAt: '2026-12-20T14:20:00+09:00',
        },
        {
          id: 'regular-5',
          menu: '바닐라라떼',
          price: 5500,
          orderedAt: '2026-12-19T08:12:00+09:00',
        },
        {
          id: 'regular-4',
          menu: '아메리카노',
          price: 4500,
          orderedAt: '2026-12-18T08:09:00+09:00',
        },
        { id: 'regular-3', menu: '크루아상', price: 4000, orderedAt: '2026-12-17T08:11:00+09:00' },
        { id: 'regular-2', menu: '카페모카', price: 5500, orderedAt: '2026-12-16T13:45:00+09:00' },
        {
          id: 'regular-1',
          menu: '아메리카노',
          price: 4500,
          orderedAt: '2026-12-15T08:10:00+09:00',
        },
      ],
    },
  },
];
