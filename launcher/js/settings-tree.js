/* ============================================================
   settings-tree.js — content of the Settings app.

   tvOS 27 layout and order (General first, Video and Audio
   together, Screen Savers of their own), with the screen's
   Samsung/LG settings inside the tvOS menu they belong to.
   The tree is built in its old shape below and reorganised
   at the end of build().

   Lean TV (1.99.61) kept what is typed once — API keys, Home
   Assistant address/token, network details, artwork search, the
   installed-apps list, remote-button repair and diagnostics — in
   Aurora Setup, with a read-only row here. Personalisation came
   back to the TV in 1.99.66 (Gustavo: it is better on the TV):
   wallpaper, weather city, where-to-watch region, YouTube
   channels, Aerial themes/places, Shuffle sources, photo album,
   fine picture/sound sliders and profile editing. Both sides
   edit those; the AURB1 package keeps them in sync.

   Entry types:
     menu    -> submenu
     info    -> value read live from the screen (read-only)
     toggle  -> launcher preference On / Off (real)
     choice  -> launcher preference with several choices (real)
     volume  -> real volume (◀ ▶ to adjust); mute -> real mute
     action  -> immediate action (real)
     tv      -> real picture setting of the screen (◀ ▶ to adjust)
     tvmode  -> real picture mode; game -> real Game Mode
     native  -> other real setting of the screen: slider, or list of values
     samsung -> the Samsung settings, a single row: the fallback for what
                the screen does not let the launcher do.
   ============================================================ */
