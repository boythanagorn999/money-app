# Contract for everyone working on this app
Thai income/expense app, plain HTML/CSS/JS (classic scripts, no framework, no bundler), two hash-routed pages sharing one Store. UI text is natural everyday Thai. No login.
Read first: index.html, js/store.js, js/app.js, css/base.css. Those four belong to the lead: do not edit them; report a needed change instead.

Rules
- All data goes through Store. Never keep a second copy of records or touch localStorage for them. Any change re-renders the visible page through App's subscription.
- `App.register(name, {init, render})`: init runs once (build DOM in #page-NAME, bind events), render runs on every change and on page show. Render must not lose focus, caret or half-typed text.
- App.month()/App.setMonth(m) ('YYYY-MM' | 'all') is shared by both pages.
- User text is untrusted: textContent or App.esc.
- Classic scripts share global scope: wrap each file in an IIFE or block.
- The page also runs in a sandboxed frame: no alert/confirm/prompt, no window.print, no clipboard read API (paste events work), downloads only via App.saveFile. Use App.ask and App.toast.
- Colours only from base.css variables, light and dark both work (light-dark()). Income/expense must never rely on colour alone (+/− sign or label). Text >= 13px, inputs 16px, controls >= 44px tall except spreadsheet cells. No sideways page scroll at 360px. No emoji as icons (inline SVG is fine). No purple gradients, no coloured accent bars on card edges. Content width up to 1240px.
- Look: vivid, joyful, polished; cobalt band, sun yellow accent, mint income, coral expense, flat confident colour fields. Fonts: var(--head), var(--body).
- Playwright is preinstalled: require('playwright') works; open file:///home/user/money-app/index.html. Do not install anything.
