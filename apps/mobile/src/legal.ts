import { Linking } from 'react-native';

/**
 * Where the published legal pages live. Set them in .env once they are hosted (see docs/legal);
 * both stores require a working privacy policy link inside the app.
 */
export const LEGAL = {
  privacy: process.env.EXPO_PUBLIC_PRIVACY_URL ?? '',
  terms: process.env.EXPO_PUBLIC_TERMS_URL ?? '',
};

export type LegalDoc = keyof typeof LEGAL;
export const LEGAL_TITLES: Record<LegalDoc, string> = { privacy: 'Privacy Policy', terms: 'Terms of Service' };

/** Opens a legal page in the browser. Returns false when its address isn't configured. */
export function openLegal(doc: LegalDoc): boolean {
  const url = LEGAL[doc];
  if (!/^https:\/\//.test(url)) return false;
  Linking.openURL(url).catch(() => undefined);
  return true;
}
