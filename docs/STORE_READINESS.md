# Play Store and App Store readiness audit

Audit date: 17 Dec 2026. App: SpendWise (`pk.smartexpense.app`), Expo SDK 58, React Native 0.88. Android is the main platform; iOS has no automatic SMS import.

## Progress (17 Dec 2026)

| Item | Status |
|---|---|
| B1 Delete account | **Done.** Edge Function `delete-account` deployed: it checks the caller's own token and returns 401 without one. Settings → Account → Delete account asks twice, then deletes the account and clears the phone. A web deletion page is drafted in `docs/legal/delete-account.md`; you need to host it. |
| B2 Privacy policy and terms | **Drafted** in `docs/legal/`. Host them, then set `EXPO_PUBLIC_PRIVACY_URL` and `EXPO_PUBLIC_TERMS_URL`. The links are in sign-up and Settings → About. |
| B3 Google button | **Done.** Hidden on login and sign-up. |
| B4 Gmail verification | Owner task |
| B5 iOS Gmail URL scheme | Owner task: needs the iOS OAuth client ID |
| B6 Notification-access disclosure | **Done.** A full disclosure screen with "Agree and continue" or "Not now" now comes before Android settings, from onboarding and from Settings. |
| B7 Play closed test | Owner task |
| S1 Session in secure storage | **Done.** Keystore / Keychain, split into chunks; existing sessions move over on first launch. |
| S2 Backup | **Done.** `allowBackup` is false. |
| S3 Unneeded permissions | **Done.** SYSTEM_ALERT_WINDOW and external storage are removed from release builds. |
| S4 Confirm email | Owner decision |
| A1 Crash handling | **Partly done.** A root `ErrorBoundary` shows a recovery screen. Crash reporting (Sentry) needs your Sentry account and DSN. |
| L1 Listener name | **Done.** Now "SpendWise: bank alerts". |
| L2/L3/L4 iOS flags | **Done.** Phone only (no iPad), no export-compliance prompt, privacy manifest reasons added. |
| Supabase migration `profile_preferences` | **Applied**, plus a fix: `profiles` grants access column by column, so `preferences` needed its own grant. Without it, budgets, goals and preferences silently failed to sync. Fixed in the migration file and on the live database; they now sync. |
| iOS: Paste bank message | **Done.** Add → "Paste SMS" fills in the Add screen; also on Android. |
| iOS: Shortcuts App Intent | Not started. It needs Swift and a Mac to build and test. |

Status key: **Blocker** = the store will reject the app or remove it later. **High** = likely rejection or a real risk to users. **Medium/Low** = fix before launch if possible.

## 1. Blockers

| # | Issue | Store | Where | Fix |
|---|---|---|---|---|
| B1 | **No account deletion.** Settings only clears this phone and logs out; the Supabase account, transactions, budgets and goals stay on the server. | Both: Play User Data policy (in-app path plus a web link in the Data safety form); Apple 5.1.1(v) (deletion in the app) | `src/app/(tabs)/settings.tsx:85` | Add "Delete account" in Settings. A Supabase Edge Function deletes the user with `auth.admin.deleteUser`; the `on delete cascade` foreign keys already remove profiles, transactions and preferences. Also publish a web page where users can request deletion without the app. |
| B2 | **No privacy policy or terms.** The sign-up links show "isn't published yet". | Both. A privacy policy URL is required in the listing and inside the app, and Google's Gmail verification needs one too. | `src/app/signup.tsx:46` | Write and host both pages, link them from sign-up and Settings, and enter the URLs in Play Console and App Store Connect. |
| B3 | **"Continue with Google" does nothing.** It shows "comes with online accounts". | Apple 2.1 rejects features that don't work. If Google login is made real, Apple 4.8 then requires Sign in with Apple too. | `src/app/login.tsx:72`, `signup.tsx` | For v1, hide the button. Add Google and Apple sign-in together later. |
| B4 | **Gmail import is not verified by Google.** `gmail.readonly` is a restricted scope. In Testing mode only 100 named test users can connect; everyone else is blocked. | Both, since it's Google's rule, not the store's. | `GMAIL_SETUP.md` §4 | Apply for OAuth verification: privacy policy, demo video, scope justification. Google's documents require the CASA security assessment only when Gmail data is stored on or sent through a server. Ours stays on the phone, but Google hasn't confirmed an exemption, so ask them in writing. Until verified, launch with Gmail hidden or marked "beta". |
| B5 | **Gmail sign-in on iOS isn't configured.** `iosUrlScheme` is still `REPLACE_WITH_IOS_CLIENT_ID`; Google Sign-In fails, or crashes, without its URL scheme. | Apple 2.1 (crash or broken feature) | `app.json` plugins | Create an iOS OAuth client in Google Cloud and put its reversed client ID in `app.json`. |
| B6 | **Notification access has no prominent disclosure.** Onboarding says "Reads HBL, Meezan, JazzCash… alerts", and "Allow" goes straight to system Settings. Play requires an in-app disclosure, then a clear yes, right before sensitive access. The listener technically sees every app's notifications, which the screen doesn't say. | Play User Data policy (prominent disclosure and consent) | `src/app/onboarding.tsx:69`, `settings.tsx:101` | Before opening Settings, show a full disclosure screen: what is read (notifications from all apps, filtered to money alerts), what is kept (amount, merchant, date), where (on the phone only, never uploaded), plus "Agree" and "Not now". Record it in the Play Console video. |
| B7 | **New personal Play developer accounts can't publish directly.** They must first run a closed test with at least 12 testers opted in for 14 days in a row. | Play | Play Console | Start the closed test early; it takes at least 2 weeks. |

