import '../background'; // defines the background task at module scope
import { useEffect } from 'react';
import { Stack, router, type ErrorBoundaryProps } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppDataProvider, useAppData } from '../data/AppData';
import { type, useTheme } from '../ui/theme';
import { CapsuleButton } from '../ui/kit';
import { setupNotifications } from '../alerts/notify';

setupNotifications();

/** Notification taps already acted on: the last response stays readable after it is handled. */
const handledTaps = new Set<string>();

/**
 * Shown instead of a blank or closed app when a screen throws while rendering. Your data is on
 * the phone and untouched; "Try again" re-renders. Only the error is logged, never transaction text.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const t = useTheme();
  useEffect(() => { console.error('[crash]', error.name, error.message); }, [error]);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: 24, gap: 12 }}>
      <StatusBar style="auto" />
      <Text accessibilityRole="header" style={{ fontSize: 24, fontWeight: '700', color: t.heading }}>Something went wrong</Text>
      <Text style={[type.body, { color: t.sec, lineHeight: 24 }]}>Your transactions are safe on this phone. Try again, and if it keeps happening, restart the app.</Text>
      <View style={{ marginTop: 12 }}><CapsuleButton label="Try again" onPress={retry} /></View>
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppDataProvider>
        <RootStack />
      </AppDataProvider>
    </SafeAreaProvider>
  );
}

function RootStack() {
  const t = useTheme();
  const { ready, session } = useAppData();
  const signedIn = !!session;
  const sheet = {
    presentation: 'formSheet' as const,
    sheetGrabberVisible: true,
    sheetAllowedDetents: [1],
    sheetCornerRadius: 14,
    contentStyle: { backgroundColor: t.sheet },
  };
  // A tapped alert notification opens its screen (also when it started the app).
  useEffect(() => {
    if (!ready || !signedIn) return;
    const open = (r: Notifications.NotificationResponse | null) => {
      if (!r) return;
      const id = `${r.notification.request.identifier}|${r.notification.date}`;
      if (handledTaps.has(id)) return;
      handledTaps.add(id);
      const url = r.notification.request.content.data?.url;
      // navigate, not push: an alert for the screen already open must not stack a second copy.
      if (typeof url === 'string' && url.startsWith('/')) router.navigate(url as never);
    };
    open(Notifications.getLastNotificationResponse());
    Notifications.clearLastNotificationResponse();
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [ready, signedIn]);
  // Until stored settings load we don't know if anyone is signed in; a blank screen avoids flashing Login.
  if (!ready) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
        {/* Opened from email links, signed in or not. */}
        <Stack.Screen name="auth-callback" options={{ animation: 'fade' }} />
        <Stack.Screen name="reset-password" options={{ animation: 'fade' }} />
        {/* Signed out: only Login and Sign-up exist. Signing in or out swaps the whole stack. */}
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="login" options={{ animation: 'fade' }} />
          <Stack.Screen name="signup" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="add" options={sheet} />
          <Stack.Screen name="voice" options={sheet} />
          <Stack.Screen name="tx/[key]" options={sheet} />
          <Stack.Screen name="review" options={sheet} />
          <Stack.Screen name="budgets" options={sheet} />
          <Stack.Screen name="goals" options={sheet} />
          <Stack.Screen name="personalize" options={sheet} />
          <Stack.Screen name="notif-access" options={sheet} />
          <Stack.Screen name="paste" options={sheet} />
          <Stack.Screen name="udhaar-add" options={sheet} />
          <Stack.Screen name="person/[key]" options={sheet} />
          <Stack.Screen name="onboarding" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        </Stack.Protected>
      </Stack>
      <Toast />
      <StatusBar style="auto" />
    </>
  );
}

function Toast() {
  const { toast } = useAppData();
  const insets = useSafeAreaInsets();
  if (!toast) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 8, left: 0, right: 0, alignItems: 'center' }}>
      <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={{
        paddingVertical: 10, paddingHorizontal: 16, borderRadius: 20, backgroundColor: '#111114',
        shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6,
      }}>
        <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '600' }}>{toast}</Text>
      </View>
    </View>
  );
}
