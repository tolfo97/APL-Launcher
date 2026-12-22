/* ============================================================
   liveshelf.js — dynamic Top Shelf, like on Apple TV.

   When a streaming app is selected in the dock, its Top
   Shelf shows what is popular right now on that service:
   a large background of the movie / series, with its title and rating.

   Sources:
     Smart Hub        the app's own rows for Samsung's home (Plex's Continue Watching,
                      Spotify's mixes…), first when there are some — Vetro
     TMDB             current movies and series per service, in the screen's country
                      (Netflix, Prime Video, Disney+, CANAL+, TF1+, M6+…) — key
     YouTube Data API trending videos in the screen's country, for TizenTube — key
     Apple (RSS feed) Top albums in the screen's country for music apps — no key
     Fanart.tv        textless HD backgrounds — key (optional)
     Cinemeta         IMDb ratings (Stremio's public service) — no key
     Steam            top sellers (Steam Link, Moonlight, GeForce NOW…) — no key
     Xbox Game Pass   Game Pass games, with their large pictures — no key
     TheSportsDB      next Ligue 1 / Champions League matches — no key
     Dailymotion      trending videos in the screen's country — no key
   Websites (keys.local.js): trending titles of the week or popular anime, depending on the site.

   Responses are kept 6 h on the screen to limit calls.
   Without a key or a network: the app's fixed background stays.
   ============================================================ */
