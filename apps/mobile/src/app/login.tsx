import { useRef, useState } from 'react';
import { Pressable, Text, View, type TextInputInstance } from 'react-native';
import { router } from 'expo-router';
import { useAppData } from '../data/AppData';
import { GLYPHS } from '../ui/kit';
import { WalletCoinArt } from '../ui/illustrations';
import { AuthButton, AuthField, AuthScreen, AuthTitle, Brand, EMAIL_RE, GoogleButton, OrDivider, SwitchLink } from '../ui/auth';
import { useTheme } from '../ui/theme';

/**
 * Log in. Screens only for now: there is no account server, so any well-formed email and password
 * signs in on this phone. Nothing is sent anywhere, and the password is never stored.
 */
export default function Login() {
  const t = useTheme();
  const { updateSettings, showToast } = useAppData();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState(false);
  const passwordRef = useRef<TextInputInstance>(null);

  const emailError = !email.trim() ? 'Enter your email address' : !EMAIL_RE.test(email.trim()) ? 'Enter a valid email, like name@example.com' : null;
  const passwordError = !password ? 'Enter your password' : null;

  const submit = async () => {
    setTried(true);
    if (emailError || passwordError) return;
    const e = email.trim().toLowerCase();
    // The stack's guard swaps to the app as soon as an account is set.
    await updateSettings({ account: { name: e.split('@')[0], email: e } });
  };

  return (
    <AuthScreen>
      <Brand />
      <View style={{ alignItems: 'center' }}><WalletCoinArt size={230} /></View>
      <AuthTitle title="Welcome back" sub="Log in to manage your expenses." />
      <AuthField
        label="Email address" icon={GLYPHS.mail} placeholder="Enter your email address" value={email} onChangeText={setEmail}
        keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress"
        returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} submitBehavior="submit"
        error={tried ? emailError : null}
      />
      <View style={{ gap: 4 }}>
        <AuthField
          inputRef={passwordRef} label="Password" icon={GLYPHS.lock} placeholder="Enter your password" value={password} onChangeText={setPassword}
          secure autoCapitalize="none" autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={submit}
          error={tried ? passwordError : null}
        />
        <Pressable accessibilityRole="button" onPress={() => showToast('Password reset comes with online accounts')} hitSlop={6}
          style={{ alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: t.accent }}>Forgot password?</Text>
        </Pressable>
      </View>
      <AuthButton label="Log in" onPress={submit} />
      <OrDivider />
      <GoogleButton onPress={() => showToast('Google sign-in comes with online accounts')} />
      <SwitchLink prompt="Don't have an account?" action="Sign up" onPress={() => router.replace('/signup')} />
    </AuthScreen>
  );
}