(function (global) {
    "use strict";

    var APL = global.APL, sys = APL.sys;

    function menu(label, icon, children, desc) { return { type: "menu", label: label, icon: icon, children: children.filter(Boolean), desc: desc }; }   // null: not on this screen
    function info(label, get, desc) { return { type: "info", label: label, get: get, desc: desc }; }
    function toggle(label, key, desc) { return { type: "toggle", label: label, key: key, desc: desc }; }
    function choice(label, key, options, desc, apply) { return { type: "choice", label: label, key: key, options: options, desc: desc, apply: apply }; }
    function action(label, run, desc, icon) { return { type: "action", label: label, run: run, desc: desc, icon: icon }; }
    /* A page whose rows are read when it opens (settings.js "dynamic") */
    function dynamic(label, load, desc) { return { type: "dynamic", label: label, load: load, desc: desc }; }
    /* The pictures of the USB stick, each one a row: OK makes it the wallpaper (genart.js APL.wallpapers) */
    function usbPictures() {
        return APL.wallpapers.usbList().then(function (files) {
            return files.map(function (f) {
                return action(f.name, function (done) {
                    APL.toast(APL.t("Adding {name}…", { name: f.name }));
                    APL.wallpapers.importPicture(f).then(function (name) {
                        APL.toast(APL.t("Wallpaper: {name}", { name: name }), true);
                        if (done) done();
                    }, function (e) { APL.toast((e && e.message) || APL.t("The picture could not be read.")); });
                }, f.folder);
            });
        });
    }
    /* A setting edited only in Aurora Setup: read-only here, the row
       says where it lives and the value already saved keeps working. */
    function setupRow(label, desc) { return info(label, function () { return "Aurora Setup"; }, desc); }
    /* A row that only works through Vetro: without it on the screen, it says so (settings.js, needsVetro). */
    // (1.4.3) Clock: Automatic, then the time with each shift from -3 h to +3 h, as the Home Screen writes it
    function hhmm(d) {
        var h = d.getHours(), m = (d.getMinutes() < 10 ? "0" : "") + d.getMinutes();
        return sys.pref("clock24") ? (h < 10 ? "0" : "") + h + ":" + m : ((h % 12) || 12) + ":" + m + (h < 12 ? " AM" : " PM");
    }
    function shiftName(m) { if (!m) return "0 h"; var a = Math.abs(m), h = Math.floor(a / 60), r = a % 60; return (m < 0 ? "-" : "+") + (h ? h + " h" : "") + (r ? (h ? " " : "") + r + " min" : ""); }
    function clockChoices() {
        var l = [["auto", APL.t("Automatic") + " (" + hhmm(APL.clock.at("auto")) + ")"]];
        for (var m = -180; m <= 180; m += 30) l.push([m, hhmm(APL.clock.at(m)) + " (" + shiftName(m) + ")"]);
        return l;
    }
    function vetro(item) { item.vetro = true; return item; }
    /* Real setting of the screen (sys.native): slider without "options", otherwise a list of values. */
    function n(id, label, desc, options, format) { return { type: "native", id: id, label: label, desc: desc, options: options, format: format }; }
    var ON_OFF = [[0, APL.t("Off")], [1, APL.t("On")]];
    /* REAL picture setting, read and written directly on the screen (otherwise "Unavailable"). */
    function tv(id, label, desc) { return { type: "tv", id: id, label: label, desc: desc }; }
    /* Sound output and Bluetooth: the Audio panel of Control Center. */
    function openAudio() { APL.controlCenter.openAudio(); }   // over Settings: Back reveals them again
    /* A theme or a place of the Aerial screen saver: OK shows or hides it. */
    function flag(label, token, desc) { return { type: "flag", label: label, token: token, desc: desc }; }
    /* A choice/menu shown as a visual grid picker (settings.js, openGridPicker), tvOS-style:
       wallpaper, theme, language, Aerial themes/places, apps with their icons. */
    function visual(item, kind) { item.visual = kind; return item; }
    /* The screen saver Type (1.99.57): not a grid of cards — a clean tvOS
       list (Aerial, Shuffle, Photos, then our extra types under a quiet
       heading), a short whole description per type, OK marks the choice
       and stays, and Preview shows the focused type in full screen
       (settings.js). */
    function saverType(item) { item.saverType = true; item.stay = true; return item; }
    /* Chevron rule: a row whose OK opens another screen/panel carries ›
       (settings.js accessory). Immediate actions do not. */
    function opens(item) { item.opens = true; return item; }

    function aerialPlaces() {
        var seen = {};
        (global.APL_AERIALS || []).forEach(function (a) { if (a && a[0]) seen[a[0]] = true; });
        return Object.keys(seen).map(function (p) { return flag(APL.t(p), p, APL.t("OK to show or hide this place in the Aerial screen saver.")); })
            .sort(function (a, b) { return a.label.localeCompare(b.label, APL.locale); });
    }

    /* A menu whose card shows a clock (weather.js, preview): the look of the row under the cursor. */
    function previewing(pre, m) { m.preview = pre; return m; }
    /* The settings of a clock (weather.js): the Widgets of the Home Screen and the clock of the screen saver have the same ones. A theme
       sets several at once; changing one by hand makes the theme Custom. The preference keys keep their old "bigClock"/"saverClock"
       names on purpose: renaming them would lose what users already set. Only the words on screen changed. */
    function clockItems(pre) {
        var saver = pre === "saverClock", W = APL.weather || {};
        function custom() { sys.setPref(pre + "Theme", "custom"); }
        var SIZES = { tiny: APL.t("Tiny"), small: APL.t("Small"), medium: APL.t("Medium"), large: APL.t("Large"), huge: APL.t("Extra Large"), giant: APL.t("Giant") };
        function size(list) { return list.map(function (k) { return [k, SIZES[k]]; }); }
        var auto = saver ? [["auto", APL.t("Automatic")]] : [];
        var tones = [["auto", APL.t("Automatic")], ["light", APL.t("Light")], ["dark", APL.t("Dark")], ["cyan", APL.t("Cyan")], ["green", APL.t("Green")],
                     ["yellow", APL.t("Yellow")], ["orange", APL.t("Orange")], ["pink", APL.t("Pink")], ["violet", APL.t("Violet")]];
        return [
            choice(APL.t("Theme"), pre + "Theme",
                [["glass", APL.t("Glass")], ["frame", APL.t("Frame")], ["underline", APL.t("Underline")], ["lines", APL.t("Two Lines")],
                 ["outline", APL.t("Outline")], ["classic", APL.t("Classic")], ["dots", APL.t("Dots")], ["numbers", APL.t("Numbers")],
                 ["roman", APL.t("Roman")], ["plain", APL.t("Plain")], ["custom", APL.t("Custom (current)")]],
                APL.t("A whole look in one choice: the style, the orientation, the font and the details. Change any of them by hand and it becomes Custom (current): not a preset, just your own mix, kept as it is."),
                function (v) { if (W.setTheme) W.setTheme(pre, v); }),
            choice(APL.t("Style"), pre + "Style", [["digital", APL.t("Digital")], ["analog", APL.t("Analog")]],
                APL.t("A digital clock, or an analog one with hands."), custom),
            choice(APL.t("Orientation"), pre + "Orient",
                [["horizontal", APL.t("Horizontal")], ["vertical", APL.t("Vertical")], ["diagonal", APL.t("Diagonal")]],
                APL.t("The digits on one line, the hour over the minutes, or the hour at the top left and the minutes at the bottom right. Digital clock only."), custom),
            choice(APL.t("Dial"), pre + "Face",
                [["ticks", APL.t("Marks")], ["dots", APL.t("Dots")], ["numbers", APL.t("Numbers")], ["roman", APL.t("Roman Numerals")], ["plain", APL.t("Plain")]],
                APL.t("The marks around the analog clock. Analog clock only."), custom),
            choice(APL.t("Font"), pre + "Font", [["bold", APL.t("Bold")], ["regular", APL.t("Regular")], ["thin", APL.t("Thin")], ["outline", APL.t("Outline")]],
                APL.t("The weight of the digits: bold, regular or thin glass, or only an outline."), custom),
            choice(APL.t("Detail"), pre + "Detail",
                [["none", APL.t("None")], ["underline", APL.t("Underline")], ["lines", APL.t("Two Lines")], ["frame", APL.t("Frame")]],
                APL.t("A line under the time, two lines, or a glass frame around everything."), custom),
            choice(APL.t("Size"), pre + "Size", auto.concat(size(saver ? ["tiny", "small", "medium", "large", "huge", "giant"] : ["small", "medium", "large", "huge"])),
                saver ? APL.t("Automatic: small over the videos and the artwork, larger for the clock on black.") : APL.t("The size of the clock and of what is under it.")),
            choice(APL.t("Alignment"), pre + "Align",
                auto.concat([["left", APL.t("Align Left")], ["center", APL.t("Align Center")], ["right", APL.t("Align Right")]]),
                saver ? APL.t("Where the clock sits on the screen saver. Automatic: the top right, or the center for the clock on black.") : APL.t("Where the widgets sit across the Home Screen: left, center or right.")),
            choice(APL.t("Vertical Position"), pre + "VPos",
                [["standard", APL.t("Standard")], ["top", APL.t("Top")]],
                saver ? APL.t("The clock at the top of the screen saver, or in its usual place.") : APL.t("The widgets at the top of the Home Screen, or in their usual place."), custom),
            choice(APL.t("Opacity"), pre + "Opacity",
                [[100, "100%"], [90, "90%"], [80, "80%"], [70, "70%"], [60, "60%"], [50, "50%"], [40, "40%"], [30, "30%"]],
                APL.t("How much of the picture shows through the clock.")),
            choice(APL.t("Color"), pre + "Tone", tones,
                saver ? APL.t("Automatic is light glass. The others tint the digits and the text.") : APL.t("Automatic: light glass over dark pictures, dark glass over bright ones, by the picture behind the clock. The others tint the digits and the text.")),
            toggle(APL.t("Date"), pre + "Date", APL.t("The day of the week and the date under the time.")),
            toggle(APL.t("Weather"), pre + "Weather",
                APL.t("The temperature, the sky and the city. Needs the weather on, with a city, in General › Weather.")),
            choice(APL.t("Arrangement"), pre + "Arrange",
                [["stack", APL.t("Stacked")], ["row", APL.t("Top Row")]],
                APL.t("Stacked, as always, or Top Row: the time, the date, the forecast and the weather card side by side at the top of the screen.")),
            choice(APL.t("Weather Position"), pre + "WxPos",
                [["below", APL.t("Below")], ["beside", APL.t("Beside")]],
                APL.t("The weather line under the time, or beside it."), custom),
            toggle(APL.t("Forecast"), pre + "Forecast", APL.t("The day's high and low, and the chance of rain, under the weather.")),
            choice(APL.t("Weather Card"), pre + "Card", [["off", APL.t("Off")], ["hours", APL.t("Hourly")], ["days", APL.t("Next Days")]],
                APL.t("A card under the time: hour by hour with the chance of rain, or the next days with their high and low and the air quality. Needs the weather on, with a city, in General › Weather."),
                function (v) { if (v !== "off" && !(sys.pref("weather") && W.place && W.place())) APL.toast(APL.t("Turn the weather on and pick a city first, in General › Weather.")); }),
            choice(APL.t("Weather Card Content"), pre + "CardContent",
                [["auto", APL.t("Automatic")], ["full", APL.t("Complete")], ["forecast", APL.t("Forecast Only")]],
                APL.t("Automatic: when the weather or the forecast already shows apart, the card keeps only the forecast, without repeating the temperature and the city. Complete always shows everything; Forecast Only never repeats.")),
            toggle(APL.t("Border: Time"), pre + "BorderTime", APL.t("A glass border around the time.")),
            toggle(APL.t("Border: Date"), pre + "BorderDate", APL.t("A glass border around the date.")),
            toggle(APL.t("Border: Forecast"), pre + "BorderForecast", APL.t("A glass border around the weather and the forecast.")),
            toggle(APL.t("Border: Weather Card"), pre + "BorderCard", APL.t("A glass border around the weather card, as it always had. Off: only the words, no card outline."))
        ];
    }

    /* Launcher Update › the update channel (boot.js, updater.js): only where the loader has channels. */
    function channelRows() {
        var u = APL.updater;
        if (!u || !u.hasChannels || !u.hasChannels()) return [];
        var test = u.channel() === "test";
        return [
            info(APL.t("Update Channel"), function () { return test ? APL.t("Test") : APL.t("Stable"); },
                APL.t("Stable: the versions already approved. Test: new versions to try before they are approved; they may have faults.")),
            action(test ? APL.t("Switch to the Stable Channel") : APL.t("Switch to the Test Channel"), function () {
                APL.alert({
                    title: test ? APL.t("Stable Channel") : APL.t("Test Channel"),
                    message: test ? APL.t("The launcher goes back to the approved versions and restarts.")
                                  : APL.t("The launcher restarts and gets the versions still being tried, before they are approved. They may have faults: the Stable channel is always there to go back."),
                    focus: 0,
                    buttons: [{ label: APL.t("Cancel") }, { label: APL.t("Switch"), run: function () { u.setChannel(test ? "stable" : "test"); } }]
                });
            }, APL.t("Changes where the launcher takes its updates from."), "update")
        ];
    }
    /* About This Screen: the app, and, for a fork that has another name, the original it is based on. */
    function aboutApp() {
        if (sys.original) return [info("APL Launcher", function () { return APL.t("Version {v}", { v: sys.version }); }, APL.t("Created by Knikt (Gero Corp.)"))];
        return [
            info(sys.name, function () { return APL.t("Version {v}", { v: sys.version }); }, APL.t("A fork of APL Launcher, under the MIT license.")),
            info("APL Launcher", function () { return "Knikt (Gero Corp.)"; }, APL.t("The original launcher this one is based on: github.com/Knikt/APL-Launcher"))
        ];
    }

    /* Tint: 15 is neutral, below it more green, above it more red. */
    function tintText(v) { return v === 15 ? "0/0" : v < 15 ? APL.t("G{n}", { n: 15 - v }) : APL.t("tint|R{n}", { n: v - 15 }); }
    function signed(v) { return v > 0 ? "+" + v : String(v); }
    function balanceText(v) { return v === 10 ? APL.t("Center") : v < 10 ? APL.t("L{n}", { n: 10 - v }) : APL.t("R{n}", { n: v - 10 }); }
    function eqText(v) { return signed((v - 50) / 10); }
    function delayText(v) { return v + " ms"; }

    function confirmReset(title, message, run) {
        return function () {
            APL.alert({
                title: title, message: message, focus: 0,
                buttons: [{ label: APL.t("Cancel") }, { label: APL.t("Reset"), destructive: true, run: function () {
                    run().then(function () { APL.toast(APL.t("Settings restored"), true); }, function (e) { APL.toast(e.message); });
                } }]
            });
        };
    }

    function build() {
        var apps = ((APL.allApps && APL.allApps()) || []).filter(function (a) { return !a.virtual; });
        /* The language is fixed when the launcher starts (i18n.js): changing it reloads the launcher. */
        var language = sys.pref("language");

        var old = menu(APL.t("Settings"), "display", [

            opens(action(APL.t("Control Center"), function () { APL.controlCenter.open(); },
                APL.t("Also opens with the play/pause button on the remote, or by holding Home."), "sliders")),

            /* -------- Appearance -------- */
            menu(APL.t("Appearance"), "sun", [
                /* tvOS: General > Appearance is a plain list (Light/Dark/Automatic),
                   not a grid with a preview — the TV test showed an empty white card. */
                choice(APL.t("Theme"), "appearance", [["light", APL.t("Light")], ["dark", APL.t("Dark")], ["auto", APL.t("Automatic")]],
                    APL.t("Light or dark for backgrounds and menus. Automatic switches to dark at sunset and to light at sunrise.")),
                choice(APL.t("Text Size"), "textSize", [["normal", APL.t("Normal")], ["large", APL.t("Large")], ["larger", APL.t("Larger")]],
                    APL.t("Enlarges the text of the Home Screen, menus and alerts. Rows with a fixed height grow less.")),
                menu(APL.t("Top Shelf"), "photo", [
                    toggle(APL.t("What You're Watching"), "hubShelf",
                        APL.t("Continue Watching from Plex, your Spotify mixes… for the apps that share them with Samsung's home screen.")),
                    choice(APL.t("Continue Watching"), "continueStyle",
                        [["cards", APL.t("Cards")], ["wall", APL.t("Full Screen")], ["off", APL.t("Off")]],
                        APL.t("What you were watching in Stremio, Nuvio, APL TV and the IPTV apps: as cards over the Top Shelf, in full screen on the wall (◀ ▶ through them, OK to resume), or not at all.")),
                    toggle(APL.t("What's Popular"), "liveShelf",
                        APL.t("Trending films, series and videos on each service, top albums, games, sports. Films and series need a TMDB key, videos a YouTube key (see Online Services).")),
                    APL.platform && APL.platform.allAges ? null : toggle(APL.t("Family Friendly"), "shelfFamily",
                        APL.t("What's Popular leaves out what is for adults: films and series rated 16 and above, music videos and age-restricted videos. Per profile.")),
                    choice(APL.t("App Background"), "shelfArt",
                        [["sheets", APL.t("Sheets of Light")], ["logo", APL.t("Large Logo")], ["wall", APL.t("Wallpaper")], ["black", APL.t("Black")]],
                        APL.t("Apps with their own artwork keep it (YouTube, Netflix, Steam…). For the others: soft sheets of light in their colors, or their logo on a halo of their color. Wallpaper: the one chosen below behind every app. Black: plain dark behind every app, artwork included."),
                        function () { if (APL.restyleArt) APL.restyleArt(); }),
                    /* One picture or gradient behind every app (genart.js APL.wallpapers): choosing one turns
                       Otherwise to Wallpaper */
                    visual(choice(APL.t("Wallpaper"), "shelfWall",
                        function () { return (APL.wallpapers ? APL.wallpapers.list() : []).map(function (w) { return [w.id, w.name]; }); },
                        APL.t("Behind every app, instead of their pictures: your own pictures, Apple's Aerial videos, a drawn backdrop or a colour gradient."),
                        function () { APL.sys.setPref("shelfArt", "wall"); if (APL.restyleArt) APL.restyleArt(); }), "wallpaper"),
                    APL.wallpapers && APL.wallpapers.canImport() ?
                        dynamic(APL.t("Add a Picture From a USB Stick"), usbPictures,
                            APL.t("The pictures of the USB stick plugged into the screen: OK on one makes it the wallpaper, the size of the screen. Twelve are kept.")) : null,
                    /* Online Services, grouped by kind. Each service has one home;
                       its key row is read-only here ("Configured ✓" / "Missing"):
                       keys are typed in Aurora Setup, accounts still connect on
                       the TV by code/QR. No second API Keys entry anywhere. */
                    menu(APL.t("Online Services"), "globe", (function () {
                        function keyRow(id) {
                            var prov = null;
                            (APL.live && APL.live.providers ? APL.live.providers : []).forEach(function (x) { if (x.id === id) prov = x; });
                            if (!prov) return info(id, function () { return ""; });
                            return info(APL.t("{name} Key", { name: prov.name }),
                                function () { return APL.live.stateText ? APL.live.stateText(prov.id)
                                    : APL.live.keys()[prov.id] ? APL.t("Configured ✓") : APL.t("Missing"); },
                                APL.t("{use}. Set in Aurora Setup; on the TV this row only shows its state. Service Diagnostics, at the top of Online Services, tests each service.", { use: APL.t(prov.use) }));
                        }
                        return [
                            opens(action(APL.t("Service Diagnostics"), function () { if (APL.liveKeys && APL.liveKeys.diagnose) APL.liveKeys.diagnose(); },
                                APL.t("Every service with its state — missing, wrong format, configured or connected — and a test for each one. Keys are set in Aurora Setup; here they are only read and tested."), "globe")),
                            menu(APL.t("Films and Series"), "photo", [
                                keyRow("tmdb"),
                                choice(APL.t("Where to Watch"), "watchRegion",
                                    [["BR", "Brasil"], ["US", "United States"], ["PT", "Portugal"], ["ES", "España"], ["FR", "France"], ["GB", "United Kingdom"], ["MX", "México"], ["AR", "Argentina"]],
                                    APL.t("The country of the streaming services shown for each title (Globoplay, Netflix, Prime Video…), from TMDB. Data by JustWatch, via TMDB.")),
                                keyRow("fanart"), keyRow("omdb"), keyRow("opensubtitles")
                            ], APL.t("Artwork, ratings, subtitles and where to watch.")),
                            menu("YouTube", "play", [
                                keyRow("youtube"),
                                toggle(APL.t("YouTube: My Channels"), "ytMine",
                                    APL.t("TizenTube's Top Shelf shows the newest videos of the channels you subscribe to (the list this build was made with), not the trending ones. Needs a YouTube key.")),
                                opens(action(APL.t("YouTube Channels"), function () { if (APL.liveKeys && APL.liveKeys.channels) APL.liveKeys.channels(); },
                                    APL.t("The channels whose newest videos appear in TizenTube's Top Shelf: add or remove."), "lock"))
                            ], APL.t("Videos and your channels.")),
                            menu(APL.t("Accounts"), "person", [
                                menu("Trakt", "play", [
                                    opens(action(APL.t("Open Trakt"), function () { if (APL.brasil) APL.brasil.openTrakt(); },
                                        APL.t("Continue Watching, your Watchlist and recommendations. The Client ID is set in Aurora Setup (the Client Secret is optional; new Trakt apps issue none); the account connects here, with a code on your phone (trakt.tv/activate)."), "play")),
                                    keyRow("trakt"), keyRow("traktsecret")
                                ], APL.t("Continue Watching, Watchlist, recommendations.")),
                                menu("Spotify", "music", [
                                    opens(action(APL.t("Open Spotify"), function () { if (APL.brasil) APL.brasil.openSpotify(); },
                                        APL.t("Now Playing, controls and your playlists. The Client ID is set in Aurora Setup (with the redirect URI http://127.0.0.1:8888/callback in your Spotify app); the account connects here. Playback control needs Premium."), "play")),
                                    keyRow("spotify")
                                ], APL.t("Now Playing and playlists.")),
                                menu("AniList", "sparkle", [
                                    toggle(APL.t("AniList Anime"), "anilistOn",
                                        APL.t("Trending anime with cover and score on the Home Screen, no account needed. With your AniList token set in Aurora Setup, your Watching list shows with progress.")),
                                    opens(action(APL.t("Open AniList"), function () { if (APL.brasil) APL.brasil.openAnilist(); },
                                        APL.t("Trending anime, search, and your Watching list with a token."), "play")),
                                    keyRow("anilist")
                                ], APL.t("Anime, with cover, score and progress."))
                            ], APL.t("Your accounts: Trakt, Spotify, AniList.")),
                            menu(APL.t("Brazil"), "globe", [
                                menu(APL.t("Brasileirão"), "globe", [
                                    opens(action(APL.t("Open Brasileirão"), function () { if (APL.brasil) APL.brasil.openFootball(); },
                                        APL.t("Next match, last results and the Série A table, from football-data.org. On the free plan, scores are delayed. Choose your team inside."), "globe")),
                                    keyRow("football")
                                ], APL.t("Série A: next match, results, table.")),
                                menu(APL.t("Headlines"), "globe", [
                                    info("g1 / ge / Agência Brasil", function () { return APL.live && APL.live.stateText ? APL.live.stateText("news") : ""; },
                                        APL.t("Public RSS feeds, no key. Service Diagnostics tests whether the feed answers from this TV.")),
                                    toggle(APL.t("Headlines"), "newsOn",
                                        APL.t("Headlines from g1, ge and Agência Brasil on the Home Screen, from their public RSS feeds (no key). With a Brazilian city set for the weather, INMET weather alerts for that city show at the top. OK shows the summary; the full story stays on your phone.")),
                                    opens(action(APL.t("Open Headlines"), function () { if (APL.brasil) APL.brasil.openNews(); },
                                        APL.t("The latest from g1, ge and Agência Brasil, with summary, source and time; INMET alerts for your weather city first."), "globe"))
                                ], APL.t("News and sport from g1, ge and Agência Brasil."))
                            ], APL.t("Football and headlines from Brazil."))
                        ];
                    })(), APL.t("Keys are set in Aurora Setup and only shown here. Accounts connect on the TV, by code or QR."))
                ], APL.t("The Top Shelf shows the first one available, top to bottom. Turn one off to skip it.")),
                toggle(APL.t("Visual Effects"), "visualEffects", APL.t("Blur and glass. Prettier but slower: off by default so the screen stays smooth.")),
                toggle(APL.t("Trailers in Full Screen"), "trailers",
                    APL.t("A muted trailer of the title on the wall, two seconds after ▲, in full screen. Needs a TMDB key. Nothing is fetched while you browse.")),
                toggle(APL.t("Trailer Sound"), "trailerSound",
                    APL.t("The trailers in full screen with their sound, in the screen's language when there is one. Off: muted, as on Apple TV.")),
                toggle(APL.t("Slow Background Motion"), "bgMotion", APL.t("A slow camera move over the Home Screen images. Pretty, but it keeps the screen very busy and slows everything else down.")),
                /* The weather in the clock pill (weather.js), for a city typed with the screen's keyboard */
                menu(APL.t("Weather"), "sun", [
                    toggle(APL.t("Show the Weather"), "weather", APL.t("The temperature and the sky next to the clock, from Open-Meteo (no key, no account). The city below is also the one INMET weather alerts use, when Headlines are on.")),
                    info(APL.t("City"), function () { var p = APL.weather && APL.weather.place(); return p ? p.name + (typeof p.region === "string" && p.region ? ", " + p.region.split(", ").pop() : "") : APL.t("No city yet"); }, APL.t("The city whose weather shows next to the clock and in the Widgets.")),   // the city and its country: the region did not fit (M8)
                    opens(action(APL.t("Choose the City"), function () { if (APL.weather) APL.weather.pickCity(); },
                        APL.t("Type the city with the screen's keyboard, then pick it in the list."), "search"))
                ], APL.t("The weather next to the clock."))
            ], APL.t("Theme, Top Shelf, visual effects.")),

            /* -------- Home Screen -------- */
            menu(APL.t("Home Screen"), "grid", [
                /* The widgets (weather.js): digits or an analog face, with the date and the weather; the card shows it.
                   Moved here from Appearance in 1.99.39: they belong to the Home Screen, not to how it looks. */
                previewing("bigClock", menu(APL.t("Widgets"), "timer",
                    [toggle(APL.t("Show Widgets"), "bigClock", APL.t("The widgets on the Home Screen: the time in large glass digits, with the date and the weather."))].concat(clockItems("bigClock")),
                    APL.t("Widgets on the Home Screen: the time, the date and the weather in glass."))),
                menu(APL.t("Show on Home Screen"), "apps", [
                    // The launcher's own Smart Hub tile first: the way out to Samsung's home
                    { type: "hide", label: "Smart Hub", id: "apl.samsunghome",
                      desc: APL.t("A tile that opens Samsung's Smart Hub, the way out now that the Home button opens the launcher. Press Home there to come back.") }
                ].concat(apps.map(function (a) {
                    return { type: "hide", label: a.name, id: a.id, icon: a.icon || null, desc: APL.t("OK to show or hide “{name}” on the Home Screen.", { name: a.name }) };
                })), APL.t("Choose the apps shown on the Home Screen.")),
                info(APL.t("Rearrange"), function () { return APL.t("Hold OK"); },
                    APL.t("On the Home Screen, hold OK on an app: Edit Home Screen, Hide App or Delete App.")),
                action(APL.t("Reset Home Screen"), function () {
                    if (APL.resetHomeOrder) APL.resetHomeOrder();
                    APL.toast(APL.t("Original layout restored"), true);
                }, APL.t("Puts the apps back in their original order (your apps, Settings, Sources, then the others)."), "reset"),
                choice(APL.t("Apps per Row"), "appsPerRow", [[5, "5"], [6, "6"], [7, "7"]],
                    APL.t("In the dock and in every row below. 5: bigger tiles, 7: more apps with a Top Shelf.")),
                toggle(APL.t("Search Hidden Apps"), "searchHidden",
                    APL.t("Search also finds the apps hidden from the Home Screen. Off: only what the Home Screen and its folders show.")),
                toggle(APL.t("Full Screen Hint"), "showHint", APL.t("Shows “Press ▲ for full screen” on the Home Screen.")),
                toggle(APL.t("Return to the Launcher"), "homeReturn", APL.t("When an app closes, the screen comes back here instead of the Samsung home screen."))
            ], APL.t("The widgets, the apps shown, their order, and coming back here.")),

            /* -------- Remote and Devices -------- */
            menu(APL.t("Remote and Devices"), "remote", [
                choice(APL.t("Play/Pause Button"), "pauseKey", [["controlcenter", APL.t("Control Center")], ["playpause", APL.t("Play and Pause")]],
                    APL.t("What the play/pause button does while an app is in front: open the Control Center over it, or play and pause in the app. On the Home Screen it always opens the Control Center, and holding Home opens it everywhere.")),
                choice(APL.t("Home in APL TV"), "apltvHome", [[true, APL.t("APL TV's Home first")], [false, "Aurora"]],
                    APL.t("Home in APL TV: first back to APL TV's Home page, the video going on in the corner; Home there opens APL Launcher. Home twice still shows the open apps.")),
                setupRow(APL.t("Remote Buttons"),
                    APL.t("Checking and repairing the remote buttons, giving Home back to Samsung and Alexa on the microphone button are done in Aurora Setup. Play/Pause above stays here.")),
                toggle("Alexa (Echo Dot)", "alexaBridge", APL.t("Say “Alexa, discover my devices” once. Then: “Alexa, turn on TizenTube”, “Alexa, turn off the screen”, “Alexa, turn on the AirPods”, “Alexa, turn on game mode”.")),
                opens(action("Bluetooth", openAudio, APL.t("Connect or pair AirPods, headphones or a speaker."), "bluetooth"))
            ], APL.t("The remote's buttons, Alexa, Bluetooth.")),

            /* -------- Account -------- */
            menu(APL.t("Users and Accounts"), "person", [
                opens(action(APL.t("Household Profiles"), function () { if (APL.profilesUI) APL.profilesUI.open(); },
                    APL.t("Choose, add, rename or delete a profile. Each one keeps its own Home Screen, preferences and recent apps."), "person")),
                info(APL.t("Current Profile"), function () { return sys.pref("profileName") || "—"; }, APL.t("The profile chosen at the top right."))
            ], APL.t("Household profiles.")),

            /* -------- Picture (everything seen in the videos) -------- */
            menu(APL.t("Picture"), "display", [
                { type: "tvmode", label: APL.t("Picture Mode"), desc: APL.t("Dynamic, Standard, Eco, Movie. Changes right away. Each mode keeps its own settings.") },
                tv("backlight", APL.t("Backlight"), APL.t("Screen brightness. ◀ ▶ to adjust, live.")),
                tv("contrast", APL.t("Contrast"), APL.t("◀ ▶ to adjust, live.")),
                tv("sharpness", APL.t("Sharpness"), APL.t("◀ ▶ to adjust, live.")),
                tv("color", APL.t("Color"), APL.t("Color saturation. ◀ ▶ to adjust, live.")),
                menu(APL.t("Eye Care"), "sparkle", [
                    n("eyeSaver", APL.t("Eye Saver Mode"), APL.t("Reduces blue light. EyeComfort lives inside Intelligent Mode: if that is off, turning this on here turns Adaptive Picture on too. It also needs the TV clock set."), ON_OFF),
                    n("adaptive", APL.t("Adaptive Picture"), APL.t("Adjusts the picture to the light in the room."), ON_OFF)
                ], APL.t("Eye protection and adaptive picture.")),
                menu(APL.t("Picture Expert Settings"), "sliders", [
                    n("tint", APL.t("Tint (G/R)"), APL.t("◀ ▶ to adjust, live."), null, tintText),
                    n("contrastUp", APL.t("Contrast Enhancer"), APL.t("Adjusts the picture's contrast automatically."), [[0, APL.t("Disabled")], [1, APL.t("Low")], [3, APL.t("High")]]),
                    n("shadow", APL.t("Shadow Detail"), APL.t("Brightens or darkens the dark areas."), null, signed),
                    n("gamma", APL.t("Gamma"), APL.t("BT.1886 curve: darker or brighter in the midtones."), null, signed),
                    n("colorSpace", APL.t("Color Space"), APL.t("Auto follows the source, Native uses all the colors of the screen."), [[0, APL.t("Auto")], [1, APL.t("Native")]]),
                    n("colorTone", APL.t("Color Tone"), APL.t("Cool leans blue, warm leans red."), [[1, APL.t("Cool")], [2, APL.t("Standard")], [5, APL.t("Warm1")], [6, APL.t("Warm2")]]),
                    n("clarity", APL.t("Picture Clarity"), APL.t("Smooths moving pictures."), [[0, APL.t("Disabled")], [2, APL.t("Auto")], [4, APL.t("Custom")]]),
                    n("blur", APL.t("Blur Reduction"), APL.t("In Custom mode."), null),
                    n("judder", APL.t("Judder Reduction"), APL.t("In Custom mode."), null),
                    action(APL.t("Reset Picture"), confirmReset(APL.t("Reset Picture?"), APL.t("Restores the factory values of the current picture mode, brightness included."), function () { return sys.native.reset("ResetPicture"); }),
                        APL.t("Restores all picture settings to their default values."), "reset")
                ], APL.t("Fine-tuning of the picture.")),
                info("HDR", function () { return sys.hdr(); }, APL.t("Whether the picture in front is HDR, and which kind."))
            ], APL.t("Picture Mode, colors and fine-tuning.")),

            /* -------- Gaming -------- */
            menu(APL.t("Gaming"), "gamepad", [
                { type: "game", label: APL.t("Game Mode"), desc: APL.t("Reduces latency for consoles and PCs on HDMI and USB-C. OK to change.") },
                // (1.3.16) #76, done by APL Overlay (overlay/GameInputs.cs)
                vetro(toggle(APL.t("Game Mode per Input"), "gameInputs",
                    APL.t("Each input keeps its own Game Mode: turn it on once on your console's input, and it comes back on every time you switch to it, and off on the others.")))
            ], APL.t("Game Mode.")),

            /* -------- Sound -------- */
            menu(APL.t("Sound"), "speaker", [
                { type: "volume", label: APL.t("Volume"), desc: APL.t("◀ ▶ to adjust. The screen's real setting.") },
                { type: "mute", label: APL.t("Mute"), desc: APL.t("Turns the sound off or back on.") },
                toggle(APL.t("Sound Effects"), "uiSounds", APL.t("Little clicks when moving through the menus, like on Apple TV.")),
                info(APL.t("Digital Output Audio Format"), function () { return sys.audio.outputMode(); }, APL.t("The format the screen sends to a soundbar or receiver.")),
                opens(action(APL.t("Sound Output"), openAudio, APL.t("Screen speakers, AirPods, Bluetooth headphones and speakers."), "speaker")),
                n("soundMode", APL.t("Sound Mode"), APL.t("Amplify boosts voices and volume."), [[1, APL.t("Standard")], [5, APL.t("Amplify")]]),
                n("autoVolume", APL.t("Auto Volume"), APL.t("Evens out the volume between sources."), [[0, APL.t("Disabled")], [1, APL.t("Normal")], [2, APL.t("Night")]]),
                menu(APL.t("Sound Expert Settings"), "sound", [
                    n("balance", APL.t("Balance"), APL.t("◀ ▶ toward the left or the right."), null, balanceText),
                    n("eq0", APL.t("Equalizer: 100 Hz"), APL.t("Bass."), null, eqText),
                    n("eq1", APL.t("Equalizer: 300 Hz"), APL.t("Low voices and warmth."), null, eqText),
                    n("eq2", APL.t("Equalizer: 1 kHz"), APL.t("Voices."), null, eqText),
                    n("eq3", APL.t("Equalizer: 3 kHz"), APL.t("Clarity of voices."), null, eqText),
                    n("eq4", APL.t("Equalizer: 10 kHz"), APL.t("Treble."), null, eqText),
                    action(APL.t("Reset Equalizer"), confirmReset(APL.t("Reset Equalizer?"), APL.t("All bands go back to the center."), function () { return sys.native.reset("ResetEqualizer"); }), APL.t("All bands back to the center."), "reset"),
                    n("delay", APL.t("Digital Output Audio Delay"), APL.t("Fixes the lag between picture and sound."), null, delayText),
                    n("earc", APL.t("HDMI-eARC Mode"), APL.t("For a soundbar on HDMI-eARC."), ON_OFF),
                    n("feedback", APL.t("Sound Feedback"), APL.t("The sounds of the Samsung menus."), [[0, APL.t("Disabled")], [1, APL.t("Low")], [2, APL.t("Medium")], [3, APL.t("High")]])
                ], APL.t("The equalizer is in Aurora Setup; resetting stays here."))
            ], APL.t("Sound Output, Sound Mode, equalizer.")),

            /* -------- Screen Saver (launcher) -------- */
            menu(APL.t("Screen Saver"), "photo", [
                choice(APL.t("Start After"), "screensaverDelay",
                    [[0, APL.t("Never")], [2, APL.t("2 minutes")], [5, APL.t("5 minutes")], [10, APL.t("10 minutes")], [15, APL.t("15 minutes")], [30, APL.t("30 minutes")]],
                    APL.t("Idle time on the Home Screen before the screen saver starts.")),
                info(APL.t("Showing"), function () {
                    var m = sys.pref("screensaverStyle") || "aerial";
                    var names = { aerial: APL.t("Aerial (Apple videos)"), shuffle: APL.t("Shuffle"), photos: APL.t("Photos"),
                                  art: APL.t("App artwork"), clock: APL.t("Widgets over the artwork"), dark: APL.t("Clock on black") };
                    /* 1.99.57: the relay state and the last Aerial result, on the
                       line he can photograph. screensaver.js keeps both until a
                       new result replaces them; the value column cuts the line,
                       and describe() (settings.js) repeats it whole underneath. */
                    var diag = APL.screensaver && APL.screensaver.diag ? APL.screensaver.diag() : { relay: "", result: "" };
                    var relays = {
                        "on": APL.t("relay on"),
                        "off": APL.t("relay missing — reinstall with Aurora Setup"),
                        "direct": APL.t("direct from Apple"),
                        "": APL.t("relay not checked yet")
                    };
                    var reasons = {
                        "aerial-ok": APL.t("last time the Aerial video played with a picture"),
                        "aerial-black": APL.t("last time the Aerial video played without a picture, so photos showed"),
                        "aerial-no-relay": APL.t("last time the relay was missing, so photos showed"),
                        "aerial-failed": APL.t("last time the Aerial videos did not load, so photos showed"),
                        "no-aerial": APL.t("last time no Aerial videos were chosen, so photos showed"),
                        "no-art": APL.t("last time no app artwork was found, so photos showed"),
                        "photos-failed": APL.t("last time those photos did not load, so the launcher wallpapers showed"),
                        "art-failed": APL.t("last time that artwork did not load, so photos showed"),
                        "shuffle-off": APL.t("last time every Shuffle source was off, so photos showed"),
                        "shuffle-aerial-failed": APL.t("last time the Aerial videos did not load in Shuffle"),
                        "dark": APL.t("clock on black, as chosen in Type")
                    };
                    var aerialDiag = relays[diag.relay] || relays[""];
                    aerialDiag += " · " + (reasons[diag.result] || APL.t("no Aerial result yet — open Preview, wait a few seconds, then come back"));
                    if (m === "shuffle") {
                        var on = [];
                        if (sys.pref("saverShuffleAerial") !== false) on.push(APL.t("Aerial Videos"));
                        if (sys.pref("saverShuffleArt") !== false) on.push(APL.t("App Artwork"));
                        if (sys.pref("saverShufflePhotos") !== false) on.push(APL.t("Photos"));
                        var shuffleText = on.length ? APL.t("Shuffle") + ": " + on.join(", ")
                                         : APL.t("Shuffle, but every source is off: photos show instead");
                        return shuffleText + " · " + aerialDiag;
                    }
                    var text = names[m] || names.aerial;
                    if (m === "aerial") return text + " · " + aerialDiag;
                    if (diag.result && diag.result !== "aerial-ok" && reasons[diag.result]) text += " · " + reasons[diag.result];
                    return text;
                }, APL.t("What the screen saver shows now, from Type below and, for Shuffle, its sources. For Aerial it also says whether the relay answered and what happened last time. Preview starts it right away.")),
                saverType(choice(APL.t("Type"), "screensaverStyle", [
                    ["aerial", APL.t("Aerial (Apple videos)"),
                     APL.t("Apple TV flyover videos, streamed live. Without a network or the relay, photos show instead.")],
                    ["shuffle", APL.t("Shuffle"),
                     APL.t("Mixes Aerial videos, app artwork and photos, like tvOS. The sources are chosen in Shuffle below.")],
                    ["photos", APL.t("Photos"),
                     APL.t("The launcher wallpapers and your photo album, if you pasted one in Photos below.")],
                    { section: APL.t("More Types") },
                    ["art", APL.t("App artwork"),
                     APL.t("The artwork of your apps, one after another, with the clock over it.")],
                    ["clock", APL.t("Widgets over the artwork"),
                     APL.t("The Widgets over the app artwork.")],
                    ["dark", APL.t("Clock on black"),
                     APL.t("A clock on a black background.")]
                ], APL.t("What the screen saver shows. OK opens the list; Preview there shows the focused type in full screen."))),
                choice(APL.t("Move the Clock"), "screensaverClockMove",
                    [[0, APL.t("Off")], [1, APL.t("Every minute")], [2, APL.t("Every 2 minutes")], [3, APL.t("Every 3 minutes")], [4, APL.t("Every 4 minutes")], [5, APL.t("Every 5 minutes")]],
                    APL.t("For OLED screens: the clock goes round the four corners, a few pixels off each time, so no spot stays lit for hours.") +
                    (APL.sys.isOled && APL.sys.isOled() ? " " + APL.t("This screen is an OLED: it's on unless you turn it off.") : "")),
                /* The clock of the screen saver (weather.js): the same settings as the Widgets */
                previewing("saverClock", menu(APL.t("Clock"), "timer", clockItems("saverClock"),
                    APL.t("The clock of the screen saver: its look, its size and where it sits."))),
                menu(APL.t("Aerial Themes"), "photo", [
                    flag(APL.t("Cities"), "cityscape", APL.t("New York, London, Hong Kong, Dubai…")),
                    flag(APL.t("Earth from Space"), "space", APL.t("Views from the International Space Station.")),
                    flag(APL.t("Underwater"), "underwater", APL.t("The seabed, sea animals and aquatic plants.")),
                    flag(APL.t("Landscapes"), "landscape", APL.t("China, Hawaii, Grand Canyon, Iceland, Yosemite…")),
                    menu(APL.t("Choose Places"), "photo", aerialPlaces(), APL.t("Hides the places you don't want to see."))
                ], APL.t("Choose what the screen saver shows.")),
                menu(APL.t("Shuffle"), "shuffle", [
                    toggle(APL.t("Aerial Videos"), "saverShuffleAerial", APL.t("Apple's flyover videos in the mix, respecting the themes and places above. Without a network they drop out and the rest carries on.")),
                    toggle(APL.t("App Artwork"), "saverShuffleArt", APL.t("The artwork of your apps in the mix.")),
                    toggle(APL.t("Photos"), "saverShufflePhotos", APL.t("The launcher wallpapers and your photo album in the mix."))
                ], APL.t("What Shuffle mixes, like tvOS: one thing at a time, shuffled, never the same twice in a row.")),
                menu(APL.t("Photos"), "photo", [
                    opens(action(APL.t("Photo Album Address"), function () { if (APL.screensaver && APL.screensaver.editPhotoUrl) APL.screensaver.editPhotoUrl(); },
                        APL.t("Paste one image address, or the address of a JSON list of image addresses (a list of addresses, or of {url, title}). No account needed. Empty keeps only the launcher wallpapers."), "photo")),
                    choice(APL.t("Time per Photo"), "saverPhotoSecs",
                        [[10, APL.t("10 seconds")], [14, APL.t("14 seconds")], [20, APL.t("20 seconds")], [30, APL.t("30 seconds")]],
                        APL.t("How long each photo and artwork stays. Aerial videos in Shuffle play a short segment.")),
                    opens(action(APL.t("Immich Address"), function () { if (APL.screensaver && APL.screensaver.editImmichUrl) APL.screensaver.editImmichUrl(); },
                        APL.t("Your own Immich server, like http://192.168.1.10:2283. Also editable in Aurora Setup; the package carries it here."), "photo")),
                    opens(action(APL.t("Immich API Key"), function () { if (APL.screensaver && APL.screensaver.editImmichKey) APL.screensaver.editImmichKey(); },
                        APL.t("A secret: kept on this screen, sent only to your Immich. In the package it travels only in the warned variant, like the Home Assistant token."), "photo")),
                    opens(action(APL.t("Immich Album"), function () { if (APL.screensaver && APL.screensaver.editImmichAlbum) APL.screensaver.editImmichAlbum(); },
                        APL.t("Optional album id; empty shows random photos from the library."), "photo")),
                    action(APL.t("Test Immich"), function () {
                        if (!APL.screensaver || !APL.screensaver.testImmich) return;
                        APL.toast(APL.t("Testing the connection…"));
                        APL.screensaver.testImmich(function (msg) { APL.toast(msg, true); });
                    }, APL.t("Asks Immich for photos, read-only, and counts what would show.")),
                    info("Google Photos", function () { return APL.t("Not connected"); },
                        APL.t("Honest limit: since March 2025 Google's Library API only sees media an app created itself, and the official Picker API needs your own Google Cloud OAuth project plus picking photos interactively each session. Aurora does not invent an OAuth login. Ways in today: an album address above (one image or a JSON list), or Immich."))
                ], APL.t("Memories-style photos, with the clock over them: your album address, or your Immich. Google Photos is not connected — the row below says why.")),
                action(APL.t("Preview"), function () { if (APL.screensaver) APL.screensaver.start(); }, APL.t("Starts the screen saver now. Press any button to exit."))
            ], APL.t("Apple TV–style screen saver.")),

            /* -------- Connection -------- */
            menu(APL.t("Connection"), "wifi", [
                menu(APL.t("Network"), "wifi", [
                    info(APL.t("Status"), function () {
                        var nw = sys.network();
                        if (!nw.connected) return APL.t("Disconnected");
                        var parts = [APL.t("Connected")];
                        if (nw.type) parts.push(nw.type);
                        if (nw.ssid) parts.push(nw.ssid);
                        return parts.join(" · ");
                    }, APL.t("Whether the screen is on the network, and how. IP, MAC, gateway, DNS and signal details are in the Aurora Setup diagnostics. To change Wi-Fi, use the TV settings below."))
                ], APL.t("Network status. Details are in Aurora Setup.")),
                opens(action("AirPlay", function () { APL.controlCenter.openAirPlay(); }, APL.t("Stream from an iPhone, iPad or Mac."), "airplay")),
                menu("HDMI", "hdmi", [
                    n("hdmiBlack", APL.t("HDMI Black Level"), APL.t("Change it if blacks look gray or crushed."), [[0, APL.t("Normal")], [1, APL.t("Auto")], [2, APL.t("Low")]])
                ], APL.t("HDMI input settings."))
            ], APL.t("Network, AirPlay, HDMI.")),

            /* -------- Apps -------- */
            menu(APL.t("Apps"), "apps", [
                setupRow(APL.t("App Artwork"),
                    APL.t("Finding logos and artwork online, and searching again, is done in Aurora Setup. The artwork already found keeps showing, and showing or hiding apps stays in General › Home Screen.")),
                menu(APL.t("Home Assistant"), "home", [
                    info(APL.t("Status"), function () {
                        var ha = global.CleanFrameHA;
                        return (ha && ha.connected && ha.connected()) ? APL.t("Configured ✓") : APL.t("Not set up");
                    }, APL.t("The address and the long-lived token are set in Aurora Setup (PC or phone) and arrive in the configuration package — by code, QR, or the local network, always with your confirmation here. The token is never shown on this screen.")),
                    action(APL.t("Test Connection"), function () {
                        var ha = global.CleanFrameHA;
                        if (!ha || !ha.testConnection) { APL.toast(APL.t("Home Assistant is not set up")); return; }
                        APL.toast(APL.t("Testing the connection…"));
                        ha.testConnection(function (r) { APL.toast(r.message, true); });
                    }, APL.t("Asks Home Assistant for its entities, read-only: nothing is switched. The answer counts the entities and how many the house can control here.")),
                    opens(action(APL.t("Open the House"), function () { if (APL.ha) APL.ha.open(); },
                        APL.t("Lights, climate, fans, media and scenes, controlled from this screen. The house also opens from its tile on the Home Screen."), "home"))
                ], APL.t("Your house on this screen: entities and control, once Aurora Setup has sent the address and token.")),
                vetro(toggle(APL.t("Close Unused Apps"), "idleClose",
                    APL.t("An app left in the background for more than 10 minutes closes on its own, TizenTube included: the screen keeps its memory and stays smooth. The app in front is never closed, nor are the Home Screen, the TV inputs and AirPlay."))),
                // (1.3.16) APL TV comes back at once from the launcher instead of starting over (#88)
                vetro(toggle(APL.t("Keep APL TV Open"), "keepApltv",
                    APL.t("APL TV stays open behind the launcher, so it comes back at once where you left it. Close Unused Apps and Free Up Memory leave it alone. It keeps about 150 MB of memory."))),
                vetro(action(APL.t("Free Up Memory"), function () { APL.freeMemory(); },
                    APL.t("Closes the apps left open behind the launcher (Netflix, Disney+, Samsung's YouTube…). They reopen normally, but start over from the beginning. TizenTube stays ready."), "reset"))
            ], APL.t("Online services, artwork, apps left open, memory.")),

            /* -------- General & Privacy -------- */
            menu(APL.t("General & Privacy"), "sliders", [
                choice(APL.t("Language"), "language", [["auto", APL.t("Automatic")], ["en", "English"], ["fr", "Français"], ["ms", "Bahasa Melayu"], ["pl", "Polski"], ["tr", "Türkçe"], ["pt", "Português (Brasil)"]],
                    APL.t("Automatic follows the screen's language. The launcher restarts to apply it."),
                    function (v) { if (v !== language) setTimeout(function () { if (APL.settings && APL.settings.isOpen && !APL.settings.isOpen()) return; global.location.reload(); }, 400); }),
                toggle(APL.t("24-Hour Time"), "clock24", APL.t("Time format on the Home Screen and in Control Center.")),
                /* (1.4.3, Reddit) some Samsung TVs give their apps a time an hour off their own clock: js/clock.js corrects
                   the ones it is sure of, the right time is chosen here on the others. Each choice says the time it makes */
                APL.clock ? choice(APL.t("Clock"), "clockShift", clockChoices,
                    APL.t("The time the launcher shows. Some TVs give their apps a time an hour off their own clock: choose the right one here. The launcher restarts with it."),
                    function () { setTimeout(function () { if (APL.settings && APL.settings.isOpen && !APL.settings.isOpen()) return; global.location.reload(); }, 400); }) : null,
                n("homeApp", APL.t("Start on Aurora"), APL.t("The screen opens Aurora at power-on, about a second after the picture, instead of the TV input. Off: the screen starts as before."), ON_OFF),
                choice(APL.t("At Power-On"), "startApp", [["launcher", "Aurora"], ["apltv", "APL TV"]],
                    APL.t("What the screen shows when it is turned on (not after standby): APL Launcher, or APL TV with the launcher already loaded behind it. Needs Start on APL Launcher (Samsung, LG) or APL Launcher as the Home app (Android).")),
                vetro(toggle(APL.t("Close Apps at Start-Up"), "bootCleanup", APL.t("Once per full power-on, closes what the system opens on its own: Netflix, TV Plus, Disney+, Samsung Internet, Art Mode, the pieces of the Samsung home screen and the blocked services. Frees about 350 MB."))),
                menu(APL.t("Power and Energy Saving"), "leaf", [
                    n("ecoSensor", APL.t("Brightness Optimization"), APL.t("Lowers the brightness in a dark room."), ON_OFF),
                    n("energy", APL.t("Power Saving Mode"), APL.t("Reduces power consumption."), ON_OFF)
                ], APL.t("Brightness and power consumption.")),
                menu(APL.t("Accessibility"), "access", [
                    toggle(APL.t("Reduce Motion"), "reduceMotion", APL.t("Removes the launcher's zooms and fades."))
                ], APL.t("Launcher animations.")),
                menu(APL.t("Samsung Services"), "shield", [
                    vetro(action(APL.t("Block All"), function () { APL.services.cutAll(); },
                        APL.t("Stops the Samsung services below from starting. They go away at the screen's next full restart. Nothing is uninstalled."), "shield")),
                    action(APL.t("Restore All"), function () { APL.services.restoreAll(); },
                        APL.t("Brings back what was blocked here, at the screen's next start-up."), "reset")
                ].concat(APL.services.groups.map(function (g) {
                    return { type: "service", label: g.label, group: g, desc: g.desc };
                })), APL.t("Stops what the launcher no longer needs from starting.")),
                { type: "samsung", label: APL.t("Samsung Settings"), desc: APL.t("For what the screen keeps for its own menus: changing Wi-Fi, time, language, Samsung account, parental controls, privacy, reset.") }
            ], APL.t("Clock, start-up, energy, accessibility, Samsung Settings.")),

            /* -------- Support -------- */
            menu(APL.t("Support"), "info", [
                menu(APL.t("Launcher Update"), "update", [
                    info(APL.t("Version"), function () {
                        var u = APL.updater;
                        return u ? (u.fromBundle() ? APL.t("{v} (auto-update)", { v: u.running() }) : u.running()) : sys.version;
                    }, APL.t("The version running. “auto-update”: downloaded on its own from GitHub.")),
                    toggle(APL.t("Automatic updates"), "autoUpdate",
                        APL.t("The launcher checks GitHub every 6 hours and installs the new version on its own. Nothing to do on the PC.")),
                    action(APL.t("Check for Update"), function () { if (APL.updater) APL.updater.check(true); },
                        APL.t("Checks right away for a new version."), "update")
                ].concat(channelRows(), [
                    action(APL.t("Go Back to the Installed Version"), function () { if (APL.updater) APL.updater.reset(); },
                        APL.t("Forgets the downloaded updates and goes back to the version installed by the launcher Setup."), "reset")
                ]), APL.t("Automatic updates from GitHub.")),
                opens(action(APL.t("Support the Original Author"), function () { APL.showSupport(); },
                    APL.t("Aurora is a fan-made version: Gustavo modified the original launcher to his taste. The master behind the original project is Knikt — please support him on Ko-fi: OK shows a code to scan with your phone."), "sparkle")),
                toggle(APL.t("Reminder at Start-Up"), "supportReminder",
                    APL.t("After each full start of the screen, the Ko-fi code shows once over the Home Screen. Back or OK closes it.")),
                menu(APL.t("About This Screen"), "info", [
                    info(APL.t("Name"), function () { return sys.product().name; },
                        APL.t("The name of this screen. Model, firmware, storage and the other details are in the Aurora Setup diagnostics.")),
                    // (upstream 1.3.16) Vetro built with another port that the search does not find (#75)
                    APL.platform ? null : choice(APL.t("Vetro Port"), "vetroPort",
                        [[0, APL.t("Automatic")]].concat([8099, 8000, 8080, 8088, 8090, 8097, 8098, 8100, 8888, 9000, 9090, 9099, 18099].map(function (p) { return [p, String(p)]; })),
                        APL.t("Automatic finds Vetro on its own. If Vetro is unreachable and Vetro uses another port (shown in Vetro's own app), choose that port here."))
                ].concat(aboutApp(), [
                    info(APL.t("Sources"), function () { return "TMDB, YouTube, App Store, Apple Music"; },
                        APL.t("Movies and shows: This product uses the TMDB API but is not endorsed or certified by TMDB."))
                ]), APL.t("Name and version. Details are in Aurora Setup."))
            ], APL.t("Launcher updates, about.")),

            opens(action(APL.t("Sources"), function () { APL.openSources(); },
                APL.t("Connected devices: HDMI, TV Access, SmartThings, Emby…"), "source")),
            action(APL.t("Sleep Now"), function () { sys.sleepNow().catch(function (e) { APL.toast(e.message); }); },
                APL.t("Turns off the screen."), "moon")

        ], APL.t("All the screen's settings, the Apple TV way."));

        /* ---- tvOS 27 order (1.99.41): the same rows, in the tvOS menus they belong to ----
           General first (Appearance, Home Screen with Widgets/Top Shelf, Weather inside), Video
           and Audio together (Gaming and HDMI inside), AirPlay and Devices, Apps (the API keys in
           one place only), Network, Accessibility, Screen Savers, System (Sleep, updates, about,
           support). The rows above are reused as they are, only moved; what the lean TV
           (1.99.61) moved to Aurora Setup is already a read-only pointer row above.
           Indexes are the old root's, in the order built above. */
        var k = old.children;
        var appearance = k[1], home = k[2], remote = k[3], users = k[4], picture = k[5], gaming = k[6],
            sound = k[7], saver = k[8], connection = k[9], appsMenu = k[10], generalOld = k[11], support = k[12];
        var topShelf = appearance.children[2], weatherMenu = appearance.children[7], textSize = appearance.children[1];
        var online = topShelf.children[topShelf.children.length - 1];
        topShelf.children = topShelf.children.slice(0, topShelf.children.length - 1);   // Online Services -> Apps
        appearance.children = [appearance.children[0], appearance.children[3], appearance.children[4],
                               appearance.children[5], appearance.children[6]];
        appearance.desc = APL.t("Light or dark, wallpaper and visual effects.");
        home.children.splice(1, 0, topShelf);                                            // Widgets, Top Shelf, Show…
        visual(home.children[2], "apps");
        var network = connection.children[0], airplay = connection.children[1], hdmi = connection.children[2];
        appsMenu.children = [online].concat(appsMenu.children);   // Online Services first in Apps
        var about = support.children[3];
        saver.label = APL.t("Screen Savers");
        visual(saver.children[5], "aerialThemes");   // after Start After, Showing, Type, Move the Clock, Clock
        visual(saver.children[5].children[4], "aerialPlaces");
        /* General & Privacy, in built order: Language, 24-Hour, Start on Aurora,
           At Power-On, Close Apps at Start-Up, Power, Accessibility, Samsung
           Services, Samsung Settings. (At Power-On, 1.99.60, shifted these:
           Power/Accessibility/Samsung must be read at their new places.) */
        var samsungRow = generalOld.children[8];
        var samsungShortcut = { type: "samsung", label: samsungRow.label, desc: samsungRow.desc };
        return menu(APL.t("Settings"), "display", [
            menu(APL.t("General"), "sliders", [
                appearance, home, weatherMenu, users,
                generalOld.children[0], generalOld.children[1], generalOld.children[2], generalOld.children[3],
                generalOld.children[4], generalOld.children[7], samsungRow
            ], APL.t("Appearance, Home Screen, Widgets, weather, language and start-up.")),
            menu(APL.t("Video and Audio"), "display", [picture, sound, gaming, hdmi],
                APL.t("Picture, sound, Game Mode and HDMI, together as on tvOS.")),
            menu(APL.t("AirPlay and Devices"), "remote", remote.children.concat([airplay]),
                APL.t("The remote's buttons, Alexa, Bluetooth and AirPlay.")),
            appsMenu,
            menu(APL.t("Network"), "wifi", network.children.concat([samsungShortcut]),
                APL.t("Network status. Details are in Aurora Setup; changing Wi-Fi is in the TV settings.")),
            menu(APL.t("Accessibility"), "access", generalOld.children[6].children.concat([textSize]),
                APL.t("Motion and text size.")),
            saver,
            menu(APL.t("System"), "gear", [
                k[0], k[13], k[14], generalOld.children[5],
                support.children[0], about, support.children[1], support.children[2],
                setupRow(APL.t("Diagnostics"),
                    APL.t("Smart Hub diagnostics — what each app publishes to Samsung's home — and the detailed About are in Aurora Setup.")),
                opens(action(APL.t("Settings Backup"), function () { if (APL.backup) APL.backup.open(); },
                    APL.t("Save your settings as a code (QR or text), restore them on this or another screen, and apply the configuration package from Aurora Setup. Nothing leaves the TV by itself."), "info"))
            ], APL.t("Sleep, sources, energy, updates, about and support."))
        ], APL.t("All the screen's settings, the Apple TV way."));
    }

    APL.settingsTree = build;
})(window);