## 2. SMS: what the app does and why it's allowed

- The app **does not request `READ_SMS` or `RECEIVE_SMS`**; the manifest was checked. That's the right choice. Play allows SMS permissions only for default SMS, phone or assistant apps. Its Financial Services policy also names budgeting apps that take a user's SMS history as a violation. A `READ_SMS` declaration for an expense tracker would be rejected.
- Bank SMS reach the app through a `NotificationListenerService`, reading the notification that the SMS app posts. Play has no named ban on this for finance apps. It is reviewed for core purpose and disclosure, though, so B6 matters. Expect Play to ask for a Permissions Declaration or a video. Keep the listener's filters strict: amount required, chat apps skipped, phone-number senders skipped, raw text deleted after parsing.
- Limit to state in the listing: there's **no SMS history**, only alerts that arrive after access is turned on. Gmail fills the gap with 90 days of history.
- Play Console declarations: Data safety (financial info, collected; on-device processing explained), the **Financial features** declaration (choose "personal finance / budgeting", no loans), and the notification-access explanation.

## 3. Privacy and data security

| # | Finding | Level | Fix |
|---|---|---|---|
| S1 | The Supabase session (access and refresh tokens) is stored unencrypted in AsyncStorage. | High | Keep the session in `expo-secure-store` (Keychain / Keystore). Supabase documents an AsyncStorage + SecureStore adapter for sessions over 2 KB. |
| S2 | `android:allowBackup="true"`: transactions, the Gmail-sourced data the privacy text says "stays on this phone", and the session token all go into Google Drive Auto Backup and device-to-device transfer. | High (contradicts our own privacy claim) | Set `allowBackup` to false through a config plugin, or exclude the AsyncStorage files with backup rules. Don't hand-edit `android/`. |
| S3 | Permissions the app doesn't need: `SYSTEM_ALERT_WINDOW` (draw over apps, which reviewers question), and `READ/WRITE_EXTERNAL_STORAGE`. | Medium | Add `"android": { "blockedPermissions": [...] }` to `app.json`. |
| S4 | Supabase "Confirm email" is off (turned off for testing). | High | Turn it back on before launch. |
| S5 | Row Level Security is on for every table; the publishable key is the only key in the app; cleartext HTTP is allowed only in debug builds. | OK | None. |
| S6 | `EXPO_PUBLIC_SAMPLES_EMAIL` is a placeholder (`samples@your-domain.example`). | Low | Set a real address or hide "Help us support this bank". |
| S7 | Data safety form and Apple privacy labels must match reality. **Collected and linked to the user:** email, financial info (manual and voice transactions synced to Supabase), budgets and goals (preferences). **Processed on the phone only, not collected:** notification and SMS text, Gmail content. **Audio:** on-device speech recognition; check whether the recogniser sends audio to Google or Apple servers on each device. If it does, declare it. | Required | Fill in both forms from this list. |

## 4. Background processing

- **Android:** `expo-background-task` runs on WorkManager, at most every 15 minutes, batched by the OS. There's no foreground service or exact alarm, so no FGS type declaration and no `SCHEDULE_EXACT_ALARM` review. The daily summary uses an inexact daily trigger. OK as is.
- The notification listener runs in its own system-bound service and queues alerts on the phone. OK. In the listing, say that alerts are captured while the app is closed.
- **iOS:** the same task runs through `BGTaskScheduler`, which iOS runs rarely and unpredictably, sometimes not for days. Background Gmail sync on iPhone is best-effort; sync also runs on app open. Don't promise "real-time" in the iOS listing.
- Android 15+ hides OTP-like notifications from listeners. Normal transaction alerts are unaffected.

## 5. App stability

| # | Finding | Level | Fix |
|---|---|---|---|
| A1 | No crash or error reporting. Play's bad-behaviour thresholds are a 1.09% user-perceived crash rate and a 0.47% ANR rate; above them, the app gets less visibility in the store. | High | Add Sentry (`@sentry/react-native` with its Expo plugin), with no transaction text in events, and export an `ErrorBoundary` from `src/app/_layout.tsx`. |
| A2 | Only debug builds have been run. Release builds differ: minification, Hermes bytecode, no dev client. | High | Build the EAS `preview` profile and test it on a real phone before submitting. |
| A3 | The native module degrades safely where it's missing (`requireOptionalNativeModule`, Android only), and voice is optional. iOS shouldn't crash from these. | OK | Confirm on an iOS build. |
| A4 | Android target: React Native 0.88 targets API 36 (compile 37, min 24). That meets Play's 31 Aug 2026 rule (API 36 for new apps). | OK | None. |

