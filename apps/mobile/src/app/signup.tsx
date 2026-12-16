import { useRef, useState } from 'react';
import { Pressable, Text, View, type TextInputInstance } from 'react-native';
import { router } from 'expo-router';
import { useAppData } from '../data/AppData';
import { GLYPHS, Icon } from '../ui/kit';
import { AuthButton, AuthField, AuthScreen, AuthTitle, Brand, EMAIL_RE, GoogleButton, MIN_PASSWORD, OrDivider, SwitchLink } from '../ui/auth';
import { useTheme } from '../ui/theme';

/** Create a SpendWise (Supabase) account. The name goes into the user's profile. */
export default function SignUp() {
  const t = useTheme();
  const { signUp, showToast } = useAppData();
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [tried, setTried] = useState(false);
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  const errors = {
    name: !name.trim() ? 'Enter your name' : null,
    email: !email.trim() ? 'Enter your email address' : !EMAIL_RE.test(email.trim()) ? 'Enter a valid email, like name@example.com' : null,
    password: password.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters` : null,
    confirm: !confirm ? 'Type the password again' : confirm !== password ? "Passwords don't match" : null,
    agreed: agreed ? null : 'Please agree to continue',
  };

  const submit = async () => {
    setTried(true);
    setFormError(null);
    if (Object.values(errors).some(Boolean) || busy) return;
    setBusy(true);
    const r = await signUp(name, email, password);
    setBusy(false);
    if (!r.ok) setFormError(r.message);
    else if ('needsConfirmation' in r) setSentTo(email.trim().toLowerCase());
    // Otherwise the account is live and the stack's guard opens the app.
  };

  const docLink = (label: string) => (
    <Text accessibilityRole="link" onPress={() => showToast(`${label} isn't published yet`)}
      style={{ color: t.accent, fontWeight: '600', textDecorationLine: 'underline' }}>{label}</Text>
  );

  if (sentTo) {
    return (
      <AuthScreen>
        <Brand />
        <View style={{ gap: 20, marginTop: 24 }}>
          <AuthTitle title="Check your email" sub={`We sent a link to ${sentTo}. Open it on this phone to confirm your account.`} />
          <AuthButton label="Go to Log in" onPress={() => router.replace('/login')} />
        </View>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen>
      <Brand />
      <AuthTitle title="Create your account" sub="Start tracking your money with confidence." />
      <AuthField
        label="Full name" icon={GLYPHS.user} placeholder="Enter your full name" value={name} onChangeText={setName}
        autoCapitalize="words" autoComplete="name" textContentType="name" returnKeyType="next" submitBehavior="submit"
        onSubmitEditing={() => emailRef.current?.focus()} error={tried ? errors.name : null}
      />
      <AuthField
        inputRef={emailRef} label="Email address" icon={GLYPHS.mail} placeholder="Enter your email address" value={email} onChangeText={setEmail}
        keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" returnKeyType="next" submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()} error={tried ? errors.email : null}
      />
      <AuthField
        inputRef={passwordRef} label="Password" icon={GLYPHS.lock} placeholder="Create a password" value={password} onChangeText={setPassword}
        secure autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" returnKeyType="next" submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()} hint={`At least ${MIN_PASSWORD} characters`} error={tried ? errors.password : null}
      />
      <AuthField
        inputRef={confirmRef} label="Confirm password" icon={GLYPHS.lock} placeholder="Confirm your password" value={confirm} onChangeText={setConfirm}
        secure autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" returnKeyType="go"
        onSubmitEditing={submit} error={tried ? errors.confirm : null}
      />

      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable
            accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} accessibilityLabel="I agree to the Terms of Service and Privacy Policy"
            onPress={() => setAgreed(v => !v)} hitSlop={10}
            style={{
              width: 26, height: 26, borderRadius: 6, alignItems: 'center', justifyContent: 'center',
              borderWidth: 1.5, borderColor: tried && !agreed ? t.danger : agreed ? t.accentFill : t.dark ? t.ter : '#8A918C',
              backgroundColor: agreed ? t.accentFill : t.card,
            }}
          >
            {agreed ? <Icon d={GLYPHS.check} size={16} color="#FFFFFF" strokeWidth={3} /> : null}
          </Pressable>
          <Text style={{ flex: 1, fontSize: 14, lineHeight: 21, color: t.label }}>
            I agree to the {docLink('Terms of Service')} and {docLink('Privacy Policy')}.
          </Text>
        </View>
        {tried && errors.agreed ? <Text accessibilityLiveRegion="polite" style={{ fontSize: 13, color: t.danger }}>{errors.agreed}</Text> : null}
      </View>

      {formError ? <Text accessibilityLiveRegion="polite" style={{ fontSize: 14, lineHeight: 20, color: t.danger }}>{formError}</Text> : null}
      <AuthButton label={busy ? 'Creating account…' : 'Create account'} onPress={submit} busy={busy} />
      <OrDivider />
      <GoogleButton onPress={() => showToast('Google sign-in comes with online accounts')} />
      <SwitchLink prompt="Already have an account?" action="Log in" onPress={() => router.replace('/login')} />
    </AuthScreen>
  );
}
