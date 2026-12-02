# Tabs — browser check

Manual Playwright check for the `tabs` component family (plan: `plans/design-system-tabs/plan.md`, Task 2). The unit tests pin the CSS and the markup as text; this check proves a real browser lays them out and switches them. Rerun it after any change to the Tabs block of the component CSS or to the `## tabs` section of `framework/agents/design-system-styler/data/component-catalogue.md`.

Last run: 2026-11-17 (Chromium, Playwright MCP, device pixel ratio 1.25) — every assertion held. Not covered: WebKit and Firefox.

## 1. Render to scratch (never under `generated-docs/`)

```
node framework/tools/design-system-render.cjs render --in framework/tools/__fixtures__/design-system-render/vitality.render-in.json --out <scratch>/site/new/design-system.html
```

Serve `<scratch>/site` over HTTP — Playwright blocks `file:` URLs.

## 2. Assertions

Before every read, add `*, *::before, *::after { transition: none !important; animation: none !important; }` with `page.addStyleTag` after the navigation, and await `document.fonts.ready`. Do not override `scroll-behavior`.

The live demo is `#cv-family-tabs > .cv-row > .cv-tabs`. The *open panel* is the `.cv-tab-panel` whose computed `display` is not `none`.

Chromium snaps border and outline widths to whole device pixels: at device pixel ratio 1.25 it reports 1px as `0.8px`, 2px as `1.6px` and −2px as `−1.6px`. Those readings hold.

| # | Setup | Expected |
|---|---|---|
| 1 | load | three labels in one row; "Overview" is selected (colour `--c-primary`, weight 600); exactly one open panel, directly below the labels and as wide as `.cv-tabs`; no element inside `.cv-tabs` has an `id`; `.cv-tabs::before` has a 1px bottom border in `rgba(0, 0, 0, 0.12)` |
| 2 | a real mouse click on "Activity" | its radio is checked and its panel is the open one; the label has no outline (`outline-style: none`) |
| 3 | press ArrowRight | "Settings" is selected and its panel is open; that label has a solid 2px outline in `--c-primary`, offset −2px |
| 4 | check `#mode-flip` | the rule's colour is `rgba(255, 255, 255, 0.12)`; the selected label takes the dark `--c-primary` |
| 5 | insert a second tab set of 7 tabs after the live demo (same markup, its own radio `name`), click its 6th label | at 520px the labels wrap to 2 rows; panel 6 is open, below the last row and 520px wide; no horizontal overflow; the live demo's selection is unchanged |
| 6 | the same page in a 375px-wide viewport | the labels wrap to more rows; the open panel is as wide as `.cv-tabs`; the page has no horizontal scroll |
| 7 | the three-tab markup inside a wrapper that sets `box-sizing: content-box` on itself, its descendants and their `::before` | the open panel is exactly as wide as `.cv-tabs` |
| 8 | a tab set with no radio `checked` | no panel is open; the rule still shows |
| 9 | the states matrix | four cells: Inactive tab, Hover, Focus, Active tab; every label is 13px with padding `8px 14px`; Hover is in `--c-text`; Focus has the solid outline; Active is in `--c-primary` at weight 600; every radio is `disabled` |
| 10 | inside an open panel, an `overflow-x: auto` wrapper around a 1200px-wide child | the panel is as wide as `.cv-tabs`; the wrapper scrolls; the page has no horizontal scroll |
| 11 | a tab set below the fold of a scrolling pane that is not positioned (`overflow-y: auto`, fixed height); press Tab from a control above it | the pane scrolls the focused tab into view, and the tab shows the ring |

## 3. Same look after a change

Render the page from the catalogue before the change and after it (the render tool takes `--catalogue <path>`). In both pages add the transition-off style, await `document.fonts.ready`, click the family's `<h3>` to park the pointer, and screenshot `#cv-family-tabs > .cv-row > .cv-tabs` in light and in dark. Compare the decoded pixels. Expected: 0 differing pixels in both modes. Playwright MCP writes screenshots with a relative name into the repo root: move them to scratch afterwards.