## 6. Store listing and platform details

| # | Finding | Store | Fix |
|---|---|---|---|
| L1 | Mismatched names: the app is "SpendWise", but the notification-access entry says "Smart Expense: bank alerts", and the sign-in notes say "Smart Expense". Reviewers check that the disclosure matches the app. | Play | Rename the listener label in `modules/notification-capture/.../AndroidManifest.xml` to "SpendWise: bank alerts". |
| L2 | `ios.supportsTablet: true` means iPad screenshots are required and the iPad layout gets reviewed. | Apple | Set it to false unless iPad is tested. |
| L3 | No export-compliance flag, so App Store Connect asks every build. | Apple | `"ios": { "config": { "usesNonExemptEncryption": false } }` (HTTPS only). |
| L4 | Privacy manifest (`PrivacyInfo.xcprivacy`): AsyncStorage and others use "required reason" APIs (file timestamps, UserDefaults). | Apple | Add `ios.privacyManifests` in `app.json` and check the generated manifest in the first iOS build. |
| L5 | Apple 5.1.1(ix) says apps in highly regulated fields such as banking should come from a legal entity. A budgeting app that moves no money is usually fine from an individual account, but an organisation account avoids the question. | Apple | Decide which account to publish from. |
| L6 | Reviewers need a working login. | Both | Create a demo account with sample data and give it in the review notes. Explain notification access and Gmail in the notes; they can't test with real bank SMS. |
| L7 | Microphone and speech-recognition prompts have clear text. | Apple | OK. |

## 7. iPhone: importing transactions without SMS access

iOS gives apps no access to the SMS inbox or to other apps' notifications. Options, best first:

| Method | How it works | Automatic? | Effort | Verdict |
|---|---|---|---|---|
| **Gmail import** (already built) | The same on-device Gmail reader as Android. Many Pakistani banks and wallets email every transaction. | Yes: on open, in the background (best-effort), with a sync button. | Small: fix B5, verify B4. | **Ship.** This is the main iPhone source. |
| **Shortcuts automation + App Intent** | We add an App Intent, "Record bank alert" (text in, parsed on the phone with the existing engine). The user creates a Shortcuts automation: *When I get a message from* HBL / 8287 / JazzCash → run "Record bank alert" with the message text. Setup can be guided by a link to a shared shortcut. | Close. iOS 17+ lists Message among the triggers that can run without asking, but users report it still asking on some versions. Test on current iOS. | Medium: a Swift App Intent in a local Expo module, plus a setup guide screen. | **Build next.** It's the only near-automatic SMS route Apple allows. |
| **Paste or share an SMS** | Copy a bank SMS, then use "Paste bank message" on the Add screen, or the Share sheet, to fill in amount, merchant and date. | Manual, but about 3 seconds. | Small (paste) or medium (Share Extension). | **Build.** The paste button is cheap and also helps Android. |
| **Bank statement import** | Pick a CSV or PDF e-statement and parse it per bank. | Monthly, manual. | Large (a parser per bank) | Later. |
| **Email forwarding** | The user forwards alerts to a unique address and the server parses them. | Yes | Medium | Not recommended: it breaks the "email stays on your phone" promise and makes CASA apply. |
| FinanceKit (Apple Wallet) | Apple's transaction API. | n/a | n/a | **Not usable.** It covers only the US and UK, for Apple Wallet and UK open-banking accounts. |
| Message Filter extension | Apple's SMS spam filter extension. | n/a | n/a | **Not allowed.** It sees only unknown senders, can't save data for the app, and exists only for spam filtering. |
| Reading bank-app push notifications | — | n/a | n/a | **Impossible on iOS.** |

Recommended iOS v1: Gmail + "Paste bank message" + voice and manual entry, with Shortcuts automation in v1.1. Say so plainly in the App Store description: "On iPhone, SpendWise imports from Gmail; automatic SMS reading is Android-only."

## 8. Order of work

**Code (can be done now):**
1. B1 Delete account: Edge Function plus Settings flow.
2. B3 Hide the Google button.
3. B6 Prominent-disclosure screen before notification access.
4. Hardening:
   - S1 Keep the session in secure storage.
   - S2 Turn off backup.
   - S3 Block unneeded permissions.
   - L1 Rename the listener.
   - L2/L3 iOS flags.
5. A1 Error boundary and crash reporting.
6. iOS: "Paste bank message", then the Shortcuts App Intent.

**Owner tasks (outside the code):**
- B2 Publish the privacy policy, terms and account-deletion web page.
- B4 Google OAuth verification (ask about the CASA exemption).
- B5 Create an iOS OAuth client.
- B7 Start the 12-tester closed test.
- S4 Turn "Confirm email" back on.
- Run the pending Supabase migration.
- Fill in Data safety, the Financial features declaration and Apple privacy labels.
- Create a demo account for reviewers.
- A2 Test a release build.
