/* ============================================================
   weather.js — the weather next to the clock.

   Settings › Appearance › Weather (asked on Reddit, "with the choice of
   the place"): a city typed with the screen's keyboard, found by
   Open-Meteo's geocoding, then its temperature and sky in the clock pill.
   Open-Meteo needs no key and no account; the answer is kept for half an
   hour, and asked again when the launcher comes back to the front. Nothing
   is asked while the weather is off.

   APL.weather.pickCity()   the city picker (from Settings)
   APL.weather.refresh()    draw again, after a change in Settings
   APL.weather.place()      the chosen city, or null
   ============================================================ */
(function (global) {
    "use strict";

    var APL = global.APL, sys = APL.sys;
    var GEO = "https://geocoding-api.open-meteo.com/v1/search", API = "https://api.open-meteo.com/v1/forecast";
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
        bigTick();
    }

    function getJson(url) {
        return global.fetch(url).then(function (r) {
            if (!r.ok) throw new Error("HTTP " + r.status);
            return r.json();
        });
    }

    function load(force) {
        var p = place();
        if (!sys.pref("weather") || !p) { paint(null); return; }
        var kept = read();
        if (kept && kept.key === keyOf(p)) paint(kept);
        if (!force && kept && kept.key === keyOf(p) && Date.now() - kept.at < EVERY) return;
        if (!global.fetch) return;
        getJson(API + "?latitude=" + p.lat + "&longitude=" + p.lon + "&current=temperature_2m,weather_code,is_day" +
                "&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=1" +
                "&temperature_unit=" + unit(p) + "&timezone=auto").then(function (j) {
            var c = j && j.current || {}, d = j && j.daily || {};
            function first(a) { return a && typeof a[0] === "number" ? a[0] : null; }
            var w = { key: keyOf(p), at: Date.now(), temp: c.temperature_2m, code: c.weather_code, day: c.is_day !== 0,
                      max: first(d.temperature_2m_max), min: first(d.temperature_2m_min), rain: first(d.precipitation_probability_max) };
            save(w);
            paint(w);
        }, function () {});
    }

    function start() {
        if (started) return;
        started = true;
        load(false);
        timer = global.setInterval(function () { if (!document.hidden) load(false); }, EVERY);
        document.addEventListener("visibilitychange", function () { if (!document.hidden) load(false); });
        // Settings › Appearance › Weather › Show the Weather: on or off at once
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
        box.appendChild(field);
        box.appendChild(note);
        box.appendChild(list);
        root.appendChild(box);
        document.body.appendChild(root);

        field.addEventListener("keydown", function (e) {
            var c = e.keyCode;
            // Not ▼: on the screen's keyboard the arrows move between its keys (seen on the M8)
            if (c === ENTER || c === IME_DONE) { e.preventDefault(); e.stopPropagation(); typed(); }
            else if (c === IME_CANCEL || c === BACK || c === ESC) { e.preventDefault(); e.stopPropagation(); field.blur(); nav.focus(0); }
        });

        nav = new APL.Nav({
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
            note.textContent = APL.t("No answer from the weather service: {error}", { error: e.message });
        });
    }

    function showFound(results) {
        found = results.filter(function (r) { return r && typeof r.latitude === "number"; }).map(function (r) {
            return { name: String(r.name), region: [r.admin1, r.country].filter(Boolean).join(", "),
                     cc: String(r.country_code || "").toUpperCase(), lat: r.latitude, lon: r.longitude };
        });
        list.innerHTML = "";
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

    /* ---------- the big clock (Settings > Appearance > Big Clock) ----------
       The time as digits, as hour over minutes, or as an analog face, then the date and the weather, in glass, where
       and as large as chosen. Only text and one small SVG, drawn again once a minute, on the minute: no filters, no
       blur, nothing that costs the screen anything between two minutes. */
    var big = null, bigBox, bigTime, bigDate, bigWx, bigFc, bigTimer = null, bigShown = {}, bigDark = false, bigKnown = false, bigWatching = false;
    var BC_SIZE = { small: 0.7, medium: 1, large: 1.3, huge: 1.6 };
    var BC_LOOK = ["bigClock", "bigClockStyle", "bigClockSize", "bigClockAlign", "bigClockOpacity", "bigClockTone"];

    function two(n) { return (n < 10 ? "0" : "") + n; }
    function mk(tag, cls) { var e = document.createElement(tag); e.className = cls; return e; }

    /* the face: twelve marks, an hour hand and a minute hand, turned to the time (no seconds: it moves once a minute) */
    function faceSvg(h, m) {
        var ticks = "", k, a, r1;
        for (k = 0; k < 12; k++) {
            a = k * Math.PI / 6;
            r1 = k % 3 === 0 ? 78 : 85;
            ticks += '<line x1="' + (100 + r1 * Math.sin(a)).toFixed(1) + '" y1="' + (100 - r1 * Math.cos(a)).toFixed(1) +
                     '" x2="' + (100 + 92 * Math.sin(a)).toFixed(1) + '" y2="' + (100 - 92 * Math.cos(a)).toFixed(1) + '"/>';
        }
        return '<svg class="bigclock__face" viewBox="0 0 200 200" aria-hidden="true"><circle class="bc-rim" cx="100" cy="100" r="97"/>' +
               '<g class="bc-ticks">' + ticks + '</g>' +
               '<line class="bc-hh" x1="100" y1="100" x2="100" y2="56" transform="rotate(' + ((h % 12) * 30 + m * 0.5) + ' 100 100)"/>' +
               '<line class="bc-mh" x1="100" y1="100" x2="100" y2="28" transform="rotate(' + (m * 6) + ' 100 100)"/>' +
               '<circle class="bc-dot" cx="100" cy="100" r="6"/></svg>';
    }

    /* what the weather widget has to say, or null: on, a city chosen, an answer that is that city's */
    function bigWeather() {
        if (!sys.pref("bigClockWeather") || !sys.pref("weather")) return null;
        var p = place(), w = read();
        return p && w && w.key === keyOf(p) && typeof w.temp === "number" ? { p: p, w: w } : null;
    }

    function setHtml(node, name, html) {
        if (bigShown[name] === html) return;
        bigShown[name] = html;
        node.innerHTML = html;
    }

    function bigTick() {
        if (!big || !sys.pref("bigClock")) return;
        var d = new Date(), h = d.getHours(), m = d.getMinutes(), style = sys.pref("bigClockStyle");
        var h24 = sys.pref("clock24"), hh = h24 ? two(h) : String((h % 12) || 12), ap = h24 ? "" : (h < 12 ? "AM" : "PM");
        var apHtml = ap ? '<small class="bigclock__ap">' + ap + '</small>' : "";
        if (style === "analog") setHtml(bigTime, "time", faceSvg(h, m));
        else if (style === "stacked") setHtml(bigTime, "time", '<span class="bc-h">' + hh + '</span><span class="bc-m">' + two(m) + apHtml + '</span>');
        else setHtml(bigTime, "time", '<span>' + hh + ":" + two(m) + '</span>' + apHtml);

        var ds = "";
        if (sys.pref("bigClockDate")) {
            try { ds = d.toLocaleDateString(APL.locale || undefined, { weekday: "long", day: "numeric", month: "long" }); } catch (e) {}
        }
        if (bigShown.date !== ds) { bigShown.date = ds; bigDate.textContent = ds; }

        var ww = bigWeather(), wx = "", fc = "";
        if (ww) {
            wx = APL.icon(iconFor(ww.w.code, ww.w.day), 34, 1.8) + "<span></span>";
            if (sys.pref("bigClockForecast") && typeof ww.w.max === "number" && typeof ww.w.min === "number") {
                fc = APL.t("High {n}°", { n: Math.round(ww.w.max) }) + " · " + APL.t("Low {n}°", { n: Math.round(ww.w.min) }) +
                     (typeof ww.w.rain === "number" ? " · " + APL.t("Rain {n}%", { n: Math.round(ww.w.rain) }) : "");
            }
        }
        var label = ww ? Math.round(ww.w.temp) + "° · " + ww.p.name : "";
        if (bigShown.wx !== wx + label) {
            bigShown.wx = wx + label;
            bigWx.innerHTML = wx;
            if (ww) bigWx.lastChild.textContent = label;
        }
        if (bigShown.fc !== fc) { bigShown.fc = fc; bigFc.textContent = fc; }
    }

    /* Color > Automatic: light glass digits over a dark picture, dark ones over a bright one. The glass module keeps
       a grid of the luminances of the picture on the wall (glass.js, brightness); the digits are tested where they
       sit. The switch has a margin (to dark above 0.25, back to light under 0.19, in linear luminance: white and
       black digits read the same near 0.22) so a picture at the edge does not flip the clock at every rotation.
       When the picture cannot be read (a host with no CORS header, a generated card) the theme decides, as before. */
    function bigRect() {
        var x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
        [bigTime, bigDate, bigWx, bigFc].forEach(function (n) {
            if (!n || !n.offsetWidth || !n.offsetHeight) return;
            var o = APL.glass.offset(n);
            x0 = Math.min(x0, o.x); y0 = Math.min(y0, o.y); x1 = Math.max(x1, o.x + o.w); y1 = Math.max(y1, o.y + o.h);
        });
        return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
    }
    function bigAuto() {
        if (!big || !sys.pref("bigClock") || sys.pref("bigClockTone") !== "auto" || !APL.glass || !APL.glass.brightness) return;
        var y = -1, r = bigRect();
        if (r) y = APL.glass.brightness(r);
        var known = y >= 0, dark = known && (bigDark ? y > 0.19 : y > 0.25);
        if (known === bigKnown && dark === bigDark) return;
        bigKnown = known; bigDark = dark;
        big.classList.toggle("is-known", known);
        big.classList.toggle("is-dark", dark);
    }

    /* the next draw, on the next minute (and again when the screen comes back to the launcher) */
    function bigSchedule() {
        global.clearTimeout(bigTimer);
        bigTimer = null;
        if (!big || !sys.pref("bigClock")) return;
        bigTimer = global.setTimeout(function () { if (!document.hidden) bigTick(); bigSchedule(); }, 60000 - (Date.now() % 60000) + 80);
    }

    function bigApply() {
        var on = !!sys.pref("bigClock");
        document.body.classList.toggle("has-bigclock", on);
        if (on && !big) {
            big = mk("div", "bigclock");
            bigBox = mk("div", "bigclock__box");
            bigTime = mk("div", "bigclock__time");
            bigDate = mk("div", "bigclock__date");
            bigWx = mk("div", "bigclock__wx");
            bigFc = mk("div", "bigclock__fc");
            bigBox.appendChild(bigTime); bigBox.appendChild(bigDate); bigBox.appendChild(bigWx); bigBox.appendChild(bigFc);
            big.appendChild(bigBox);
            document.body.appendChild(big);
        }
        if (!big) return;
        big.style.display = on ? "" : "none";
        if (!on) { global.clearTimeout(bigTimer); bigTimer = null; return; }
        var style = sys.pref("bigClockStyle"), align = sys.pref("bigClockAlign"), tone = sys.pref("bigClockTone"), op = sys.pref("bigClockOpacity");
        tone = tone === "light" || tone === "dark" ? tone : "auto";
        big.className = "bigclock bc-" + (style === "stacked" || style === "analog" ? style : "digital") + " bc-" +
                        (align === "left" || align === "center" ? align : "right") + " bc-tone-" + tone +
                        (tone === "auto" && bigKnown ? " is-known" : "") + (tone === "auto" && bigDark ? " is-dark" : "");
        big.style.setProperty("--bcs", String(BC_SIZE[sys.pref("bigClockSize")] || 1));
        bigBox.style.opacity = String(typeof op === "number" && op >= 20 && op <= 100 ? op / 100 : 1);
        bigShown = {};
        bigTick();
        bigSchedule();
        if (!bigWatching && APL.glass && APL.glass.watch) { bigWatching = true; APL.glass.watch(function () { bigAuto(); }); }
        bigAuto();
        // the forecast of the day is new in the saved answer: ask for it now, not in half an hour
        var kept = read();
        if (sys.pref("bigClockForecast") && sys.pref("weather") && place() && kept && typeof kept.max !== "number") load(true);
    }
    if (sys.onPref) {
        BC_LOOK.concat(["bigClockDate", "bigClockWeather", "bigClockForecast", "clock24", "weather", "weatherPlace"]).forEach(function (k) {
            sys.onPref(k, function () { setTimeout(bigApply, 0); });
        });
    }
    document.addEventListener("visibilitychange", function () { if (!document.hidden && big) { bigTick(); bigSchedule(); } });
    setTimeout(bigApply, 800);

    APL.weather = {
        pickCity: pickCity,
        place: place,
        refresh: function () { start(); load(true); }
    };

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})(window);
