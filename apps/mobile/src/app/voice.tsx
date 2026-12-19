import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { parseUdhaar, parseVoiceEntries, toPkr, UDHAAR_LABEL, type Category, type UserRules, type VoiceEntry } from '@smart-expense/engine';
import { useAppData } from '../data/AppData';
import { store } from '../store';
import { CapsuleButton, CategoryTile, GLYPHS, Icon, Segmented, SheetHeader, TextButton } from '../ui/kit';
import { styleFor } from '../ui/categories';
import { RADIUS, overline, pkrExact, useTheme } from '../ui/theme';
import { dayLabel, startOfDay } from '../insights';
import { takeVoiceEditSaved } from '../voiceEdits';

/**
 * Loaded only if this build includes it: an app built before voice entry must not crash on start
 * (expo-router loads every screen). Without it the screen falls back to typing.
 */
type SpeechLib = typeof import('expo-speech-recognition');
const speech: SpeechLib | null = (() => {
  try { return require('expo-speech-recognition') as SpeechLib; } catch { return null; }
})();
const Speech = speech?.ExpoSpeechRecognitionModule;
const useSpeechEvent: SpeechLib['useSpeechRecognitionEvent'] = speech?.useSpeechRecognitionEvent ?? (() => undefined);

type Lang = 'en' | 'ur';
/** Urdu speech comes back in Urdu script; typed Roman Urdu is understood too. */
const LOCALE: Record<Lang, string> = { en: 'en-IN', ur: 'ur-PK' };
const EXAMPLE: Record<Lang, string> = {
  en: '“Spent 500 rupees on lunch” or “I lent Ali 2000 till Friday”',
  ur: '“500 rupay khane pe kharch kiye” ya “Ali se 5000 udhaar liye”',
};
/** Urdu letters: right-to-left text in the box. */
const URDU_SCRIPT = /[\u0600-\u06ff]/;
const DAY = 86_400_000;

/** What went wrong with the microphone, in words the user can act on. */
function speechError(code: string): string {
  switch (code) {
    case 'no-speech': case 'speech-timeout': return 'Didn’t catch that. Tap the mic and try again.';
    case 'not-allowed': return 'Microphone access is off. Allow it in Settings, or type it below.';
    case 'language-not-supported': return 'This language isn’t available for speech on this phone. Type it below instead.';
    case 'network': return 'Speech needs an internet connection on this phone. Type it below instead.';
    case 'aborted': return '';
    default: return 'Couldn’t listen just now. Try again, or type it below.';
  }
}

