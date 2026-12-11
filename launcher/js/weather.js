/* ============================================================
   weather.js — the weather next to the clock.

   Settings › General › Weather (asked on Reddit, "with the choice of
   the place"): a city typed with the screen's keyboard, found by
   Open-Meteo's geocoding, then its temperature and sky in the clock pill.
   Open-Meteo needs no key and no account; the answer is kept for half an
   hour, and asked again when the launcher comes back to the front. Nothing
   is asked while the weather is off. The one answer holds the hours and the
   days ahead too, for the weather cards of the clocks; the air quality
   (Open-Meteo's, from CAMS) is asked only while a card of the next days is on.

   APL.weather.pickCity()   the city picker (from Settings)
   APL.weather.refresh()    draw again, after a change in Settings
   APL.weather.place()      the chosen city, or null
   ============================================================ */
(function (global) {
    "use strict";

    var APL = global.APL, sys = APL.sys;
    var GEO = "https://geocoding-api.open-meteo.com/v1/search", API = "https://api.open-meteo.com/v1/forecast";
    var AIR = "https://air-quality-api.open-meteo.com/v1/air-quality";
    var EVERY = 30 * 60000, STORE = "apl.weather";
    var IME_DONE = 65376, IME_CANCEL = 65385, BACK = 10009, ESC = 27, ENTER = 13;
    var pill = null, timer = null, started = false;

    function place() {
        var p = sys.pref("weatherPlace");
        return p && typeof p.lat === "number" && typeof p.lon === "number" ? p : null;
    }
    function keyOf(p) { return p.lat.toFixed(2) + "," + p.lon.toFixed(2); }
    /* °F where the city is in the United States (Open-Meteo gives the country), °C elsewhere */
    function unit(p) { return p.cc === "US" ? "fahrenheit" : "celsius"; }

    function read() { try { return JSON.parse(global.localStorage.getItem(STORE) || "null"); } catch (e) { return null; } }
    function save(w) { try { global.localStorage.setItem(STORE, JSON.stringify(w)); } catch (e) {} }

    /* WMO weather codes, as Open-Meteo gives them */
    function iconFor(code, day) {
        if (code === 0) return day ? "sun" : "moon";
        if (code === 1 || code === 2) return day ? "cloudSun" : "cloud";
        if (code === 3) return "cloud";
        if (code === 45 || code === 48) return "fog";
        if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
        if (code >= 95) return "storm";
        if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
        return "cloud";
    }

    function paint(w) {
        if (!pill) {
            var clock = document.getElementById("clock");
            if (!clock) return;
            pill = document.createElement("span");
            pill.className = "status__weather";
            clock.parentNode.insertBefore(pill, clock);
        }
        var p = place(), was = pill.style.display + pill.innerHTML;
        if (!w || !sys.pref("weather") || !p || w.key !== keyOf(p) || typeof w.temp !== "number") {
            pill.style.display = "none";
        } else {
            pill.style.display = "";
            pill.innerHTML = APL.icon(iconFor(w.code, w.day), 26, 1.8) + "<span>" + Math.round(w.temp) + "°</span>";
        }
        /* The clock pill grew or shrank: its glass is cut again for its new width */
        if (pill.style.display + pill.innerHTML !== was && APL.glass && APL.glass.paint) global.setTimeout(function () { APL.glass.paint(); }, 0);
        tickClocks();
    }

    /* 15 s: a weather fetch that never answers used to leave the picker on
       "Searching…" for ever (typed) and the next load 30 min away. Same
       AbortController + setTimeout pattern as liveshelf.js / updater.js;
       without AbortController the fetch runs as before, with no timeout. */
    function getJson(url) {
        if (typeof global.AbortController === "undefined") {
            return global.fetch(url).then(function (r) {
                if (!r.ok) throw new Error("HTTP " + r.status);
                return r.json();
            });
        }
        var c = new global.AbortController();
        var t = global.setTimeout(function () { try { c.abort(); } catch (e) {} }, 15000);
        return global.fetch(url, { signal: c.signal }).then(function (r) {
            global.clearTimeout(t);
            if (!r.ok) throw new Error("HTTP " + r.status);
            return r.json();
        }, function (e) { global.clearTimeout(t); throw e; });
    }

    function num(a, i) { return a && typeof a[i] === "number" ? a[i] : null; }
    /* The hours from this one on, in the city's own time (the answer's "2026-12-05T20:00" read as written, not through the screen's zone) */
    function hoursOf(j) {
        var h = j && j.hourly || {}, t = h.time || [], now = String(j && j.current && j.current.time || "").slice(0, 13), out = [], i = 0;
        while (i < t.length && String(t[i]).slice(0, 13) < now) i++;
        for (; i < t.length && out.length < 6; i++) {
            out.push({ h: parseInt(String(t[i]).slice(11, 13), 10) || 0, temp: num(h.temperature_2m, i), code: num(h.weather_code, i),
                       day: num(h.is_day, i) !== 0, rain: num(h.precipitation_probability, i) });
        }
        return out;
    }
    function daysOf(j) {
        var d = j && j.daily || {}, t = d.time || [], out = [], i;
        for (i = 0; i < t.length && i < 5; i++) {
            out.push({ d: String(t[i]), code: num(d.weather_code, i), max: num(d.temperature_2m_max, i), min: num(d.temperature_2m_min, i),
                       rain: num(d.precipitation_probability_max, i) });
        }
        return out;
    }
    /* A card of the next days shows the air quality: only then is it asked (US index, 0 to 500, from Open-Meteo's air quality API) */
    function wantsAir() { return sys.pref("bigClockCard") === "days" || sys.pref("saverClockCard") === "days"; }
    var airAt = 0;
    function air(p, key) {
        if (!global.fetch || Date.now() - airAt < 30000) return;          // not twice in half a minute (the card of Settings asks while the cursor passes)
        airAt = Date.now();
        getJson(AIR + "?latitude=" + p.lat + "&longitude=" + p.lon + "&current=us_aqi&timezone=auto").then(function (j) {
            var v = j && j.current && j.current.us_aqi, w = read();
            if (typeof v !== "number" || !w || w.key !== key) return;
            w.aqi = Math.round(v);
            save(w);
            tickClocks();
            if (pv) pv.tick();
        }, function () {});
    }

    function load(force) {
        var p = place();
        if (!sys.pref("weather") || !p) { paint(null); return; }
        var kept = read();
        if (kept && kept.key === keyOf(p)) paint(kept);
        if (!force && kept && kept.key === keyOf(p) && kept.hours && Date.now() - kept.at < EVERY) return;
        if (!global.fetch) return;
        getJson(API + "?latitude=" + p.lat + "&longitude=" + p.lon + "&current=temperature_2m,weather_code,is_day" +
                "&hourly=temperature_2m,precipitation_probability,weather_code,is_day" +
                "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=5" +
                "&temperature_unit=" + unit(p) + "&timezone=auto").then(function (j) {
            var c = j && j.current || {}, d = j && j.daily || {};
            var w = { key: keyOf(p), at: Date.now(), temp: c.temperature_2m, code: c.weather_code, day: c.is_day !== 0,
                      max: num(d.temperature_2m_max, 0), min: num(d.temperature_2m_min, 0), rain: num(d.precipitation_probability_max, 0),
                      hours: hoursOf(j), days: daysOf(j), aqi: kept && kept.key === keyOf(p) ? kept.aqi : undefined };
            save(w);
            paint(w);
            if (wantsAir()) air(p, w.key);
        }, function () {});
    }

    function start() {
        if (started) return;
        started = true;
        load(false);
        timer = global.setInterval(function () { if (!document.hidden) load(false); }, EVERY);
        document.addEventListener("visibilitychange", function () { if (!document.hidden) load(false); });
        // Settings › General › Weather › Show the Weather: on or off at once
        if (sys.onPref) sys.onPref("weather", function () { load(true); });
    }

    /* ---------- the city picker ---------- */
    var root = null, field = null, list = null, note = null, nav = null, found = [], open = false;

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    function build() {
        root = el("section", "wpick");
        var box = el("div", "wpick__box");
        box.appendChild(el("h2", "wpick__title", APL.t("Weather")));
        field = el("input", "wpick__field");
        field.type = "text";
        field.maxLength = 40;
        field.placeholder = APL.t("City");
        field.setAttribute("autocomplete", "off");
        field.setAttribute("spellcheck", "false");
        note = el("p", "wpick__note", APL.t("Type a city with the keyboard, then pick it in the list."));
        list = el("div", "wpick__list");
        var listWrap = el("div", "wpick__listwrap");
        listWrap.appendChild(list);
        box.appendChild(field);
        box.appendChild(note);
        box.appendChild(listWrap);
        root.appendChild(box);
        document.body.appendChild(root);

        field.addEventListener("keydown", function (e) {
            var c = e.keyCode;
            // Not ▼: on the screen's keyboard the arrows move between its keys (seen on the M8)
            if (c === ENTER || c === IME_DONE) { e.preventDefault(); e.stopPropagation(); typed(); }
            else if (c === IME_CANCEL || c === BACK || c === ESC) { e.preventDefault(); e.stopPropagation(); field.blur(); nav.focus(0); }
        });

        nav = new APL.Nav({
            onFocus: function (i, row) {
                if (!list || !row || row === field) return;
                /* Same geometry as liveshelf.js wpickScroll: the wrap clips,
                   the list (position:relative) moves, y never positive. */
                var top = row.offsetTop, y = list._y || 0;
                if (top + y < 0) y = -top;
                else if (top + row.offsetHeight + y > 612) y = 612 - top - row.offsetHeight;
                var min = -Math.max(0, list.scrollHeight - 612);
                if (y < min) y = min;
                if (y > 0) y = 0;
                list._y = y; list.style.transform = "translateY(" + y + "px)";
            },
            onSelect: function (i) {
                if (i === 0) { type(); return; }
                choose(found[i - 1]);
            },
            onBack: close,
            onKey: function (code, e) {
                // A PC keyboard in the preview: straight into the field
                var ch = e && e.key && e.key.length === 1 ? e.key : "";
                if (!ch) return false;
                if (field.value.length < 40) field.value += ch;
                type();
                return true;
            }
        });
    }

    function type() {
        nav.focus(0);
        field.focus();
        try { var n = field.value.length; field.setSelectionRange(n, n); } catch (e) {}
    }

    function typed() {
        field.blur();
        if (!global.fetch) { note.textContent = APL.t("No answer from the weather service: {error}", { error: APL.t("no network") }); return; }
        var q = field.value.replace(/^\s+|\s+$/g, "");
        if (q.length < 2) { nav.focus(0); return; }
        note.textContent = APL.t("Searching…");
        var ask = ++asked;            // only the latest search fills the list, and only while the picker is open
        getJson(GEO + "?name=" + encodeURIComponent(q) + "&count=6&language=" + encodeURIComponent(APL.lang || "en") + "&format=json").then(function (j) {
            if (ask !== asked || !open) return;
            showFound((j && j.results) || []);
        }, function (e) {
            if (ask !== asked || !open) return;
            showFound([]);
            note.textContent = APL.t("No answer from the weather service: {error}", { error: (e && e.message) || APL.t("timed out") });
        });
    }

    function showFound(results) {
        found = results.filter(function (r) { return r && typeof r.latitude === "number"; }).map(function (r) {
            return { name: String(r.name), region: [r.admin1, r.country].filter(Boolean).join(", "),
                     cc: String(r.country_code || "").toUpperCase(), lat: r.latitude, lon: r.longitude };
        });
        list.innerHTML = ""; list._y = 0; list.style.transform = "";
        var tiles = [field];
        found.forEach(function (f) {
            var row = el("div", "wpick__row");
            row.appendChild(el("span", "wpick__name", f.name));
            row.appendChild(el("span", "wpick__region", f.region));
            list.appendChild(row);
            tiles.push(row);
        });
        note.textContent = found.length ? APL.t("Pick the city:") : APL.t("No city found with that name.");
        nav.setTiles(tiles);
        nav.focus(found.length ? 1 : 0);
    }

    function choose(f) {
        if (!f) return;
        sys.setPref("weatherPlace", { name: f.name, region: f.region, cc: f.cc, lat: f.lat, lon: f.lon });
        sys.setPref("weather", true);
        close();
        start();                      // loads it (or setPref("weather") above did, through its listener): one request
        APL.toast(APL.t("Weather for {city}", { city: f.name }), true);
        if (APL.settings && APL.settings.refresh) APL.settings.refresh();
    }

    var asked = 0;
    function pickCity() {
        if (open) return;
        asked++;
        if (!root) build();
        open = true;
        found = [];
        list.innerHTML = "";
        var p = place();
        field.value = p ? p.name : "";
        note.textContent = APL.t("Type a city with the keyboard, then pick it in the list.");
        root.classList.add("is-open");
        nav.setTiles([field]);
        APL.pushNav(nav);
        type();
    }

    function close() {
        if (!open) return;
        open = false;
        field.blur();
        root.classList.remove("is-open");
        APL.popNav(nav);
    }

    /* ---------- the clocks (Settings > Home Screen > Widgets, Settings > Screen Saver > Clock) ----------
       The time as digits (on one line, the hour over the minutes, or in a diagonal cascade) or as an analog face, then
       the date and the weather, in glass, where and as large as chosen. Only text and one small SVG, drawn again once a
       minute, on the minute: no filters, no blur, nothing that costs the screen anything between two minutes.
       The Home Screen has one ("bigClock…" settings), the screen saver another ("saverClock…"), and the card of Settings
       draws a third that shows the look of the row under the cursor (preview). The preference keys keep their old
       "bigClock"/"saverClock" names: renaming them would lose what users already set. */
    var BC_SIZE = { tiny: 0.3, small: 0.7, medium: 1, large: 1.3, huge: 1.6, giant: 2.3 };
    /* "light" has no .bc-tone-light rule in css/launcher.css on purpose: the clock's default variables already
       are the light tone (white digits), so it falls through to them, as the bright tones fall through to the
       dark card. Only the tones that differ from the default get a rule. */
    var BC_TONES = ["auto", "light", "dark", "cyan", "green", "yellow", "orange", "pink", "violet"];
    var BC_FACES = ["ticks", "dots", "numbers", "roman", "plain"];
    var BC_KEYS = ["Style", "Orient", "Face", "Font", "Detail", "Size", "Align", "VPos", "Opacity", "Tone", "Date", "Weather", "WxPos", "Forecast", "Card",
                   "Arrange", "CardContent", "BorderTime", "BorderDate", "BorderForecast", "BorderCard"];
    var BC_PREVIEW = 0.62;      // the clock in the card of Settings, against its real size
    /* The themes: a whole look in one choice. Each one sets these settings of a clock (after its prefix: "bigClock" + "Style"…). */
    var BC_THEMES = [
        ["glass", { Style: "digital", Orient: "horizontal", Font: "bold", Detail: "none" }],
        ["frame", { Style: "digital", Orient: "vertical", Font: "thin", Detail: "frame" }],
        ["underline", { Style: "digital", Orient: "horizontal", Font: "bold", Detail: "underline" }],
        ["lines", { Style: "digital", Orient: "horizontal", Font: "thin", Detail: "lines" }],
        ["outline", { Style: "digital", Orient: "diagonal", Font: "outline", Detail: "none" }],
        ["classic", { Style: "analog", Face: "ticks", Detail: "none" }],
        ["dots", { Style: "analog", Face: "dots", Detail: "none" }],
        ["numbers", { Style: "analog", Face: "numbers", Detail: "none" }],
        ["roman", { Style: "analog", Face: "roman", Detail: "none" }],
        ["plain", { Style: "analog", Face: "plain", Detail: "none" }]
    ];
    var ROMAN = { 0: "XII", 3: "III", 6: "VI", 9: "IX" };            // only the quarters: eight small numerals cannot be read from the sofa

    function two(n) { return (n < 10 ? "0" : "") + n; }
    function mk(tag, cls) { var e = document.createElement(tag); e.className = cls; return e; }
    function pick(v, list, dflt) { return list.indexOf(v) === -1 ? dflt : v; }
    function pt(r, deg) { var a = deg * Math.PI / 180; return [(100 + r * Math.sin(a)).toFixed(1), (100 - r * Math.cos(a)).toFixed(1)]; }

    /* ---------- the weather cards ----------
       Under the time, a card of the weather: "hours" (the city and the sky, the temperature, then the next hours with their chance of
       rain) or "days" (the temperature, the sky and the air quality, then the next days with their high and low). Text and the same
       line icons as the rest: no picture to fetch, nothing that moves. */
    function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
    /* the sky in words, from the WMO code (the names of Open-Meteo's table) */
    function skyText(code, day) {
        if (code === 0) return day ? APL.t("Sunny") : APL.t("Clear");
        if (code === 1) return day ? APL.t("Mostly sunny") : APL.t("Mostly clear");
        if (code === 2) return APL.t("Partly cloudy");
        if (code === 45 || code === 48) return APL.t("Fog");
        if (code >= 51 && code <= 57) return APL.t("Drizzle");
        if (code === 61 || code === 63 || code === 66) return APL.t("Rain");
        if (code === 65 || code === 67) return APL.t("Heavy rain");
        if (code === 80 || code === 81) return APL.t("Showers");
        if (code === 82) return APL.t("Heavy showers");
        if (code === 71 || code === 73 || code === 77 || code === 85) return APL.t("Snow");
        if (code === 75 || code === 86) return APL.t("Heavy snow");
        if (code === 96 || code === 99) return APL.t("Thunderstorm with hail");
        if (code >= 95) return APL.t("Thunderstorm");
        return APL.t("Cloudy");
    }
    function timeText(d) {
        var h = d.getHours(), m = two(d.getMinutes());
        return sys.pref("clock24") ? two(h) + ":" + m : ((h % 12) || 12) + ":" + m + " " + (h < 12 ? "AM" : "PM");
    }
    function hourText(h) { return sys.pref("clock24") ? two(h) + "h" : ((h % 12) || 12) + " " + (h < 12 ? "AM" : "PM"); }
    /* the weekday of a date of the answer ("2026-12-05"), written in the language of the launcher */
    function dayText(iso) {
        var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso);
        if (!m) return "";
        try { return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString(APL.locale || undefined, { weekday: "short" }).replace(/\./g, ""); } catch (e) { return ""; }
    }
    /* the US air quality index in the colors of its bands: good, moderate, unhealthy for some, unhealthy, very unhealthy, hazardous */
    function airColor(v) { return v <= 50 ? "#34c759" : v <= 100 ? "#ffd60a" : v <= 150 ? "#ff9f0a" : v <= 200 ? "#ff453a" : v <= 300 ? "#bf5af2" : "#a2384b"; }
    function deg(v) { return typeof v === "number" ? Math.round(v) + "°" : "–"; }
    function cell(label, code, day, main, sub) {
        return '<div class="wxc__cell"><small>' + esc(label) + '</small>' + APL.icon(iconFor(code, day), 40, 1.8) + '<b>' + main + '</b>' + sub + '</div>';
    }
    function cardHtml(kind, ww, forecastOnly) {
        var w = ww.w, i, row = "", top;
        if (kind === "hours") {
            var hrs = w.hours || [];
            for (i = 0; i < hrs.length && i < 4; i++) {
                row += cell(i ? hourText(hrs[i].h) : APL.t("Now"), hrs[i].code, hrs[i].day, deg(hrs[i].temp),
                            '<i class="wxc__rain">' + APL.icon("drop", 18, 2) + (typeof hrs[i].rain === "number" ? Math.round(hrs[i].rain) + "%" : "–") + '</i>');
            }
            top = '<div class="wxc__top"><div class="wxc__who"><div class="wxc__place">' + esc(ww.p.name) + '</div><div class="wxc__sky">' + esc(skyText(w.code, w.day)) + '</div></div>' +
                  '<div class="wxc__temp">' + APL.icon(iconFor(w.code, w.day), 54, 1.8) + '<span>' + deg(w.temp) + '</span></div></div>' +
                  '<div class="wxc__upd">' + esc(APL.t("Updated at {t}", { t: timeText(new Date(w.at || Date.now())) })) + '</div>';
        } else {
            var ds = w.days || [];
            for (i = 0; i < ds.length && i < 5; i++) {
                row += cell(i ? dayText(ds[i].d) : APL.t("Today"), ds[i].code, true, deg(ds[i].max), '<span>' + deg(ds[i].min) + '</span>');
            }
            top = '<div class="wxc__top"><div class="wxc__big">' + deg(w.temp) + '</div><div class="wxc__who"><div class="wxc__place">' + esc(ww.p.name) + '</div><div class="wxc__sky">' +
                  esc(skyText(w.code, w.day)) + '</div>' +
                  (typeof w.aqi === "number" ? '<div class="wxc__aqi"><u style="background:' + airColor(w.aqi) + '"></u>' + esc(APL.t("AQI {n}", { n: w.aqi })) + '</div>' : '') + '</div></div>';
        }
        /* Forecast only: the separate weather/forecast already says the temperature
           and the city, so the card does not repeat them (TV test 1.99.48). */
        return forecastOnly ? '<div class="wxc__row wxc__row--only">' + row + '</div>'
                            : top + '<div class="wxc__row">' + row + '</div>';
    }
    /* what the card of Settings shows while there is no answer for the city yet (or none with the hours and the days) */
    function sampleWeather() {
        var d = new Date(), h = d.getHours(), i, hours = [], days = [], codes = [2, 3, 61, 0, 2, 3], rains = [0, 0, 40, 10, 0, 20], hh, x;
        for (i = 0; i < 6; i++) {
            hh = (h + i) % 24;
            hours.push({ h: hh, temp: 27 - i, code: codes[i], day: hh >= 6 && hh < 18, rain: rains[i] });
        }
        for (i = 0; i < 5; i++) {
            x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i);
            days.push({ d: x.getFullYear() + "-" + two(x.getMonth() + 1) + "-" + two(x.getDate()), code: codes[i], max: 31 - i, min: 20 + (i % 2), rain: rains[i] });
        }
        return { temp: 27, code: 2, day: true, max: 31, min: 20, rain: 10, at: d.getTime(), aqi: 30, hours: hours, days: days };
    }

    /* The settings a theme gives a clock, as { "bigClockFont": "thin", … }, or null */
    function themeBundle(pre, id) {
        var out = null;
        BC_THEMES.forEach(function (t) {
            if (t[0] !== id) return;
            out = {};
            Object.keys(t[1]).forEach(function (k) { out[pre + k] = t[1][k]; });
        });
        return out;
    }
    function setTheme(pre, id) {
        var b = themeBundle(pre, id);
        if (!b) return;
        Object.keys(b).forEach(function (k) { sys.setPref(k, b[k]); });
        sys.setPref(pre + "Theme", id);
    }
    /* What a row of Settings would change, for the preview: the theme's settings, or that one setting */
    function previewOver(pre, key, v) {
        if (key === pre + "Theme") return themeBundle(pre, v);
        var o = {};
        o[key] = v;
        return o;
    }

    /* the face: its marks, an hour hand and a minute hand, turned to the time (no seconds: it moves once a minute) */
    function faceSvg(h, m, face) {
        var marks = "", k, p, q, words = face === "numbers" || face === "roman";
        if (face === "dots") {
            for (k = 0; k < 60; k++) { p = pt(90, k * 6); marks += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + (k % 5 ? 1.7 : 3.6) + '"/>'; }
        } else {
            for (k = 0; k < 12; k++) {
                if (face === "numbers") {
                    if (k % 2) { p = pt(88, k * 30); marks += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="2.6"/>'; }
                    else { p = pt(74, k * 30); marks += '<text x="' + p[0] + '" y="' + p[1] + '">' + (k || 12) + '</text>'; }
                } else if (face === "roman" && k % 3 === 0) {
                    p = pt(72, k * 30);
                    marks += '<text class="bc-rm" x="' + p[0] + '" y="' + p[1] + '">' + ROMAN[k] + '</text>';
                } else if (face !== "plain") {
                    p = pt(k % 3 === 0 ? 78 : 85, k * 30); q = pt(92, k * 30);
                    marks += '<line x1="' + p[0] + '" y1="' + p[1] + '" x2="' + q[0] + '" y2="' + q[1] + '"/>';
                }
            }
        }
        return '<svg class="bigclock__face" viewBox="0 0 200 200" aria-hidden="true"><circle class="bc-rim" cx="100" cy="100" r="97"/>' +
               '<g class="bc-marks">' + marks + '</g>' +
               '<line class="bc-hh" x1="100" y1="100" x2="100" y2="' + (words ? 60 : 56) + '" transform="rotate(' + ((h % 12) * 30 + m * 0.5) + ' 100 100)"/>' +
               '<line class="bc-mh" x1="100" y1="100" x2="100" y2="' + (words ? 44 : 28) + '" transform="rotate(' + (m * 6) + ' 100 100)"/>' +
               '<circle class="bc-dot" cx="100" cy="100" r="6"/></svg>';
    }

    var clocks = [], home = null, pv = null, applyTimer = null;

    /* A clock. pre: "bigClock" or "saverClock", the beginning of its settings. mode: "home" (fixed on the Home Screen, follows the picture
       behind it), "saver" (inside the screen saver, host) or "preview" (inside the card of Settings, host; c.over replaces some settings). */
    function makeClock(pre, mode, host) {
        var c = { pre: pre, mode: mode, over: null, side: null, el: mk("div", "bigclock is-" + mode) };
        var box = mk("div", "bigclock__box"), main = mk("div", "bigclock__main"), time = mk("div", "bigclock__time"),
            deco = mk("div", "bigclock__deco"), date = mk("div", "bigclock__date"), wx = mk("div", "bigclock__wx"),
            fc = mk("div", "bigclock__fc"), fcwrap = mk("div", "bigclock__fcwrap"), card = mk("div", "bigclock__card"),
            shown = {}, timer = null, dark = false, known = false, L = null;
        deco.appendChild(mk("i", ""));
        deco.appendChild(mk("i", ""));
        main.appendChild(time);
        main.appendChild(deco);
        fcwrap.appendChild(wx); fcwrap.appendChild(fc);
        [main, date, fcwrap].forEach(function (n) { box.appendChild(n); });
        c.el.appendChild(box);
        c.el.appendChild(card);
        (host || document.body).appendChild(c.el);
        if (mode !== "preview") clocks.push(c);

        function val(k) { var o = c.over; return o && o[pre + k] !== undefined ? o[pre + k] : sys.pref(pre + k); }

        /* the settings, made safe: a value this version does not know gives the default; the screen saver's "auto" ones follow its type */
        function look() {
            var type = sys.pref("screensaverStyle"), style = val("Style"), orient = val("Orient"), size = val("Size"), align = val("Align"), op = val("Opacity");
            if (style === "stacked") { style = "digital"; orient = "vertical"; }                // from before there was an Orientation
            if (size === "auto") size = type === "clock" ? "giant" : type === "dark" ? "medium" : "tiny";
            if (align === "auto") align = type === "clock" || type === "dark" ? "center" : "right";
            return {
                style: style === "analog" ? "analog" : "digital",
                orient: pick(orient, ["horizontal", "vertical", "diagonal"], "horizontal"),
                face: pick(val("Face"), BC_FACES, "ticks"),
                font: pick(val("Font"), ["bold", "regular", "thin", "outline"], "bold"),
                detail: pick(val("Detail"), ["none", "underline", "lines", "frame"], "none"),
                size: BC_SIZE[size] || 1,
                align: c.side || pick(align, ["left", "center", "right"], "right"),
                vpos: pick(val("VPos"), ["standard", "top"], "standard"),
                wxPos: pick(val("WxPos"), ["below", "beside"], "below"),
                tone: pick(val("Tone"), BC_TONES, "auto"),
                op: typeof op === "number" && op >= 20 && op <= 100 ? op / 100 : 1,
                date: !!val("Date"), wx: !!val("Weather"), fc: !!val("Forecast"), card: pick(val("Card"), ["off", "hours", "days"], "off"),
                arrange: pick(val("Arrange"), ["stack", "row"], "stack"),
                cardContent: pick(val("CardContent"), ["auto", "full", "forecast"], "auto"),
                bdTime: !!val("BorderTime"), bdDate: !!val("BorderDate"), bdFc: !!val("BorderForecast"),
                bdCard: val("BorderCard") !== false
            };
        }

        /* what the weather has to say, or null: the weather on, a city chosen, an answer that is that city's (in the card of Settings, a
           sample when there is none, or none with the hours and the days a card needs) */
        function weatherNow() {
            if (!L.wx && L.card === "off") return null;
            var p = place(), w = read();
            if (sys.pref("weather") && p && w && w.key === keyOf(p) && typeof w.temp === "number" && (L.card === "off" || (w.hours && w.days))) return { p: p, w: w };
            return mode === "preview" ? { p: { name: APL.t("Your City") }, w: sampleWeather() } : null;
        }

        function setHtml(node, name, html) {
            if (shown[name] === html) return;
            shown[name] = html;
            node.innerHTML = html;
        }

        c.tick = function () {
            if (!L || (mode === "home" && !sys.pref("bigClock"))) return;
            var d = new Date(), h = d.getHours(), m = d.getMinutes();
            var h24 = sys.pref("clock24"), hh = h24 ? two(h) : String((h % 12) || 12), ap = h24 ? "" : (h < 12 ? "AM" : "PM");
            var apHtml = ap ? '<small class="bigclock__ap">' + ap + '</small>' : "";
            setHtml(time, "time", L.style === "analog" ? faceSvg(h, m, L.face)
                : L.orient === "horizontal" ? '<span>' + hh + ":" + two(m) + '</span>' + apHtml
                : '<span class="bc-h">' + hh + '</span><span class="bc-m">' + two(m) + apHtml + '</span>');

            var ds = "";
            if (L.date) {
                try { ds = d.toLocaleDateString(APL.locale || undefined, { weekday: "long", day: "numeric", month: "long" }); } catch (e) {}
            }
            if (shown.date !== ds) { shown.date = ds; date.textContent = ds; }

            var ww = weatherNow(), line = ww && L.wx, x = "", f = "";
            if (line) {
                x = APL.icon(iconFor(ww.w.code, ww.w.day), 34, 1.8) + "<span></span>";
                if (L.fc && typeof ww.w.max === "number" && typeof ww.w.min === "number") {
                    f = APL.t("High {n}°", { n: Math.round(ww.w.max) }) + " · " + APL.t("Low {n}°", { n: Math.round(ww.w.min) }) +
                        (typeof ww.w.rain === "number" ? " · " + APL.t("Rain {n}%", { n: Math.round(ww.w.rain) }) : "");
                }
            }
            var label = line ? Math.round(ww.w.temp) + "° · " + ww.p.name : "";
            if (shown.wx !== x + label) {
                shown.wx = x + label;
                wx.innerHTML = x;
                if (line) wx.lastChild.textContent = label;
            }
            if (shown.fc !== f) { shown.fc = f; fc.textContent = f; }
            fcwrap.style.display = line ? "" : "none";   // no empty bordered box when the weather is off
            /* Dedupe: in Automatic the card keeps only the forecast when the weather
               line or the forecast already shows apart (they repeat its temperature,
               city and high/low); alone, it shows complete. In the Top Row it is
               forecast-only unless Complete was chosen on purpose. */
            var apart = !!(line || (line && L.fc));
            var fcOnly = L.cardContent === "forecast" || (L.cardContent === "auto" && (apart || L.arrange === "row"));
            setHtml(card, "card", ww && L.card !== "off" ? cardHtml(L.card, ww, fcOnly) : "");
            if (mode === "home") room();
        };

        /* Color > Automatic: light glass digits over a dark picture, dark ones over a bright one. The glass module keeps
           a grid of the luminances of the picture on the wall (glass.js, brightness); the digits are tested where they
           sit. The switch has a margin (to dark above 0.25, back to light under 0.19, in linear luminance: white and
           black digits read the same near 0.22) so a picture at the edge does not flip the clock at every rotation.
           When the picture cannot be read (a host with no CORS header, a generated card) the theme decides, as before.
           Only the Home Screen's clock: the screen saver's is over videos, with its own shade. That is deliberate,
           not a gap: reading the brightness of a moving video would mean sampling frames (the glass module only
           reads the still picture on the wall), which is not light work for the TV. So in Automatic the saver's
           clock stays white, and its dark variant (bc-tone-auto.is-dark) only ever applies on the Home Screen. */
        function bounds() {
            var x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
            [time, date, wx, fc, card].forEach(function (n) {
                if (!n.offsetWidth || !n.offsetHeight) return;
                var o = APL.glass.offset(n);
                x0 = Math.min(x0, o.x); y0 = Math.min(y0, o.y); x1 = Math.max(x1, o.x + o.w); y1 = Math.max(y1, o.y + o.h);
            });
            return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
        }
        c.auto = function () {
            if (mode !== "home" || !L || L.tone !== "auto" || !sys.pref("bigClock") || !APL.glass || !APL.glass.brightness) return;
            var y = -1, r = bounds();
            if (r) y = APL.glass.brightness(r);
            var k = y >= 0, d = k && (dark ? y > 0.19 : y > 0.25);
            if (k === known && d === dark) return;
            known = k; dark = d;
            c.el.classList.toggle("is-known", k);
            c.el.classList.toggle("is-dark", d);
        };

        /* The Home Screen's clock, with its card, never reaches the dock (on the right) or the title of the Top Shelf (on the left and
           in the middle): when it is taller than the room it has, it is drawn smaller, from its own corner. */
        function room() {
            var k = 1, o = APL.glass && APL.glass.offset, dock = document.querySelector(".dock"), info = document.querySelector(".shelfinfo");
            if (o && c.el.offsetHeight) {
                var limit = L.align === "right" ? (dock ? o(dock).y : 783) - 30 : (info ? o(info).y : 568) - 24;
                k = Math.max(0.45, Math.min(1, (limit - o(c.el).y) / c.el.offsetHeight));
                if (L.arrange === "row") {
                    /* side by side at the top: shrink as one piece until the whole
                       row fits the screen width, never over the dock or the title */
                    var need = box.offsetWidth + (card.offsetWidth ? card.offsetWidth + 28 : 0);
                    if (need > 1792) k = Math.min(k, 1792 / need);
                }
            }
            c.el.style.transformOrigin = L.arrange === "row" ? (L.align === "right" ? "100% 0" : L.align === "left" ? "0 0" : "50% 0")
                                        : L.align === "right" ? "100% 0" : L.align === "left" ? "0 0" : "50% 0";
            c.el.style.transform = k < 0.999 ? "scale(" + k.toFixed(3) + ")" : "";
        }

        /* the next draw, on the next minute (and again when the screen comes back to the launcher) */
        function schedule() {
            global.clearTimeout(timer);
            timer = null;
            if (mode !== "home" || !sys.pref("bigClock")) return;
            timer = global.setTimeout(function () { if (!document.hidden) c.tick(); schedule(); }, 60000 - (Date.now() % 60000) + 80);
        }
        c.resume = function () { c.tick(); schedule(); };

        /* in the card of Settings: smaller than life, to fit, on a dark card (a light one for the dark tone) */
        function fit() {
            var s = BC_PREVIEW, room = (host && host.clientWidth ? host.clientWidth : 560) - 90;
            var roomH = host && host.clientHeight ? host.clientHeight - 60 : room;
            var w = c.el.offsetWidth * s, h = c.el.offsetHeight * s;
            if (w > room) s *= room / w;
            if (h > roomH) s *= roomH / h;
            c.el.style.transform = "translate(-50%, -50%) scale(" + s.toFixed(3) + ")";
            if (host) host.classList.toggle("is-light", L.tone === "dark");
        }

        /* The screen saver puts its clock in a corner (screensaver.js): the side the text is set on follows */
        c.align = function (side) {
            c.side = side || null;
            if (L) c.apply();
        };

        c.apply = function () {
            if (mode === "home") {
                var on = !!sys.pref("bigClock");
                c.el.style.display = on ? "" : "none";
                if (!on) { global.clearTimeout(timer); timer = null; return; }
            }
            L = look();
            var det = L.style === "analog" && L.detail !== "frame" ? "none" : L.detail;
            c.el.className = "bigclock is-" + mode + " bc-" + L.style + (L.style === "digital" ? " bc-" + L.orient : "") + " bc-" + L.align +
                             (L.vpos === "top" ? " bc-vpos-top" : "") + (L.wxPos === "beside" && L.arrange !== "row" ? " bc-wx-beside" : "") +
                             (L.arrange === "row" ? " bc-row" : "") +
                             (L.bdTime ? " bc-bd-time" : "") + (L.bdDate ? " bc-bd-date" : "") +
                             (L.bdFc ? " bc-bd-fc" : "") + (L.bdCard ? "" : " bc-bd-card-off") +
                             " bc-font-" + L.font + " bc-det-" + det + " bc-tone-" + L.tone +
                             (L.op >= 1 ? " bc-solid" : "") + (L.tone === "auto" && known ? " is-known" : "") + (L.tone === "auto" && dark ? " is-dark" : "");
            c.el.style.setProperty("--bcs", String(L.size));
            c.el.style.setProperty("--wxs", String(Math.max(0.7, Math.min(1.3, L.size))));      // the card: never tiny, never huge
            box.style.opacity = card.style.opacity = String(L.op);
            shown = {};
            c.tick();
            if (mode === "home") {
                schedule();
                if (APL.glass && !APL.glass.onChange) APL.glass.onChange = c.auto;     // glass.js calls it when the picture changes
                c.auto();
            } else if (mode === "preview") {
                fit();
            }
            // the forecast of the day, the hours and the days are new in the saved answer, and the air quality is asked for only now: ask for them now, not in half an hour
            if ((L.fc || L.card !== "off") && sys.pref("weather") && place()) {
                var kept = read();
                if (mode !== "preview" && kept && (typeof kept.max !== "number" || (L.card !== "off" && !kept.hours))) load(true);
                else if (kept && L.card === "days" && typeof kept.aqi !== "number") air(place(), kept.key);
            }
        };
        return c;
    }

    function tickClocks() { clocks.forEach(function (c) { c.tick(); }); }

    /* The Home Screen's clock is made when it is first on; a "stacked" style of before Orientation becomes digital, vertical */
    function applyClocks() {
        var on = !!sys.pref("bigClock");
        document.body.classList.toggle("has-bigclock", on);
        if (on && !home) {
            if (sys.pref("bigClockStyle") === "stacked") { sys.setPref("bigClockOrient", "vertical"); sys.setPref("bigClockStyle", "digital"); }
            home = makeClock("bigClock", "home");
        }
        clocks.forEach(function (c) { c.apply(); });
    }
    /* several settings change together (a theme sets four): drawn once */
    function applyLater() {
        global.clearTimeout(applyTimer);
        applyTimer = global.setTimeout(applyClocks, 0);
    }

    /* The clock in the card of Settings, with the settings of `pre`, some of them replaced by `over`: what the row under the cursor would do */
    function preview(host, pre, over) {
        if (!pv || pv.pre !== pre || pv.host !== host || pv.el.parentNode !== host) {
            host.innerHTML = "";
            pv = makeClock(pre, "preview", host);
            pv.host = host;
        }
        pv.over = over || null;
        pv.apply();
    }

    if (sys.onPref) {
        var watched = ["bigClock", "clock24", "weather", "weatherPlace", "screensaverStyle"];
        ["bigClock", "saverClock"].forEach(function (pre) { BC_KEYS.forEach(function (k) { watched.push(pre + k); }); });
        watched.forEach(function (k) { sys.onPref(k, applyLater); });
    }
    document.addEventListener("visibilitychange", function () { if (!document.hidden && home) home.resume(); });
    setTimeout(applyClocks, 800);

    APL.weather = {
        pickCity: pickCity,
        place: place,
        refresh: function () { start(); load(true); },
        makeClock: makeClock,                   // the screen saver's clock (screensaver.js)
        themes: BC_THEMES.map(function (t) { return t[0]; }),
        tones: BC_TONES.slice(),
        setTheme: setTheme,
        preview: preview,
        previewOver: previewOver
    };

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})(window);
