import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View, type TextInputInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useAppData } from '../data/AppData';
import { GLYPHS } from '../ui/kit';
import { AuthButton, AuthField, AuthScreen, AuthTitle, Brand, MIN_PASSWORD } from '../ui/auth';
import { useTheme } from '../ui/theme';

/** Where the password-reset email link lands: verify the link, then choose a new password. */
export default function ResetPassword() {
  const t = useTheme();
  const { completeEmailLink, setNewPassword, showToast } = useAppData();
  const params = useLocalSearchParams<{ code?: string; error_description?: string }>();
  const [state, setState] = useState<'checking' | 'ready' | 'failed'>(params.code ? 'checking' : 'failed');
  const [linkError, setLinkError] = useState<string | null>(params.error_description ?? null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  useEffect(() => {
    if (!params.code) return;
    completeEmailLink(params.code).then(r => {
      if (r.ok) setState('ready');
      else { setLinkError(r.message); setState('failed'); }
    });
    // Run once per link: the code can only be exchanged once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.code]);

  const errors = {
    password: password.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters` : null,
    confirm: !confirm ? 'Type the password again' : confirm !== password ? "Passwords don't match" : null,
  };

  const submit = async () => {
    setTried(true);
    setFormError(null);
    if (errors.password || errors.confirm) return;
    setBusy(true);
    const r = await setNewPassword(password);
    setBusy(false);
    if (!r.ok) { setFormError(r.message); return; }
    showToast('Password changed');
    router.replace('/');
  };

  if (state === 'checking') {
    return (
      <AuthScreen>
        <Brand />
        <View style={{ alignItems: 'center', gap: 16, marginTop: 48 }}>
          <ActivityIndicator color={t.accentFill} size="large" />
          <Text style={{ fontSize: 16, color: t.sec }}>Checking your link…</Text>
        </View>
      </AuthScreen>
    );
  }

  if (state === 'failed') {
    return (
      <AuthScreen>
        <Brand />
        <View style={{ gap: 20, marginTop: 24 }}>
          <AuthTitle title="Link not valid" sub={`${linkError ?? 'This reset link is incomplete.'} Request a new one from Log in.`} />
          <AuthButton label="Go to Log in" onPress={() => router.replace('/login')} />
        </View>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen>
      <Brand />
      <AuthTitle title="Choose a new password" sub="You'll use it the next time you log in." />
      <AuthField
        label="New password" icon={GLYPHS.lock} placeholder="Create a password" value={password} onChangeText={setPassword}
        secure autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" returnKeyType="next" submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()} hint={`At least ${MIN_PASSWORD} characters`} error={tried ? errors.password : null}
      />
      <AuthField
        inputRef={confirmRef} label="Confirm password" icon={GLYPHS.lock} placeholder="Confirm your password" value={confirm} onChangeText={setConfirm}
        secure autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" returnKeyType="go"
        onSubmitEditing={submit} error={tried ? errors.confirm : null}
      />
      {formError ? <Text accessibilityLiveRegion="polite" style={{ fontSize: 14, color: t.danger }}>{formError}</Text> : null}
      <AuthButton label="Save password" onPress={submit} busy={busy} />
    </AuthScreen>
  );
}
