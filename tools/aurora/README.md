# Aurora

Aurora ([tolfo97/Aurora](https://github.com/tolfo97/Aurora)) is the published face of this project: the same code under a name, a version line (2.x.y), a start-up mark and a catalog of its own, with the credit to the original (APL Launcher, Knikt) in the README, the license and *Settings › Support › About This Screen*. This repository is the laboratory where the work is done and tried; Aurora only gets what the owner approves.

`export.py` builds Aurora's tree from a commit of this repository. Everything that makes Aurora different is in this folder:

| Where | What |
|---|---|
| `overlay/` | Files that replace or join the laboratory's: README, CHANGELOG, CATALOG, the icon, the logo, the Apps2Samsung entry |
| `parts/` | The start-up mark: its markup (`boot.html`) and its CSS (`boot.css`, added to `launcher.css`) |
| `export.py` | The few edits to lines that name the app (name, version, the repository the screens update from, the release's title, the license), the regeneration of `version.json` and `js/build.js`, the checks, and the copy into a clone of Aurora |

An edit that does not find its line stops the script. When the laboratory changes one of those lines, change the edit; never skip it.

## Publishing a version

Aurora has two branches, and the screens follow them (`boot.js`, `updater.js`):

- `teste`: the Test channel. Where a new version goes first.
- `main`: the Stable channel. Only what was approved.

1. Work in the laboratory as always and try it in the preview.
2. Put the version in Aurora's `teste`, from a clone of Aurora (`git clone https://github.com/tolfo97/Aurora ~/aurora`, then `git checkout teste`):

   ```sh
   python3 tools/aurora/export.py --version 2.1.0 --rev <laboratory commit> --to ~/aurora \
       --notes "one sentence the screens show" --commit "Aurora 2.1.0: …"
   git -C ~/aurora push origin teste
   ```

   The owner switches his screen to the Test channel and tries it. Add the new lines to `overlay/CATALOG.md` (*Em teste*) and `overlay/CHANGELOG.md` before exporting, so the same commit carries them.
3. When the owner approves, make `main` follow `teste` (`git -C ~/aurora checkout main && git -C ~/aurora merge --ff-only teste && git -C ~/aurora push origin main`) after moving the catalog line to *Publicadas*. The screens on the Stable channel update on their own.
4. A GitHub Release is only for a version that needs a reinstall (a new package or loader) or that the owner asks for: the workflow publishes one when the commit that reaches `main` has the release marker in its message (the word release in square brackets), for a `v*` tag, or for a manual run on `main`. Never write the marker in any other message.

Rules: `teste` is never behind `main`; versions only go up; the version in `config.xml` (changed by the script) is what the screens compare.

## Moving the screen from the laboratory to Aurora

The package id (`APLauncher`) is the same, so installing Aurora's package replaces the laboratory's on the screen; `boot.js` ignores a download kept from another repository, so the laboratory's last update is not run by mistake. Install it like the launcher always was (Apps2Samsung's custom install with the `.wgt`, or APL Launcher Setup). Only after the screen runs Aurora, the laboratory's repository can be made private: the old installation stops updating when it is.
