import { useState, type ReactNode, type RefObject } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GLYPHS, Icon } from './kit';
import { BrandMark, GoogleG } from './illustrations';
import { RADIUS, useTheme } from './theme';

/** Shared pieces of the Login and Sign-up screens. */

export const APP_NAME = 'SpendWise';

export function AuthScreen({ children }: { children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 20, paddingHorizontal: 20, gap: 16 }}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function Brand() {
  const t = useTheme();
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={APP_NAME} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
      <BrandMark size={40} />
      <Text style={{ fontSize: 28, fontWeight: '800', letterSpacing: -0.5, color: t.heading }}>{APP_NAME}</Text>
    </View>
  );
}

export function AuthTitle({ title, sub }: { title: string; sub: string }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: 6, marginBottom: 4 }}>
      <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: '800', letterSpacing: -0.5, color: t.heading, textAlign: 'center' }}>{title}</Text>
      <Text style={{ fontSize: 16, color: t.sec, textAlign: 'center' }}>{sub}</Text>
    </View>
  );
}

/** Labelled, outlined text field with a leading icon. `secure` adds a show/hide eye. */
export function AuthField({ label, icon, error, hint, secure, inputRef, ...input }: TextInputProps & {
  label: string; icon: string; error?: string | null; hint?: string; secure?: boolean; inputRef?: RefObject<TextInputInstance | null>;
}) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  const border = error ? t.danger : focused ? t.accentFill : t.dark ? t.ter : '#D5D9D2';
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 15, fontWeight: '600', color: t.label }}>{label}</Text>
      <View style={{
        flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingLeft: 14, paddingRight: secure ? 4 : 14,
        borderRadius: RADIUS.control, borderWidth: focused || error ? 1.5 : 1, borderColor: border, backgroundColor: t.card,
      }}>
        <Icon d={icon} size={20} color={focused ? t.accent : t.sec} strokeWidth={1.8} />
        <TextInput
          ref={inputRef}
          {...input}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          secureTextEntry={secure && !shown}
          placeholderTextColor={t.sec}
          onFocus={e => { setFocused(true); input.onFocus?.(e); }}
          onBlur={e => { setFocused(false); input.onBlur?.(e); }}
          style={{ flex: 1, minHeight: 50, fontSize: 16, color: t.label, paddingVertical: 0 }}
        />
        {secure ? (
          <Pressable
            accessibilityRole="button" accessibilityLabel={shown ? 'Hide password' : 'Show password'} onPress={() => setShown(v => !v)}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon d={shown ? GLYPHS.eyeOff : GLYPHS.eye} size={21} color={t.sec} strokeWidth={1.8} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={{ fontSize: 13, color: t.danger, paddingHorizontal: 2 }}>{error}</Text>
      ) : hint ? (
        <Text style={{ fontSize: 13, color: t.sec, paddingHorizontal: 2 }}>{hint}</Text>
      ) : null}
    </View>
  );
}

/** Solid primary action: a rounded rectangle, as in the reference. */
export function AuthButton({ label, onPress, busy }: { label: string; onPress: () => void; busy?: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ busy: !!busy, disabled: !!busy }} disabled={busy} onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 54, borderRadius: RADIUS.control, alignItems: 'center', justifyContent: 'center',
        backgroundColor: t.accentFill, opacity: pressed || busy ? 0.85 : 1,
      })}
    >
      <Text style={{ fontSize: 18, fontWeight: '700', color: '#FFFFFF' }}>{label}</Text>
    </Pressable>
  );
}

export function OrDivider() {
  const t = useTheme();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: t.border }} />
      <Text style={{ fontSize: 15, color: t.sec }}>or</Text>
      <View style={{ flex: 1, height: 1, backgroundColor: t.border }} />
    </View>
  );
}

export function GoogleButton({ onPress }: { onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 54, borderRadius: RADIUS.control, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12,
        borderWidth: 1, borderColor: t.dark ? t.ter : '#3A3F3C', backgroundColor: pressed ? t.fill : t.card,
      })}
    >
      <GoogleG size={22} />
      <Text style={{ fontSize: 17, fontWeight: '600', color: t.label }}>Continue with Google</Text>
    </Pressable>
  );
}

/** "Don't have an account? Sign up" */
export function SwitchLink({ prompt, action, onPress }: { prompt: string; action: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' }}>
      <Text style={{ fontSize: 15, color: t.sec }}>{prompt} </Text>
      <Pressable accessibilityRole="link" onPress={onPress} hitSlop={10} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: t.accent }}>{action}</Text>
      </Pressable>
    </View>
  );
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const MIN_PASSWORD = 8;
