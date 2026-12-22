# Aurora Setup

`Aurora-Setup.exe` is the Windows app that installs Aurora (based on APL Launcher by Knikt) on the screen, optimizes it, restores it and opens the diagnostic tools. It replaces the `.bat` files: the PowerShell scripts in `scripts/` stay the engine, and the app runs them without questions (`APL_GUI=1`) and shows their progress.

It is a WPF app for the .NET Framework 4.8 that comes with Windows 10 and 11: nothing to install for users, no admin rights.

## Build

You need the C# compiler of [Visual Studio Build Tools](https://visualstudio.microsoft.com/downloads/#build-tools-for-visual-studio-2022) (C# workload) and git.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File installer\build.ps1
```

Output: `dist\Aurora-Setup.exe` (`dist/` is not committed). The build:

- compiles every `installer\*.cs` with Roslyn `csc.exe` against the .NET Framework 4.8 assemblies (no NuGet, no MSBuild project);
- embeds every `installer\*.xaml` as a resource (loaded at run time with `XamlReader`), and `installer\aurora-icon.png` (the Arcos mark);
- zips the **git-tracked** files of `launcher/`, `scripts/`, `overlay/`, `webos/` and `LICENSE` into the exe (never keys, avatars or certificates). A new script must be added to git (`git add`) to be part of the build;
- makes the icon (16, 32, 48 and 256 px) from `installer\aurora-icon.png`;
- takes the version from `version="…"` on `<widget>` in `launcher\config.xml`.

## Where the app finds the scripts

- Next to the exe, or in its parent folder (`dist\` in a clone): the scripts of the clone are used as they are.
- Anywhere else: the embedded copy is extracted once to `%LOCALAPPDATA%\APL-Launcher\setup\<version>\` (refreshed when the exe changes).

Errors at start-up are written to `%LOCALAPPDATA%\APL-Launcher\setup.log` (never the keys). The
`APL-Launcher` folders under `%APPDATA%` and `%LOCALAPPDATA%` keep their old name on purpose: the
saved keys, TV addresses and choices of earlier installs are in them. The C# namespace stays
`APL.Setup` for the same reason (it is internal; renaming it would touch every file for nothing
the user sees).

## Contract with the scripts

The app starts `powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File scripts\<script>.ps1 …` with `APL_GUI=1` (and `APL_LANG=en|fr`), no window, standard input closed, and reads the output as UTF-8. Lines starting with `APL-CHECK`, `APL-PLAN`, `APL-STEP`, `APL-PROGRESS` and `APL-RESULT` drive the screens; every other line goes to *Details*. The websites are passed to `install.ps1 -Sites` as base64 (UTF-8 JSON). The API keys (TMDB,
YouTube, Fanart.tv, Trakt Client ID and Secret, football-data.org, Spotify Client ID, OMDb, AniList
token, OpenSubtitles) are passed to the three install scripts as parameters and kept in
`setup-keys.dat` (DPAPI, the same store `Saved.cs` reads; a legacy plain `keys.local.js`
there is migrated and deleted); they are on the runner's redaction list and never reach the log. Where a service
allows it without an account (TMDB, YouTube, Fanart.tv, football-data.org, OMDb, OpenSubtitles),
each field has a **Test** button (and one **Test keys** for all): ✓ accepted, ✗ refused, ? could
not check — a network failure never blocks installing. Trakt, Spotify and AniList sign in on the TV
(code/QR/PIN), so they are not tested here. Your YouTube channels, Brasileirão team, screen saver
album and settings backup (AURB1) stay on the TV, in Settings: there is no channel to send them
from the PC, and reinstalling keeps them.

## Options

| Argument | Effect |
|---|---|
| `--lang en` / `--lang fr` | Forces the language (default: Brazilian Portuguese). |
| `--shot <folder>` | Renders every page and state with fake data to PNG files in the folder, then quits without showing a window. Combine with `--lang`. In French it also writes `missing-fr.txt` (texts without a translation). |
| `--root <folder>` | Uses the scripts of another folder (for testing with fake scripts). |

## Files

| File | Role |
|---|---|
| `Program.cs` | Entry point, arguments, `setup.log` |
| `MainWindow.cs`, `MainWindow.xaml` | Window, sidebar, confirmation sheet, shared state |
| `PlatformPage.*` | The first page: Samsung, LG or Android TV, rooted or not (saved in `%APPDATA%\APL-Launcher\setup-platform.txt`) |
| `InstallPage.*` | Install on Samsung (`install.ps1`) |
| `DevicePage.*` | Install on LG (`install-webos.ps1`) or Android TV (`install-android.ps1`), one page for both |
| `OptimizePage.*`, `RestorePage.*`, `ToolsPage.*`, `AboutPage.xaml` | The other pages (Optimize, Restore and Tools are for Samsung: they work through Vetro) |
| `Styles.xaml` | Colors, fonts and the style of every control |
| `ScriptRunner.cs` | Runs the scripts and parses their marker lines |
| `Vetro.cs` | Vetro status check and the network scan (`GET /status` only) |
| `Payload.cs` | Finds or extracts the scripts |
| `Saved.cs` | Reads `tv-ip.txt` and the DPAPI key store `setup-keys.dat` (every key) to prefill the form |
| `KeyFields.cs` | The API-key fields shared by the install pages, their official links, and the key test |
| `Strings.cs`, `StringsPt.cs`, `StringsFr.cs` | `T("English")`, the Brazilian Portuguese texts (the default) and the French texts |
| `Steps.cs`, `Ui.cs`, `Json.cs` | Step list, small UI helpers, minimal JSON |
| `Shots.cs` | `--shot` |

Every visible text is written in English in the code and the XAML, and goes through `T()`. To translate a new text, add it to `StringsPt.cs` (and `StringsFr.cs`); `--shot … --lang fr` lists the ones that are missing in French.
