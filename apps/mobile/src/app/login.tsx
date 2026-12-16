import { useRef, useState } from 'react';
import { Pressable, Text, View, type TextInputInstance } from 'react-native';
import { router } from 'expo-router';
import { useAppData } from '../data/AppData';
import { GLYPHS } from '../ui/kit';
import { WalletCoinArt } from '../ui/illustrations';
import { AuthButton, AuthField, AuthScreen, AuthTitle, Brand, EMAIL_RE, GoogleButton, OrDivider, SwitchLink } from '../ui/auth';
import { useTheme } from '../ui/theme';

/** Log in with a SpendWise (Supabase) account. The app opens as soon as the session exists. */
export default function Login() {
  const t = useTheme();
  const { signIn, sendPasswordReset, showToast } = useAppData();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  const emailError = !email.trim() ? 'Enter your email address' : !EMAIL_RE.test(email.trim()) ? 'Enter a valid email, like name@example.com' : null;
  const passwordError = !password ? 'Enter your password' : null;

  const submit = async () => {
    setTried(true);
    setFormError(null);
    setNotice(null);
    if (emailError || passwordError || busy) return;
    setBusy(true);
    const r = await signIn(email, password);
    setBusy(false);
    // On success the stack's guard swaps to the app.
    if (!r.ok) setFormError(r.message);
  };

  const forgot = async () => {
    setFormError(null);
    setNotice(null);
    if (emailError) { setTried(true); setFormError('Enter your email above, then tap Forgot password.'); return; }
    const r = await sendPasswordReset(email);
    if (r.ok) setNotice(`If ${email.trim()} has an account, a reset link is on its way. Open it on this phone.`);
    else setFormError(r.message);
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
        <Pressable accessibilityRole="button" onPress={forgot} hitSlop={6}
          style={{ alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: t.accent }}>Forgot password?</Text>
        </Pressable>
      </View>
      {formError ? <Text accessibilityLiveRegion="polite" style={{ fontSize: 14, lineHeight: 20, color: t.danger }}>{formError}</Text> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={{ fontSize: 14, lineHeight: 20, color: t.accent }}>{notice}</Text> : null}
      <AuthButton label={busy ? 'Logging in…' : 'Log in'} onPress={submit} busy={busy} />
      <OrDivider />
      <GoogleButton onPress={() => showToast('Google sign-in comes with online accounts')} />
      <SwitchLink prompt="Don't have an account?" action="Sign up" onPress={() => router.replace('/signup')} />
    </AuthScreen>
  );
}
