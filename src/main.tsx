// Practice mode (SDK 0.274.0+): must run before anything reads storage.
import '@unisim/sdk/practice-boot';
import React from 'react'
import ReactDOM from 'react-dom/client'
import { UniversalProvider, installBoxStyles, installButtonStyles, installTabStyles } from '@unisim/sdk'
import App from './App'
import { I18nRoot } from './i18n'
import { PHONE } from './native/shell'
import { useImageStore } from './stores/imageStore'
import { installAndroidBack } from './native/androidBack'
import './index.css'

installAndroidBack()

console.log(`build: ${import.meta.env.VITE_BUILD_SHA}`)

// The suite's key buttons and tray tabs, used as class strings (SDK 0.216,
// BRANDING.md → Buttons, Tabs).
installButtonStyles()
installTabStyles()
// The suite's box marks (BRANDING.md → Boxes), also as class strings
// (u-box u-box--orbit / --key / --frame): the sheet goes in once.
installBoxStyles()

if (import.meta.env.DEV) {
  ;(window as unknown as { __stores: unknown }).__stores = {
    image: useImageStore
  }
}

// The packaged Electron renderer loads index.html over file://, which has
// no parent zone to scope a cookie to — leave cookieDomain undefined so the
// SDK falls back to localStorage. The browser web build (Vite mode
// 'production') still rides the shared .unisim.co.uk cookie.
const isDesktop = import.meta.env.MODE === 'desktop'

// Fall back to the REAL public suite project when the build define is empty
// (publishable anon key — safe to ship; RLS is the security boundary). A
// placeholder fallback left the SDK on a dead project when the build lacked the
// VITE_SUPABASE_*/SUPABASE_* env vars, so the suite session never resolved and
// the navbar showed no profile/avatar. Env vars (via the vite define) still
// override.
//
// No accounts of its own, in every build: web, phone and desktop (James,
// 2026-10-20: no logins in first iterations unless they improve the experience;
// Docs_UNI_SIM/login-free-plan.md). The only thing a Universal ID ever gave
// here was "Back up this image online", and it is gone; the backup FILE (Save
// to desktop, Import a backup) does that job with no account. `noAccounts:
// true` drops the account rows; since SDK 0.211.0 it no longer keeps the app
// signed out: a suite session already held is read and followed (Global Tuning
// comes with it) and on the website Tune this app offers a discreet Sign in. With it the
// SDK's anonymous open count is off too (SDK 0.187), as
// in Charts, Beam and the rest. No <UsageTracker /> either: it only ever
// recorded signed-in opens.
const universalConfig = {
  supabaseUrl: __SUPABASE_URL__ || 'https://rygfxgalojojppxmhddo.supabase.co',
  supabaseAnonKey: __SUPABASE_ANON_KEY__ || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ5Z2Z4Z2Fsb2pvanBweG1oZGRvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg3NTY4MjUsImV4cCI6MjA5NDMzMjgyNX0.hLy_vt9vY_rdPKF3nL32yAuMCD604E3CH5VM7D7CaNE',
  product: 'images' as const,
  cookieDomain: !isDesktop && import.meta.env.PROD ? '.unisim.co.uk' : undefined,
  noAccounts: true,
  // The phone builds recognise a suite session silently and show NOTHING about
  // accounts (James, 2026-11-21): no Sign in, no Your Universal ID, so App
  // Review has no account to expect a Delete my account for. The website keeps
  // Tune's discreet Sign in. `PHONE` is the native shell (src/native/shell.ts).
  signInInTune: !PHONE,
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <UniversalProvider config={universalConfig}>
      <I18nRoot>
        <App />
      </I18nRoot>
    </UniversalProvider>
  </React.StrictMode>
)
