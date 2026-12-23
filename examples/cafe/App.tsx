import { StatusBar } from 'expo-status-bar';
import { StatusBar as NativeStatusBar, ScrollView, StyleSheet, View } from 'react-native';

import { HomeScreen } from './src/HomeScreen';
import { LoginScreen } from './src/LoginScreen';
import { useSession } from './src/session';

export const App = () => {
  const accountId = useSession(({ session }) => session?.accountId);

  return (
    <View style={styles.screen}>
      <StatusBar style='dark' />
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior='automatic'
        // 계정이 바뀌면 앞 계정의 정보와 스크롤 위치를 남기지 않는다
        key={accountId ?? 'login'}
        keyboardShouldPersistTaps='handled'
      >
        {accountId === undefined ? <LoginScreen /> : <HomeScreen />}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    backgroundColor: '#fff',
    flex: 1,
    // 안드로이드는 화면이 상태 표시줄 밑까지 그려진다. iOS에서는 값이 없고 ScrollView가 스스로 비킨다
    paddingTop: NativeStatusBar.currentHeight ?? 0,
  },
  content: { padding: 24, paddingBottom: 64 },
});
