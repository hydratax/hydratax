# HydraTax mobile (Capacitor → iOS)

HydraTax stays **Next.js on https://hydratax.uk**. The iOS app is a Capacitor
WebView shell that loads that URL (SSR, auth, HMRC, Stripe all keep working).

| | |
|---|---|
| **Bundle ID** | `uk.hydratax.app` |
| **App name** | HydraTax |
| **Web URL** | `https://hydratax.uk` (override with `CAPACITOR_SERVER_URL`) |

## Repo status

- [x] `capacitor.config.ts` — remote URL shell
- [x] Capacitor packages + iOS project under `ios/`
- [x] Plugins: App, SplashScreen, StatusBar, Haptics
- [x] `codemagic.yaml` — cloud build → TestFlight (needs your Apple keys)
- [ ] App Store Connect app + signing
- [ ] 1024×1024 App Store icon set in Xcode assets
- [ ] Native extras for Apple 4.2 (Face ID / push) — next pass
- [ ] TestFlight → App Review

## Local (Mac with Xcode)

```bash
npm ci
npx cap sync ios
npx cap open ios
```

Then Signing & Capabilities → your Team → Archive → Upload.

## Cloud (no Mac) — Codemagic

1. Create a Codemagic account, connect this GitHub repo.
2. Add **App Store Connect API key** integration (see “What we need from you”).
3. Match `integrations.app_store_connect` name in `codemagic.yaml`.
4. Set `APP_STORE_APPLE_ID` once the app exists in App Store Connect.
5. Run workflow **HydraTax iOS → TestFlight**.

## What we need from you (blockers)

Reply with these (passwords via secure channel / Codemagic UI — **not** in chat if you prefer):

1. **Apple Developer** — enrolled? (yes/no). Apple ID email used for the team.
2. **App Store Connect API key** (best for CI):
   - Issuer ID  
   - Key ID  
   - `.p8` private key file (upload in Codemagic, or tell me you added it there)
3. **Confirm bundle ID** `uk.hydratax.app` (change now or never).
4. **Demo login** for App Review (email + password that can open the desk).
5. **Build machine**: Codemagic (recommended on Windows) **or** you have a Mac.
6. **Icon**: OK to use `public/brand/logo.png`, or supply a 1024×1024 PNG.
7. **v1 native extras** — pick at least one: Face ID unlock · push filing reminders · Sign in with Apple.

Privacy policy URL for the store listing: `https://hydratax.uk/privacy`

## Why not a static Next export?

Server Actions, auth cookies, HMRC/CH APIs need the live site. The shell points at production.
