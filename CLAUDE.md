# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Purpose

Personal home page linking small open-source learning projects built together. Everything in `site/` (home included) uses only HTML, CSS and vanilla JS — no frameworks, libraries, CDNs, web fonts or build step.

## Structure and deploy

- `site/` is the only folder published; everything at the repo root is tooling/docs.
- Each project: `site/projects/<slug>/` (one page + its CSS/JS). Link it from the home page.
- Home page: Win98/vaporwave "desktop" (windows, icons, taskbar) — `home.css`/`home.js` in `site/assets/`. Each new project goes in the "projetos" window list (`.file-list`) and gets a desktop icon (`.icons`).
- Win98 look and window behavior are shared: every page loads `assets/win98.css` (before its own CSS) and `assets/desktop.js` (defer, before its own JS). desktop.js wires everything by markup: `.window` drags by `.titlebar` (offset via `--drag-x/--drag-y`, not saved), `[data-action=minimize|close]`, `[data-open=id]`, `.tasks` (one button per minimizable window), `<time class="clock">`; API `desktop.open/close/minimize`. Project pages use `<main class="desktop desktop-flow">`; page CSS only sets window widths and its own content.
- Every page (home and projects) loads `site/assets/scene.css` + `scene.js` + `i18n.js` (in `<head>`, no defer) before the other CSS: the shared background scene (sky follows local time: sun by day, moon by night, both fixed at the horizon center; `--daylight` 0–1 and `.is-night` on `<html>`, `?hora=HH:MM` to preview), its animation phase sync, the cross-page view transition and translation. Never fork the scene into a page CSS, or page switches visibly jump.
- The home car is a 3D model in `home.js` projected with the floor's CSS geometry (`--floor-tilt`, `.floor` perspective): change the floor only through those, or the car drifts off the road.
  Its headlight beams and tail-light glow fade in with `--daylight`.
