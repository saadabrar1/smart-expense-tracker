import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useAppData } from '../data/AppData';
import { AuthButton, AuthScreen, AuthTitle, Brand } from '../ui/auth';
import { useTheme } from '../ui/theme';

/** Where the "confirm your email" link lands: swaps its one-time code for a session, then opens the app. */
export default function AuthCallback() {
  const t = useTheme();
  const { completeEmailLink } = useAppData();
  const params = useLocalSearchParams<{ code?: string; error_description?: string }>();
  const [error, setError] = useState<string | null>(params.error_description ?? null);

  useEffect(() => {
    if (!params.code) { if (!params.error_description) setError('This link is incomplete. Try logging in.'); return; }
    completeEmailLink(params.code).then(r => {
      if (r.ok) router.replace('/');
      else setError(`${r.message} The link may have expired; log in, or sign up again for a new link.`);
    });
    // Run once per link: the code can only be exchanged once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.code]);

  return (
    <AuthScreen>
      <Brand />
      {error ? (
        <View style={{ gap: 20, marginTop: 24 }}>
          <AuthTitle title="Couldn't confirm" sub={error} />
          <AuthButton label="Go to Log in" onPress={() => router.replace('/login')} />
        </View>
      ) : (
        <View style={{ alignItems: 'center', gap: 16, marginTop: 48 }}>
          <ActivityIndicator color={t.accentFill} size="large" />
          <Text style={{ fontSize: 16, color: t.sec }}>Confirming your account…</Text>
        </View>
      )}
    </AuthScreen>
  );
}
