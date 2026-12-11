# Contributing to this fork

This is **tolfo97's personal fork** of [APL Launcher](https://github.com/Knikt/APL-Launcher), kept for use on one Samsung UN50CU7700 (Tizen 7). It is not the original project: the original lives at `Knikt/APL-Launcher`, its history is in [CHANGELOG.upstream.md](CHANGELOG.upstream.md), and this fork's own changes are in [CHANGELOG.md](CHANGELOG.md). Bug reports, screen compatibility reports and pull requests are welcome — the notes below are what makes a contribution land cleanly here.

## Reporting a bug

Use the *Bug report* template. Include the screen model, the Tizen version, the launcher version (*Settings › Support › About This Screen*) and a photo of any message.

## Making changes

- Read [docs/development.md](docs/development.md) first. The launcher is plain **ES5** JavaScript, with no framework and no build step, because Tizen's web runtime is old.
- Keep changes **small and testable**; no broad refactors. The TV is modest: no live blur or filters, no frequent polling.
- Try your change in the PC preview: APL Launcher Setup › Tools › Preview on this PC, or open `launcher/index.html` in Chrome. Use the arrows, Enter (hold it for the app menu), Esc and C.
- Run the checks before opening a pull request:

  ```bash
  python3 tools/check.py
  ```

- **Releasing a version.** Every change under `launcher/` needs a version bump, or the TV never receives it:
  1. Raise `version="1.99.N"` in `launcher/config.xml` (line 2). Fork versions are **1.99.x**, always above the original's 1.3.x, so the original's automatic update never replaces this build.
  2. Run `python3 tools/make-build.py --notes "what changed"`. It writes `launcher/js/build.js` and `launcher/version.json` from `config.xml`.
  3. Run `python3 tools/check.py` — it must pass, as in CI.
  4. Work happens on the `local-testes` branch, with the detailed history. When a version is ready it becomes **one squashed commit on `main`**, the branch the screens follow (`BRANCH` in `launcher/js/boot.js`). The CI only publishes a release `v1.99.N` (Setup and `.wgt` packages) when that commit's message carries the marker `[release]`, when a `v*` tag is sent, or when the workflow is run by hand. Do not write that marker on any other message.
- **Docs-only changes** (this file, `README.md`, `docs/`, `CHANGELOG.md`) need no version bump: nothing under `launcher/` changed, so there is nothing for the TV to download.
- **Never commit** `launcher/js/keys.local.js`, certificates (`*.p12`, `*.pfx`, `*.key`, `*.pem`), passwords or API keys. `.gitignore` already excludes them.
- Commits and PRs in English, as in the original.

## Interface language and translations

- The on-screen interface is written in **English in the code**, with `APL.t("...")`, and the **pt-BR** translation lives in `launcher/js/lang-pt.js` — Brazilian Portuguese is the fork's default.
- "Ajustes", never "Configurações". "Top Shelf" is not translated.
- The other languages (`lang-fr.js`, `lang-ms.js`, `lang-pl.js`, `lang-tr.js`) are **incomplete**: measured against pt-BR (1,011 keys), fr is missing 178, pl 218, tr 172 and ms 332 keys, so untranslated strings fall back to English. Translating all of them is a large job and is a known pending item (see `CHANGELOG.md`), not part of a single contribution — but a small, complete batch for one language is welcome.
