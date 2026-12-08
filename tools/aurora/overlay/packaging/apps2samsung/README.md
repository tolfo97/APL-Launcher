# Apps2Samsung entry

`tolfo97__Aurora.json` is Aurora's entry in the format of [Apps2Samsung/tizen-community-packages](https://github.com/Apps2Samsung/tizen-community-packages). It is the original's entry (`Knikt__APL-Launcher.json` there) with Aurora's name and repository: the assets keep the original's names (`apl-launcher-full-v<version>.wgt`, `apl-launcher-v<version>.wgt`), which `.github/workflows/setup.yml` attaches to a release, so `match` is the same. Until it is in that catalog, install the `.wgt` of a release with Apps2Samsung's custom install.

`user_settings` writes the optional API keys into `res/wgt/js/keys.local.js` before the package is re-signed; the `find` strings are the `tmdb: "",` lines of `launcher/js/keys.example.js`, so change both together.
