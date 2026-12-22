/* ============================================================
   screensaver.js — Apple TV–style screen saver.

   Types (Settings › Screen Savers › Type):
   "aerial" (the default): Apple's real Aerial videos
   (js/aerials.js), streamed live, with a crossfade between two
   videos and the place name at the bottom left — just like on Apple TV.
   By day, daytime videos are preferred; at night, night ones.
   If the videos don't start (no network…), it falls back to the "art"
   type: the apps' artwork slowly scrolling by, and it tries again the
   next time.
   "art": the apps' artwork. "clock": the Widgets over the artwork.
   "dark": a clock on a black background.
   "photos" (1.99.46): Memories-style photos — the launcher's own
   wallpapers and, if the viewer pasted one in Settings, a photo
   album address (one image, or a JSON list of image addresses).
   1.99.69: Immich joins Photos (address + API key, optional album;
   the key is a secret, kept in apl.immich.conn and sent only to that
   server, in the x-api-key header). Google Photos stays out, honestly:
   since 31/03/2025 its Library API only sees app-created media and the
   Picker API needs the viewer's own Google Cloud OAuth project and an
   interactive pick per session — no invented OAuth here; the album
   address above and Immich are the ways in.
   "shuffle" (1.99.46, like tvOS 27.2): mixes the sources above —
   an Aerial segment, app artwork, photos — shuffled, never the
   same item twice in a row, each source switchable in Settings.
   Nobody's chosen type changes: Shuffle and Photos are new options.
   1.99.50 (TV test: "only the clock shows"): a still is on screen from
   the first second under Aerial/Shuffle while a video loads, the video
   sources are tried https then http, 1080p then 4K, with a short
   watchdog, and every fallback says what happened in the label instead
   of leaving the clock alone on black in silence.
   1.99.52 (still only the clock on the real TV): the stills were the one
   place not going through APL_ASSET, so on a screen running the
   downloaded update over an older package images/backdrops/*.jpg simply
   was not there and every local picture 404'd into the black layer.
   Local addresses resolve through APL_ASSET like everywhere else, a
   drawn gradient base sits under everything from the first frame (no
   file to fail), the picture layers are transparent when empty instead
   of opaque black, and the last fallback reason is kept for the
   Showing line in Settings.
   1.99.57 (still only the clock on the Samsung, Showing saying just
   "Aerial"): onplaying alone no longer puts the video on screen. The
   video element was opaque black over the still and the gradient, so a
   video "playing" without a picture (no size, no progress) covered
   everything and left the clock alone, and starting had already erased
   the reason. Now the still stays until a real picture is confirmed
   (a presented frame, time advancing, or playing with a video size —
   any one of them, so the #77 Samsung check is not repeated: black is
   only declared when size AND progress AND frames are all missing
   after a grace period), the watchdog only starts once the relay has
   answered and src is set (a slow relay no longer eats the sources),
   and the relay state plus the last Aerial result are kept for the
   Showing line instead of being erased at start.

   One picture or video at a time, crossfade by opacity only, the
   next still preloaded and nothing else: this is the worst place
   to spend the screen's CPU. Every timer is cleared on exit, and
   a generation counter makes late loads harmless.
   The clock is the glass clock of weather.js with its own settings
   (Settings › Screen Savers › Clock); without it, the time as plain
   text. On request, the clock moves from corner to corner (OLED).
   Any key exits the screen saver without triggering an action.
   ============================================================ */
