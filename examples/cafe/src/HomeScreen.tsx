import { useEffect, useState } from 'react';
import { ActivityIndicator, Button, StyleSheet, Text, View } from 'react-native';

import { copy } from './copy';
import { fetchProfile, type Profile } from './profile';
import { logout } from './session';

type Result = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; profile: Profile };

const formatNumber = (value: number) => value.toLocaleString('ko-KR');
const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });

export const HomeScreen = () => {
  const [result, setResult] = useState<Result>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isStale = false;
    const load = async () => {
      let next: Result;
      try {
        next = { kind: 'ready', profile: await fetchProfile() };
      } catch {
        next = { kind: 'failed' };
      }
      if (!isStale) setResult(next);
    };
    void load();
    return () => {
      isStale = true;
    };
  }, [attempt]);

  const retry = () => {
    setResult({ kind: 'loading' });
    setAttempt((count) => count + 1);
  };

  return (
    <View style={styles.screen}>
      {result.kind === 'loading' && (
        <View accessibilityLiveRegion='polite' style={styles.notice}>
          <ActivityIndicator />
          <Text>{copy.home.loading}</Text>
        </View>
      )}
      {result.kind === 'failed' && (
        <View style={styles.notice}>
          <Text accessibilityLiveRegion='polite' accessibilityRole='alert' style={styles.error}>
            {copy.home.failed}
          </Text>
          <Button onPress={retry} title={copy.home.retry} />
        </View>
      )}
      {result.kind === 'ready' && <ProfileView profile={result.profile} />}
      <Button onPress={logout} title={copy.home.logout} />
    </View>
  );
};

type ProfileViewProps = { profile: Profile };

const ProfileView = ({ profile }: ProfileViewProps) => {
  const { name, label, points, coupons, orders } = profile;
  return (
    <>
      <View>
        <Text accessibilityRole='header' style={styles.name}>
          {name}
        </Text>
        <Text style={styles.muted}>{label}</Text>
      </View>
      <View>
        <Text>{copy.home.points}</Text>
        <Text style={styles.points}>{formatNumber(points)}P</Text>
      </View>
      <View>
        <Text>{copy.home.coupons}</Text>
        <Text style={styles.coupons}>{formatNumber(coupons)}장</Text>
      </View>
      <View>
        <Text accessibilityRole='header' style={styles.sectionTitle}>
          {copy.home.orders}
        </Text>
        {orders.length === 0 && <Text style={styles.muted}>{copy.home.noOrders}</Text>}
        {orders.map(({ id, menu, price, orderedAt }) => (
          <View key={id} style={styles.order}>
            <View>
              <Text style={styles.menu}>{menu}</Text>
              <Text style={styles.muted}>{formatDate(orderedAt)}</Text>
            </View>
            <Text style={styles.menu}>{formatNumber(price)}원</Text>
          </View>
        ))}
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  screen: { gap: 24 },
  notice: { gap: 12, paddingVertical: 48 },
  error: { color: '#b00020', textAlign: 'center' },
  name: { fontSize: 28, fontWeight: 'bold' },
  muted: { color: '#595959' },
  points: { fontSize: 56, fontWeight: 'bold' },
  coupons: { fontSize: 28, fontWeight: 'bold' },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 8 },
  order: {
    alignItems: 'center',
    borderBottomColor: '#ddd',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  menu: { fontSize: 16 },
});
