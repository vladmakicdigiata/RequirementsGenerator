# Mode switch — browser check

Manual Playwright check for the `design-system.html` Light ↔ Dark switch (plan: `plans/design-system-mode-switch/plan.md`, Task 5). The unit tests pin the CSS text; this check proves a real browser resolves it. Rerun it after any change to `MODE_SWITCH_CSS`, `whenDark` / `whenLight` or `themeVars` in `framework/tools/design-system-render.cjs`.

Last run: 2026-11-16 (Chromium, Playwright MCP), after the final-review fixes — every assertion held. Not covered: WebKit; the media queries use Level-3 `not all and (…)` so Safari 15.4–16.3 parse them.

## 1. Render to scratch (never under `generated-docs/`)

```
node framework/tools/design-system-render.cjs render --in framework/tools/__fixtures__/design-system-render/vitality.render-in.json --out <scratch>/site/design-system.html
```

For the review page, build a two-palette input from the same fixture (`neutral` = `default` with `meta.palette_option: "neutral"`; `site_colour` = `default` with primary `#1D4ED8`, secondary `#3B5BDB`, accent `#7048E8` and `meta.palette_option: "site-colour"`, both modes) and render it with `--review --out <scratch>/site/review.html`.

Serve `<scratch>/site` over HTTP (`python -m http.server 8765 --bind 127.0.0.1`) — Playwright blocks `file:` URLs.

Expected primaries: light `#39292A`, dark `#EED8DA`; Option 2 `#1D4ED8` in both modes.

## 2. Assertions

Before every read, add `*, *::before, *::after { transition: none !important; animation: none !important; }` with `page.addStyleTag` after the navigation — a mid-transition read returns the previous mode.

Read `getComputedStyle(document.documentElement)` for `--c-primary`, `color-scheme` and `--cv-ink`, and which `.mode-switch-text` child is displayed.

| # | Setup | Expected |
|---|---|---|
| 1 | `emulateMedia({ colorScheme: 'light' })`, load | `#39292A`, `light`, `0,0,0`, text "Light"; 12 light swatch rows shown, 0 dark |
| 2 | click `label.mode-switch` | `#EED8DA`, `dark`, `255,255,255`, text "Dark"; dark rows shown with `display: flex` (not `list-item`); knob translated 20px |
| 3 | `colorScheme: 'dark'`, reload | `#EED8DA`, text "Dark", checkbox unchecked |
| 4 | `colorScheme: 'no-preference'`, reload | `#39292A`, text "Light" |
| 5 | `colorScheme: 'light'`, reload, press Tab until `#mode-flip` is focused | `.mode-switch-track` has a solid outline in `--on-brand`; accessible name "Switch colour mode" and accessible description = the effective mode ("Light" / "Dark"; read via CDP `Accessibility.getFullAXTree`); Space flips to dark |
| 6 | `review.html`, from OS light and from OS dark: Option 1 → Option 2 → flip → Option 1 | the visible primary swatch hex and `--c-primary` follow palette × effective mode in all 4 states |
| 7 | at 1280px and at 390px: scroll to ~1500, ~5000 and ~9000 px, note the viewport top of the first heading below the bar, click `label.mode-switch`, then press Space | the heading stays put (±2 px) after both; `scrollY` may move a few px (scroll anchoring holding the view). Then go to an in-page link: its target lands just below the bar (72px; 108px at 390px) |

Also screenshot the top of the page at 1280px and 390px wide in dark: the switch sits at the right of the brand bar (row 1 on mobile, above the nav).