export default function VoiceEntry() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { addTransaction, addUdhaar, showToast } = useAppData();
  const [lang, setLang] = useState<Lang>('en');
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const [rules, setRules] = useState<UserRules>(new Map());
  const [saving, setSaving] = useState(false);
  /** Entries the user took off the list (by position); cleared when the words change. */
  const [removed, setRemoved] = useState<number[]>([]);
  const changeText = (v: string) => { setText(v); setRemoved([]); };
  const available = useMemo(() => {
    try { return !!Speech?.isRecognitionAvailable(); } catch { return false; }
  }, []);

  useEffect(() => {
    // 'roman' was a separate choice before Urdu and Roman Urdu were merged.
    store.loadVoiceLang().then(l => { if (l === 'en') setLang('en'); else if (l === 'ur' || l === 'roman') setLang('ur'); });
    store.loadUserRules().then(setRules);
    return () => { try { Speech?.abort(); } catch { /* not listening */ } };
  }, []);

  useSpeechEvent('start', () => { setListening(true); setError(''); });
  useSpeechEvent('end', () => setListening(false));
  // Listening goes on through pauses until the user taps stop. Each finished stretch of speech is kept,
  // and a pause counts as the end of one thing ("… 100 ka chicken. 200 ke ande").
  const heard = useRef('');
  useSpeechEvent('result', e => {
    const said = toPkr(e.results[0]?.transcript?.trim() ?? '');
    if (!said) return;
    // Some phones repeat everything so far in each result; others send only the new stretch.
    const next = heard.current && !said.startsWith(heard.current) ? `${heard.current}. ${said}` : said;
    if (e.isFinal) heard.current = next;
    changeText(next);
  });
  useSpeechEvent('error', e => { setListening(false); setError(speechError(e.error)); });

  const chooseLang = (l: Lang) => { setLang(l); store.saveVoiceLang(l); };

  const listen = async () => {
    if (!Speech) return;
    if (listening) { Speech.stop(); return; }
    const perm = await Speech.requestPermissionsAsync();
    if (!perm.granted) { setError(speechError('not-allowed')); return; }
    heard.current = '';
    changeText('');
    setError('');
    Speech.start({ lang: LOCALE[lang], interimResults: true, continuous: true, maxAlternatives: 1 });
  };

  // Everything said in one go: "sent 1000 to my wife and bought chicken for 100" is two entries.
  const entries = useMemo(
    () => (text.trim() ? parseVoiceEntries(text, rules) : []).map((e, i) => ({ e, i })).filter(({ i }) => !removed.includes(i)),
    [text, rules, removed],
  );
  const now = new Date();
  // Lending or borrowing ("Ali se 5000 udhaar liye") is udhaar, not an expense: one card for it.
  const udhaar = useMemo(() => (text.trim() ? parseUdhaar(text) : null), [text]);
  const udhaarReady = !!udhaar && udhaar.amount != null && !!udhaar.person;
  const saveUdhaar = async () => {
    if (!udhaar || !udhaarReady || saving) return;
    setSaving(true);
    try {
      const date = udhaar.daysAgo ? new Date(now.getTime() - udhaar.daysAgo * DAY) : undefined;
      await addUdhaar({ person: udhaar.person!, kind: udhaar.kind, amount: udhaar.amount!, dueOn: udhaar.dueOn, date, source: 'voice' });
      showToast(`${UDHAAR_LABEL[udhaar.kind]} ${pkrExact(udhaar.amount!)} · ${udhaar.person}`);
      router.back();
    } finally {
      setSaving(false);
    }
  };
  const editUdhaar = () => {
    if (!udhaar) return;
    router.replace({
      pathname: '/udhaar-add',
      params: { kind: udhaar.kind, person: udhaar.person ?? '', amount: udhaar.amount != null ? String(udhaar.amount) : '', dueOn: udhaar.dueOn ?? '', days: String(udhaar.daysAgo), source: 'voice' },
    });
  };
  const nameOf = (e: VoiceEntry) => e.description || styleFor(e.category).short;
  const missing = entries.filter(({ e }) => e.amount == null).length;
  const single = entries.length === 1 ? entries[0].e : null;

  const saveAll = async () => {
    if (!entries.length || missing || saving) return;
    setSaving(true);
    try {
      for (const { e } of entries) {
        const occurredAt = e.daysAgo ? new Date(now.getTime() - e.daysAgo * DAY) : undefined;
        await addTransaction({ amount: e.amount!, direction: e.direction, merchant: nameOf(e), category: e.category as Category, occurredAt });
      }
      showToast(single?.amount != null ? `Added ${pkrExact(single.amount)}` : `Added ${entries.length} entries`);
      router.back();
    } finally {
      setSaving(false);
    }
  };

  /**
   * Fix one entry on the normal add screen. With others still to save, this list stays open
   * underneath and drops the entry once it is saved there; cancelling keeps it here.
   */
  const editing = useRef<{ id: string; i: number } | null>(null);
  useFocusEffect(useCallback(() => {
    const e = editing.current;
    if (!e) return;
    editing.current = null;
    if (takeVoiceEditSaved(e.id)) setRemoved(r => [...r, e.i]);
  }, []));
  const edit = (e: VoiceEntry, i: number) => {
    const params = { amount: e.amount != null ? String(e.amount) : '', direction: e.direction, merchant: nameOf(e), category: e.category, days: String(e.daysAgo) };
    if (entries.length === 1) { router.replace({ pathname: '/add', params }); return; }
    const id = `${Date.now()}-${i}`;
    editing.current = { id, i };
    router.push({ pathname: '/add', params: { ...params, voiceItem: id } });
  };

  const row = (label: string, value: React.ReactNode, last = false) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 52, paddingHorizontal: 16, borderBottomWidth: last ? 0 : 1, borderBottomColor: t.sep }}>
      <Text style={{ fontSize: 16, color: t.sec }}>{label}</Text>
      {typeof value === 'string' ? <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 17, fontWeight: '600', color: t.label, textAlign: 'right' }}>{value}</Text> : value}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.sheet }}>
      <SheetHeader title="Add by voice" left={<TextButton label="Cancel" onPress={() => router.back()} />} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Segmented<Lang> label="Language" value={lang} onChange={chooseLang} options={[['en', 'English'], ['ur', 'Urdu']]} />

        {available ? (
          <View style={{ alignItems: 'center', gap: 10, paddingVertical: 8 }}>
            <Pressable
              accessibilityRole="button" accessibilityLabel={listening ? 'Stop listening' : 'Start listening'} accessibilityState={{ busy: listening }}
              onPress={listen}
              style={({ pressed }) => ({
                width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center',
                backgroundColor: listening ? t.danger : t.accentFill, opacity: pressed ? 0.85 : 1,
                borderWidth: listening ? 6 : 0, borderColor: t.dangerBg,
              })}
            >
              <Icon d={GLYPHS.mic} size={40} color="#FFFFFF" strokeWidth={2.2} />
            </Pressable>
            <Text accessibilityLiveRegion="polite" style={{ fontSize: 16, color: t.sec, textAlign: 'center' }}>
              {listening ? 'Listening… tap to stop' : `Tap and say e.g. ${EXAMPLE[lang]}`}
            </Text>
          </View>
        ) : (
          <Text style={{ fontSize: 16, color: t.sec, lineHeight: 22 }}>Speech isn’t available on this phone. Type what you spent, e.g. {EXAMPLE[lang]}</Text>
        )}

        {error ? <Text accessibilityLiveRegion="polite" style={{ fontSize: 15, color: t.danger }}>{error}</Text> : null}

        <Text accessibilityRole="header" style={[overline, { fontSize: 12, color: t.sec, paddingHorizontal: 4 }]}>What you said</Text>
        <TextInput
          accessibilityLabel="What you said" value={text} onChangeText={v => { changeText(v); setError(''); }} multiline
          placeholder={available ? 'Your words appear here. You can fix them.' : 'Type it here'} placeholderTextColor={t.sec}
          style={{ minHeight: 64, paddingHorizontal: 14, paddingVertical: 12, borderRadius: RADIUS.control, backgroundColor: t.fill, fontSize: 17, color: t.label, textAlign: URDU_SCRIPT.test(text) ? 'right' : 'left', textAlignVertical: 'top' }}
        />

        {udhaar ? (
          <>
            <Text accessibilityRole="header" style={[overline, { fontSize: 12, color: t.sec, paddingHorizontal: 4 }]}>Check before saving · Udhaar</Text>
            <View style={{ borderRadius: RADIUS.card, backgroundColor: t.card, overflow: 'hidden' }}>
              {row('Type', UDHAAR_LABEL[udhaar.kind])}
              {row('Person', udhaar.person
                ? udhaar.person
                : <Text style={{ fontSize: 16, fontWeight: '600', color: t.danger }}>Not heard, tap Edit</Text>)}
              {row('Amount', udhaar.amount != null
                ? <Text style={{ fontSize: 20, fontWeight: '700', color: t.heading }}>{pkrExact(udhaar.amount)}</Text>
                : <Text style={{ fontSize: 16, fontWeight: '600', color: t.danger }}>Not heard, tap Edit</Text>)}
              {udhaar.kind === 'lent' || udhaar.kind === 'borrowed'
                ? row('Pay back by', udhaar.dueOn
                  ? new Date(`${udhaar.dueOn}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
                  : 'No date', true)
                : row('Date', dayLabel(new Date(startOfDay(now).getTime() - udhaar.daysAgo * DAY), now), true)}
            </View>
            <Text style={{ fontSize: 13, color: t.sec, lineHeight: 18, paddingHorizontal: 4 }}>Udhaar is kept in People. It is never counted as spending or income.</Text>
          </>
        ) : null}
        {!udhaar && entries.length ? (
          <Text accessibilityRole="header" style={[overline, { fontSize: 12, color: t.sec, paddingHorizontal: 4 }]}>
            {entries.length > 1 ? `Check before saving · ${entries.length} entries` : 'Check before saving'}
          </Text>
        ) : null}
        {(udhaar ? [] : entries).map(({ e, i }, n) => {
          const income = e.direction === 'credit';
          return (
            <View key={i} accessibilityLabel={entries.length > 1 ? `Entry ${n + 1}` : undefined} style={{ borderRadius: RADIUS.card, backgroundColor: t.card, overflow: 'hidden' }}>
              {row('Type', income ? 'Income' : 'Expense')}
              {row('Amount', e.amount != null
                ? <Text style={{ fontSize: 20, fontWeight: '700', color: income ? t.income : t.heading }}>{income ? '+' : ''}{pkrExact(e.amount)}</Text>
                : <Text style={{ fontSize: 16, fontWeight: '600', color: t.danger }}>Not heard, tap Edit</Text>)}
              {row('Category', (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
                  <CategoryTile s={styleFor(e.category)} size={28} />
                  <Text numberOfLines={1} style={{ fontSize: 17, fontWeight: '600', color: t.label }}>{styleFor(e.category).short}</Text>
                </View>
              ))}
              {row('For', nameOf(e))}
              {row('Date', dayLabel(new Date(startOfDay(now).getTime() - e.daysAgo * DAY), now), entries.length === 1)}
              {entries.length > 1 ? (
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 4, paddingHorizontal: 8 }}>
                  <TextButton label="Remove" color={t.danger} onPress={() => setRemoved(r => [...r, i])} />
                  <TextButton label="Edit" bold onPress={() => edit(e, i)} />
                </View>
              ) : null}
            </View>
          );
        })}
        <Text style={{ fontSize: 13, color: t.sec, lineHeight: 18, paddingHorizontal: 4 }}>
          Your phone’s speech service turns speech into text. Nothing is saved until you tap Save.
        </Text>
      </ScrollView>
      {udhaar ? (
        <View style={{ gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 10 }}>
          <CapsuleButton label="Save udhaar" onPress={saveUdhaar} disabled={!udhaarReady || saving} />
          <CapsuleButton label="Edit details" kind="plain" onPress={editUdhaar} />
        </View>
      ) : (
      <View style={{ gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 10 }}>
        {missing && entries.length > 1 ? (
          <Text style={{ fontSize: 14, color: t.danger, textAlign: 'center' }}>Add the missing amount with Edit, or remove that entry.</Text>
        ) : null}
        <CapsuleButton
          label={entries.length > 1 ? `Save all ${entries.length}` : single?.direction === 'credit' ? 'Save income' : 'Save expense'}
          onPress={saveAll} disabled={!entries.length || !!missing || saving}
        />
        {entries.length <= 1 ? <CapsuleButton label="Edit details" kind="plain" onPress={() => single && edit(single, entries[0].i)} disabled={!single} /> : null}
      </View>
      )}
    </View>
  );
}