(function (global) {
    "use strict";

    var APL = global.APL;
    /* Apps2Samsung writes the API keys into res/wgt/js/keys.local.js: this launcher's own keys file in the
       full (hybrid) package. The launcher-only package (Tizen 6) carries a second copy at that path
       (tools/make-package.sh), read here when js/keys.local.js has no key. Only the three keys, never run. */
    /* The installer's keys, read without blocking the start-up: the old synchronous read froze the screen
       while the file was fetched, and it stopped at the first key it found, so a file with only the TMDB
       key never gave the other two. Only the keys still missing are filled in (typed keys win), and the
       read happens once, at start-up, before the first shelf is asked for. */
    (function altKeys() {
        var K = global.APL_KEYS = global.APL_KEYS || {};
        if ((K.tmdb && K.youtube && K.fanart && K.trakt && K.football && K.spotify && K.omdb && K.anilist && K.opensubtitles) || !global.tizen || !global.XMLHttpRequest) return;
        function fill(text) {
            var m, re = /\b(traktsecret|tmdb|youtube|fanart|trakt|football|spotify|omdb|anilist|opensubtitles)\s*:\s*"([A-Za-z0-9_.-]+)"/g;
            while ((m = re.exec(String(text || "")))) {
                if (!K[m[1]]) { K[m[1]] = cleanKey(m[1], m[2]); if (typeof PKG_KEYS !== "undefined" && PKG_KEYS) PKG_KEYS[m[1]] = K[m[1]]; }
            }
        }
        try {
            var x = new global.XMLHttpRequest();
            x.open("GET", "res/wgt/js/keys.local.js", true);
            x.timeout = 5000;
            x.onload = function () { if (x.status >= 200 && x.status < 300) fill(x.responseText); };
            x.onerror = x.ontimeout = function () {};
            x.send(null);
        } catch (e) {}
    })();
    /* Every service that needs a key. To add one: a line here and the key is typed, saved and read like the others;
       "url" is where its key is obtained, shown as a QR code in the keys window; "check" gives a URL that
       answers 400/401/403 to a wrong key, so the key is tried before it is kept. */
    var PROVIDERS = [
        { id: "tmdb", name: "TMDB", use: "Posters, synopses and the Top Shelf rows", url: "https://www.themoviedb.org/settings/api",
          check: function (k) { return "https://api.themoviedb.org/3/configuration?api_key=" + encodeURIComponent(k); } },
        { id: "youtube", name: "YouTube", use: "Trailers and trending videos", url: "https://developers.google.com/youtube/registering_an_application",
          check: function (k) { return "https://www.googleapis.com/youtube/v3/videos?part=id&id=dQw4w9WgXcQ&key=" + k; } },
        { id: "fanart", name: "Fanart.tv", use: "Title logos and backgrounds", url: "https://fanart.tv/get-an-api-key/",
          check: function (k) { return "https://webservice.fanart.tv/v3/movies/603?api_key=" + encodeURIComponent(k); } },
        /* Brazil (1.99.42, apis-brasil.js): the user's own Trakt app and football-data.org token.
           Trakt device-code login needs only the Client ID (new apps are PKCE, no secret);
           the Client ID is checked as the api key of a public call. The optional legacy
           Secret cannot be tried alone and is kept as typed. */
        { id: "trakt", name: "Trakt Client ID", use: "Continue Watching, Watchlist and recommendations", url: "https://trakt.tv/oauth/applications",
          check: function (k) { return "https://api.trakt.tv/shows/trending?limit=1"; },
          headers: function (k) { return { "trakt-api-version": "2", "trakt-api-key": k }; } },
        { id: "traktsecret", name: "Trakt Client Secret (optional)", use: "Only for older Trakt apps; new apps issue no secret", url: "https://trakt.tv/oauth/applications" },
        { id: "football", name: "football-data.org", use: "Brasileirão: next match, results and table (free plan, delayed scores)", url: "https://www.football-data.org/client/register",
          check: function (k) { return "https://api.football-data.org/v4/competitions/BSA"; },
          headers: function (k) { return { "X-Auth-Token": k }; } },
        /* APIs part 2 (1.99.43): Spotify Client ID (PKCE, no secret), OMDb key, AniList token.
           The Spotify Client ID and the AniList token cannot be tried alone, so they are kept
           as typed and the connection is what proves them. */
        { id: "spotify", name: "Spotify Client ID", use: "Now Playing, controls and your playlists (control needs Premium)", url: "https://developer.spotify.com/dashboard" },
        { id: "omdb", name: "OMDb", use: "IMDb, Rotten Tomatoes and Metascore ratings (free key, 1,000 a day)", url: "https://www.omdbapi.com/apikey.aspx",
          check: function (k) { return "https://www.omdbapi.com/?apikey=" + encodeURIComponent(k) + "&i=tt0137523"; } },
        { id: "anilist", name: "AniList Token", use: "Your Watching list with progress (optional; trending needs no token)", url: "https://anilist.co/settings/developer" },
        /* OpenSubtitles (1.99.47): availability only, searched with the Api-Key alone -
           no login, nothing downloaded. The key is tried on the languages list. */
        { id: "opensubtitles", name: "OpenSubtitles", use: "Portuguese subtitle availability (free key; nothing is downloaded)", url: "https://www.opensubtitles.com/consumers",
          check: function (k) { return "https://api.opensubtitles.com/api/v1/infos/languages"; },
          headers: function (k) { return { "Api-Key": k }; } }
    ];
    /* Keys typed on the TV (Settings > Apps > API Keys, with the phone's keyboard from SmartThings): kept
       in the app, and first over the ones the installer wrote. */
    var KEY_STORE = "apl.keys", KEY_NAMES = PROVIDERS.map(function (p) { return p.id; });
    /* A pasted key arrives dirty: label ("spotify: …", "Spotify Client ID: …"),
       quotes, spaces and line breaks from the dashboard, the Setup (whose clean
       used to strip punctuation and glue the label onto the key) or a backup.
       cleanKey keeps only the key itself; keyFormatOk knows the shapes that
       are certain, so a wrong paste is refused before a QR code is shown. */
    var KEY_HEX = { tmdb: 32, fanart: 32, football: 32, spotify: 32, trakt: 64, traktsecret: 64 };
    function cleanKey(id, value) {
        var t = String(value == null ? "" : value);
        var lab = new RegExp("\\b" + id + "\\b[^A-Za-z0-9]{0,24}[:=]\\s*", "i");
        var m = t.match(lab);
        if (m) t = t.slice(m.index + m[0].length);
        else {
            var named = t.match(/(?:client[ _-]?id|client[ _-]?secret|api[ _-]?key|token|chave)\s*[:=]\s*/i);
            if (named) t = t.slice(named.index + named[0].length);
        }
        t = t.replace(/["'‘’“”]/g, "").replace(/\s+/g, "");
        if (KEY_HEX[id]) {
            var hx = t.match(new RegExp("[a-f0-9]{" + KEY_HEX[id] + "}", "i"));
            if (hx) return hx[0];
            return t.replace(/[^A-Za-z0-9._-]/g, "");
        }
        if (id === "youtube") { var yt = t.match(/AIza[A-Za-z0-9_-]{35}/); if (yt) return yt[0]; }
        if (id === "anilist" || id === "tmdb") { var jwt = t.match(/eyJ[A-Za-z0-9_.-]+/); if (jwt) return jwt[0]; }
        return t.replace(/[^A-Za-z0-9._-]/g, "");
    }
    function keyFormatOk(id, value) {
        var k = cleanKey(id, value);
        if (!k) return false;
        if (KEY_HEX[id] && !(id === "tmdb" && /^eyJ/.test(k)))
            return new RegExp("^[a-f0-9]{" + KEY_HEX[id] + "}$", "i").test(k);
        if (id === "youtube") return /^AIza[A-Za-z0-9_-]{35}$/.test(k);
        if (id === "omdb") return /^[A-Za-z0-9]{8}$/.test(k);
        if (id === "anilist") return /^eyJ[A-Za-z0-9_.-]+$/.test(k);
        return /^[A-Za-z0-9._-]{8,}$/.test(k);   /* opensubtitles: shape not certain */
    }
    function keyHint(id, value) {
        var k = cleanKey(id, value);
        if (!k) return "";
        return k.length + " · " + k.slice(0, 2) + "…" + k.slice(-2);
    }
    APL.cleanKey = cleanKey; APL.keyFormatOk = keyFormatOk; APL.keyHint = keyHint;
    /* ---------- service diagnostics (1.99.70) ----------
       One honest state per service, the same words on the TV (Settings >
       Online Services and the diagnostics list) and in Aurora Setup:
       absent / wrong format / configured / connected. "Connected" is only
       for accounts with a saved login on this TV (Trakt, Spotify); a key
       alone is "configured" until a test is accepted, and the last test
       result is kept (with the key's masked hint, so changing the key
       drops the old result) instead of being invented or forgotten.
       g1/ge need no key: on/off plus the last feed test. No key value is
       ever shown: only its length and ends (keyHint). */
    var DIAG_STORE = "apl.apiDiag";
    function diagStore() { try { return JSON.parse(global.localStorage.getItem(DIAG_STORE) || "{}") || {}; } catch (e) { return {}; } }
    function noteTest(id, result, key) {
        var all = diagStore();
        all[id] = { r: result, at: Date.now(), hint: id === "news" ? "" : keyHint(id, key || "") };
        try { global.localStorage.setItem(DIAG_STORE, JSON.stringify(all)); } catch (e) {}
    }
    function lastTest(id, key) {
        var d = diagStore()[id];
        if (!d || !d.r) return "";
        if (id !== "news" && d.hint !== keyHint(id, key || "")) return "";   // the key changed: the old result says nothing
        return d.r;
    }
    function authAccess(storeKey) {
        try { var a = JSON.parse(global.localStorage.getItem(storeKey) || "null"); return !!(a && a.access); }
        catch (e) { return false; }
    }
    function serviceState(id) {
        if (id === "news") return APL.sys && APL.sys.pref && APL.sys.pref("newsOn") ? "on-nokey" : "off-nokey";
        var v = (global.APL_KEYS || {})[id] || "";
        if (!cleanKey(id, v)) return "absent";
        if (!keyFormatOk(id, v)) return "bad-format";
        if (id === "trakt" && authAccess("apl.trakt.auth")) return "connected";
        if (id === "spotify" && authAccess("apl.spotify.auth")) return "connected";
        return "configured";
    }
    function testText(id, key) {
        var r = lastTest(id, key);
        if (r === "ok") return APL.t("last test accepted");
        if (r === "bad") return APL.t("last test refused");
        if (r === "shape") return APL.t("shape checked; sign-in on the TV proves it");
        if (r === "unknown") return APL.t("last test got no answer");
        return "";
    }
    function serviceStateText(id) {
        var v = id === "news" ? "" : ((global.APL_KEYS || {})[id] || "");
        var st = serviceState(id), text;
        if (st === "absent") text = id === "traktsecret" ? APL.t("Missing (optional)") : APL.t("Missing");
        else if (st === "bad-format") text = APL.t("Wrong format ({hint})", { hint: keyHint(id, v) });
        else if (st === "connected") text = APL.t("Connected");
        else if (st === "on-nokey") text = APL.t("No key needed · on");
        else if (st === "off-nokey") text = APL.t("No key needed · off");
        else text = APL.t("Configured");
        var tt = testText(id, v);
        return tt ? text + " · " + tt : text;
    }
    APL.serviceState = serviceState; APL.serviceStateText = serviceStateText;
    function savedKeys() { try { return JSON.parse(global.localStorage.getItem(KEY_STORE) || "{}") || {}; } catch (e) { return {}; } }
    var PKG_KEYS = {};                      // the keys the installer wrote, before the typed ones take over
    KEY_NAMES.forEach(function (n) { if (global.APL_KEYS[n]) { global.APL_KEYS[n] = cleanKey(n, global.APL_KEYS[n]); PKG_KEYS[n] = global.APL_KEYS[n]; } });
    (function () {
        var sk = savedKeys(), changed = false;
        KEY_NAMES.forEach(function (n) {
            if (typeof sk[n] === "string" && sk[n]) {
                var c = cleanKey(n, sk[n]);
                if (c !== sk[n]) { sk[n] = c; changed = true; }
                if (c) global.APL_KEYS[n] = c;
            }
        });
        if (changed) { try { global.localStorage.setItem(KEY_STORE, JSON.stringify(sk)); } catch (e) {} }
    })();
    /* Whatever was pasted: the whole keys.local.js, JSON, or  tmdb: "…"  lines (a one-line field loses the line breaks) */
    function readKeys(text) {
        var t = String(text || ""), out = {}, m;
        var re = /\b(traktsecret|tmdb|youtube|fanart|trakt|football|spotify|omdb|anilist|opensubtitles)\w*\W{0,3}?\s*[:=]\s*[^A-Za-z0-9_.\-\s]{0,3}\s*([A-Za-z0-9_.-]{8,})/gi;
        while ((m = re.exec(t))) out[m[1].toLowerCase()] = cleanKey(m[1].toLowerCase(), m[2]);
        if (!Object.keys(out).length) {                 /* bare keys, no name: guess each from its shape, one at a time or all together */
            var yt = t.match(/AIza[A-Za-z0-9_-]{35}/), hx = t.match(/\b[a-f0-9]{32}\b/gi) || [], sk = savedKeys();
            if (yt) out.youtube = yt[0];
            /* A bare JWT (eyJ…) is not guessed: TMDB's read token and AniList's
               token have the same shape, and guessing wrong saves a broken key.
               It is taken only from its named field / a named line above. */
            else if (hx.length > 1) { out.tmdb = hx[0]; out.fanart = hx[1]; }
            else if (hx.length === 1) { if (sk.tmdb && !sk.fanart) out.fanart = hx[0]; else out.tmdb = hx[0]; }
        }
        return out;
    }
    var KEYS = global.APL_KEYS;
    var TTL = 6 * 3600 * 1000;
    var CACHE_VERSION = 12;             // 12: the key carries the region and the language, and no kept address carries a token; 9: What's Popular (Nuvio, trending) in the screen's language too (#56); 8: in the screen's own language (APL.contentLocale, #56); 7: films and series carry their overview (#56: kept 6 h, it never showed after 1.3.6); 3: movies and series carry their title and their rating; 4: Smart Hub items their deep link; 5: "tv" / "movie", translated when shown; 6: all audiences only on LG
    var MIN_VOTES = 20;                 // below that, a rating doesn't mean anything yet

    /* The screen's country, for trending videos, charts, prices and what each service streams there.
       France for every screen before 1.0.14 (issue #21, from India). Samsung's own country for its store
       (db/comss/countrycode, read through Vetro) once known, and kept; until then the screen's time zone,
       then the language's country (fr-FR), else the United States. Without the bridge (The Frame 2022 on
       Tizen 6.5, #21) the country is never read, and the language says en-US on screens all over the world:
       a screen in India got American results, where JioHotstar and Sony LIV have none. */
    function savedRegion() {
        try { var r = global.localStorage.getItem("apl.region") || ""; return /^[A-Z]{2}$/.test(r) ? r : ""; } catch (e) { return ""; }
    }
    /* The screen sets its time zone from its country: the common ones, by country. */
    var ZONES = {
        IN: "Asia/Kolkata Asia/Calcutta", PK: "Asia/Karachi", BD: "Asia/Dhaka", LK: "Asia/Colombo", NP: "Asia/Kathmandu",
        AE: "Asia/Dubai", SA: "Asia/Riyadh", QA: "Asia/Qatar", KW: "Asia/Kuwait", IL: "Asia/Jerusalem Asia/Tel_Aviv",
        SG: "Asia/Singapore", MY: "Asia/Kuala_Lumpur", ID: "Asia/Jakarta", PH: "Asia/Manila", TH: "Asia/Bangkok",
        VN: "Asia/Ho_Chi_Minh Asia/Saigon", HK: "Asia/Hong_Kong", TW: "Asia/Taipei", JP: "Asia/Tokyo", KR: "Asia/Seoul",
        AU: "Australia/Sydney Australia/Melbourne Australia/Brisbane Australia/Perth Australia/Adelaide Australia/Hobart Australia/Darwin",
        NZ: "Pacific/Auckland", ZA: "Africa/Johannesburg", EG: "Africa/Cairo", NG: "Africa/Lagos", KE: "Africa/Nairobi", MA: "Africa/Casablanca",
        GB: "Europe/London", IE: "Europe/Dublin", FR: "Europe/Paris", DE: "Europe/Berlin", ES: "Europe/Madrid Atlantic/Canary",
        IT: "Europe/Rome", NL: "Europe/Amsterdam", BE: "Europe/Brussels", LU: "Europe/Luxembourg", CH: "Europe/Zurich",
        AT: "Europe/Vienna", PT: "Europe/Lisbon", PL: "Europe/Warsaw", CZ: "Europe/Prague", SE: "Europe/Stockholm",
        NO: "Europe/Oslo", DK: "Europe/Copenhagen", FI: "Europe/Helsinki", GR: "Europe/Athens", RO: "Europe/Bucharest",
        HU: "Europe/Budapest", TR: "Europe/Istanbul", UA: "Europe/Kiev Europe/Kyiv", RU: "Europe/Moscow",
        US: "America/New_York America/Chicago America/Denver America/Los_Angeles America/Phoenix America/Anchorage America/Detroit Pacific/Honolulu",
        CA: "America/Toronto America/Vancouver America/Edmonton America/Winnipeg America/Halifax America/Regina America/St_Johns",
        MX: "America/Mexico_City America/Monterrey America/Tijuana", BR: "America/Sao_Paulo America/Manaus America/Fortaleza America/Recife America/Bahia America/Belem America/Cuiaba America/Campo_Grande America/Rio_Branco America/Noronha America/Araguaina America/Maceio America/Porto_Velho America/Boa_Vista America/Santarem America/Eirunepe", AR: "America/Argentina/Buenos_Aires America/Buenos_Aires",
        CL: "America/Santiago", CO: "America/Bogota", PE: "America/Lima"
    };
    function zoneRegion() {
        var zone = "";
        try { zone = global.tizen && global.tizen.time ? global.tizen.time.getLocalTimezone() : ""; } catch (e) {}
        try { if (!zone && global.Intl) zone = global.Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
        if (!zone) return "";
        for (var cc in ZONES) {
            if (ZONES.hasOwnProperty(cc) && (" " + ZONES[cc] + " ").indexOf(" " + zone + " ") !== -1) return cc;
        }
        return "";
    }
    var REGION = savedRegion() || zoneRegion() || langRegion() || "US";      // after ZONES, which zoneRegion reads
    function langRegion() {
        var m = /[-_]([A-Za-z]{2})$/.exec(String(global.navigator.language || ""));
        return m ? m[1].toUpperCase() : "";
    }
    function readRegion(tries) {
        if (!APL.sys || APL.sys.PREVIEW) return;
        function later() { if (tries > 0) setTimeout(function () { readRegion(tries - 1); }, 30000); }
        APL.sys.exec("vconftool get db/comss/countrycode 2>/dev/null").then(function (r) {
            var m = /value = ([A-Za-z]{2})\b/.exec(String((r && r.output) || ""));
            if (!m) { if (!r || r.ok === false) later(); return; }       // Vetro not up yet; an empty value: kept as is
            var cc = m[1].toUpperCase();
            if (cc === REGION && savedRegion()) return;
            try { global.localStorage.setItem("apl.region", cc); } catch (e) {}
            REGION = cc;
            cacheFor(cc);
        }).catch(later);
    }
    /* What is kept (6 h) was fetched for one country and one language: another one empties it. Before 1.0.14 that was France
       on every screen, whose trending videos then stayed on a screen in India for hours (#21). A fetch already
       on its way for the old country or language is dropped too, so it cannot fill the new cache. */
    function cacheFor(cc) {
        var was = "", wasLoc = "", loc = liveLocale();
        try { was = global.localStorage.getItem("apl.liveRegion") || ""; } catch (e) {}
        try { wasLoc = global.localStorage.getItem("apl.liveLocale") || ""; } catch (e) {}
        if (was === cc && wasLoc === loc) return;
        clearCache();
        if (typeof inflight === "object" && inflight) { for (var k in inflight) if (inflight.hasOwnProperty(k)) delete inflight[k]; }
        try { global.localStorage.setItem("apl.liveRegion", cc); } catch (e) {}
        try { global.localStorage.setItem("apl.liveLocale", loc); } catch (e) {}
    }
    function clearCache() {
        try {
            var del = [], i;
            for (i = 0; i < global.localStorage.length; i++) {
                var k = global.localStorage.key(i);
                if (k && k.indexOf("apl.live.") === 0) del.push(k);
            }
            del.forEach(function (k) { global.localStorage.removeItem(k); });
        } catch (e) {}
    }
    cacheFor(REGION);
    if (!APL.ccOverlay) setTimeout(function () { readRegion(6); }, 20000);

    /* TMDB (JustWatch) "provider" ids of the services (the same in every country). */
    var TMDB_PROVIDERS = {
        netflix: 8, primevideo: "9|119", disneyplus: 337, appletv: 350,
        hbomax: "384|1899", paramountplus: 531, crunchyroll: 283, rakutentv: 35, plutotv: 300, canalplus: 381,
        jiohotstar: 2336, sonyliv: 237
    };

    /* The language the shelf was fetched in (contentLocale, else the interface's): a shelf kept in French
       must not serve a screen that has since switched to Portuguese. */
    function liveLocale() { return APL.contentLocale || APL.locale || ""; }
    /* The cache key carries the region and the language, so a list fetched for one country or language
       never serves another: the source id alone ("trending", "tmdb-8") said nothing about either. */
    function cacheKey(k) { return REGION + "|" + liveLocale() + "|" + k + (family() ? ".family" : ""); }
    /* A token in an address (Plex's X-Plex-Token, from the Smart Hub tiles) is the app's credential: it
       must never be written to the screen's storage, neither in the lists nor in the kept pictures. */
    function hasToken(u) { return /[?&](?:X-Plex-Token|token|access_token)=/i.test(String(u || "")); }
    function stripToken(u) {
        u = String(u || "");
        if (!hasToken(u)) return u;
        return u.replace(/([?&])(?:X-Plex-Token|token|access_token)=[^&]*/gi, "$1").replace(/([?&])&+/g, "$1").replace(/[?&]$/, "");
    }
    function cacheGet(k, anyAge, ttl) {
        try {
            var c = JSON.parse(global.localStorage.getItem("apl.live." + cacheKey(k)) || "null");
            if (c && c.v === CACHE_VERSION && (anyAge || Date.now() - c.t < (ttl || TTL)) && c.items && c.items.length) return c.items;
        } catch (e) {}
        return null;
    }
    function cachePut(k, items) {
        try {
            var clean = (items || []).map(function (it) {
                if (!it || typeof it !== "object") return it;
                var c = {}, f;
                for (f in it) if (it.hasOwnProperty(f)) c[f] = it[f];
                ["bg", "bgSmall", "card", "logo", "_raw", "link"].forEach(function (f) { if (typeof c[f] === "string") c[f] = stripToken(c[f]); });
                return c;
            });
            global.localStorage.setItem("apl.live." + cacheKey(k), JSON.stringify({ v: CACHE_VERSION, t: Date.now(), items: clean }));
        } catch (e) {}
    }
    /* True when any address of any item carries a token: such a list is not kept at all (below, itemsFor) —
       stripping the token would keep the address but break the picture, as Plex only serves its artwork
       with the token. The tiles are read again from the screen's own database, which is local and cheap. */
    function itemsHaveToken(items) {
        var fields = ["bg", "bgSmall", "card", "logo", "_raw", "link"];
        for (var i = 0; i < (items || []).length; i++)
            for (var j = 0; j < fields.length; j++)
                if (typeof items[i][fields[j]] === "string" && hasToken(items[i][fields[j]])) return true;
        return false;
    }

    /* ---------- the pictures themselves, kept on the screen ---------- */
    /* The lists of titles stay 6 h, their pictures did not: every launch fetched
       the same ten backdrops again, and a picture that is not there yet is a
       download before it can be drawn. They are kept as blobs in the screen's own
       storage and drawn from there, so a step - and a launch - finds them ready.
       Forty-eight at most, newest kept; the store lives beside the lists. */
    var ART_DB = "apl-art", ART_STORE = "pics", ART_MAX = 48;
    var ART_TTL = 6 * 3600 * 1000;              // the same six hours as the lists of titles
    var artUrls = {}, artDb = null, artHydrated = false;

    function artOpenDb(then) {
        if (!global.indexedDB) { then(null); return; }
        if (artDb) { then(artDb); return; }
        var req;
        try { req = global.indexedDB.open(ART_DB, 1); } catch (e) { then(null); return; }
        req.onupgradeneeded = function () {
            var db = req.result;
            if (!db.objectStoreNames.contains(ART_STORE)) db.createObjectStore(ART_STORE);
        };
        req.onsuccess = function () { artDb = req.result; then(artDb); };
        req.onerror = function () { then(null); };
        req.onblocked = function () { then(null); };
    }
    function artRevoke(url) {
        var u = url && artUrls[url];
        if (!u) return;
        delete artUrls[url];
        try { if (global.URL && global.URL.revokeObjectURL) global.URL.revokeObjectURL(u); } catch (e) {}
    }
    function artDrop(url) {
        artRevoke(url);
        if (!artDb) return;
        try { artDb.transaction(ART_STORE, "readwrite").objectStore(ART_STORE)["delete"](url); } catch (e) {}
    }
    /* Once, at start-up: every kept picture becomes an object URL in memory, so a
       shelf can be shown from it without waiting for a single read. */
    function artHydrate() {
        artOpenDb(function (db) {
            if (!db || artHydrated) return;
            artHydrated = true;
            var tx, store, cur, found = [];
            try { tx = db.transaction(ART_STORE, "readonly"); store = tx.objectStore(ART_STORE); } catch (e) { return; }
            cur = store.openCursor();
            cur.onsuccess = function () {
                var c = cur.result;
                if (c) { found.push({ url: c.key, rec: c.value }); c.continue(); return; }
                found.sort(function (a, b) { return ((b.rec && b.rec.t) || 0) - ((a.rec && a.rec.t) || 0); });
                found.forEach(function (e, i) {
                    /* A picture kept from an older list is a picture of a show
                       the app may not even open on any more: it goes. */
                    if (i >= ART_MAX || Date.now() - ((e.rec && e.rec.t) || 0) > ART_TTL) { artDrop(e.url); return; }
                    if (e.rec && e.rec.blob) {
                        if (artUrls[e.url]) artRevoke(e.url);
                        try { artUrls[e.url] = global.URL.createObjectURL(e.rec.blob); } catch (err) {}
                    }
                });
            };
        });
    }
    /* A picture that has just been fetched for the wall is kept for next time,
       as the host sent it: full resolution, one copy. A fetch that fails (the
       network is not up yet at a start, a timeout) is asked for again the next
       time the title comes round, rather than that host being written off. */
    /* Keep at most ART_MAX pictures: the oldest (by stored time) go, so the store never grows past
       what artHydrate keeps at start-up. */
    function artEvict(db) {
        var found = [], cur;
        try { cur = db.transaction(ART_STORE, "readonly").objectStore(ART_STORE).openCursor(); } catch (e) { return; }
        cur.onsuccess = function () {
            var c = cur.result;
            if (c) { found.push({ url: c.key, t: (c.value && c.value.t) || 0 }); c.continue(); return; }
            if (found.length <= ART_MAX) return;
            found.sort(function (a, b) { return a.t - b.t; });
            found.slice(0, found.length - ART_MAX).forEach(function (e) { artDrop(e.url); });
        };
    }
    function artKeep(url) {
        /* Already drawn from a kept copy: do not fetch it again. An address with a token (Plex) is never
           kept: the token would be stored as the picture's key in the screen's storage. */
        if (!url || !/^https?:/i.test(url) || hasToken(url) || artUrls["!" + url] || artUrls[url]) return;
        artUrls["!" + url] = true;
        artOpenDb(function (db) {
            if (!db) return;
            /* Not from the HTTP cache: the wall has just shown this picture as an
               <img>, and that copy is cached without the headers a read needs, so a
               plain fetch of the same address is refused by the browser itself - which
               is what made it look as if the host refused to be read. */
            global.fetch(url, { cache: "no-store" }).then(function (r) { return r.ok ? r.blob() : null; }).then(function (b) {
                if (!b) throw new Error("no picture");
                if (b.size > 2 * 1024 * 1024) throw new Error("picture too large");
                try { db.transaction(ART_STORE, "readwrite").objectStore(ART_STORE).put({ blob: b, t: Date.now() }, url); } catch (e) {}
                artEvict(db);
                /* Drawn from the store from now on, without asking the host again. */
                if (!artUrls[url]) { try { artUrls[url] = global.URL.createObjectURL(b); } catch (e) {} }
            })["catch"](function () { delete artUrls["!" + url]; });
        });
    }
    /* The picture to draw: the one on the screen if it is there, its address otherwise. */
    function artLook(url) { return (url && artUrls[url]) || ""; }
    /* One picture per app, and its name kept: an app's first backdrop is written
       down here, so the wall can have it the moment that app takes the focus -
       before its shelf has even been asked for. */
    function artFirst(appId) {
        var rec;
        try { rec = JSON.parse(global.localStorage.getItem("apl.art.first." + appId) || "null"); } catch (e) { return ""; }
        /* Six hours, like the list the address came from: an app whose shelf has
           been refreshed since opens on whatever it shows now. The picture itself
           is dropped by artHydrate; this is what stops a stale address being used
           while the new one is on its way. */
        if (!rec || !rec.u || Date.now() - (rec.t || 0) > ART_TTL) return "";
        return rec.u;
    }
    function artRemember(appId, url, index) {
        if (!appId || !url || !/^https?:/i.test(url) || hasToken(url)) return;   // a data: picture is not an address to keep; a tokened one is never written down
        try { global.localStorage.setItem("apl.art.first." + appId, JSON.stringify({ u: url, t: Date.now(), i: index || 0 })); } catch (e) {}
    }
    /* Which title of the shelf that picture is: the wall opens on it rather than on
       the first one, so the picture does not change back a moment later. */
    function artFirstIndex(appId) {
        var rec;
        try { rec = JSON.parse(global.localStorage.getItem("apl.art.first." + appId) || "null"); } catch (e) { return 0; }
        if (!rec || Date.now() - (rec.t || 0) > ART_TTL) return 0;
        return rec.i || 0;
    }

    APL.artCache = { look: artLook, keep: artKeep, first: artFirst, firstIndex: artFirstIndex, remember: artRemember };
    setTimeout(artHydrate, 0);

    /* 8 s: a fetch that never answers used to leave the shelf's
       `inflight` promise pending for ever, so the shelf never loaded
       again until a restart. The timeout rejects, which clears
       `inflight` (itemsFor) and `idsAsked` (getIds) through their
       rejection handlers. AbortController where the screen has it
       (Tizen 6/7 do); without it the fetch runs as before, with no
       timeout — AbortSignal.timeout() is not used, it needs a newer
       Chromium than the screens have. */
    /* TMDB answers 429 when too many calls arrive at once: a refusal is remembered for 5 minutes per host,
       so the calls that follow do not keep hammering it (and do not burn the key's quota). */
    var RATE_LIMIT_MS = 5 * 60 * 1000, rateLimitedUntil = {};
    function rateHost(url) { var m = /^https?:\/\/([^\/]+)/.exec(String(url || "")); return m ? m[1].toLowerCase() : ""; }
    function getJson(url) {
        var host = rateHost(url);
        if (host && rateLimitedUntil[host] && Date.now() < rateLimitedUntil[host]) return Promise.reject(new Error("HTTP 429 (cached)"));
        function bad(r) {
            if (r.status === 429 && host) rateLimitedUntil[host] = Date.now() + RATE_LIMIT_MS;
            throw new Error("HTTP " + r.status);
        }
        if (typeof global.AbortController === "undefined") {
            return global.fetch(url).then(function (r) {
                if (!r.ok) bad(r);
                return r.json();
            });
        }
        var c = new global.AbortController();
        var t = setTimeout(function () { try { c.abort(); } catch (e) {} }, 8000);
        return global.fetch(url, { signal: c.signal }).then(function (r) {
            clearTimeout(t);
            if (!r.ok) bad(r);
            return r.json();
        }, function (e) { clearTimeout(t); throw e; });
    }
    /* No more than n requests at once: a shelf used to ask TMDB for every title's rating, logo and age
       rating in one go, which is what earned the 429s. The results keep their order. */
    function mapLimit(list, n, fn) {
        var out = [], i = 0;
        function next() {
            if (i >= list.length) return Promise.resolve(out);
            var batch = list.slice(i, i + n), at = i;
            i += n;
            return Promise.all(batch.map(function (r, j) { return fn(r, at + j); })).then(function (res) {
                res.forEach(function (v, j) { out[at + j] = v; });
                return next();
            });
        }
        return next();
    }
    /* A title's ids never change: one request each, however many ask. Its rating and its fanart.tv picture
       each asked TMDB for the same ids, so every series on the Top Shelf was looked up twice. */
    var idsAsked = {};
    function getIds(url) {
        if (!idsAsked[url]) idsAsked[url] = getJson(url).then(null, function (e) { delete idsAsked[url]; throw e; });
        var askedKeys = Object.keys(idsAsked);
        while (askedKeys.length > 256) delete idsAsked[askedKeys.shift()];
        return idsAsked[url];
    }

    var TMDB = "https://api.themoviedb.org/3";
    var IMG = "https://image.tmdb.org/t/p/";
    /* The full-screen pictures' size: TMDB's own on a page drawn in 4K (LG, js/webos.js sets APL_HIRES),
       where a 780 or 1280 px wide picture showed its title logo blurred; Samsung keeps its sizes. */
    function big(size) { return global.APL_HIRES ? "original" : size; }
    /* The same TMDB picture at a smaller one of its sizes, never a bigger one: w300 for a blur or a sample,
       w1280 for a card. Drawing a 4K "original" into a 192 x 108 blur made the page decode all of it on its
       own thread, 0.4 s at a time on an LG G5 while the focus moved. Other hosts are left as they are. */
    var SIZES = ["w45", "w92", "w154", "w185", "w300", "w342", "w500", "w780", "w1280", "original"];
    APL.artSize = function (url, size) {
        var m = /^(https?:\/\/image\.tmdb\.org\/t\/p\/)([a-z0-9]+)(\/.+)$/.exec(String(url || ""));
        if (!m || SIZES.indexOf(m[2]) <= SIZES.indexOf(size) || SIZES.indexOf(size) < 0) return url;
        return m[1] + size + m[3];
    };

    /* Fanart.tv (free key): textless HD background and title logo, when available. */
    var FANART = "https://webservice.fanart.tv/v3/";
    function fanart(r) {
        if (!KEYS.fanart) return Promise.resolve(null);
        var idP = r._kind === "movie" ? Promise.resolve({ path: "movies/" + r.id })
            : getIds(TMDB + "/tv/" + r.id + "/external_ids?api_key=" + encodeURIComponent(KEYS.tmdb))
                .then(function (x) { return x.tvdb_id ? { path: "tv/" + x.tvdb_id } : null; });
        return idP.then(function (id) {
            if (!id) return null;
            return getJson(FANART + id.path + "?api_key=" + encodeURIComponent(KEYS.fanart)).then(function (f) {
                var bgs = (f.moviebackground || f.showbackground || []).filter(function (b) { return !b.lang || b.lang === "" || b.lang === "00"; });
                var bg = (bgs.length ? bgs : (f.moviebackground || f.showbackground || []))[0];
                return { bg: bg ? bg.url : null };
            });
        }).catch(function () { return null; });
    }

    function ratingOf(r) {
        return (r.vote_count || 0) >= MIN_VOTES && r.vote_average ? Math.round(r.vote_average * 10) / 10 : null;
    }
    /* The real IMDb rating, from Stremio's public service. A title that is too recent doesn't have one yet. */
    var CINEMETA = "https://v3-cinemeta.strem.io/meta/";
    function imdbRating(kindOf, imdbId) {
        return getJson(CINEMETA + (kindOf === "tv" ? "series" : "movie") + "/" + imdbId + ".json").then(function (j) {
            var n = parseFloat(j.meta && j.meta.imdbRating);
            return n > 0 ? n : null;
        }).catch(function () { return null; });
    }
    /* The rating of a TMDB result: IMDb if there is one, else TMDB. */
    function noteFor(r, imdbId) {
        var other = { rating: ratingOf(r), ratingFrom: "TMDB" };
        var id = imdbId ? Promise.resolve(imdbId) : getIds(TMDB + "/" + r._kind + "/" + r.id + "/external_ids?api_key=" + encodeURIComponent(KEYS.tmdb)).then(function (x) { return x.imdb_id; });
        return id.then(function (i) { return i ? imdbRating(r._kind, i) : null; }).then(function (n) {
            return n ? { rating: n, ratingFrom: "IMDb" } : other;
        }, function () { return other; });
    }
    /* "★ 7.8 IMDb" (with a decimal comma in French and Polish) */
    function noteOf(item) { return item.rating ? "★ " + item.rating.toFixed(1).replace(".", APL.lang === "fr" || APL.lang === "pl" || APL.lang === "tr" || APL.lang === "pt" ? "," : ".") + " " + (item.ratingFrom || "TMDB") : ""; }
    /* "★ 7.8 IMDb · 2025 · TV Show" */
    function metaOf(item) {
        var type = item.type === "tv" ? APL.t("TV Show") : item.type === "movie" ? APL.t("content|Movie") : item.type;
        return [noteOf(item), item.year, type].filter(Boolean).join(" · ");
    }

    /* Background of each result (Fanart.tv if it has one, else TMDB), its title and its rating. */
    function decorate(list) {
        return mapLimit(list, 4, function (r) {
            return Promise.all([fanart(r), noteFor(r)]).then(function (both) {
                var fa = both[0] || {};
                return {
                    bg: fa.bg || IMG + big("w1280") + r.backdrop_path,
                    bgSmall: fa.bg ? fa.bg.replace("/fanart/", "/preview/") : IMG + "w300" + r.backdrop_path,   // enlarged = blurred, for the grid
                    card: IMG + "w780" + r.backdrop_path,
                    title: r.title || r.name || "",
                    overview: String(r.overview || "").slice(0, 400),   // shown under the title in full screen (#56)
                    rating: both[1].rating,
                    ratingFrom: both[1].ratingFrom,
                    year: String(r.release_date || r.first_air_date || "").substr(0, 4),
                    type: r._kind === "tv" ? "tv" : "movie"                // translated when shown (metaOf): kept 6 h, the language may change
                };
            });
        });
    }

    function top(results, n) {
        return results.filter(function (r) { return r.backdrop_path; })
            .sort(function (a, b) { return (b.popularity || 0) - (a.popularity || 0); })
            .slice(0, n || 8);
    }
    function kind(k) { return function (r) { r._kind = r._kind || k; return r; }; }

    /* ---------- all audiences only (LG: APL.platform.allAges, js/webos.js) ----------
       What the Top Shelf recommends (popular on a service, trending, anime) is then only for all ages: every
       rating TMDB knows for it, in the screen's country and in the big ones (US, UK, Germany, France), is
       Tous publics, U, G, PG, FSK 0 or 6. Nothing rated -10, -12, PG-13, 12A, FSK 12 and above, nothing with no
       rating. The same rule as APL TV's screen saver (its js/meta.js, allAges). */
    var ALL_AGES = !!(APL.platform && APL.platform.allAges);
    /* Family Friendly (pref shelfFamily, per profile, on unless turned off): on every screen, What's Popular
       leaves out what is for adults - films and series rated 16 and above (or not rated), music videos and
       age-restricted videos on YouTube, explicit videos on Dailymotion. Asked on 2 December: YouTube's
       trending in France is full of music videos whose thumbnails were not for a living room. LG keeps its
       stricter rule (all ages, under 10) at all times. */
    function family() { return ALL_AGES || APL.sys.pref("shelfFamily") !== false; }
    var AGES = { G: 0, U: 0, TP: 0, AL: 0, KT: 0, T: 0, L: 0, APTA: 0, A: 0, "TV-Y": 0, "TV-G": 0, C: 0,
                 PG: 8, "TV-Y7": 7, C8: 8, "TV-PG": 10, "PG-13": 13, "TV-14": 14, "14A": 14, "12A": 12, R: 17, "TV-MA": 17,
                 "NC-17": 18, "18A": 18, R18: 18, X: 18, VM14: 14, VM18: 18 };
    var UNRATED = /^(NR|N\/A|NA|UNRATED|NOT RATED|-|EXEMPT|E)$/i;
    function minAge(cc, v) {
        var up = String(v || "").toUpperCase().trim(), n = parseInt(up.replace(/^M\//, "").replace(/\D/g, ""), 10);
        if (!up || UNRATED.test(up)) return -1;
        if (AGES[up] !== undefined) return cc === "CA" && up === "R" ? 18 : AGES[up];
        return isNaN(n) ? -1 : n;
    }
    var RELEASE_ORDER = [3, 2, 4, 5, 1, 6];          // the cinema release's rating first, then the others
    function ageOk(r) {
        if (r.adult) return Promise.resolve(false);
        var path = r._kind === "tv" ? "/tv/" + r.id + "/content_ratings" : "/movie/" + r.id + "/release_dates";
        return getJson(TMDB + path + "?api_key=" + encodeURIComponent(KEYS.tmdb)).then(function (j) {
            var by = {};
            (j.results || []).forEach(function (x) {
                var v = x.rating || "", rank = 99;
                (x.release_dates || []).forEach(function (d) {
                    var k = RELEASE_ORDER.indexOf(d.type);
                    if (k < 0) k = 9;
                    if (d.certification && k < rank) { rank = k; v = d.certification; }
                });
                by[x.iso_3166_1] = v;
            });
            var worst = -1;
            ["US", "GB", "DE", "FR", REGION].forEach(function (cc) { if (by[cc]) worst = Math.max(worst, minAge(cc, by[cc])); });
            return worst >= 0 && worst < (ALL_AGES ? 10 : 16);
        }).catch(function () { return false; });
    }
    /* The most popular ones, or on LG the most popular for all audiences (more are looked at: few are) */
    function pick(results, n) {
        if (!family()) return Promise.resolve(top(results, n));
        /* Only the 8 most popular are checked (before: 30 at once): an age rating is one TMDB call per
           title, and a shelf that needs more than the first 8 to fill up is rare enough to show fewer. */
        var many = top(results, 8);
        return mapLimit(many, 3, ageOk).then(function (ok) {
            return many.filter(function (r, i) { return ok[i]; }).slice(0, n || 8);
        });
    }

    /* Popular movies and series on a service (Netflix, Prime Video…) in the screen's country. */
    function tmdb(providerId) {
        var common = "api_key=" + encodeURIComponent(KEYS.tmdb) + "&language=" + (APL.contentLocale || APL.locale) + "&watch_region=" + REGION +
                     "&with_watch_providers=" + encodeURIComponent(providerId) + "&sort_by=popularity.desc";
        return Promise.all([
            getJson(TMDB + "/discover/tv?" + common).catch(function () { return { results: [] }; }),
            getJson(TMDB + "/discover/movie?" + common).catch(function () { return { results: [] }; })
        ]).then(function (res) {
            return pick((res[0].results || []).map(kind("tv")).concat((res[1].results || []).map(kind("movie")))).then(decorate);
        });
    }

    /* Trending titles of the week, all services (movie and series websites). */
    function trending() {
        return getJson(TMDB + "/trending/all/week?api_key=" + encodeURIComponent(KEYS.tmdb) + "&language=" + (APL.contentLocale || APL.locale)).then(function (j) {   // the TV's language, like the others (#56: Nuvio in English)
            return pick((j.results || []).filter(function (r) { return r.media_type === "movie" || r.media_type === "tv"; })
                .map(function (r) { r._kind = r.media_type; return r; })).then(decorate);
        });
    }

    /* Popular Japanese anime (anime websites and apps). */
    function anime() {
        var q = "api_key=" + encodeURIComponent(KEYS.tmdb) + "&language=" + (APL.contentLocale || APL.locale) + "&with_genres=16&with_original_language=ja&sort_by=popularity.desc";
        return Promise.all([
            getJson(TMDB + "/discover/tv?" + q).catch(function () { return { results: [] }; }),
            getJson(TMDB + "/discover/movie?" + q).catch(function () { return { results: [] }; })
        ]).then(function (res) {
            return pick((res[0].results || []).map(kind("tv")).concat((res[1].results || []).map(kind("movie")))).then(decorate);
        });
    }

    /* Music: Top albums in the screen's country, live (Apple's official feed, no key). */
    var MUSIC_KEYS = { applemusic: 1, spotify: 1, deezer: 1, amazonmusic: 1, youtubemusic: 1, tidal: 1, qobuz: 1 };
    function appleCharts() {
        var path = "/api/v2/" + REGION.toLowerCase() + "/music/most-played/12/albums.json";
        return getJson("https://rss.marketingtools.apple.com" + path)
            .catch(function () { return getJson("https://rss.applemarketingtools.com" + path); })
            .then(function (j) {
                return ((j.feed && j.feed.results) || []).map(function (a) {
                    var art = String(a.artworkUrl100 || "");
                    if (!art) return null;
                    return {
                        bg: art.replace(/\/\d+x\d+[a-z]*\.(jpg|png)$/i, "/1600x1600bb.jpg"),
                        bgSmall: art.replace(/\/\d+x\d+[a-z]*\.(jpg|png)$/i, "/300x300bb.jpg"),
                        logo: null,
                        title: a.name || "",
                        sub: (a.artistName ? a.artistName + " · " : "") + APL.t("Top albums")
                    };
                }).filter(Boolean);
            });
    }

    /* YouTube: trending videos in the screen's country (cat = category, e.g. "10" for music). */
    function youtube(cat) {
        var fam = family();
        var url = "https://www.googleapis.com/youtube/v3/videos?part=snippet" + (fam ? ",contentDetails" : "") + "&chart=mostPopular&maxResults=" +
                  (fam ? 30 : 10) + "&regionCode=" + REGION + (cat ? "&videoCategoryId=" + cat : "") + "&key=" + encodeURIComponent(KEYS.youtube);
        return getJson(url).then(function (j) {
            return (j.items || []).filter(function (v) {
                if (!fam) return true;
                var r = v.contentDetails && v.contentDetails.contentRating;
                return !(r && r.ytRating) && v.snippet && v.snippet.categoryId !== "10";
            }).slice(0, 10).map(function (v) {
                var sn = v.snippet || {};
                if (!sn.title) return null;
                var t = sn.thumbnails || {};
                var best = t.maxres || t.standard || t.high;
                return best ? { bg: best.url, bgSmall: (t.medium || t.default || best).url, logo: null, title: sn.title, sub: sn.channelTitle } : null;
            }).filter(Boolean);
        });
    }

    /* TizenTube: the latest videos of the channels chosen in Settings (their @handles), newest first, a few from
       each so one channel does not take the wall. Two requests per channel (its uploads list, then the videos), on
       the key's daily quota: cached for 3 hours. A handle that is not found is skipped. */
    function myChannels() {
        var list = APL.sys.pref("ytChannels") || [], per = Math.max(1, Math.min(3, Math.ceil(24 / Math.max(1, list.length))));
        return Promise.all(list.map(function (h) {
            h = String(h || "").replace(/^@/, "");
            if (!h) return [];
            return getJson("https://www.googleapis.com/youtube/v3/channels?part=contentDetails&forHandle=" + encodeURIComponent("@" + h) + "&key=" + encodeURIComponent(KEYS.youtube)).then(function (c) {
                var up = c.items && c.items[0] && c.items[0].contentDetails.relatedPlaylists.uploads;
                if (!up) return [];
                return getJson("https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=" + per + "&playlistId=" + up + "&key=" + encodeURIComponent(KEYS.youtube)).then(function (p) {
                    return (p.items || []).map(function (v) {
                        var sn = v.snippet || {}, t = sn.thumbnails || {}, best = t.maxres || t.standard || t.high;
                        return best && sn.title !== "Private video" && sn.title !== "Deleted video" ? { bg: best.url, bgSmall: (t.medium || t.default || best).url, logo: null,
                            title: sn.title, sub: sn.videoOwnerChannelTitle || sn.channelTitle || "", at: sn.publishedAt || "" } : null;
                    }).filter(Boolean);
                });
            }).catch(function () { return []; });
        })).then(function (lists) {
            var all = [].concat.apply([], lists);
            all.sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
            return all.slice(0, 16);
        });
    }

    /* Games: Steam top sellers in the screen's country (no key). Background = a screenshot of the game at
       1920×1080, title = the game's official logo (else its name). */
    var STEAM_CDN = "https://cdn.akamai.steamstatic.com/steam/apps/";
    var STEAM_LANG = APL.lang === "fr" ? "french" : APL.lang === "pl" ? "polish" : APL.lang === "tr" ? "turkish" : APL.lang === "pt" ? "brazilian" : "english";       // language of the genres
    function games() {
        return getJson("https://store.steampowered.com/api/featuredcategories?cc=" + REGION + "&l=" + STEAM_LANG).then(function (j) {
            var seen = {}, list = [];
            ((j.top_sellers && j.top_sellers.items) || []).concat((j.new_releases && j.new_releases.items) || []).forEach(function (g) {
                if (!g || g.type !== 0 || seen[g.id] || /steam deck|valve index|steam controller/i.test(g.name || "")) return;
                seen[g.id] = 1; list.push(g);
            });
            return Promise.all(list.slice(0, 8).map(function (g) {
                return getJson("https://store.steampowered.com/api/appdetails?appids=" + g.id + "&cc=" + REGION + "&l=" + STEAM_LANG).then(function (d) {
                    var x = d && d[g.id] && d[g.id].success && d[g.id].data;
                    var shot = x && x.screenshots && x.screenshots[0];
                    if (!shot) return null;
                    var genres = (x.genres || []).slice(0, 2).map(function (z) { return z.description; }).join(" · ");
                    return { bg: shot.path_full, bgSmall: shot.path_thumbnail || shot.path_full, logo: STEAM_CDN + g.id + "/logo.png",
                             title: g.name, sub: (genres ? genres + " · " : "") + APL.t("Steam top sellers") };
                }).catch(function () { return null; });
            })).then(function (r) { return r.filter(Boolean); });
        });
    }

    /* Xbox Game Pass: popular Game Pass games (no key), with their large official
       textless picture. The "popular" list, else the whole console catalogue. */
    var GAMEPASS_LISTS = ["eab7757c-ff70-45af-bfa6-79d3cfb2bf81", "f6f1f99f-9b49-4ccd-b3bf-4d9767a77f5e"];
    function gamepass() {
        function ids(list) {
            return getJson("https://catalog.gamepass.com/sigls/v2?id=" + list + "&language=" + APL.locale.toLowerCase() + "&market=" + REGION).then(function (arr) {
                var r = (arr || []).filter(function (x) { return x && x.id; }).map(function (x) { return x.id; }).slice(0, 10);
                if (!r.length) throw new Error("empty list");
                return r;
            });
        }
        return ids(GAMEPASS_LISTS[0]).catch(function () { return ids(GAMEPASS_LISTS[1]); }).then(function (r) {
            return getJson("https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=" + r.join(",") +
                           "&market=" + REGION + "&languages=" + APL.locale.toLowerCase() + "&MS-CV=APLLauncher.1");
        }).then(function (j) {
            return (j.Products || []).map(function (p) {
                var lp = (p.LocalizedProperties || [])[0] || {}, imgs = lp.Images || [];
                function pick(purpose) { for (var i = 0; i < imgs.length; i++) if (imgs[i].ImagePurpose === purpose) return imgs[i]; return null; }
                var hero = pick("SuperHeroArt") || pick("TitledHeroArt") || pick("Screenshot");
                if (!hero || !hero.Uri) return null;
                var url = (hero.Uri.indexOf("//") === 0 ? "https:" : "") + hero.Uri;
                return { bg: url + "?w=1920&q=85", bgSmall: url + "?w=320&q=70", logo: null,
                         title: lp.ProductTitle || "", sub: "Xbox Game Pass" };
            }).filter(Boolean);
        });
    }

    /* Consoles: a Home tile for an input with its device chosen (Switch 2, PS5, Xbox, Steam Deck…) shows the games
       of the moment on that console, from each maker's own store, with no key and no account:
         PS5, PS4          the PlayStation Store's best sellers of the last 30 days, in the screen's country, with
                           each game's wide background art (else a screenshot) and its logo
         Switch 2, Switch  Nintendo's European eShop sorted by popularity (games out, or out within 45 days)
         Xbox (Series, One) Game Pass's most popular games (gamepass above)
         Steam Deck, Steam Machine, ROG Ally, Legion Go, PC: Steam's top sellers (games above)
       The older and retro consoles (PS3, PS2, Wii U, Wii, Xbox 360, Sega, Atari…) have no store left to ask:
       their tile keeps its own picture. The PlayStation app (Remote Play, PS Plus) shows the PS5's.
       The store's own web requests: one that changes gives no list, and then a few big games of the Switch 2 and
       the PS5 chosen by hand, with their official store pictures, stand in. */
    var CONSOLES = {
        switch2: { name: "Nintendo Switch 2", eshop: "BEE" }, "switch": { name: "Nintendo Switch", eshop: "HAC" },
        ps5: { name: "PS5", store: "PS5" }, ps4: { name: "PS4", store: "PS4" },
        xbox: { name: "Xbox", gamepass: 1 }, xboxseries: { name: "Xbox Series X|S", gamepass: 1 }, xboxone: { name: "Xbox One", gamepass: 1 },
        steamdeck: { name: "Steam Deck" }, steammachine: { name: "Steam Machine" }, rogally: { name: "ROG Ally" }, legiongo: { name: "Legion Go" },
        pc: { name: "PC" }
    };
    var NINTENDO = "https://assets.nintendo.com/image/upload/", PLAYSTATION = "https://gmedia.playstation.com/is/image/SIEPDC/";
    var PICKED = {
        switch2: [
            ["The Legend of Zelda: Ocarina of Time", "70010000130792/9fb8faf644291a8398e43eadab602842d21c6b80537f71be0462685f52605c51"],
            ["Pokémon Pokopia", "70010000107421/2045c3f67f865d333b1995562ad6b2894473b8a869e4c8efa01572539ec86019"],
            ["Mario Kart World", "70010000095431/b8ca3bbb06f7a4149bea701e6764ed302b9ec0b41b3d7137d52eddb6ed05d704"],
            ["Donkey Kong Bananza", "70010000096809/c111819ae2b07f446ab92d64c8d37e9ef8e541e30b687121fa6d5976096b61f9"],
            ["Metroid Prime 4: Beyond", "70010000104849/89135935439ee6c3125ed070b578dbf11d352afa8af0f1efec0f9fb150e856e8"],
            ["Kirby Air Riders", "70010000103775/23e7a16efe6b022a2e7b3922dc9648759ca6d2a47fbc4ee8c65b4b396564524a"],
            ["Pokémon Legends: Z-A", "70010000099365/5d23a0f34b2c8f5a9c22724692d58360e6313671a949663caf10017b59cb3a05"],
            ["Hyrule Warriors: Age of Imprisonment", "70010000103459/6c233749c2311251c1df347f5e46016b95c293d1568e1196b44d6712dcfae308"],
            ["The Legend of Zelda: Ocarina of Time", "70010000130792/2e76ea7cb3eb833a0cbe8c9b016b28b3a7ef95838b66c1eaced1c0db7747dd37"]
        ],
        ps5: [
            ["Grand Theft Auto VI", "grand-theft-auto-vi-screenshot-10-en-06may25"],
            ["Ghost of Yōtei", "ghost-of-yotei-screenshot-02-en-04sep26"],
            ["Marvel's Wolverine", "marvels-wolverine-overview-background-desktop-01-en-14aug26"],
            ["Death Stranding 2: On the Beach", "death-stranding-2-screenshot-05-en-10mar25"],
            ["Ghost of Tsushima", "ghost-of-tsushima-directors-cut-screenshot-05-en-22jun21"],
            ["Saros", "saros-screenshot-04-en-14feb25"],
            ["Astro Bot", "Astro-Bot-key-features-screenshot-02-en-24may24"],
            ["Grand Theft Auto VI", "grand-theft-auto-vi-screenshot-08-en-06may25"],
            ["Ghost of Tsushima", "ghost-of-tsushima-directors-cut-screenshot-01-en-22jun21"]
        ]
    };
    function picked(key) {
        var c = CONSOLES[key], wide = global.APL_HIRES ? 3840 : 1920;
        if (!PICKED[key]) return null;
        return PICKED[key].map(function (g) {
            var bg = key === "ps5" ? PLAYSTATION + g[1] + "?wid=" + wide + "&hei=" + wide * 9 / 16 + "&fit=crop" : NINTENDO + "c_fill,w_" + wide + ",ar_16:9/f_auto/q_auto/store/software/switch2/" + g[1];
            var small = key === "ps5" ? PLAYSTATION + g[1] + "?wid=320&hei=180&fit=crop" : NINTENDO + "c_fill,w_320,ar_16:9/f_auto/q_auto/store/software/switch2/" + g[1];
            return { bg: bg, bgSmall: small, logo: null, title: g[0], sub: c.name };
        });
    }
    function outOn(day) {
        var d = new Date(String(day).slice(0, 10) + "T12:00:00Z");
        return isNaN(d.getTime()) ? "" : APL.t("Out {date}", { date: d.getUTCDate() + " " + APL.t(MONTHS[d.getUTCMonth()]) });
    }

    /* PlayStation Store: the request its own pages make for "All games" sorted by Best Selling, one console. The
       store of the screen's language and country (fr-FR), else the English one of that country, else the US one. */
    var PS_GRID = "https://web.np.playstation.com/api/graphql/v1/op?operationName=categoryGridRetrieve";
    var PS_QUERY = "88c0b9a1273c6d320c51cd73e390924e21ae28bf09f01cde8b84b1034b16cd03", PS_ALL_GAMES = "28c9c2b2-cecc-415c-9a08-482a605cb104";
    function psStore(c) {
        var vars = { id: PS_ALL_GAMES, pageArgs: { size: 16, offset: 0 }, sortBy: { name: "sales30", isAscending: false }, filterBy: ["targetPlatforms:" + c.store], facetOptions: [] };
        var url = PS_GRID + "&variables=" + encodeURIComponent(JSON.stringify(vars)) + "&extensions=" + encodeURIComponent(JSON.stringify({ persistedQuery: { version: 1, sha256Hash: PS_QUERY } }));
        var wide = global.APL_HIRES ? 3840 : 1920;
        var locales = [String(APL.lang || "en").slice(0, 2) + "-" + REGION, "en-" + REGION, "en-US"].filter(function (l, i, a) { return a.indexOf(l) === i; });
        function ask(i) {
            if (i >= locales.length) return Promise.reject(new Error("no list"));
            return global.fetch(url, { headers: { "x-psn-store-locale-override": locales[i], "content-type": "application/json" } }).then(function (r) {
                if (!r.ok) throw new Error("HTTP " + r.status);
                return r.json();
            }).then(function (j) {
                var list = (j && j.data && j.data.categoryGridRetrieve && j.data.categoryGridRetrieve.concepts) || [];
                if (list.length < 3) throw new Error("too few");
                return list;
            }).catch(function () { return ask(i + 1); });
        }
        return ask(0).then(function (list) {
            return list.map(function (g) {
                var media = g.media || [];
                function pick(role) { for (var i = 0; i < media.length; i++) if (media[i].role === role && media[i].type === "IMAGE" && media[i].url) return media[i].url; return ""; }
                var art = pick("BACKGROUND_LAYER_ART") || pick("SCREENSHOT"), logo = pick("LOGO");
                if (!art || !g.name) return null;
                return { bg: art + "?w=" + wide, bgSmall: art + "?w=320", logo: logo ? logo + "?w=" + (global.APL_HIRES ? 1200 : 640) : null,
                         title: g.name, sub: APL.t("Trending on {console}", { console: c.name }) };
            }).filter(Boolean);
        });
    }

    /* Nintendo's European eShop: its own search, sorted by popularity. Its 16:9 pictures come 500 pixels wide;
       the same picture is there at 1600 (a size it lacks is skipped by the Top Shelf, launcher.js). */
    var ESHOP_LANGS = { fr: "fr", de: "de", es: "es", it: "it", nl: "nl", pt: "pt" };
    function eshop(c) {
        var lang = ESHOP_LANGS[String(APL.lang || "").slice(0, 2)] || "en";
        var q = "type:GAME AND playable_on_txt:" + c.eshop + " AND date_from:[* TO NOW+45DAYS]";
        return getJson("https://searching.nintendo-europe.com/" + lang + "/select?q=*&fq=" + encodeURIComponent(q) +
                       "&sort=" + encodeURIComponent("popularity asc") + "&rows=16&wt=json&fl=title,image_url_h16x9_s,date_from").then(function (j) {
            var now = Date.now(), wide = global.APL_HIRES ? 1920 : 1600;
            var list = ((j && j.response && j.response.docs) || []).map(function (g) {
                var pic = g.image_url_h16x9_s || "";
                if (!pic || !g.title) return null;
                var big = pic.replace(/_image500w\.(png|jpe?g)$/i, "_image1600w.$1").replace(/\/w_500\//, "/w_" + wide + "/");
                var out = g.date_from && Date.parse(g.date_from) > now;
                return { bg: big, bgSmall: pic, logo: null, title: String(g.title).trim(),
                         sub: out ? outOn(g.date_from) + " · " + c.name : APL.t("Trending on {console}", { console: c.name }) };
            }).filter(Boolean);
            if (list.length < 3) throw new Error("too few");
            return list;
        });
    }

    function consoleGames(key) {
        var c = CONSOLES[key];
        var live = c.store ? psStore(c) : c.eshop ? eshop(c) : c.gamepass ? gamepass() : games();
        return Promise.resolve(live).then(function (items) {
            if (!items || items.length < 3) throw new Error("too few");
            return items;
        }).catch(function () { return picked(key); });
    }

    /* Sport: next Ligue 1 and Champions League matches (TheSportsDB,
       free public key). Background = the match's picture, else a picture of the competition. */
    var SPORTSDB = "https://www.thesportsdb.com/api/v1/json/123/";
    /* In Brazil: the Brasileirão and the Libertadores (TheSportsDB 4351 and 4501), then the Champions League */
    function leagues() {
        return REGION === "BR" ? [{ id: 4351, name: "Brasileirão" }, { id: 4501, name: "Libertadores" }, { id: 4480, name: APL.t("Champions League") }]
                               : [{ id: 4334, name: "Ligue 1" }, { id: 4480, name: APL.t("Champions League") }];
    }
    var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    function when(e) {
        var d = e.strTimestamp ? new Date(e.strTimestamp.replace(/\+00:00$/, "") + "Z") : null;
        if (!d || isNaN(d.getTime())) return e.dateEvent || "";
        var hh = ("0" + d.getHours()).slice(-2), mm = ("0" + d.getMinutes()).slice(-2);
        return APL.t("{weekday} {month} {day} · {time}", { weekday: APL.t(DAYS[d.getDay()]), month: APL.t(MONTHS[d.getMonth()]), day: d.getDate(), time: hh + ":" + mm });
    }
    function sports() {
        return Promise.all(leagues().map(function (L) {
            return Promise.all([
                getJson(SPORTSDB + "eventsnextleague.php?id=" + L.id).catch(function () { return {}; }),
                getJson(SPORTSDB + "lookupleague.php?id=" + L.id).catch(function () { return {}; })
            ]).then(function (r) {
                var lg = ((r[1] && r[1].leagues) || [])[0] || {};
                var fan = [lg.strFanart1, lg.strFanart2, lg.strFanart3, lg.strFanart4].filter(Boolean);
                var events = ((r[0] && r[0].events) || []).slice(0, 5);
                var items = events.map(function (e, i) {
                    var bg = e.strThumb || e.strFanart || fan[i % (fan.length || 1)];
                    if (!bg) return null;
                    var title = e.strHomeTeam && e.strAwayTeam ? e.strHomeTeam + " – " + e.strAwayTeam : (e.strEvent || L.name);
                    return { bg: bg, bgSmall: bg, logo: lg.strLogo || null, title: title, sub: L.name + " · " + when(e) };
                }).filter(Boolean);
                if (!items.length && fan.length) items.push({ bg: fan[0], bgSmall: fan[0], logo: lg.strLogo || null, title: L.name, sub: APL.t("Upcoming matches") });
                return items;
            });
        })).then(function (r) {
            // The two competitions take turns
            var out = [], a = r[0] || [], b = r[1] || [];
            for (var i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) out.push(a[i]); if (b[i]) out.push(b[i]); }
            return out;
        });
    }

    /* Dailymotion: trending videos in the screen's country (no key). */
    function dailymotion() {
        var fam = family();
        return getJson("https://api.dailymotion.com/videos?fields=title,thumbnail_1080_url,thumbnail_240_url,owner.screenname,explicit" +
                       "&flags=no_live&sort=trending&country=" + REGION.toLowerCase() + "&localization=" + APL.locale.replace("-", "_") + "&limit=10" +
                       (fam ? "&family_filter=true" : "")).then(function (j) {
            return (j.list || []).filter(function (v) { return !fam || !v.explicit; }).map(function (v) {
                return v.thumbnail_1080_url ? { bg: v.thumbnail_1080_url, bgSmall: v.thumbnail_240_url || v.thumbnail_1080_url,
                                                logo: null, title: v.title || "", sub: v["owner.screenname"] || "Dailymotion" } : null;
            }).filter(Boolean);
        });
    }

    /* Smart Hub Preview: the rows an app publishes for Samsung's home (webapis.preview.setPreviewData),
       e.g. Plex's Continue Watching or Spotify's mixes. The user's own content, kept by Samsung's content
       service in its private folder: read as root through Vetro. The image URLs can carry the app's
       token (Plex): they stay on the screen and are never logged. */
    var HUB_DB = "/opt/usr/home/owner/apps_rw/com.samsung.tv.contentservicemanager/data/.preview.db";
    var HUB_TTL = 10 * 60 * 1000;
    var HUB_JOIN = " from tiles t join sections s on s._id = t.section_id join accelerators a on a._id = s.accelerator_id";
    var hubPackages = null, hubAt = 0;
    function hubPackage(app) { var m = /^([A-Za-z0-9]{10})[.]/.exec(app.id || ""); return m ? m[1] : null; }
    /* A value inside a SQL string: a quote in it ends the string, so ' becomes ''. */
    function sqlStr(s) { return "'" + String(s == null ? "" : s).replace(/'/g, "''") + "'"; }
    function hubSql(sql) {
        // Vetro doubles backslashes: none in these commands. Its answer is cut after a few KB.
        // The command runs inside double quotes in a shell: a " , $ , ` or \ in the SQL would break out
        // of them, so such a query is refused rather than run. The queries below never contain them.
        if (/["`$\\]/.test(sql)) return Promise.reject(new Error("bad SQL"));
        return APL.sys.exec("sqlite3 -readonly -json " + HUB_DB + " \"" + sql + "\" 2>/dev/null").then(function (r) {
            // Vetro not up yet (right after a full start): the bridge answers { ok: false } with no exit_code
            // rather than failing. That's not "no rows": it fails, so the list is read again in 15 s. A command
            // that ran and failed (no sqlite3, no preview database) has an exit_code: no rows, no retry loop.
            if (!r || (r.ok === false && r.exit_code === undefined)) throw new Error("Vetro not ready");
            var out = String(r.output || "").trim();
            return out ? JSON.parse(out) : [];
        });
    }
    /* The apps that have tiles (and how many), and the tiles of one app in the order Samsung shows them. */
    function hubApps() {
        return hubSql("select a.app_pkg_name pkg, count(*) n" + HUB_JOIN + " where t.image_url like 'http%' group by a.app_pkg_name");
    }
    function hubTiles(pkg, limit) {
        /* The package name comes from the database itself, but it is still checked against the same
           shape hubPackage reads it with (10 letters or digits): anything else asks for no tiles. */
        if (!/^[A-Za-z0-9]{10}$/.test(pkg || "")) return Promise.resolve([]);
        return hubSql("select s.title section, t.title, t.subtitle sub, t.image_url url, coalesce(t.action_play_url, t.action_click_url) link" + HUB_JOIN +
                      " where a.app_pkg_name = " + sqlStr(pkg) + " and t.image_url like 'http%'" +
                      " order by s.position, s._id, t.position, t._id limit " + Math.max(0, limit | 0));
    }
    /* Which apps have tiles: read once, then every 10 minutes. */
    var hubRetry = null;
    function refreshHub() {
        if (APL.sys.PREVIEW || Date.now() - hubAt < HUB_TTL) return;
        hubAt = Date.now();
        hubApps().then(function (rows) {
            var before = JSON.stringify(hubPackages);
            hubPackages = {};
            rows.forEach(function (r) { hubPackages[r.pkg] = true; });
            // The app in focus may already show something else: it gets its own rows now
            if (JSON.stringify(hubPackages) !== before && APL.onLiveSources) APL.onLiveSources();
        }, function () {
            // After a full start-up Vetro answers late: again in 15 s, without waiting for a focus change
            hubAt = 0;
            if (!hubRetry) hubRetry = setTimeout(function () { hubRetry = null; refreshHub(); }, 15000);
        });
    }
    /* The tiles' pictures are small: a larger one when the service has it. */
    function hubArt(url, w, h) {
        // Spotify album covers: the size is in the image id (b273 = 640 px, 82c1 = 2000 px)
        if (/^https:[/][/]i[.]scdn[.]co[/]image[/]ab67616d0000(b273|1e02)/.test(url)) return w > 1000 ? url.replace(/ab67616d0000(b273|1e02)/, "ab67616d000082c1") : url;
        // HBO Max (discomax CDN): the height is in the address (h=250), the picture is resized for any other
        if (/^https:[/][/]images[.]cdn[.]prd[.]api[.]discomax[.]com[/]/.test(url) && /[?&]h=[0-9]+/.test(url))
            return url.replace(/([?&]h=)[0-9]+/, "$1" + h).replace(/([?&]q=)[0-9]+/, "$185");
        // Any other address that carries its size (w=, width=, h=, height=): asked for the size of the wall
        if (/[?&](w|width|h|height)=[0-9]+/.test(url) && !/[/]photo[/]:[/]transcode[?]/.test(url)) {
            var asked = /[?&](?:w|width)=([0-9]+)/.exec(url), tall = /[?&](?:h|height)=([0-9]+)/.exec(url);
            if ((asked && +asked[1] < w) || (tall && +tall[1] < h))
                return url.replace(/([?&](?:w|width)=)[0-9]+/, "$1" + w).replace(/([?&](?:h|height)=)[0-9]+/, "$1" + h);
        }
        // Plex: 240×360 posters; the same transcode address gives the 16:9 artwork
        if (!/[/]photo[/]:[/]transcode[?]/.test(url) || !/%2Fthumb%2F/.test(url)) return url;
        return url.replace(/width=[0-9]+/, "width=" + w).replace(/height=[0-9]+/, "height=" + h)
                  .replace(/%2Fthumb%2F[0-9]+/, "%2Fart");
    }
    /* Spotify names the size in the image id: the larger sibling is tried and kept only if it loads. */
    var SCDN_UP = { "ab6761610000e5eb": "ab6761610000517f", "ab67706f00000002": "ab67706f00000003", "ab67706c0000da84": "ab67706c0000bebb" };
    function scdnBigger(url) {
        var m = /^(https:[/][/]i[.]scdn[.]co[/]image[/])(ab6761610000e5eb|ab67706f00000002|ab67706c0000da84)(.+)$/.exec(url || "");
        return m ? m[1] + SCDN_UP[m[2]] + m[3] : null;
    }
    function smartHub(pkg) {
        return hubTiles(pkg, 8).then(function (rows) {
            return rows.map(function (r) {
                return { hub: true, bg: hubArt(r.url, 1920, 1080), bgSmall: hubArt(r.url, 480, 270), logo: null, link: r.link || null,
                         title: r.title || "", sub: hubSection(r.section),
                         // Under the title (metaOf): an episode or artists, not a playlist's description
                         type: [r.sub && r.sub.length <= 48 ? r.sub : "", hubSection(r.section)].filter(Boolean).join(" · "),
                         _raw: r.url, _sub: r.sub || "" };
            });
        }).then(function (items) {
            return Promise.all(items.map(function (it) {
                var up = scdnBigger(it._raw);
                return up ? loadSize(up, 4000).then(function (w) { if (w >= 500) it.bg = up; return it; }) : it;
            }));
        }).then(function (items) {
            // Streaming apps publish small pictures: the title's own backdrop and logo from TMDB, when a key exists
            if (!KEYS.tmdb) return items;
            return Promise.all(items.map(function (it) {
                if (!it.title || /scdn[.]co|[/]photo[/]:[/]transcode/.test(it._raw || "")) return it;
                // "Continue Watching" tiles name an episode: the series can be in the subtitle, or before a dash/colon
                var names = [it.title, it._sub, it.title.split(/\s+[-–:]\s+/)[0]].filter(function (n, i, a) { return n && n.length <= 80 && a.indexOf(n) === i; });
                function tryName(i) {
                    if (i >= names.length) return Promise.resolve(it);
                    return searchArt(names[i], null, true).then(function (art) {
                        if (!art || !art.image) return tryName(i + 1);
                        it.bg = art.image.replace(/[/]w(780|1280)[/]/, "/" + big("w1280") + "/");
                        it.bgSmall = art.image.replace(/[/]w(780|1280)[/]/, "/w300/");
                        if (art.titled) { it.title = ""; return it; }
                        return logoArt(names[i], null, true).then(function (lg) { if (lg) it.logo = lg; return it; });
                    }, function () { return tryName(i + 1); });
                }
                return tryName(0);
            }));
        }).then(function (items) {
            // Last: load each picture once. One the CDN refuses at the larger size goes back to the address the app
            // published; one that stays small is marked, so the wall shows it fitted from its first frame.
            return Promise.all(items.map(measureArt));
        });
    }
    /* The width a picture loads at: 0 if it fails (or cannot be tried), -1 if it takes longer than ms (6 s by default). */
    function loadSize(url, ms) {
        return new Promise(function (ok) {
            if (!global.Image || !url) return ok(0);
            var img = new global.Image(), done = false, timer = null;
            function end(w) { if (done) return; done = true; clearTimeout(timer); img.onload = img.onerror = null; try { img.src = ""; } catch (e) {} ok(w); }
            img.onload = function () { end(img.naturalWidth || 0); };
            img.onerror = function () { end(0); };
            timer = setTimeout(function () { end(-1); }, ms || 6000);
            img.src = url;
        });
    }
    function measureArt(it) {
        return loadSize(it.bg).then(function (w) {
            if (w === 0 && it._raw && it._raw !== it.bg) {          // refused: the published picture
                it.bg = it.bgSmall = it._raw;
                return loadSize(it.bg);
            }
            return w;
        }).then(function (w) {
            if (w > 0 && w < 900) it.small = true;
            return it;
        });
    }
    /* Section titles come in the app's language (English for most): the usual ones are translated. */
    function hubSection(t) {
        t = String(t || "");
        return { "Featured": 1, "Continue Watching": 1, "Recommended": 1, "Trending": 1, "New": 1, "Popular": 1, "Recently Watched": 1, "Top Picks": 1 }[t] ? APL.t(t) : t;
    }

    /* Which source for this app? (null = no dynamic Top Shelf) */
    /* Settings › Appearance › Top Shelf, in this order: the app's own rows (What You're Watching, hubShelf), what
       is popular (liveShelf), then the app's artwork or the style chosen in Otherwise (launcher.js, genart.js). */
    /* Settings › Appearance › Top Shelf › Continue Watching › Full Screen (#56): what the app's cards would show
       (widgets.js) is the Top Shelf instead, one title at a time, ◀ ▶ through them in full screen, OK resumes it.
       An app without any falls back to its usual Top Shelf. */
    /* Full screen wants the big picture: a card's is 780 px wide, blurred on a 1080p wall (TMDB pictures only) */
    function bigger(url) {
        var m = /^(https?:\/\/image\.tmdb\.org\/t\/p\/)(w(?:300|342|500|780))(\/.+)$/.exec(String(url || ""));
        return m ? m[1] + big("w1280") + m[3] : url;
    }
    function wallItem(c) {
        var img = bigger(c.image || "");
        // A picture with the title already drawn on it (TMDB): not written a second time under it
        return { bg: img, bgSmall: APL.artSize ? APL.artSize(img, "w300") : img, card: img, title: c.titled ? "" : c.title || "",
                 logo: c.logo || "", meta: c.sub || "", cw: c };
    }
    function continueSource(app, other) {
        if (APL.sys.pref("continueStyle") !== "wall" || !APL.widgets || !APL.widgets.hasCards || !APL.widgets.hasCards(app.id)) return null;
        /* ttl 1 ms: the cards are never served from the cache — they are read live from the widgets on every
           focus, so a finished episode never lingers. The write-through still happens; it just never hits. */
        return { id: "cw-" + app.id, ttl: 1, load: function () {
            return APL.widgets.cardsFor(app.id).then(function (cards) {
                var items = (cards || []).filter(function (c) { return c.kind === "video" && c.image; }).map(wallItem);
                if (!other) return items.length ? items : null;
                /* Then the app's usual Top Shelf (What's Popular), ◀ ▶ going on from one to the other (#56) */
                return Promise.resolve(other.load()).catch(function () { return null; }).then(function (rest) {
                    var all = items.concat(rest || []);
                    return all.length ? all : null;
                });
            });
        } };
    }
    function sourceFor(app) {
        var usual = usualSource(app);
        return continueSource(app, usual) || usual;
    }
    function usualSource(app) {
        var pub = APL.sys.pref("liveShelf") ? publicSource(app) : null, pkg = hubPackage(app);
        if (!APL.sys.pref("hubShelf")) return pub;
        refreshHub();
        if (!pkg || !hubPackages || !hubPackages[pkg]) return pub;
        // The app's own rows first; the public source when it has none any more
        return { id: "hub-" + pkg, ttl: HUB_TTL, load: function () {
            return smartHub(pkg).catch(function () { return null; }).then(function (mine) {
                return mine && mine.length ? mine : pub ? pub.load() : null;
            });
        } };
    }
    /* The online demo (PC preview without keys, GitHub Pages): Blender Studio's open movies (CC BY), with
       their TMDB pictures and ratings, stand in for what a movie or video app would show on a screen. */
    var DEMO_FILMS = [
        ["Sintel", 2010, 7.3, "/msqeiEyIRpPAtrCeRGFNZQ9tkJL.jpg"],
        ["Agent 327: Operation Barbershop", 2017, 6.9, "/aupI9kV5CawUp02XWnI2l7Ym9SH.jpg"],
        ["Big Buck Bunny", 2008, 6.5, "/xtdybjRRZ15mCrPOvEld305myys.jpg"],
        ["Charge", 2022, 7.1, "/hwvuivrtKFA4tPkW81txs7oKJOx.jpg"],
        ["Cosmos Laundromat", 2015, 6.3, "/f2wABsgj2lIR2dkDEfBZX8p4Iyk.jpg"],
        ["Sprite Fright", 2021, 7.7, "/aCMT1okuiKFnyKHdCOez66rJKyT.jpg"],
        ["Tears of Steel", 2012, 5.7, "/fOy6SL5Zs2PFcNXwqEPIDPrLB1q.jpg"],
        ["Caminandes: Llamigos", 2016, 6.6, "/tIX2BIhkhoFq1iwtHYzTSbHbe82.jpg"]
    ];
    function demoSource(app) {
        var start = 0, id = String(app.id || ""), i;
        for (i = 0; i < id.length; i++) start = (start + id.charCodeAt(i)) % DEMO_FILMS.length;   // a different film first per app
        return { id: "demo-" + start, load: function () {
            return Promise.resolve(DEMO_FILMS.slice(start).concat(DEMO_FILMS.slice(0, start)).map(function (f) {
                return { bg: IMG + "w1280" + f[3], bgSmall: IMG + "w300" + f[3], card: IMG + "w780" + f[3], title: f[0],
                         rating: f[2], ratingFrom: "TMDB", year: String(f[1]), type: "movie" };
            }));
        } };
    }
    function publicSource(app) {
        /* The demo stands in for a streaming service's own Top Shelf - Netflix,
           Prime Video, Disney+ - because that is what those apps actually carry.
           It used to cover live: "youtube", "trending" and "anime" as well, which
           is why TizenTube showed a Blender Studio film in the preview: a film
           that app does not have. Those apps keep their artwork until their own
           source (a YouTube key, a website) answers. */
        if (APL.sys.PREVIEW && !KEYS.tmdb && (TMDB_PROVIDERS[app.key] || app.tmdbProvider)) return demoSource(app);
        if (app.live === "youtube") return KEYS.youtube ? (APL.sys.pref("ytMine") && (APL.sys.pref("ytChannels") || []).length
            ? { id: "youtube-mine", ttl: 3 * 3600 * 1000, load: function () { return myChannels().then(function (l) { return l.length ? l : youtube(); }); } }
            : { id: "youtube", load: function () { return youtube(); } }) : null;
        if (app.live === "youtube-music") return KEYS.youtube && !family() ? { id: "youtube-10", load: function () { return youtube("10"); } }
                                                              : { id: "music-" + REGION, load: appleCharts };
        if (app.live === "games") return { id: "games-steam", load: games };
        if (app.live === "gamepass") return { id: "gamepass", load: gamepass };
        // a console: an input's tile with its device chosen (sources.js), or a game app shown as one (live: "console:ps5")
        var ck = app.consoleKey || (/^console:/.test(app.live || "") ? app.live.slice(8) : "");
        if (ck && CONSOLES[ck]) return { id: "console-" + ck, load: function () { return consoleGames(ck); } };
        if (app.live === "trakt") return APL.brasil && APL.brasil.traktConnected() ? { id: "trakt", ttl: 15 * 60 * 1000, load: function () { return APL.brasil.traktShelf(); } } : null;
        if (app.live === "football") return KEYS.football && APL.brasil ? { id: "football", ttl: 20 * 60 * 1000, load: function () { return APL.brasil.footballShelf(); } } : null;
        if (app.live === "spotify") return APL.brasil && APL.brasil.spotifyConnected() ? { id: "spotify", ttl: 15 * 1000, load: function () { return APL.brasil.spotifyShelf(); } } : null;
        if (app.live === "anilist") return APL.brasil && APL.brasil.anilistEnabled() ? { id: "anilist", ttl: 30 * 60 * 1000, load: function () { return APL.brasil.anilistShelf(); } } : null;
        if (app.live === "news") return APL.brasil && APL.brasil.newsEnabled() ? { id: "news", ttl: 30 * 60 * 1000, load: function () { return APL.brasil.newsShelf(); } } : null;
        if (app.live === "sports") return { id: "sports", load: sports };
        if (app.live === "dailymotion") return { id: "dailymotion", load: dailymotion };
        if (app.live === "trending") return KEYS.tmdb ? { id: "trending", load: trending } : null;
        if (app.live === "anime") return KEYS.tmdb ? { id: "anime", load: anime } : null;
        // Streaming service: known in advance, or recognised automatically (autoart.js)
        var p = TMDB_PROVIDERS[app.key] || app.tmdbProvider;
        if (p && KEYS.tmdb) return { id: "tmdb-" + p, load: function () { return tmdb(p); } };
        if (MUSIC_KEYS[app.key] || app.music) return { id: "music-" + REGION, load: appleCharts };
        return null;
    }

    var inflight = {};
    function itemsFor(app) {
        var src = sourceFor(app);
        if (!src) return Promise.resolve(null);
        var cached = cacheGet(src.id, false, src.ttl);
        if (cached) return Promise.resolve(cached);
        if (!inflight[src.id]) {
            inflight[src.id] = src.load().then(function (items) {
                delete inflight[src.id];
                if (items && items.length && !itemsHaveToken(items)) cachePut(src.id, items);
                return items && items.length ? items : null;
            }, function () { delete inflight[src.id]; return null; });
        }
        return inflight[src.id];
    }

    /* Right away: what we already have, even if older than 6 h. The update happens on the side, and
       serves the next time: fetching 8 movies from 3 services takes several seconds. */
    function itemsNow(app) {
        var src = sourceFor(app);
        if (!src) return Promise.resolve(null);
        var read = itemsFor(app), old = cacheGet(src.id, true);
        return old ? Promise.resolve(old) : read;
    }

    /* The large artwork of a movie or series, from its title (widgets.js): see keyArt. */
    function same(a, b) {
        function flat(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9À-ſ]+/g, ""); }
        return flat(a) === flat(b);
    }
    function searchArt(title, year, strict) {
        if (!KEYS.tmdb || !title) return Promise.resolve(null);
        return getJson(TMDB + "/search/multi?api_key=" + encodeURIComponent(KEYS.tmdb) + "&language=" + (APL.contentLocale || APL.locale) + "&query=" + encodeURIComponent(title)).then(function (d) {
            var found = (d.results || []).filter(function (r) { return r.backdrop_path && (r.media_type === "tv" || r.media_type === "movie"); });
            // The same title (and the same year, if the provider gives it) before the first one found
            var exact = found.filter(function (r) { return same(r.name || r.title, title) || same(r.original_name || r.original_title, title); });
            var dated = exact.filter(function (r) { return year && String(r.first_air_date || r.release_date || "").substr(0, 4) === year; });
            var hit = dated[0] || exact[0] || (strict ? null : found[0]);
            if (!hit) return null;
            hit._kind = hit.media_type === "tv" ? "tv" : "movie";
            return artOf(hit);
        }).catch(function () { return null; });
    }
    /* The official title logo of a film or a series (TMDB, the same picture the cards lay over a
       backdrop): the wall shows it in place of the name when one exists. */
    function logoArt(title, year, strict) {
        if (!KEYS.tmdb || !title) return Promise.resolve("");
        function pickLogo(list, lang) {
            return (list || []).filter(function (b) { return b.iso_639_1 === lang && b.file_path; })
                .sort(function (a, b) { return (b.vote_average || 0) - (a.vote_average || 0); })[0];
        }
        return getJson(TMDB + "/search/multi?api_key=" + encodeURIComponent(KEYS.tmdb) + "&language=" + (APL.contentLocale || APL.locale) + "&query=" + encodeURIComponent(title)).then(function (d) {
            var found = (d.results || []).filter(function (r) { return r.media_type === "tv" || r.media_type === "movie"; });
            var exact = found.filter(function (r) { return same(r.name || r.title, title) || same(r.original_name || r.original_title, title); });
            var dated = exact.filter(function (r) { return year && String(r.first_air_date || r.release_date || "").substr(0, 4) === year; });
            var hit = dated[0] || exact[0] || (strict ? null : found[0]);
            if (!hit) return "";
            var kind = hit.media_type === "tv" ? "tv" : "movie";
            return getJson(TMDB + "/" + kind + "/" + hit.id + "/images?api_key=" + encodeURIComponent(KEYS.tmdb) + "&include_image_language=" + (APL.contentLang || APL.lang) + ",en,null").then(function (im) {
                var logo = pickLogo(im.logos, APL.contentLang || APL.lang) || pickLogo(im.logos, "en");
                return logo ? IMG + big("w500") + logo.file_path : "";
            });
        }).catch(function () { return ""; });
    }

    /* Like on Apple TV, the picture with the title already drawn on it: TMDB tags it with a language, the
       interface's language first. Else the textless background, with the title logo laid over it (widgets.js). */
    /* A card is about a quarter of the screen wide: 1280 px is sharp on a page drawn in 4K, where the
       "original" cost a 4K decode for each card (widgets.js) */
    function cardSize() { return global.APL_HIRES ? "w1280" : "w780"; }
    function keyArt(hit) {
        var plain = { image: IMG + cardSize() + hit.backdrop_path };
        return getJson(TMDB + "/" + hit._kind + "/" + hit.id + "/images?api_key=" + encodeURIComponent(KEYS.tmdb) + "&include_image_language=" + (APL.contentLang || APL.lang) + ",en,null").then(function (im) {
            function best(list, lang) {
                return (list || []).filter(function (b) { return b.iso_639_1 === lang && b.file_path; })
                    .sort(function (a, b) { return (b.vote_average || 0) - (a.vote_average || 0); })[0];
            }
            var titled = best(im.backdrops, APL.contentLang || APL.lang) || best(im.backdrops, "en");
            if (titled) return { image: IMG + cardSize() + titled.file_path, titled: true };
            var logo = best(im.logos, APL.contentLang || APL.lang) || best(im.logos, "en");
            return { image: plain.image, logo: logo ? IMG + big("w500") + logo.file_path : "" };
        }).catch(function () { return plain; });
    }
    function artOf(hit, imdbId) {
        return Promise.all([noteFor(hit, imdbId), keyArt(hit)]).then(function (both) {
            var n = both[0], k = both[1];
            return { title: hit.title || hit.name, image: k.image, titled: !!k.titled, logo: k.logo || "", rating: n.rating, ratingFrom: n.ratingFrom };
        });
    }
    /* The same from an IMDb id (Stremio uses them). */
    function findImdb(imdbId) {
        if (!KEYS.tmdb || !/^tt[0-9]+$/.test(imdbId)) return Promise.resolve(null);
        return getJson(TMDB + "/find/" + imdbId + "?api_key=" + encodeURIComponent(KEYS.tmdb) + "&language=" + (APL.contentLocale || APL.locale) + "&external_source=imdb_id").then(function (d) {
            var film = (d.movie_results || []).filter(function (r) { return r.backdrop_path; })[0];
            var show = (d.tv_results || []).filter(function (r) { return r.backdrop_path; })[0];
            var hit = film || show;
            if (!hit) return null;
            hit._kind = film ? "movie" : "tv";
            return artOf(hit, imdbId);
        }).catch(function () { return null; });
    }

    // Once Vetro is up (system.js checks it at 4 s): the first app in focus already has its own rows
    if (!APL.sys.PREVIEW) setTimeout(refreshHub, 6000);

    /* ---------- the keys window (Settings > Apps > API Keys) ----------
       A list of services; pick one to type or paste its key, with a QR code to the official page to get one. */
    var kRoot = null, kField = null, kNote = null, kNav = null, kOpen = false, kMode = "keys";
    var kTitle, kListView, kEditView, kQrBox, kListRows = [], kEditRows = [], kView = "list", kCur = null, kBusy = false;
    function kEl(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    function kName(id) { for (var i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i].id === id) return PROVIDERS[i].name; return id; }
    function kStatus() {
        var on = KEY_NAMES.filter(function (n) { return !!KEYS[n]; });
        return on.length ? APL.t("Active: {list}", { list: on.map(kName).join(", ") }) : APL.t("No key active.");
    }
    function kTyped(id) { return !!savedKeys()[id]; }
    /* Long wpick lists scroll inside their box: the .wpick__listwrap around
       the list is the clip and never moves, the list inside it is translated.
       The list is position:relative, so row.offsetTop is always the row's
       place inside the list. (Before, the clipped list itself was translated
       and the maths subtracted list.offsetTop: once a transform existed the
       rows' offsetParent became the list, the subtraction went ~240px
       negative, and the whole list was pushed down out of the card - the
       empty gap under the title and rows leaking below it, TV 1.99.48.)
       y is clamped to [-(content - view), 0]: the first row sits at the top
       with no dead gap, the last row ends flush, focus never leaves the box. */
    function wpickWrap(list) {
        var wrap = kEl("div", "wpick__listwrap");
        wrap.appendChild(list);
        return wrap;
    }
    function wpickScroll(list, row) {
        if (!list || !row || row === list) return;
        var view = 612, top = row.offsetTop, h = row.offsetHeight, y = list._y || 0;
        if (top + y < 0) y = -top;
        else if (top + h + y > view) y = view - top - h;
        var min = -Math.max(0, list.scrollHeight - view);
        if (y < min) y = min;
        if (y > 0) y = 0;
        list._y = y;
        list.style.transform = "translateY(" + y + "px)";
    }
    function wpickReset(list) { if (list) { list._y = 0; list.style.transform = ""; } }
    function kRow(label, sub) {
        var row = kEl("div", "wpick__row");
        row.appendChild(kEl("span", "wpick__name", label));
        if (sub) row.appendChild(kEl("span", "wpick__region", sub));
        return row;
    }
    function kBuild() {
        kRoot = kEl("section", "wpick");
        var box = kEl("div", "wpick__box");
        kTitle = kEl("h2", "wpick__title", APL.t("API Keys"));
        box.appendChild(kTitle);
        kListView = kEl("div", "wpick__list");
        box.appendChild(wpickWrap(kListView));
        kEditView = kEl("div", "");
        kField = kEl("input", "wpick__field");
        kField.type = "text";
        kField.maxLength = 4000;
        kField.setAttribute("autocomplete", "off");
        kField.setAttribute("spellcheck", "false");
        kNote = kEl("p", "wpick__note", "");
        kQrBox = kEl("div", "wpick__qr");
        kEditView.appendChild(kField);
        kEditView.appendChild(kNote);
        kEditView.appendChild(kQrBox);
        var er = kEl("div", "wpick__list");
        kEditRows = [kRow(APL.t("Save and Activate")), kRow(APL.t("Remove This Key")), kRow(APL.t("Back"))];
        kEditRows.forEach(function (r) { er.appendChild(r); });
        kEditView.appendChild(wpickWrap(er));
        box.appendChild(kEditView);
        kRoot.appendChild(box);
        document.body.appendChild(kRoot);
        kField.addEventListener("keydown", function (e) {
            var c = e.keyCode;
            if (c === 13 || c === 65376) { e.preventDefault(); e.stopPropagation(); kField.blur(); kNav.focus(1); }
            else if (c === 65385 || c === 10009 || c === 27) { e.preventDefault(); e.stopPropagation(); kField.blur(); kNav.focus(0); }
        });
        kNav = new APL.Nav({
            onFocus: function (i, row) { if (kView === "list") wpickScroll(kListView, row); },
            onSelect: function (i) { if (kView === "list") kPickList(i); else kPickEdit(i); },
            onBack: function () { if (kView === "edit") kShowList(); else kClose(); }
        });
    }
    function kShowList() {
        kView = "list"; kCur = null;
        kField.blur();
        kTitle.textContent = APL.t("API Keys");
        kEditView.style.display = "none";
        kListView.style.display = "";
        kListView.innerHTML = ""; wpickReset(kListView);
        kListRows = PROVIDERS.map(function (p) {
            var row = kRow(p.name, serviceStateText(p.id) + " · " + APL.t(p.use));
            kListView.appendChild(row);
            return row;
        });
        [APL.t("Paste Several Keys"), APL.t("Remove All Pasted Keys")].forEach(function (t) {
            var row = kRow(t); kListView.appendChild(row); kListRows.push(row);
        });
        kNav.setTiles(kListRows);
        kNav.focus(0);
    }
    /* The read-only diagnostics list (Settings > Online Services > Service
       Diagnostics): every service with its state; OK tests that service,
       the last row tests them all. Keys are edited in Aurora Setup, never
       here (1.99.61) — this list only reads and tests. */
    function kShowDiag(focus) {
        kView = "list"; kCur = null;
        kField.blur();
        kTitle.textContent = APL.t("Service Diagnostics");
        kEditView.style.display = "none";
        kListView.style.display = "";
        kListView.innerHTML = ""; wpickReset(kListView);
        kListRows = PROVIDERS.map(function (p) {
            var row = kRow(p.name, serviceStateText(p.id) + " · " + APL.t(p.use));
            kListView.appendChild(row);
            return row;
        });
        var news = kRow("g1 / ge / Agência Brasil", serviceStateText("news") + " · " + APL.t("Headlines from the public RSS feeds (no key)"));
        kListView.appendChild(news); kListRows.push(news);
        var all = kRow(APL.t("Test All Services"), APL.t("OK on a service tests only it"));
        kListView.appendChild(all); kListRows.push(all);
        kNav.setTiles(kListRows);
        kNav.focus(focus || 0);
    }
    function kTestResultText(id, r) {
        if (r === "ok") return APL.t("accepted");
        if (r === "bad") return APL.t("refused — check the key in Aurora Setup");
        if (r === "shape") return APL.t("shape is right; sign-in on the TV proves it");
        if (r === "absent") return APL.t("missing — set it in Aurora Setup");
        if (r === "bad-format") return APL.t("wrong format — fix it in Aurora Setup");
        return APL.t("no answer (network?)");
    }
    function kTestOne(id, done) {
        var st = serviceState(id);
        if (id !== "news" && st === "absent") { noteTest(id, "absent", ""); done("absent"); return; }
        if (st === "bad-format") { done("bad-format"); return; }
        kCheck(id, KEYS[id] || "", function (r) { done(r); });
    }
    function kPickDiag(i) {
        if (kBusy) return;
        if (i < PROVIDERS.length || i === PROVIDERS.length) {
            var id = i < PROVIDERS.length ? PROVIDERS[i].id : "news";
            var name = i < PROVIDERS.length ? PROVIDERS[i].name : "g1 / ge";
            kBusy = true;
            APL.toast(APL.t("Testing {name}…", { name: name }));
            kTestOne(id, function (r) {
                kBusy = false;
                if (kOpen && kMode === "diag") kShowDiag(i);
                APL.toast(name + ": " + kTestResultText(id, r), r === "ok" || r === "shape");
            });
            return;
        }
        var ids = PROVIDERS.map(function (p) { return p.id; }).concat(["news"]);
        var left = ids.length;
        kBusy = true;
        APL.toast(APL.t("Testing {name}…", { name: APL.t("all services") }));
        ids.forEach(function (id) {
            kTestOne(id, function () {
                if (--left) return;
                kBusy = false;
                if (kOpen && kMode === "diag") kShowDiag(i);
                APL.toast(APL.t("Tests done. Each line shows its state and last test."), true);
            });
        });
    }
    function kShowEdit(p) {
        kView = "edit"; kCur = p;
        kListView.style.display = "none";
        kEditView.style.display = "";
        kTitle.textContent = p ? p.name : APL.t("Paste Several Keys");
        kField.value = "";
        kField.placeholder = p ? APL.t("Type or paste the key") : APL.t("Paste the keys here");
        kNote.textContent = p ? (kTyped(p.id) ? APL.t("A key is active. Typing a new one replaces it.") : KEYS[p.id] ? APL.t("The installer's key is active. Typing a new one replaces it.") : APL.t(p.use)) : kStatus();
        kQrBox.innerHTML = "";
        if (p) {
            kQrBox.style.display = "";
            if (APL.qr) kQrBox.appendChild(APL.qr.canvas(p.url, 230));
            var t = kEl("div", "wpick__qrtext");
            t.appendChild(kEl("div", "wpick__qrhead", APL.t("Don't have a key? Scan the QR code to get one for free.")));
            t.appendChild(kEl("div", "wpick__qrurl", p.url.replace(/^https?:\/\//, "")));
            kQrBox.appendChild(t);
        } else kQrBox.style.display = "none";
        var canRemove = !!p && kTyped(p.id);
        kEditRows[1].style.display = canRemove ? "" : "none";
        var tiles = [kField, kEditRows[0]];
        if (canRemove) tiles.push(kEditRows[1]);
        tiles.push(kEditRows[2]);
        kNav.setTiles(tiles);
        kNav.focus(0);
        kField.focus();
    }
    function kPickList(i) {
        if (kMode === "diag") { kPickDiag(i); return; }
        if (i < PROVIDERS.length) kShowEdit(PROVIDERS[i]);
        else if (i === PROVIDERS.length) kShowEdit(null);
        else kClear();
    }
    function kPickEdit(i) {
        if (i === 0) { kField.focus(); return; }
        if (i === 1) { kSave(); return; }
        if (kCur && kTyped(kCur.id) && i === 2) { kRemoveOne(); return; }
        kShowList();
    }
    function kReload(msg) {
        APL.toast(msg, true);
        global.setTimeout(function () { if (kOpen) return; global.location.reload(); }, 900);
    }
    function kStore(sk) {
        try { global.localStorage.setItem(KEY_STORE, JSON.stringify(sk)); return true; } catch (e) { kNote.textContent = APL.t("Could not save the keys."); return false; }
    }
    /* Tries a key on its service: "ok", "bad" (refused) or "unknown" (no answer: offline, or the service is down) */
    /* What a test can prove, per service (1.99.70): TMDB/YouTube/Fanart/
       Trakt/football-data/OMDb/OpenSubtitles answer a call made with the
       key alone; AniList answers its public trending with no token, and
       Viewer with the token when one is set; g1/ge are public RSS (the
       feed answering with headlines is the test, a refusal here can be
       the feed blocking a direct TV read — "no answer", never "refused");
       Spotify's Client ID and the optional Trakt Secret cannot be tried
       alone, so only their shape is checked and the sign-in on the TV is
       what proves them. Results are kept by noteTest for the state line. */
    function kCheck(id, key, done) {
        var pr = null, i, finished = false;
        for (i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i].id === id) pr = PROVIDERS[i];
        function end(r) { if (!finished) { finished = true; noteTest(id, r, key); done(r); } }
        if (id === "spotify" || id === "traktsecret") { end(keyFormatOk(id, key) ? "shape" : "bad"); return; }
        try {
            var x = new global.XMLHttpRequest();
            if (id === "anilist") {
                x.open("POST", "https://graphql.anilist.co", true);
                x.setRequestHeader("Content-Type", "application/json");
                if (key) x.setRequestHeader("Authorization", "Bearer " + key);
                x.timeout = 8000;
                x.onload = function () {
                    var bad = x.status === 400 || x.status === 401 || x.status === 403;
                    if (!bad && x.status >= 200 && x.status < 300) {
                        try { bad = !!JSON.parse(x.responseText || "{}").errors; } catch (e) { bad = false; }
                        end(bad ? "bad" : "ok"); return;
                    }
                    end(bad ? "bad" : "unknown");
                };
                x.onerror = x.ontimeout = function () { end("unknown"); };
                x.send(JSON.stringify({ query: key ? "query { Viewer { id } }"
                    : "query { Page(perPage: 1) { media(type: ANIME, sort: TRENDING_DESC) { id } } }" }));
                return;
            }
            if (id === "news") {
                x.open("GET", "https://g1.globo.com/rss/g1/", true);
                x.timeout = 8000;
                x.onload = function () {
                    end(x.status >= 200 && x.status < 300 && /<item[\s>]/.test(x.responseText || "") ? "ok" : "unknown");
                };
                x.onerror = x.ontimeout = function () { end("unknown"); };
                x.send(null);
                return;
            }
            if (!pr || !pr.check) { end("unknown"); return; }
            x.open("GET", pr.check(key), true);
            if (pr.headers) { var hs = pr.headers(key); for (var hn in hs) if (hs.hasOwnProperty(hn)) x.setRequestHeader(hn, hs[hn]); }
            x.timeout = 8000;
            x.onload = function () {
                /* OMDb answers a wrong key with 200 and "Invalid API key" in
                   the body (the Setup already read it that way). */
                if (id === "omdb" && /invalid api key/i.test(x.responseText || "")) { end("bad"); return; }
                end(x.status >= 200 && x.status < 300 ? "ok" : (x.status === 400 || x.status === 401 || x.status === 403) ? "bad" : "unknown");
            };
            x.onerror = x.ontimeout = function () { end("unknown"); };
            x.send(null);
        } catch (e) { end("unknown"); }
    }
    function kCheckAll(cand, done) {
        var ids = Object.keys(cand), res = {}, left = ids.length;
        if (!left) { done(cand, res); return; }
        ids.forEach(function (id) {
            kCheck(id, cand[id], function (r) {
                res[id] = r;
                if (--left) return;
                if (cand.tmdb && cand.fanart && res.tmdb === "bad" && res.fanart === "bad") {   // two keys of the same shape, pasted the other way round
                    var sw = { tmdb: cand.fanart, fanart: cand.tmdb };
                    kCheck("tmdb", sw.tmdb, function (a) {
                        kCheck("fanart", sw.fanart, function (b) {
                            if (a === "ok" && b === "ok") { cand.tmdb = sw.tmdb; cand.fanart = sw.fanart; res.tmdb = a; res.fanart = b; }
                            done(cand, res);
                        });
                    });
                } else done(cand, res);
            });
        });
    }
    function kSave() {
        if (kBusy) return;
        var v = String(kField.value || ""), found = readKeys(v), cand = {};
        if (kCur) {
            var key = cleanKey(kCur.id, found[kCur.id] || v);
            if (!keyFormatOk(kCur.id, key)) {
                kNote.textContent = APL.t("That doesn't look like a {name} key ({hint}). Paste only the key, without its label.", { name: kCur.name, hint: keyHint(kCur.id, key) || "0" });
                kNav.focus(0); return;
            }
            cand[kCur.id] = key;
        } else {
            cand = found;
            var badFmt = Object.keys(cand).filter(function (n) { return !keyFormatOk(n, cand[n]); });
            if (badFmt.length) {
                kNote.textContent = APL.t("That doesn't look like a {name} key ({hint}). Paste only the key, without its label.",
                    { name: badFmt.map(kName).join(", "), hint: badFmt.map(function (n) { return keyHint(n, cand[n]); }).join(", ") });
                kNav.focus(0); return;
            }
            if (!Object.keys(cand).length) { kNote.textContent = APL.t("No key found in this text. Paste the keys.local.js file or lines like tmdb: \"…\"."); kNav.focus(0); return; }
        }
        kBusy = true;
        kNote.textContent = APL.t("Checking the key…");
        kCheckAll(cand, function (keys, res) {
            kBusy = false;
            var bad = Object.keys(res).filter(function (n) { return res[n] === "bad"; });
            if (bad.length) { kNote.textContent = APL.t("{name} refused this key. Check it and try again.", { name: bad.map(kName).join(", ") }); kNav.focus(0); return; }
            var sk = savedKeys();
            Object.keys(keys).forEach(function (n) { sk[n] = keys[n]; });
            if (!kStore(sk)) return;
            /* A changed account key purges the old account (auth, cache, cards);
               an AniList token also turns its toggle on, so it is not saved dead. */
            Object.keys(keys).forEach(function (n) { if (APL.brasil && APL.brasil.purgeForKey) APL.brasil.purgeForKey(n); });
            if (keys.anilist && APL.sys && APL.sys.setPref) APL.sys.setPref("anilistOn", true);
            clearCache();
            kClose();
            kReload(APL.t("Keys saved. Restarting the launcher…"));
        });
    }
    function kRemoveOne() {
        var sk = savedKeys(), removed = kCur.id;
        delete sk[removed];
        if (!kStore(sk)) return;
        if (APL.brasil && APL.brasil.purgeForKey) APL.brasil.purgeForKey(removed);
        clearCache();
        kClose();
        kReload(APL.t("Pasted keys removed. Restarting the launcher…"));
    }
    function kClear() {
        try { global.localStorage.removeItem(KEY_STORE); } catch (e) {}
        ["trakt", "spotify", "football", "anilist", "omdb", "opensubtitles"].forEach(function (n) {
            if (APL.brasil && APL.brasil.purgeForKey) APL.brasil.purgeForKey(n);
        });
        clearCache();
        kClose();
        kReload(APL.t("Pasted keys removed. Restarting the launcher…"));
    }
    function kClose() {
        if (!kOpen) return;
        kOpen = false;
        kField.blur();
        kRoot.classList.remove("is-open");
        APL.popNav(kNav);
    }
    function openKeys(id) {
        if (kOpen) return;
        if (!kRoot) kBuild();
        kMode = "keys";
        kOpen = true;
        kRoot.classList.add("is-open");
        APL.pushNav(kNav);
        var p = null;
        if (id) PROVIDERS.forEach(function (x) { if (x.id === id) p = x; });
        if (p) kShowEdit(p); else kShowList();
    }
    function openDiag() {
        if (kOpen) return;
        if (!kRoot) kBuild();
        kMode = "diag";
        kOpen = true;
        kRoot.classList.add("is-open");
        APL.pushNav(kNav);
        kShowDiag(0);
    }
    /* ---------- Smart Hub diagnostics (Settings > Appearance > Top Shelf > Online Services) ----------
       What each app publishes for Samsung's home: title, subtitle, section, picture and link, so a card that
       does not find its art can be fixed. Tokens in the addresses are hidden. */
    var dRoot = null, dBox = null, dTitle, dList, dNav = null, dOpen = false, dPkgs = [], dView = "list";
    function dClean(u) {
        u = String(u || "").replace(/([?&;](?:X-Plex-Token|token|access_token|auth|sig|signature|key)=)[^&\s]*/ig, "$1…");
        return u.length > 150 ? u.substr(0, 100) + " … " + u.substr(u.length - 45) : u;
    }
    function dRow(label, sub) { var r = kRow(label, sub); dList.appendChild(r); return r; }
    function dShowList() {
        dView = "list"; dTitle.textContent = APL.t("Smart Hub Diagnostics"); dList.innerHTML = ""; wpickReset(dList);
        var rows = [];
        hubApps().then(function (r) {
            dPkgs = r;
            if (!r.length) { dRow(APL.t("Nothing published yet.")); dNav.setTiles([dRow(APL.t("Back"))]); dNav.focus(0); return; }
            r.forEach(function (x) { rows.push(dRow(x.pkg, x.n + " ")); });
            dNav.setTiles(rows); dNav.focus(0);
        }, function () { dNav.setTiles([dRow(APL.t("Back"))]); dNav.focus(0); });
    }
    function dShowApp(pkg) {
        dView = "app"; dTitle.textContent = pkg; dList.innerHTML = ""; wpickReset(dList);
        hubTiles(pkg, 3).then(function (r) {
            var rows = [];
            r.forEach(function (x) {
                var row = kRow((x.title || "?") + " · " + (x.sub || "-"), x.section + " | " + dClean(x.url) + " | " + dClean(x.link));
                row.lastChild.style.fontSize = "15px"; row.lastChild.style.wordBreak = "break-all";
                dList.appendChild(row); rows.push(row);
            });
            rows.push(dRow(APL.t("Back")));
            dNav.setTiles(rows); dNav.focus(0);
        }, function () { dNav.setTiles([dRow(APL.t("Back"))]); dNav.focus(0); });
    }
    function dClose() { if (!dOpen) return; dOpen = false; dRoot.classList.remove("is-open"); APL.popNav(dNav); }
    function openHubDiag() {
        if (dOpen) return;
        if (!dRoot) {
            dRoot = kEl("section", "wpick"); dBox = kEl("div", "wpick__box"); dBox.style.width = "1500px";
            dTitle = kEl("h2", "wpick__title", ""); dList = kEl("div", "wpick__list");
            dBox.appendChild(dTitle); dBox.appendChild(wpickWrap(dList)); dRoot.appendChild(dBox); document.body.appendChild(dRoot);
            dNav = new APL.Nav({
                onFocus: function (i, row) { wpickScroll(dList, row); },
                onSelect: function (i) { if (dView === "list") { if (dPkgs[i]) dShowApp(dPkgs[i].pkg); else dClose(); } else if (i >= dList.children.length - 1) dShowList(); },
                onBack: function () { if (dView === "app") dShowList(); else dClose(); }
            });
        }
        dOpen = true; dRoot.classList.add("is-open"); APL.pushNav(dNav); dShowList();
    }
    /* ---------- YouTube channels (Settings > Appearance > Top Shelf > YouTube Channels) ----------
       The @handles whose newest videos TizenTube's Top Shelf shows: add one, OK on one removes it. */
    var cRoot = null, cTitle, cList, cField, cNav = null, cOpen = false, cRows = [];
    function cHandles() { return (APL.sys.pref("ytChannels") || []).slice(); }
    function cShow(at) {
        cField.blur(); cField.style.display = "none"; cList.style.display = "";
        cTitle.textContent = APL.t("YouTube Channels") + " · " + cHandles().length;
        cList.innerHTML = ""; wpickReset(cList); cRows = [];
        var add = kRow(APL.t("Add a Channel"), APL.t("Type its @handle, as on its YouTube page."));
        cList.appendChild(add); cRows.push(add);
        cHandles().forEach(function (h) {
            var r = kRow("@" + h, APL.t("OK to remove")); r._h = h; cList.appendChild(r); cRows.push(r);
        });
        cNav.setTiles(cRows); cNav.focus(Math.min(at || 0, cRows.length - 1));
    }
    function cAdd() {
        cList.style.display = "none"; cField.style.display = ""; cField.value = "";
        cTitle.textContent = APL.t("Add a Channel");
        cNav.setTiles([]); cField.focus();
    }
    function cSave() {
        var h = cField.value.trim().replace(/^@/, "").replace(/\s+/g, "");
        var list = cHandles();
        if (h && list.map(function (x) { return x.toLowerCase(); }).indexOf(h.toLowerCase()) === -1) { list.push(h); APL.sys.setPref("ytChannels", list); }
        cDrop(); cShow();
    }
    function cDrop() { try { global.localStorage.removeItem("apl.live." + cacheKey("youtube-mine")); } catch (e) {} }
    function cClose() { if (!cOpen) return; cOpen = false; cField.blur(); cRoot.classList.remove("is-open"); APL.popNav(cNav); if (APL.onLiveSources) APL.onLiveSources(); }
    function openChannels() {
        if (cOpen) return;
        if (!cRoot) {
            cRoot = kEl("section", "wpick"); var box = kEl("div", "wpick__box");
            cTitle = kEl("h2", "wpick__title", ""); cList = kEl("div", "wpick__list");
            cField = kEl("input", "wpick__field"); cField.type = "text"; cField.maxLength = 60; cField.style.display = "none";
            cField.setAttribute("autocomplete", "off"); cField.setAttribute("spellcheck", "false");
            box.appendChild(cTitle); box.appendChild(wpickWrap(cList)); box.appendChild(cField); cRoot.appendChild(box); document.body.appendChild(cRoot);
            cField.addEventListener("keydown", function (e) {
                var c = e.keyCode;
                if (c === 13 || c === 65376) { e.preventDefault(); e.stopPropagation(); cSave(); }
                else if (c === 65385 || c === 10009 || c === 27) { e.preventDefault(); e.stopPropagation(); cShow(); }
            });
            cNav = new APL.Nav({
                onFocus: function (i, row) { wpickScroll(cList, row); },
                onSelect: function (i) {
                    if (i === 0) cAdd();
                    else if (cRows[i] && cRows[i]._h) {
                        var h = cRows[i]._h;
                        APL.alert({ title: "@" + h, message: APL.t("Remove this channel from My Channels?"), focus: 0,
                            buttons: [{ label: APL.t("Cancel") },
                                      { label: APL.t("Remove"), destructive: true, run: function () {
                                          APL.sys.setPref("ytChannels", cHandles().filter(function (x) { return x !== h; }));
                                          cDrop(); cShow(i);
                                      } }] });
                    }
                },
                onBack: cClose
            });
        }
        cOpen = true; cRoot.classList.add("is-open"); APL.pushNav(cNav); cShow();
    }
    APL.liveKeys = { open: openKeys, diagnose: openDiag, hubDiag: openHubDiag, channels: openChannels };

    /* Search (search.js): films and series by name, or what is trending; and where one streams in this country. */
    function titleRow(r) {
        var kind = r.media_type || r.kind || "movie";
        if (kind !== "tv" && kind !== "movie") return null;
        var img = r.backdrop_path ? IMG + "w300" + r.backdrop_path : r.poster_path ? IMG + "w342" + r.poster_path : "";
        if (!img) return null;
        return { id: r.id, kind: kind, title: r.title || r.name || "", image: img, poster: !r.backdrop_path,
                 year: String(r.release_date || r.first_air_date || "").substr(0, 4) };
    }
    function findTitles(query) {
        if (!KEYS.tmdb) return Promise.resolve([]);
        var url = query ? TMDB + "/search/multi?api_key=" + encodeURIComponent(KEYS.tmdb) + "&language=" + (APL.contentLocale || APL.locale) + "&include_adult=false&query=" + encodeURIComponent(query)
                        : TMDB + "/trending/all/week?api_key=" + encodeURIComponent(KEYS.tmdb) + "&language=" + (APL.contentLocale || APL.locale);
        return getJson(url).then(function (d) {
            return (d.results || []).map(titleRow).filter(Boolean).slice(0, 12);
        }).catch(function () { return []; });
    }
    /* Where to watch (apis-brasil.js): TMDB's watch/providers in the chosen region, Brazil by
       default — Globoplay, Netflix, Prime Video… The data is JustWatch's, through TMDB; the
       unofficial JustWatch GraphQL this used to call for direct title links is gone (1.99.42). */
    function whereToWatch(t) {
        if (APL.brasil) return APL.brasil.providerNames(t);
        return Promise.resolve([]);
    }

    APL.live = {
        titles: findTitles,
        watch: whereToWatch,
        searchArt: searchArt,
        logoOf: logoArt,
        findImdb: findImdb,
        itemsFor: itemsFor,
        itemsNow: itemsNow,
        noteOf: noteOf,
        metaOf: metaOf,
        hasSource: function (app) { return !!sourceFor(app); },
        clearCache: clearCache,
        keys: function () { var o = {}; KEY_NAMES.forEach(function (n) { o[n] = !!KEYS[n]; }); return o; },
        state: serviceState, stateText: serviceStateText, test: kTestOne,
        providers: PROVIDERS,
        region: function () { return REGION; }                           // the screen's country (autoart.js too)
    };
})(window);
