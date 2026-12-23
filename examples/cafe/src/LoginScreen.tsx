import { useState } from 'react';
import { Button, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { isUnauthorized } from './api';
import { copy } from './copy';
import { login } from './session';

// examples/cafe-server/src/accounts.ts에 있는 계정이다
const TEST_PASSWORD = 'cafe1234';
const TEST_ACCOUNTS = [
  { label: '신규 회원', email: 'new@cafe.test' },
  { label: '포인트 0원', email: 'zero@cafe.test' },
  { label: '단골', email: 'regular@cafe.test' },
];

export const LoginScreen = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      await login(email.trim(), password);
    } catch (cause) {
      setError(isUnauthorized(cause) ? copy.login.rejected : copy.login.failed);
      setIsSubmitting(false);
    }
  };

  const fill = (accountEmail: string) => {
    setEmail(accountEmail);
    setPassword(TEST_PASSWORD);
  };

  return (
    <View style={styles.screen}>
      <Text accessibilityRole='header' style={styles.title}>
        {copy.login.title}
      </Text>

      <View style={styles.field}>
        <Text>{copy.login.email}</Text>
        <TextInput
          accessibilityLabel={copy.login.email}
          autoCapitalize='none'
          autoComplete='email'
          autoCorrect={false}
          keyboardType='email-address'
          onChangeText={setEmail}
          style={styles.input}
          value={email}
        />
      </View>
      <View style={styles.field}>
        <Text>{copy.login.password}</Text>
        <TextInput
          accessibilityLabel={copy.login.password}
          autoCapitalize='none'
          autoComplete='current-password'
          onChangeText={setPassword}
          secureTextEntry
          style={styles.input}
          value={password}
        />
      </View>
      {error !== null && (
        <Text accessibilityLiveRegion='polite' accessibilityRole='alert' style={styles.error}>
          {error}
        </Text>
      )}
      <Button
        disabled={isSubmitting}
        onPress={() => void submit()}
        title={isSubmitting ? copy.login.submitting : copy.login.submit}
      />

      <View>
        <Text accessibilityRole='header' style={styles.sectionTitle}>
          {copy.login.testAccounts}
        </Text>
        <Text style={styles.muted}>{copy.login.testAccountsGuide}</Text>
        {TEST_ACCOUNTS.map((account) => (
          <Pressable
            accessibilityRole='button'
            key={account.email}
            onPress={() => fill(account.email)}
            style={({ pressed }) => [styles.account, pressed && styles.pressed]}
          >
            <Text style={styles.accountLabel}>{account.label}</Text>
            <Text style={styles.muted}>{account.email}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { gap: 20 },
  title: { fontSize: 32, fontWeight: 'bold' },
  field: { gap: 6 },
  input: {
    borderColor: '#767676',
    borderRadius: 8,
    borderWidth: 1,
    color: '#000',
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  error: { color: '#b00020' },
  sectionTitle: { fontSize: 18, fontWeight: 'bold' },
  account: {
    borderBottomColor: '#ddd',
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 2,
    justifyContent: 'center',
    minHeight: 48,
    paddingVertical: 10,
  },
  pressed: { opacity: 0.5 },
  accountLabel: { fontSize: 16 },
  muted: { color: '#595959' },
});
