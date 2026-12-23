const CHECK_SERVER = '카페 서버가 켜져 있는지 확인하고 다시 시도한다.';

export const copy = {
  login: {
    title: '카페',
    email: '이메일',
    password: '비밀번호',
    submit: '로그인',
    submitting: '로그인하는 중',
    rejected: '이메일이나 비밀번호가 틀렸다. 고쳐서 다시 로그인한다.',
    failed: `로그인하지 못했다. ${CHECK_SERVER}`,
    testAccounts: '테스트 계정',
    testAccountsGuide: '계정을 누르면 위의 두 칸이 채워진다.',
  },
  home: {
    loading: '내 정보를 불러오는 중',
    failed: `내 정보를 불러오지 못했다. ${CHECK_SERVER}`,
    retry: '다시 시도',
    points: '포인트',
    coupons: '쿠폰',
    orders: '최근 주문',
    noOrders: '아직 주문이 없다',
    logout: '로그아웃',
  },
};
