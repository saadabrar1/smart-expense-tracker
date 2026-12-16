import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

/**
 * The one Supabase client. The publishable key is designed to ship in apps: what a signed-in user
 * can read or change is decided by Row Level Security in the database (supabase/migrations).
 */

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const cloudConfigured = !!url && !!key;
if (!cloudConfigured) {
  console.warn('[cloud] EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY are not set; see apps/mobile/.env.example');
}

export const supabase = createClient(url ?? 'https://not-configured.invalid', key ?? 'not-configured', {
  auth: {
    storage: AsyncStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    // Email links (confirm, reset password) come back to the app with a one-time code.
    flowType: 'pkce',
  },
});

// Refresh the session only while the app is in the foreground.
AppState.addEventListener('change', state => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

/** Plain-language message for an auth or network error. */
export function authMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const m = raw.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Email or password is incorrect.';
  if (m.includes('email not confirmed')) return 'Confirm your email first. Check your inbox for the link.';
  if (m.includes('already registered') || m.includes('already exists')) return 'An account with this email already exists. Log in instead.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many attempts. Please wait a while and try again.';
  if (m.includes('password') && (m.includes('weak') || m.includes('at least') || m.includes('should be'))) return 'Choose a stronger password (at least 8 characters).';
  if (m.includes('network') || m.includes('fetch') || m.includes('timed out')) return "Can't reach the server. Check your internet connection.";
  return raw || 'Something went wrong. Please try again.';
}
