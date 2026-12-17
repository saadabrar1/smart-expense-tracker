# SpendWise Privacy Policy

> **DRAFT. Have it reviewed before publishing.** Replace every `[bracketed]` item. Host it at a public HTTPS address, then set `EXPO_PUBLIC_PRIVACY_URL` in `apps/mobile/.env` and enter the same address in Play Console, App Store Connect and Google's OAuth consent screen.

Last updated: [date]

SpendWise ("we") is a personal expense tracker made by [developer or company name], [city], Pakistan. This policy explains what the app reads, what it keeps, and your choices.

## The short version
- Bank SMS, wallet alerts and Gmail are **read on your phone**. Their text is never uploaded.
- From each payment we keep only the facts we need: amount, merchant, date, category, the last digits of the account, and the balance shown in the alert.
- **Gmail data never leaves your phone.**
- Transactions from SMS and wallet alerts, the ones you add yourself, your budgets, goals and settings are saved to your SpendWise account so you can use them on another phone.
- We don't sell your data, show ads, or share it for advertising.
- You can delete your account and all its data from inside the app.

## What we collect and why

| Data | Where it comes from | Where it's kept | Why |
|---|---|---|---|
| Name and email address | You, at sign-up | Our database (Supabase) | Your account, sign-in, password reset |
| Transactions (amount, merchant, date, category, account ending, balance, bank reference) | Bank SMS and wallet notifications, voice entry, entries you type or paste | On your phone, and in your account | Show your spending, budgets and alerts |
| Transactions found in Gmail | Bank alert emails | **On your phone only** | Same as above |
| Budgets, goals, alert and screen preferences, category rules | You | On your phone, and in your account | Personalise the app |
| Notification text, SMS text, email text | Your phone | Read on the phone, then deleted. **Never uploaded or stored.** | Find payments |
| Voice | Your microphone, only while you hold the voice button | Turned into text by your phone's speech service, then discarded | Add an expense by voice |

## Notification access (Android)
If you turn on Notification access, Android lets SpendWise see the notifications that apps on your phone show. SpendWise keeps only bank and wallet alerts that contain an amount in rupees. It ignores chat apps, messages from personal phone numbers, one-time codes and promotions. The text of every notification is processed on your phone and deleted afterwards. You can turn this off at any time in Android Settings → Notification access.

## Gmail
If you connect Gmail, SpendWise uses Google's read-only Gmail permission to search for bank and wallet alert emails **on your phone**. It keeps only the transaction facts listed above, and only on your phone. Email content and your Google sign-in token are never sent to our servers or anyone else. SpendWise's use of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements. Gmail data is not used for advertising, not sold, not used to train AI models, and not read by people. You can disconnect Gmail in Settings, or remove access at myaccount.google.com/permissions.

## Who processes your data
- **Supabase** (database and sign-in), on our behalf. Data is stored in [region].
- **Google**: Gmail (if you connect it) and, on Android, speech recognition.
- **Apple**: speech recognition on iPhone.

We don't share your data with anyone else, except where the law requires it.

## Security
- Data is encrypted in transit (HTTPS).
- Each account can read only its own rows; database row-level security enforces this.
- Your sign-in session is kept in the phone's secure storage (Android Keystore / iOS Keychain).
- App data is excluded from device backups.

## Keeping and deleting data
We keep your account data until you delete it.
- **Settings → Delete account** permanently deletes your account, transactions, budgets, goals and settings from our servers, and clears the phone.
- **Settings → Delete all data on this phone** clears only the phone.
- You can also request deletion without the app at [deletion page URL]. We complete it within [30] days.

Server backups held by our database provider are overwritten within [their retention period].

## Children
SpendWise is not meant for children under 13 and we don't knowingly collect their data.

## Changes
We'll update this page and its date when this policy changes, and tell you in the app about important changes.

## Contact
[support email address]