- `tools/vlibras/` (outside `site/`, Node only, never shipped): `npm run vlibras` downloads the VLibras dictionary bundles, reads the Unity AnimationClips and regenerates the `SIGN_TABLE` block of `site/projects/libras/signs.js`. Edit the generator, not the generated rows; keep the VLibras credit on the libras page.
- `tools/kanjivg/` (same idea): `npm run kanjivg` downloads the KanjiVG SVGs (CC BY-SA 3.0) and regenerates the `STROKES` block of `site/projects/kana/strokes.js` (stroke paths in writing order, for kana.exe's drawing mode). Keep the KanjiVG credit on the kana page.
- kana.exe drawing mode (`✍ Desenho`, free mode, easy = per stroke / hard = whole kana at the end): `draw.js` = pure stroke checker (browser + Node: resample, point-by-point + shape match, hand calibration from accepted strokes, verdicts ok/order/direction/shape); tune its constants only with `npm run kana:check` passing. Strokes are kept in KanjiVG units (109 per cell; yōon = 2 cells).
- `site/projects/teclado/` (teclado.exe): first page with sound — Web Audio synthesis only (`synth.js`: lazy AudioContext unlocked on the first gesture, one voice per MIDI note, compressor on the master), no audio files. Notes are MIDI numbers everywhere. Pure modules (browser + Node, tested by `npm run teclado:check`): `music.js` (theory, chord naming/parsing), `lessons.js` (levels with stable ids, question kinds, songs in ABC-like text — public-domain melodies only), `staff.js` (staff positions; its `render()` draws the SVG with hand-made clefs, no music font). `teclado.js` = keyboard, input (pointer + `event.code`), journey and free modes; progress in localStorage `teclado:progress`.
- `site/projects/bola/` (bola.exe): two balls fight by themselves on a `<canvas>`; the user only bets. `arena.js` = pure simulation (browser + Node): fixed step `DT` + seeded RNG (same seed = same fight), Pong-style wall bounce (angle opens with distance from the wall center, small jitter), billiard ball collisions, weapons, two specials per class (one drawn at random each charge; timed ones are countdown fields on the ball), advantage tournament (`TOURNAMENT` table: each class punishes 3, chosen to offset natural weaknesses; `BEATS[x]` = that list minus classes not built yet), shrinking arena (sudden death). `bets.js` = pure wallet rules (+75% payout, +60% when betting on the side with class advantage, tie refunds, loan paid with 10% of each prize); wallet in localStorage `bola:wallet`. `bola.js` = UI and drawing only; pick mode (`[data-action=mode]` swaps `.win-bet` for the `.win-pick` window) shows a hand-picked fight and never takes bets. Change `CLASSES`/`ADVANTAGE` only with `npm run bola:check` passing (simulated win rates per matchup).
- `site/projects/dnd/` (d&d.exe): no book content ever goes into the repo — the page reads the user's own PDF in the browser. `pdf.js` = own PDF text reader (browser + Node), `extract.js` = generic helpers (reading order, outline by font style, paragraphs, tables), `sources/<id>.js` = one per book (SHA-256 + book-specific rules + extractor `version`, registered with `DND.registerSource`), `store.js` = IndexedDB cache of extracted data per source (bump the source `version` when extraction changes), `DND.merge` joins several books (newer `edition` wins on repeated ids; subclasses go into their `class`), `rules.js` = pure D&D math over that data (no book numbers; tested in `dnd:check`). `wizard.js` = the character wizard (state → `derive()` → redraw; characters in localStorage `dnd-exe:characters`, exported/imported as JSON with ids only — never book text): book data only feeds choices, limits and numbers, never shown as raw tables; rule text only on demand (ⓘ button → `.win-info` window). The last step (Ficha) is the in-game panel, no printing, drawn in its own `.win-sheet` window (book + wizard get minimized); its look = `data-theme` (6 medieval themes in `sheet-themes.css`, variables + per-theme blocks, contrast ≥ 4.5:1; choice in localStorage `dnd-exe:theme`, `?tema=` overrides). The ⓘ window (`openInfo`/`placeInfo`) opens anchored to the clicked button, clamped to the viewport. In the sheet, game state lives in `c.play` (stores what was spent, never totals, so level/CON changes stay right), changed only through pure `rules.js` functions (damage, heal, rests, `inventory`, `resourceTotal`); class resources' rest rules live in the source (`RESOURCES` in `sources/phb2024.js`); `d.carried` (creation items + `c.play.items`) feeds AC and attacks. `sources/dmg2014.js` = Guia do Mestre (2014) as an expansion: villain subclasses (levels adapted to 2024: nothing before 3rd; `levelOriginal` kept) + epic boons as `epic-boon` feats; spell/boon names mapped to the PHB ids. Comments never quote book text — describe the format. The local PDFs live in gitignored `tools/dnd/livros/` (`livro-do-jogador.pdf`, `guia-do-mestre.pdf`); `npm run dnd:check` validates extraction (`check-dmg2014.js` for the Guia + merge), `tools/dnd/inspect.js --texto N` dumps pages.
- `site/projects/xadrez/` (xadrez.exe): `chess.js` = pure rules (browser + Node): 64-square array (a1 = 0), immutable positions from FEN, legal moves (pseudo-legal + own-king check filter), status (mate, stalemate, 50 moves, insufficient, repetition via `keyOf` list), SAN with localized piece letters (`xadrez.letters`, e.g. `RDTBC`). Change it only with `npm run xadrez:check` (perft) passing. `lessons.js` = pure journey (browser + Node): `LEVELS` with stable ids in groups board/pieces/rules/notation; `makeQuestion(level, rng)` generates each question with its own `solution` (kinds square, reach = collect ★ in ≤ `limit` moves via BFS `shortestPath`, capture, check, escape, castle, enpassant, promote, read); `npm run xadrez:check` plays every level's solutions. `pieces.js` = hand-drawn SVG pieces (no Unicode glyphs/fonts). `xadrez.js` = `createBoard()` (click, drag via pointer events, arrow keys, promotion picker; `set(pos, {canMove, stars, hint, pick, coords})`) shared by the free two-player game (menu screen) and the lessons (journey + free modes ⏱/∞, same flow as teclado.exe); localStorage `xadrez:progress` = `{ journey, best, game (UCI moves), settings }`.
- `.github/workflows/pages.yml` lints, then deploys `site/` to GitHub Pages on push to `main`.
- Served under `/home/` (repo isn't `<user>.github.io`): use relative URLs; root-absolute paths like `/css/style.css` break.
- Run `npm run lint` after editing HTML. Prettier runs automatically via a PostToolUse hook.
- When the site's structure or architecture changes, update this file and the README in the same change — keep it terse.

## Teaching comments

- The code is the lesson: add short didactic comments in Portuguese explaining the _why_ of key HTML, CSS and JS parts (techniques, properties, decisions), not line-by-line narration.
- Explanations live only in code comments — no "how it was made" section on the page.

## Translation (i18n)

- One page per screen, no per-language copies. Visible text gets a key: `data-i18n` (text), `data-i18n-html` (markup), `data-i18n-attr="attr:key, …"` (attributes); page JS uses `i18n.t(key, vars)` after `await i18n.ready`.
- Strings live in `site/i18n/<lang>.json` (namespaced `common.*`, `home.*`, `<project>.*`); `languages.json` lists the languages. Adding a language = new JSON + list entry, no code.
- The HTML keeps the Portuguese text as fallback, and it must match `pt-BR.json`. Every language JSON has the same keys.
- Language: `?lang=` > saved choice > browser languages > `pt-BR`. The `<select data-lang-select>` switcher is built from `languages.json`.
- A page can lock its language with `data-lang` on the `i18n.js` script (no switcher; ignores `?lang=`). d&d.exe is locked to `pt-BR` (the book is Portuguese): its `dnd.*` keys live only in `pt-BR.json`.

## Compact instructions

When compacting, keep structure decisions, files changed and pending items; drop command output.

## Versions

- SemVer adapted to a site: patch = fixes; minor = new project or big feature; major = breaking (URLs, saved browser data). 0.x = in development, not publicized; 1.0.0 = when the user publicizes the site.
- Releasing: squash-merge the feature branch into `main`, then a `🔖 Versão X.Y.Z` commit updating `CHANGELOG.md` (Portuguese, user-facing changes only) and `package.json` `version`; annotated tag `vX.Y.Z`; push with tags; `gh release create` (pre-release while 0.x). Only with the user's ok.

## Git

- Commits em português, com gitmoji (https://gitmoji.dev/) em unicode: `🎉 Estrutura inicial do site`. Assunto curto (~50 caracteres); detalhes no corpo.
- Cada página nova é feita numa branch `feature/<slug>` (ex.: `feature/dnd`); cada feature nova numa página existente, em `feature/<slug>NNN` numerada por página (ex.: `feature/kana001`). Só entra na `main` (que publica) quando estiver pronta; a branch vai para o GitHub a cada etapa aprovada.
- Última linha: `Co-Authored-By: 🤖 Claude <modelo> <noreply@anthropic.com>`.