(function (global) {
    "use strict";

    var APL = global.APL, sys = APL.sys;
    var root, layers, vids, labelEl, timeEl, glassClock = null;
    /* Idle time on the page's own clock, not the date: the screen starts at 1970 and only gets the
       time once online, and that jump looked like 56 years without a key (the screen saver at boot). */
    function now() { return global.performance && performance.now ? performance.now() : Date.now(); }
    var active = false, lastInput = now(), slideTimer = null, watchdog = null, labelTimers = [];
    var capTimer = null, loadTimer = null, frameTimer = null, gen = 0;
    var idx = 0, cur = 0, vcur = 0, tries = 0, history = [];
    var mode = "aerial", lastId = "", lastKind = "", bagKinds = [], bagItems = [], fails = 0;
    var albumItems = [], immichItems = [], aerialOk = true, aerialDone = null, aerialFailKind = "";
    var MAX_TRIES = 2, MAX_PHOTOS = 60, AERIAL_SEGMENT = 45000, AERIAL_WATCHDOG = 7000;
    /* Playing with no size, no progress and no presented frame for this long
       is a black video, not a slow one (1.99.57). The still shows meanwhile. */
    var AERIAL_BLACK_MS = 6000, FRAME_POLL_MS = 500;
    var MODES = { aerial: 1, shuffle: 1, photos: 1, art: 1, clock: 1, dark: 1 };

    function el(tag, cls) { var e = document.createElement(tag); e.className = cls; return e; }

    /* ---------- pure helpers (harness-tested) ---------- */
    function shuffled(list, rnd) {
        var a = list.slice(), i, j, t;
        rnd = rnd || Math.random;
        for (i = a.length - 1; i > 0; i--) { j = Math.floor(rnd() * (i + 1)); t = a[i]; a[i] = a[j]; a[j] = t; }
        return a;
    }
    /* A bag of source kinds for Shuffle: each enabled source twice, shuffled,
       no two neighbours alike when that can be helped, and the first one is
       not the kind that just played. One source alone is just itself. */
    function buildBag(sources, avoidFirst, rnd) {
        if (!sources.length) return [];
        if (sources.length === 1) return [sources[0]];
        /* Two shuffled rounds of the sources: neighbours always differ
           inside a round, and the second round starts with another kind. */
        var first = shuffled(sources, rnd), second = shuffled(sources, rnd), i;
        if (avoidFirst && first[0] === avoidFirst) { var t = first[0]; first[0] = first[1]; first[1] = t; }
        if (second[0] === first[first.length - 1]) {
            for (i = 1; i < second.length; i++) if (second[i] !== first[first.length - 1]) {
                var u = second[0]; second[0] = second[i]; second[i] = u; break;
            }
        }
        return first.concat(second);
    }
    /* One item of a list, never the one that just showed when there is a choice. */
    function pickFrom(list, avoidId, rnd) {
        if (!list.length) return null;
        var pool = list.length > 1 ? list.filter(function (it) { return it.id !== avoidId; }) : list;
        if (!pool.length) pool = list;
        return pool[Math.floor((rnd || Math.random)() * pool.length)];
    }
    function validUrl(u) { return typeof u === "string" && /^https?:\/\/[^\s'"<>]+$/i.test(u.trim()); }
    function isImageUrl(u) { return validUrl(u) && /\.(jpe?g|png|webp|gif|avif)(\?[^\s]*)?$/i.test(u.trim()); }
    /* The viewer's album: a JSON array of addresses or of {url, title}, or
       {photos: […]} / {items: […]}. Anything else is ignored, duplicates go,
       and the list is capped — a screen saver never holds hundreds of photos. */
    function parsePhotos(data) {
        var list = null;
        if (Object.prototype.toString.call(data) === "[object Array]") list = data;
        else if (data && Object.prototype.toString.call(data.photos) === "[object Array]") list = data.photos;
        else if (data && Object.prototype.toString.call(data.items) === "[object Array]") list = data.items;
        if (!list) return [];
        var out = [], seen = {};
        list.forEach(function (it) {
            if (out.length >= MAX_PHOTOS) return;
            var url = typeof it === "string" ? it : (it && (it.url || it.src || it.href));
            if (!validUrl(url)) return;
            url = url.trim();
            if (seen[url]) return;
            seen[url] = true;
            out.push({ id: "photo:" + url, kind: "photos", url: url,
                       name: (it && typeof it.title === "string" && it.title) || (it && typeof it.name === "string" && it.name) || "" });
        });
        return out;
    }

    /* Local pictures through APL_ASSET, like every other local image
       (launcher.js artOf): the downloaded update runs over the installed
       package, and a picture the package does not have comes from GitHub
       instead of 404-ing into black. Remote addresses pass through. */
    function assetUrl(u) { return u && global.APL_ASSET ? global.APL_ASSET(u) : u; }
    function cssUrl(u) { return "url('" + String(assetUrl(u)).replace(/'/g, "%27").replace(/"/g, "%22") + "')"; }

    /* The last Aerial result and whether the relay answered, kept for
       Settings › Screen Saver › Showing (and for a photo of that line):
       codes, translated where they are shown. 1.99.57: starting the saver
       no longer erases them — only a new result replaces the old one, so
       leaving early still leaves something to photograph. relay is "on",
       "off" (asked, no relay: straight to Apple, whose certificate the
       screen refuses), "direct" (the PC preview, no relay needed) or ""
       (not asked yet). result is "aerial-ok", "aerial-black",
       "aerial-no-relay", "aerial-failed" or one of the stills' codes. */
    var diag = { relay: "", result: "" };
    function noteDiag(relayState, result) {
        if (relayState) diag.relay = relayState;
        if (result) diag.result = result;
        try {
            global.localStorage.setItem("apl.saverDiag", JSON.stringify(diag));
            if (result) global.localStorage.setItem("apl.saverReason", result);
        } catch (e) {}
    }
    function readDiag() {
        if (diag.relay || diag.result) return { relay: diag.relay, result: diag.result };
        try {
            var d = JSON.parse(global.localStorage.getItem("apl.saverDiag") || "null");
            if (d && (d.relay || d.result)) {
                diag = { relay: d.relay || "", result: d.result || "" };
                return { relay: diag.relay, result: diag.result };
            }
            var legacy = global.localStorage.getItem("apl.saverReason") || "";
            if (legacy) diag.result = legacy;
        } catch (e) {}
        return { relay: diag.relay, result: diag.result };
    }
    /* A fallback reason: recorded, never erased by an empty code. */
    function noteReason(code) { if (code) noteDiag("", code); }
    function readReason() { return readDiag().result || ""; }

    function buildDom() {
        root = el("div", "saver");
        /* The drawn base first: a gradient, no file to load or miss, so the
           clock is never alone on black whatever else fails. */
        root.appendChild(el("div", "saver__base"));
        layers = [el("div", "saver__img"), el("div", "saver__img")];
        layers.forEach(function (l) { root.appendChild(l); });
        vids = [el("video", "saver__video"), el("video", "saver__video")];
        vids.forEach(function (v) {
            v.muted = true; v.setAttribute("muted", ""); v.setAttribute("playsinline", "");
            v.preload = "auto";
            root.appendChild(v);
        });
        root.appendChild(el("div", "saver__shade"));
        glassClock = APL.weather && APL.weather.makeClock ? APL.weather.makeClock("saverClock", "saver", root) : null;
        timeEl = glassClock ? glassClock.el : root.appendChild(el("div", "saver__time"));
        labelEl = el("div", "saver__label");
        root.appendChild(labelEl);
        document.body.appendChild(root);
    }

    function clock() {
        if (glassClock) { glassClock.tick(); return; }
        var d = new Date(), h = d.getHours(), m = ((d.getMinutes()) < 10 ? "0" : "") + d.getMinutes();
        timeEl.textContent = sys.pref("clock24") ? ((h) < 10 ? "0" : "") + h + ":" + m : ((h % 12) || 12) + ":" + m;
    }

    var labelHoldUntil = 0;
    /* holdMs: a fallback reason stays up for its whole showing — the first
       still used to overwrite it with "Memories" at once, so the reason
       was never actually read on screen (found by the 1.99.57 harness). */
    function showLabel(text, holdMs) {
        if (holdMs) labelHoldUntil = now() + holdMs;
        labelTimers.forEach(function (t) { clearTimeout(t); });
        labelTimers = [];
        labelEl.classList.remove("is-shown");
        labelEl.textContent = text || "";
        if (!text) return;
        labelTimers.push(setTimeout(function () { labelEl.classList.add("is-shown"); }, 1800));
        labelTimers.push(setTimeout(function () { labelEl.classList.remove("is-shown"); }, 9000));
    }

    function slideSecs() {
        var s = Number(sys.pref("saverPhotoSecs"));
        return isFinite(s) && s >= 5 && s <= 60 ? s : 14;
    }

    /* ---------- Aerial videos ---------- */
    function pickAerial() {
        var off = sys.pref("aerialHidden") || [];
        var list = (global.APL_AERIALS || []).filter(function (a) { return off.indexOf(a[1]) === -1 && off.indexOf(a[0]) === -1; });
        if (!list.length) return null;
        var h = new Date().getHours(), night = h < 7 || h >= 20;
        var pool = list.filter(function (a) {
            var tod = a[2];
            return (night ? tod === "night" : tod !== "night") && history.indexOf(a[3]) === -1;
        });
        if (!pool.length) { history = []; pool = list; }
        var a = pool[Math.floor(Math.random() * pool.length)];
        history.push(a[3]); if (history.length > 30) history.shift();
        return a;
    }

    /* A video that doesn't come: the next one. After several failures, the
       photos — or, in Shuffle, the other sources for the rest of the run.
       The result code says which failure it was (relay missing, black
       video, or plain not loading), for the Showing line. */
    function aerialResultCode() {
        if (!relay.base && !sys.PREVIEW) return "aerial-no-relay";
        return aerialFailKind === "black" ? "aerial-black" : "aerial-failed";
    }
    function aerialFailed() {
        clearTimeout(watchdog);
        clearTimeout(capTimer);
        clearTimeout(frameTimer);
        if (!active) return;
        relayAgain();
        if (++tries < MAX_TRIES) { nextAerial(); return; }
        stopVideos();
        var code = aerialResultCode();
        if (aerialDone) {
            /* Shuffle: the result is recorded too (1.99.70) — before, this
               branch returned without writing it, so Showing kept an older
               result and the reason on screen was the only trace. */
            noteDiag("", code === "aerial-failed" ? "shuffle-aerial-failed" : code);
            var done = aerialDone; aerialDone = null; aerialOk = false; done(false); return;
        }
        noteDiag("", code);
        showLabel(code === "aerial-no-relay"
            ? APL.t("The Aerial relay is missing here, so photos are showing instead. Reinstall with Aurora Setup, or choose Photos or Shuffle in Settings, Screen Saver, Type.")
            : code === "aerial-black"
            ? APL.t("The Aerial video played without a picture here, so photos are showing instead. Check the network, or choose Photos or Shuffle in Settings, Screen Saver, Type.")
            : APL.t("The Aerial videos did not load here, so photos are showing instead. Check the network, or choose Photos or Shuffle in Settings, Screen Saver, Type."), 9000);
        startStills("photos");
    }

    function nextAerial() {
        var a = pickAerial();
        if (!a) {
            if (aerialDone) { noteReason("no-aerial"); var done = aerialDone; aerialDone = null; aerialOk = false; done(false); return; }
            noteReason("no-aerial");
            showLabel(APL.t("No Aerial videos are chosen, so photos are showing instead. Choose themes or places in Settings, Screen Saver, Aerial Themes."), 9000);
            startStills("photos"); return;
        }
        var next = vids[1 - vcur], prev = vids[vcur], g = gen;
        clearTimeout(watchdog);
        clearTimeout(capTimer);
        clearTimeout(frameTimer);
        /* 1080p first (it starts sooner and every screen decodes it), then 4K.
           The still under the video (startBackdrop) and the drawn gradient
           stay on screen until a real picture is confirmed below: the video
           element is transparent and not is-on until then, so a video that
           "plays" in black can no longer cover them (1.99.57). */
        var sources = [];
        [a[4], a[3]].forEach(function (u) { if (u && sources.indexOf(u) < 0) sources.push(u); });
        if (!sources.length) { aerialFailed(); return; }
        var confirmed = false, playing = false, blackArmed = false;
        var frameSeen = false, progressed = false, lastTime = -1;
        function alive() { return active && g === gen; }
        function confirm() {
            if (confirmed || !alive()) return;
            confirmed = true;
            clearTimeout(watchdog);
            clearTimeout(frameTimer);
            tries = 0;
            aerialFailKind = "";
            noteDiag(relay.base ? "on" : sys.PREVIEW ? "direct" : "off", "aerial-ok");
            root.classList.add("is-video");
            next.classList.add("is-on");
            prev.classList.remove("is-on");
            setTimeout(function () {
                if (vids[vcur] === prev) return;   // a fast next video made prev the current one: never pause it
                try { prev.pause(); prev.removeAttribute("src"); prev.load(); } catch (e) {}
            }, 2600);
            vcur = 1 - vcur;
            lastId = "aerial:" + a[3];
            showLabel(APL.t(a[0]));
            /* An error after a real picture: the next video, not a frozen frame. */
            next.onerror = function () {
                if (!alive() || vids[vcur] !== next) return;
                clearTimeout(capTimer);
                if (aerialDone) { var done = aerialDone; aerialDone = null; aerialOk = false; done(false); return; }
                nextAerial();
            };
            /* In Shuffle a video is one segment of the mix, not the whole show. */
            if (aerialDone) capTimer = setTimeout(function () {
                if (!alive() || !aerialDone) return;
                var done = aerialDone; aerialDone = null; done(true);
            }, AERIAL_SEGMENT);
        }
        /* A real picture, any one sign of it: a presented frame, the time
           advancing, or playing with a video size. #77 was the opposite
           (size OR progress missing killed videos playing fine on Samsung);
           black below needs every sign missing at once. */
        function checkFrame() {
            if (confirmed || !alive()) return;
            var t = next.currentTime || 0;
            /* Progress is time advancing between polls, never an absolute
               currentTime: a reused element can still report the previous
               source's time before the new one loads, and that confirmed a
               black video as a picture (1.99.70). */
            if (lastTime >= 0 && t > lastTime + 0.05) progressed = true;
            lastTime = t;
            if (frameSeen || progressed || (playing && next.videoWidth > 0)) { confirm(); return; }
            clearTimeout(frameTimer);
            frameTimer = setTimeout(checkFrame, FRAME_POLL_MS);
        }
        function failSource(kind) {
            if (confirmed || !alive()) return;
            aerialFailKind = kind;
            clearTimeout(watchdog);
            clearTimeout(frameTimer);
            next.classList.remove("is-on");
            sources.shift();
            if (!sources.length) { aerialFailed(); return; }
            startSource();
        }
        function startSource() {
            playing = false; blackArmed = false;
            frameSeen = false; progressed = false; lastTime = -1;
            next.classList.remove("is-on");
            next.src = http(sources[0]);
            /* The watchdog counts from src being set, never from asking the
               relay: a slow bridge used to eat both sources before the first
               address was even set (1.99.57). */
            clearTimeout(watchdog);
            watchdog = setTimeout(function () { failSource("timeout"); }, AERIAL_WATCHDOG);
            try { var p = next.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
            if (next.requestVideoFrameCallback) {
                try {
                    next.requestVideoFrameCallback(function () { frameSeen = true; checkFrame(); });
                } catch (e) {}
            }
            clearTimeout(frameTimer);
            frameTimer = setTimeout(checkFrame, FRAME_POLL_MS);
        }
        next.onplaying = function () {
            if (!alive() || confirmed) return;
            playing = true;
            if (!blackArmed) {
                blackArmed = true;
                /* Playing, but after the grace still no size, no progress and
                   no frame: a black video (#72). The other source, then
                   another video, then photos with the reason. */
                clearTimeout(watchdog);
                watchdog = setTimeout(function () { failSource("black"); }, AERIAL_BLACK_MS);
            }
            checkFrame();
        };
        next.onloadeddata = function () { checkFrame(); };
        next.oncanplay = function () { checkFrame(); };
        next.onended = function () {
            if (!alive()) return;
            clearTimeout(capTimer);
            if (aerialDone) { var done = aerialDone; aerialDone = null; done(true); return; }
            nextAerial();
        };
        next.onerror = function () { if (g === gen) failSource("error"); };
        withRelay(function () {
            if (!alive()) return;
            startSource();
        });
    }
    /* Where a video is read from. Apple's server is https only since December 2026 (its http address redirects
       there), with a certificate the screens don't know: the launcher's service on the screen relays it
       (sys.aerialBase, asked once and again after a failure). Android and the PC preview: straight from Apple. */
    var relay = { base: null, known: false, asking: null };
    function withRelay(fn) {
        if (relay.known) { fn(); return; }
        if (!relay.asking) {
            var ask;
            try { ask = sys.aerialBase ? sys.aerialBase() : Promise.resolve(null); }
            catch (e) { ask = Promise.resolve(null); }
            relay.asking = ask.then(function (b) {
                relay.base = b || null; relay.known = true; relay.asking = null;
                noteDiag(relay.base ? "on" : sys.PREVIEW ? "direct" : "off", "");
            }, function () {
                relay.base = null; relay.known = true; relay.asking = null;
                noteDiag(sys.PREVIEW ? "direct" : "off", "");
            });
        }
        relay.asking.then(fn);
    }
    function relayAgain() { relay.known = false; if (sys.aerialAgain) sys.aerialAgain(); }
    function http(url) {
        var u = String(url).replace(/^http:/, "https:");
        return relay.base ? relay.base + u.replace(/^https:\/\/sylvan\.apple\.com\//, "") : u;
    }

    function stopVideos() {
        clearTimeout(watchdog);
        clearTimeout(capTimer);
        clearTimeout(frameTimer);
        (vids || []).forEach(function (v) {
            v.onplaying = v.onended = v.onerror = v.onloadeddata = v.oncanplay = null;
            v.classList.remove("is-on");
            try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {}
        });
    }
    /* The still under the video takes over: fade the video out, then stop it. */
    function hideVideos() {
        clearTimeout(capTimer);
        clearTimeout(frameTimer);
        root.classList.remove("is-video");
        (vids || []).forEach(function (v) {
            v.onplaying = v.onended = v.onerror = v.onloadeddata = v.oncanplay = null;
            v.classList.remove("is-on");
        });
        var g = gen;
        setTimeout(function () {
            if (g !== gen || root.classList.contains("is-video")) return;
            (vids || []).forEach(function (v) { try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {} });
        }, 2600);
    }

    /* ---------- stills: app artwork and photos ---------- */
    function artItems() {
        return ((APL.allApps && APL.allApps()) || [])
            .map(function (a) {
                var url = a.bg || a.tile || a.icon || "";
                return url ? { id: "art:" + url, kind: "art", url: url, name: a.name || "" } : null;
            })
            .filter(Boolean);
    }
    /* The launcher's own backdrops ship with it: Photos can never be empty. */
    function localPhotos() {
        return ["dusk", "forest", "linen", "night"].map(function (n) {
            return { id: "photo:images/backdrops/" + n + ".jpg", kind: "photos",
                     url: "images/backdrops/" + n + ".jpg", name: "" };
        });
    }
    /* Photos without an account: the launcher's own wallpapers first, then the
       viewer's album when one is pasted in Settings (loadAlbum). */
    function photoItems() {
        var walls = ((APL.wallpapers && APL.wallpapers.list()) || []).filter(function (w) { return w.url; })
            .map(function (w) { return { id: "photo:" + w.url, kind: "photos", url: w.url, name: w.name || "" }; });
        var seen = {}, out = [];
        immichItems.concat(walls, albumItems).forEach(function (it) { if (!seen[it.id]) { seen[it.id] = true; out.push(it); } });
        return out.length ? out : localPhotos();
    }
    function stillItems(kind) { return kind === "photos" ? photoItems() : artItems(); }

    /* ---------- Immich (1.99.69) ----------
       Address + API key (+ optional album id) in apl.immich.conn, written
       here in Settings or arriving in the configuration package (key only
       in the warned variant). Photos come from POST /api/search/random
       (or GET /api/albums/<id>), previews from
       /api/assets/<id>/thumbnail?size=preview. The key travels in the
       x-api-key header; the picture itself is fetched as a blob so the
       key never sits in an image address (the ?apiKey= form Immich also
       accepts is only the fallback when the blob fetch is refused, and
       it goes to the viewer's own server). Nothing is logged. */
    var IMMICH_STORE = "apl.immich.conn";
    function immichConn() {
        try {
            var c = JSON.parse(global.localStorage.getItem(IMMICH_STORE) || "null");
            if (!c || !validUrl(c.url || "")) return null;
            return { url: String(c.url).replace(/\/+$/, ""),
                     key: typeof c.key === "string" ? c.key : "",
                     album: typeof c.album === "string" ? c.album : "" };
        } catch (e) { return null; }
    }
    function immichSave(patch) {
        var c = immichConn() || { url: "", key: "", album: "" };
        Object.keys(patch).forEach(function (k) { c[k] = patch[k]; });
        try {
            if (!c.url && !c.key && !c.album) global.localStorage.removeItem(IMMICH_STORE);
            else global.localStorage.setItem(IMMICH_STORE, JSON.stringify(c));
        } catch (e) {}
        immichItems = [];
        return c;
    }
    /* Assets as Immich lists them (search/random array, or an album's
       assets): images only, capped, preview address built here. */
    function parseImmichAssets(data, base) {
        var list = null;
        if (Object.prototype.toString.call(data) === "[object Array]") list = data;
        else if (data && Object.prototype.toString.call(data.assets) === "[object Array]") list = data.assets;
        if (!list || !validUrl(base)) return [];
        var out = [], seen = {};
        list.forEach(function (a) {
            if (out.length >= MAX_PHOTOS || !a || typeof a.id !== "string") return;
            if (!/^[A-Za-z0-9-]{8,64}$/.test(a.id) || seen[a.id]) return;
            if (a.type && a.type !== "IMAGE") return;
            seen[a.id] = true;
            out.push({ id: "immich:" + a.id, kind: "photos", immich: true,
                       url: base.replace(/\/+$/, "") + "/api/assets/" + a.id + "/thumbnail?size=preview",
                       name: typeof a.originalFileName === "string" ? a.originalFileName : "" });
        });
        return out;
    }
    function immichRequest(conn, method, path, body, done) {
        var xhr;
        try { xhr = new XMLHttpRequest(); } catch (e) { done(0, null); return; }
        xhr.open(method, conn.url + path, true);
        xhr.timeout = 10000;
        xhr.setRequestHeader("x-api-key", conn.key);
        if (body) xhr.setRequestHeader("Content-Type", "application/json");
        xhr.onreadystatechange = function () {
            if (xhr.readyState !== 4) return;
            var data = null;
            try { data = JSON.parse(xhr.responseText); } catch (e) {}
            done(xhr.status, data);
        };
        xhr.onerror = function () { done(0, null); };
        try { xhr.send(body ? JSON.stringify(body) : null); } catch (e) { done(0, null); }
    }
    function loadImmich() {
        immichItems = [];
        var conn = immichConn();
        if (!conn || !conn.key) return;
        var g = gen;
        function got(status, data) {
            if (g !== gen) return;
            var items = status >= 200 && status < 300 ? parseImmichAssets(data, conn.url) : [];
            if (items.length) { immichItems = items; return; }
            /* Older Immich: /api/assets/random instead of search/random. */
            if (!conn.album && status !== 401 && status !== 403) {
                immichRequest(conn, "GET", "/api/assets/random?count=" + MAX_PHOTOS, null, function (st2, d2) {
                    if (g !== gen) return;
                    immichItems = st2 >= 200 && st2 < 300 ? parseImmichAssets(d2, conn.url) : [];
                });
            }
        }
        if (conn.album) immichRequest(conn, "GET", "/api/albums/" + encodeURIComponent(conn.album), null, got);
        else immichRequest(conn, "POST", "/api/search/random", { size: MAX_PHOTOS, type: "IMAGE" }, got);
    }
    /* testImmich(cb): cb(message) — read-only, counts what would show. */
    function testImmich(cb) {
        var conn = immichConn();
        if (!conn || !conn.key) {
            cb(APL.t("Immich is not set up yet: set its address and API key here, or in Aurora Setup."));
            return;
        }
        function answer(status, data) {
            if (status === 401 || status === 403) {
                cb(APL.t("Immich refused that API key. Create one in Immich under Account Settings, API Keys."));
                return;
            }
            var items = status >= 200 && status < 300 ? parseImmichAssets(data, conn.url) : [];
            if (items.length) {
                cb(APL.t("Immich connected: {n} photos ready for the screen saver.", { n: items.length }));
            } else if (status >= 200 && status < 300) {
                cb(APL.t("Immich answered, but no photos came back (empty album or library?)."));
            } else {
                cb(APL.t("Immich did not answer. Check the address and that this screen is on the same network."));
            }
        }
        if (conn.album) immichRequest(conn, "GET", "/api/albums/" + encodeURIComponent(conn.album), null, answer);
        else immichRequest(conn, "POST", "/api/search/random", { size: 5, type: "IMAGE" }, answer);
    }
    /* One Immich preview as a blob URL (key in the header, never in the
       address); the ?apiKey= address is the fallback. cb(url or ""). */
    var immichBlobUrl = "";
    function immichPicture(item, cb) {
        var conn = immichConn();
        if (!conn || !conn.key) { cb(""); return; }
        var xhr;
        try { xhr = new XMLHttpRequest(); } catch (e) { cb(""); return; }
        xhr.open("GET", item.url, true);
        xhr.timeout = 10000;
        xhr.responseType = "blob";
        xhr.setRequestHeader("x-api-key", conn.key);
        xhr.onreadystatechange = function () {
            if (xhr.readyState !== 4) return;
            if (xhr.status >= 200 && xhr.status < 300 && xhr.response && global.URL && URL.createObjectURL) {
                if (immichBlobUrl && URL.revokeObjectURL) URL.revokeObjectURL(immichBlobUrl);
                immichBlobUrl = URL.createObjectURL(xhr.response);
                cb(immichBlobUrl);
            } else {
                cb(item.url + "&apiKey=" + encodeURIComponent(conn.key));
            }
        };
        xhr.onerror = function () { cb(item.url + "&apiKey=" + encodeURIComponent(conn.key)); };
        try { xhr.send(); } catch (e) { cb(""); }
    }

    /* The album address: one image, or a JSON list. Read once per run, kept
       on the screen for a day, and a failure just leaves the wallpapers. */
    function loadAlbum() {
        loadImmich();
        albumItems = [];
        var url = String(sys.pref("saverPhotoUrl") || "").trim();
        if (!validUrl(url)) return;
        if (isImageUrl(url)) { albumItems = parsePhotos([url]); return; }
        var cached = null;
        try { cached = JSON.parse(global.localStorage.getItem("apl.saverPhotos") || "null"); } catch (e) {}
        if (cached && cached.url === url && Date.now() - (cached.at || 0) < 86400000) {
            albumItems = parsePhotos(cached.items || []);
            return;
        }
        if (cached && cached.url === url) albumItems = parsePhotos(cached.items || []);   // stale while re-reading
        var g = gen, xhr;
        try { xhr = new XMLHttpRequest(); } catch (e) { return; }
        xhr.open("GET", url, true);
        xhr.timeout = 8000;
        xhr.onreadystatechange = function () {
            if (xhr.readyState !== 4 || g !== gen) return;
            if (xhr.status < 200 || xhr.status >= 300) return;
            var items;
            try { items = parsePhotos(JSON.parse(xhr.responseText)); } catch (e) { return; }
            if (!items.length) return;
            albumItems = items;
            try {
                global.localStorage.setItem("apl.saverPhotos", JSON.stringify({
                    url: url, at: Date.now(),
                    items: items.map(function (it) { return { url: it.url, title: it.name }; })
                }));
            } catch (e) {}
        };
        try { xhr.send(); } catch (e) {}
    }

    /* Show one still, crossfading over whatever is there. The picture is
       loaded first (8 s at most): a broken address is skipped, never a
       black screen held for the whole slide. done(false) = skipped. */
    function showStill(item, done) {
        clock();
        if (!item || !item.url) { done(false); return; }
        var g = gen, img = new Image(), settled = false;
        function settle(ok) {
            if (settled) return;
            settled = true;
            clearTimeout(loadTimer);
            img.onload = img.onerror = null;
            if (!active || g !== gen) return;
            if (!ok) { done(false); return; }
            var nextLayer = layers[1 - cur];
            nextLayer.style.backgroundImage = cssUrl(item._shownUrl || item.url);
            nextLayer.classList.remove("is-on", "is-pan-a", "is-pan-b");
            void nextLayer.offsetWidth;
            idx++;
            nextLayer.classList.add("is-on");
            if (!root.classList.contains("no-motion")) nextLayer.classList.add(idx % 2 ? "is-pan-a" : "is-pan-b");
            layers[cur].classList.remove("is-on");
            cur = 1 - cur;
            hideVideos();
            lastId = item.id;
            if (now() >= labelHoldUntil) showLabel(item.kind === "photos" && !item.name ? APL.t("Memories") : item.name);
            done(true);
        }
        img.onload = function () { settle(true); };
        img.onerror = function () { settle(false); };
        loadTimer = setTimeout(function () { settle(false); }, 8000);
        if (item.immich) {
            immichPicture(item, function (url) {
                if (!active || g !== gen) return;
                if (!url) { settle(false); return; }
                item._shownUrl = url;
                img.src = url;
            });
        } else img.src = assetUrl(item.url);
    }
    /* Warm only the next still, so its crossfade is ready and nothing more
       is held in memory than the picture on screen and the one after it. */
    function preloadNext(item) {
        if (!item || !item.url || item.immich) return;
        var img = new Image();
        img.src = assetUrl(item.url);
    }

    /* A picture under the clock from the first second, while a video loads
       or a still is fetched: never the clock alone on black. */
    function startBackdrop() {
        var item = pickFrom(photoItems().concat(artItems()), lastId);
        if (!item) item = localPhotos()[0];
        var layer = layers[cur], g = gen;
        layer.style.backgroundImage = cssUrl(item.url);
        layer.classList.add("is-on");
        /* A backdrop address that does not load must not leave a dark layer
           over the gradient: swap in a local backdrop (through APL_ASSET);
           if even that fails, the drawn gradient is what shows. */
        var img = new Image(), fellBack = false;
        img.onerror = function () {
            if (!active || g !== gen || layer !== layers[cur]) return;
            if (!fellBack && item.url !== localPhotos()[0].url) {
                fellBack = true;
                layer.style.backgroundImage = cssUrl(localPhotos()[0].url);
                var img2 = new Image();
                img2.onerror = img.onerror;
                img2.src = assetUrl(localPhotos()[0].url);
                return;
            }
            /* Even the local backdrop failed: no picture layer at all, so
               the drawn gradient is the show — never clock on black. */
            layer.style.backgroundImage = "";
            layer.classList.remove("is-on");
        };
        img.src = assetUrl(item.url);
    }
    function startArt() { startStills("art"); }
    function startStills(kind) {
        clearTimeout(slideTimer);
        hideVideos();
        bagItems = [];
        fails = 0;
        nextStill(kind);
    }
    function nextStill(kind) {
        if (!active) return;
        if (!bagItems.length) {
            bagItems = shuffled(stillItems(kind));
            if (bagItems.length > 1 && bagItems[0].id === lastId) bagItems.push(bagItems.shift());
        }
        var item = bagItems.shift();
        if (!item) {                       // nothing of this kind: the local photos, and say so
            if (kind !== "photos") {
                noteReason("no-art");
                showLabel(APL.t("No app artwork was found, so photos are showing instead."), 9000);
                startStills("photos"); return;
            }
            bagItems = shuffled(localPhotos());
            item = bagItems.shift();
        }
        preloadNext(bagItems[0]);
        showStill(item, function (ok) {
            if (!active) return;
            if (!ok) {
                if (++fails < 8) { nextStill(kind); return; }
                fails = 0;
                noteReason(kind === "photos" ? "photos-failed" : "art-failed");
                showLabel(kind === "photos"
                    ? APL.t("Those photos did not load, so the launcher wallpapers are showing instead.")
                    : APL.t("That artwork did not load, so photos are showing instead."), 9000);
                bagItems = [];
                if (kind === "photos") { albumItems = []; startStills("photos"); return; }
                startStills("photos");
                return;
            }
            fails = 0;
            slideTimer = setTimeout(function () { nextStill(kind); }, slideSecs() * 1000);
        });
    }

    /* ---------- Shuffle (tvOS 27.2) ---------- */
    function shuffleSources() {
        var out = [];
        if (sys.pref("saverShuffleAerial") !== false && aerialOk && !sys.PREVIEW_NO_VIDEO && (global.APL_AERIALS || []).length) out.push("aerial");
        if (sys.pref("saverShuffleArt") !== false && artItems().length) out.push("art");
        if (sys.pref("saverShufflePhotos") !== false && photoItems().length) out.push("photos");
        return out;
    }
    function nextShuffle() {
        if (!active) return;
        var sources = shuffleSources();
        if (!sources.length) {
            var allOff = sys.pref("saverShuffleAerial") === false && sys.pref("saverShuffleArt") === false &&
                         sys.pref("saverShufflePhotos") === false;
            if (allOff) {
                noteReason("shuffle-off");
                showLabel(APL.t("Every Shuffle source is off, so photos are showing instead. Turn sources on in Settings, Screen Saver, Shuffle."), 9000);
            } else {
                /* The sources are on but Aerial just failed and art/photos
                   are off: keep that result in Showing (1.99.70) instead of
                   overwriting it with "every source is off", which is false. */
                showLabel(APL.t("The Aerial videos did not load here, so Shuffle carries on with photos and artwork."), 9000);
            }
            startStills("photos"); return;
        }
        bagKinds = bagKinds.filter(function (k) { return sources.indexOf(k) !== -1; });
        if (!bagKinds.length) bagKinds = buildBag(sources, lastKind);
        var kind = bagKinds.shift();
        lastKind = kind;
        if (kind === "aerial") {
            tries = 0;
            aerialDone = function (ok) {
                if (!active) return;
                if (!ok) { showLabel(APL.t("The Aerial videos did not load here, so Shuffle carries on with photos and artwork."), 9000); }
                nextShuffle();
            };
            nextAerial();
            return;
        }
        var item = pickFrom(stillItems(kind), lastId);
        showStill(item, function (ok) {
            if (!active) return;
            if (!ok && ++fails < 8) { nextShuffle(); return; }
            fails = 0;
            slideTimer = setTimeout(nextShuffle, slideSecs() * 1000);
        });
    }

    /* ---------- moving clock ----------
       Settings › Screen Savers › Move the Clock, for OLED screens: every 1 to 5 minutes the clock goes to
       the next corner, clockwise, a few pixels off each time, so it never lands twice on the same spot.
       Each corner is measured from its own two edges, so a wider time (9:59, then 10:00) grows inward. */
    var moveTimer = null, corner = 0, EDGE_X = 90, EDGE_Y = 60, JITTER = 28;
    function nudge(edge) { return (edge + Math.floor(Math.random() * (JITTER + 1))) + "px"; }
    function placeClock(c) {
        var s = timeEl.style, right = c === 1 || c === 2, bottom = c >= 2;
        s.top = bottom ? "auto" : nudge(EDGE_Y);
        s.bottom = bottom ? nudge(EDGE_Y) : "auto";
        s.left = right ? "auto" : nudge(EDGE_X);
        s.right = right ? nudge(EDGE_X) : "auto";
        s.width = "auto"; s.transform = "none"; s.textAlign = right ? "right" : "left";
        if (glassClock) glassClock.align(right ? "right" : "left");      // its text is set on the side of the corner
        // The place name of the Aerial videos sits at the bottom left: across the screen while the clock is there
        labelEl.style.left = c === 3 ? "auto" : "";
        labelEl.style.right = c === 3 ? EDGE_X + "px" : "";
    }
    function moveClock() {
        if (!active) return;
        corner = (corner + 1) % 4;                              // 0 top left, 1 top right, 2 bottom right, 3 bottom left
        if (root.classList.contains("no-motion")) { placeClock(corner); return; }
        timeEl.classList.add("is-away");                        // fades out, moves, fades back in
        setTimeout(function () {
            if (!active) return;
            placeClock(corner);
            timeEl.classList.remove("is-away");
        }, 900);
    }
    function startMoving() {
        stopMoving();
        var every = Number(sys.pref("screensaverClockMove"));
        if (!every || !isFinite(every) || every <= 0) return;
        root.classList.add("is-moving");
        corner = 1;                                             // top right, where the small clock always was
        placeClock(corner);
        moveTimer = setInterval(moveClock, every * 60000);
    }
    function stopMoving() {
        clearInterval(moveTimer);
        moveTimer = null;
        if (glassClock) {       // only the place: its style also holds its size
            ["top", "bottom", "left", "right", "width", "transform", "textAlign"].forEach(function (k) { timeEl.style[k] = ""; });
            glassClock.align(null);
        } else timeEl.removeAttribute("style");
        labelEl.removeAttribute("style");
        timeEl.classList.remove("is-away");
        root.classList.remove("is-moving");
    }

    /* ---------- the photo album address (Settings › Screen Savers › Photos) ---------- */
    function editPhotoUrl() {
        var box = el("div", "pprompt");
        box.innerHTML = '<div class="pprompt__box"><h2 class="pprompt__title"></h2>' +
            '<input class="pprompt__input" type="text" maxlength="500" spellcheck="false" autocapitalize="off" autocomplete="off">' +
            '<p class="pprompt__hint"></p></div>';
        box.querySelector(".pprompt__title").textContent = APL.t("Photo Album Address");
        box.querySelector(".pprompt__hint").textContent = APL.t("One image address, or a JSON list of image addresses. Empty clears it. OK to confirm · Back to cancel");
        document.body.appendChild(box);
        var input = box.querySelector("input"), done = false;
        input.value = String(sys.pref("saverPhotoUrl") || "");
        function finish(ok) {
            if (done) return;
            done = true;
            var v = input.value.trim();
            if (box.parentNode) box.parentNode.removeChild(box);
            if (!ok) return;
            if (v && !validUrl(v)) { if (APL.toast) APL.toast(APL.t("That address doesn't look right. Nothing was saved.")); return; }
            sys.setPref("saverPhotoUrl", v);
            try { global.localStorage.removeItem("apl.saverPhotos"); } catch (e) {}
            if (APL.toast) APL.toast(v ? APL.t("Photo album saved. It shows in Photos and in Shuffle.") : APL.t("Photo album cleared."));
        }
        input.addEventListener("keydown", function (e) {
            if (e.keyCode === 13) { e.preventDefault(); e.stopPropagation(); finish(true); }
            else if (e.keyCode === 27 || e.keyCode === 10009) { e.preventDefault(); e.stopPropagation(); finish(false); }
        });
        setTimeout(function () { input.focus(); try { input.select(); } catch (e) {} }, 50);
    }

    function promptText(title, hint, value, finish) {
        var box = el("div", "pprompt");
        box.innerHTML = '<div class="pprompt__box"><h2 class="pprompt__title"></h2>' +
            '<input class="pprompt__input" type="text" maxlength="500" spellcheck="false" autocapitalize="off" autocomplete="off">' +
            '<p class="pprompt__hint"></p></div>';
        box.querySelector(".pprompt__title").textContent = title;
        box.querySelector(".pprompt__hint").textContent = hint;
        document.body.appendChild(box);
        var input = box.querySelector("input"), done = false;
        input.value = value || "";
        function close(ok) {
            if (done) return;
            done = true;
            var v = input.value.trim();
            if (box.parentNode) box.parentNode.removeChild(box);
            if (ok) finish(v);
        }
        input.addEventListener("keydown", function (e) {
            if (e.keyCode === 13) { e.preventDefault(); e.stopPropagation(); close(true); }
            else if (e.keyCode === 27 || e.keyCode === 10009) { e.preventDefault(); e.stopPropagation(); close(false); }
        });
        setTimeout(function () { input.focus(); try { input.select(); } catch (e) {} }, 50);
    }
    function editImmichUrl() {
        var conn = immichConn();
        promptText(APL.t("Immich Address"),
            APL.t("Your Immich server, like http://192.168.1.10:2283. Empty clears Immich. OK to confirm · Back to cancel"),
            conn ? conn.url : "", function (v) {
                if (v && !validUrl(v)) { if (APL.toast) APL.toast(APL.t("That address doesn't look right. Nothing was saved.")); return; }
                immichSave({ url: v.replace(/\/+$/, "") });
                if (APL.toast) APL.toast(v ? APL.t("Immich address saved. Now set its API key.") : APL.t("Immich cleared."));
            });
    }
    function editImmichKey() {
        var conn = immichConn();
        promptText(APL.t("Immich API Key"),
            APL.t("Create it in Immich under Account Settings, API Keys. It stays on this screen and is sent only to your Immich. Empty keeps the saved key; a dash (-) clears it. OK to confirm · Back to cancel"),
            "", function (v) {
                if (!v) { if (APL.toast) APL.toast(conn && conn.key ? APL.t("Immich API key kept.") : APL.t("No Immich API key saved yet.")); return; }
                immichSave({ key: v === "-" ? "" : v.replace(/[\s"']/g, "") });
                if (APL.toast) APL.toast(v === "-" ? APL.t("Immich API key cleared.") : APL.t("Immich API key saved. Use Test Immich to check it."));
            });
    }
    function editImmichAlbum() {
        var conn = immichConn();
        promptText(APL.t("Immich Album"),
            APL.t("Optional: the album id from its Immich address. Empty shows random photos from the library. OK to confirm · Back to cancel"),
            conn ? conn.album : "", function (v) {
                if (v && !/^[A-Za-z0-9-]{8,64}$/.test(v)) { if (APL.toast) APL.toast(APL.t("That does not look like an album id. Nothing was saved.")); return; }
                immichSave({ album: v });
                if (APL.toast) APL.toast(v ? APL.t("Immich album saved.") : APL.t("Immich will show random photos."));
            });
    }

    /* ---------- start / stop ---------- */
    /* forceMode: Preview in Settings › Screen Saver › Type shows the focused
       type in full screen without changing the chosen one. */
    function start(forceMode) {
        if (active) return;
        if (!root) buildDom();
        /* The connect form leaves the focus in a text field, and the launcher
           ignores keys while one is focused: the saver could not be closed. */
        var ae = document.activeElement;
        if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA") && ae.blur) ae.blur();
        active = true;
        gen++;
        /* The last result stays until a new one replaces it (1.99.57). */
        bagKinds = []; bagItems = []; lastId = ""; lastKind = ""; fails = 0; aerialOk = true; aerialDone = null;
        root.classList.toggle("no-motion", !!sys.pref("reduceMotion"));
        root.classList.add("is-active");
        clock();
        mode = MODES[forceMode] ? forceMode : sys.pref("screensaverStyle") || "aerial";
        if (!MODES[mode]) mode = "aerial";
        root.classList.toggle("is-dark", mode === "dark");
        root.classList.toggle("is-clock", mode === "clock");
        root.classList.toggle("is-photos", mode === "photos" || mode === "shuffle");
        if (glassClock) glassClock.apply();                     // its Automatic size and side follow the type
        startMoving();
        if (mode === "dark") { noteReason("dark"); return; }
        startBackdrop();
        if (mode === "aerial" && !sys.PREVIEW_NO_VIDEO) {
            /* is-video comes with the confirmed picture (nextAerial), not
               before it: until then the still and gradient are the show. */
            tries = 0; aerialFailKind = "";
            nextAerial();
        } else if (mode === "shuffle") {
            loadAlbum();
            nextShuffle();
        } else if (mode === "photos") {
            loadAlbum();
            startStills("photos");
        } else if (mode === "aerial") {
            startStills("photos");
        } else {
            startArt();
        }
    }

    function stop() {
        if (!active) return;
        active = false;
        gen++;
        aerialDone = null;
        labelTimers.forEach(function (t) { clearTimeout(t); });
        labelTimers = [];
        clearTimeout(slideTimer);
        clearTimeout(loadTimer);
        stopMoving();
        stopVideos();
        layers.forEach(function (l) { l.classList.remove("is-on", "is-pan-a", "is-pan-b"); });
        root.classList.remove("is-active", "is-video", "is-dark", "is-clock", "is-photos");
        lastInput = now();
    }

    // Any key: resets the idle time; if the screen saver is running, exits it without acting.
    APL.addHotkey(function () {
        lastInput = now();
        if (active) { stop(); return true; }
        return false;
    });

    // The Control Center over the apps (LG, webos.js) is a page of its own: never a screen saver there
    if (!APL.ccOverlay) setInterval(function () {
        if (document.hidden) return;        // behind an app: visibilitychange restarts the idle count on return
        var delay = sys.pref("screensaverDelay");
        // Only with the launcher really in front: an app over it can leave the page "visible", and the
        // screen saver would then greet the return to the Home Screen
        var front = document.visibilityState !== "hidden" && (!document.hasFocus || document.hasFocus());
        if (!active && delay && front && now() - lastInput > delay * 60000) start();
        if (active) clock();
    }, 10000);

    // Back from an app, or Home (an app control, not a key): the Home Screen, never the screen saver.
    // The idle time starts again from there, not from the last key pressed in the launcher.
    function back() { if (active) stop(); lastInput = now(); }
    document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "hidden") stop();
        else back();
    });
    global.addEventListener("appcontrol", back);

    /* touch: a screen that draws its own keys (the Home app) consumes them
       before the launcher's hotkey above, so it has to say the viewer is
       there, or the saver comes up over it. */
    APL.screensaver = { start: start, stop: stop, isActive: function () { return active; },
        lastReason: readReason, diag: readDiag,
        touch: function () { lastInput = now(); }, editPhotoUrl: editPhotoUrl,
        editImmichUrl: editImmichUrl, editImmichKey: editImmichKey,
        editImmichAlbum: editImmichAlbum, testImmich: testImmich,
        immichConn: immichConn,
        _test: { shuffled: shuffled, buildBag: buildBag, pickFrom: pickFrom,
                 parsePhotos: parsePhotos, validUrl: validUrl, isImageUrl: isImageUrl,
                 localPhotos: localPhotos, artItems: artItems, photoItems: photoItems,
                 shuffleSources: shuffleSources, MODES: MODES, assetUrl: assetUrl,
                 noteReason: noteReason, readReason: readReason,
                 noteDiag: noteDiag, readDiag: readDiag, parseImmichAssets: parseImmichAssets } };

    /* ---------- Aerial behind the Home Screen ----------
       Settings › Appearance › Top Shelf › Wallpaper › Aerial (Video) (30/11: a video behind the Home Screen is
       among the most asked for in every launcher). The Top Shelf layers are see-through then (genart.js gives
       the wallpaper the css "transparent"), and two videos under them follow each other with a crossfade,
       as in the screen saver. They play only with the Home Screen in front: not under an app, the screen
       saver (which plays its own) or a trailer. The 1080p H.264 copy: one 4K HEVC decode the whole time
       left the screen less smooth, and under the glass and the shade the 4K shows no more. */
    var home = { el: null, vids: null, cur: 0, on: false, tries: 0, watchdog: 0, frame: 0, pausedAt: 0, history: [] };
    function homeBuild() {
        home.el = el("div", "homeaerial");
        home.vids = [el("video", "homeaerial__video"), el("video", "homeaerial__video")];
        home.vids.forEach(function (v) {
            v.muted = true; v.setAttribute("muted", ""); v.setAttribute("playsinline", "");
            v.preload = "auto";
            home.el.appendChild(v);
        });
        // Under every Top Shelf layer: they are added before #bgA, so the very start of the page is under them all
        document.body.insertBefore(home.el, document.body.firstChild);
    }
    function homePick() {
        var off = sys.pref("aerialHidden");
        var list = (global.APL_AERIALS || []).filter(function (a) { return off.indexOf(a[1]) === -1 && off.indexOf(a[0]) === -1; });
        if (!list.length) return null;
        var h = new Date().getHours(), night = h < 7 || h >= 20;
        var pool = list.filter(function (a) { return (night ? a[2] === "night" : a[2] !== "night") && home.history.indexOf(a[4]) === -1; });
        if (!pool.length) { home.history = []; pool = list; }
        var a = pool[Math.floor(Math.random() * pool.length)];
        home.history.push(a[4]); if (home.history.length > 30) home.history.shift();
        return a;
    }
    function homeNext() {
        if (!home.on) return;
        var a = homePick();
        if (!a) return;
        var next = home.vids[1 - home.cur], prev = home.vids[home.cur], sources = [a[4], a[3]].filter(Boolean);
        clearTimeout(home.watchdog);
        clearTimeout(home.frame);
        /* As in the screen saver (1.99.57): the drawn gradient shows until a
           real picture is confirmed, the watchdog counts from src being set
           (not from asking the relay), and black needs size, progress and
           frames all missing after the grace period. */
        var confirmed = false, playing = false, blackArmed = false;
        var frameSeen = false, progressed = false, lastTime = -1;
        function confirm() {
            if (confirmed || !home.on) return;
            confirmed = true;
            clearTimeout(home.watchdog);
            clearTimeout(home.frame);
            home.tries = 0;
            noteDiag(relay.base ? "on" : sys.PREVIEW ? "direct" : "off", "aerial-ok");
            home.el.classList.add("is-on");
            next.classList.add("is-on");
            prev.classList.remove("is-on");
            setTimeout(function () { if (home.vids[home.cur] === next) { try { prev.pause(); prev.removeAttribute("src"); prev.load(); } catch (e) {} } }, 2600);
            home.cur = 1 - home.cur;
            next.onerror = function () { if (home.on && home.vids[home.cur] === next) homeNext(); };
        }
        function checkFrame() {
            if (confirmed || !home.on) return;
            var t = next.currentTime || 0;
            /* Progress is time advancing between polls, never an absolute
               currentTime: a reused element can still report the previous
               source's time before the new one loads, and that confirmed a
               black video as a picture (1.99.70). */
            if (lastTime >= 0 && t > lastTime + 0.05) progressed = true;
            lastTime = t;
            if (frameSeen || progressed || (playing && next.videoWidth > 0)) { confirm(); return; }
            clearTimeout(home.frame);
            home.frame = setTimeout(checkFrame, FRAME_POLL_MS);
        }
        function failSource() {
            if (confirmed || !home.on) return;
            clearTimeout(home.watchdog);
            clearTimeout(home.frame);
            next.classList.remove("is-on");
            sources.shift();
            if (!sources.length) { homeFailed(); return; }
            startSource();
        }
        function startSource() {
            playing = false; blackArmed = false;
            frameSeen = false; progressed = false; lastTime = -1;
            next.classList.remove("is-on");
            next.src = http(sources[0]);
            clearTimeout(home.watchdog);
            home.watchdog = setTimeout(failSource, 15000);
            try { var p = next.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
            if (next.requestVideoFrameCallback) {
                try { next.requestVideoFrameCallback(function () { frameSeen = true; checkFrame(); }); } catch (e) {}
            }
            clearTimeout(home.frame);
            home.frame = setTimeout(checkFrame, FRAME_POLL_MS);
        }
        next.onplaying = function () {
            if (!home.on || confirmed) return;
            playing = true;
            if (!blackArmed) {
                blackArmed = true;
                clearTimeout(home.watchdog);
                home.watchdog = setTimeout(failSource, AERIAL_BLACK_MS);
            }
            checkFrame();
        };
        next.onloadeddata = function () { checkFrame(); };
        next.oncanplay = function () { checkFrame(); };
        next.onended = homeNext;
        next.onerror = function () { failSource(); };
        withRelay(function () {
            if (!home.on || next.onerror === null) return;
            startSource();
        });
    }
    /* Three videos that won't come (no network): the gradient stays, and it tries again in five minutes */
    function homeFailed() {
        clearTimeout(home.watchdog);
        clearTimeout(home.frame);
        if (!home.on) return;
        relayAgain();
        if (++home.tries < 3) { homeNext(); return; }
        home.tries = 0;
        homeStop();
        home.pausedAt = now() + 5 * 60000;
    }
    function homeStop() {
        if (!home.el) return;
        home.on = false;
        clearTimeout(home.watchdog);
        clearTimeout(home.frame);
        home.vids.forEach(function (v) {
            v.onplaying = v.onended = v.onerror = v.onloadeddata = v.oncanplay = null;
            v.classList.remove("is-on");
            try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {}
        });
        home.el.classList.remove("is-on");
    }
    function homeWanted() {
        return !!(APL.wallpapers && APL.wallpapers.isVideo && APL.wallpapers.isVideo()) && !sys.PREVIEW_NO_VIDEO &&
               document.visibilityState !== "hidden" && !active && !APL.ccOverlay &&
               !(APL.trailer && APL.trailer.playing && APL.trailer.playing());
    }
    /* The check is a chain, not a fixed two-second interval: two seconds is
       for the transitions that matter (a trailer starting, the saver ending,
       coming back from an app), which only exist while the video wallpaper
       is the chosen one and the page is in front. When it cannot start at
       all — another wallpaper, the Control Center page, a preview without
       video, or the page hidden behind an app — it asks again in thirty
       seconds, and the events that change that (the wallpaper choice, the
       profile, visibility) call it at once below, so nothing waits on the
       slow cadence. */
    var homeTimer = 0;
    function homeCheck() {
        if (homeTimer) { clearTimeout(homeTimer); homeTimer = 0; }
        var want = homeWanted();
        if (want && !home.on && now() >= home.pausedAt) {
            if (!home.el) homeBuild();
            home.on = true;
            home.el.classList.add("is-on");
            homeNext();
        } else if (!want && home.on) {
            homeStop();
        }
        var canStart = !APL.ccOverlay && !sys.PREVIEW_NO_VIDEO &&
                       document.visibilityState !== "hidden" &&
                       !!(APL.wallpapers && APL.wallpapers.isVideo && APL.wallpapers.isVideo());
        homeTimer = setTimeout(homeCheck, canStart ? 2000 : 30000);
    }
    homeTimer = setTimeout(homeCheck, 2000);
    document.addEventListener("visibilitychange", homeCheck);
    if (sys.onPref) { sys.onPref("shelfWall", homeCheck); sys.onPref("shelfArt", homeCheck); }
    if (sys.profiles && sys.profiles.onChange) sys.profiles.onChange(homeCheck);
    APL.homeAerial = { check: homeCheck, isOn: function () { return home.on; } };
})(window);
