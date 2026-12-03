# myve.media + MYVE Portál — bug ledger

Every bug fixed here gets one line in the same change as the fix: what the user saw, the real cause, why nothing caught it, the fix, and the check that now guards it (a test that fails on the old code, a gate step, a monitor). Rules: `C:\AI-OS\processes\quality-guards.md`. Before building in an area, read its checks: they stay green, and a new kind of risk gets a new check.

| # | Date | What the user saw | Real cause | Why nothing caught it | Fix | Check that guards it |
|---|---|---|---|---|---|---|
| 1 | 2026-12-03 | Nobody yet: the store check before the Portál 1.3 upload found the privacy policy URL in the store listings, `https://myve.media/privacy`, answering 404 | Since #11 (22. 11.) every unknown URL returns a real 404; `/privacy` was never a route, only a URL typed into Google Play / App Store | The routing test guards the app's own `<Route>`s; a URL that lives only outside the repo was invisible to it | #13: 301 `/privacy` → `/zasady-ochrany-osobnich-udaju` in `vercel.json` | `src/test/routing-404.test.ts` › „store-listing links“ (fails without the redirect); `golive.py --profile store --record myve-portal` before every store release |
