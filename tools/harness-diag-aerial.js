/* Harness for 1.99.70: service diagnostics (liveshelf.js) + Aerial screen
   saver (screensaver.js). No real keys, no network: XHR, timers, DOM and
   video elements are stubs, so every state and fallback is simulated.
   Run: node tools/harness-diag-aerial.js   (exit 1 on any failure)
   What it proves: state words, test routing/results, black-video and
   relay-missing fallbacks, Showing diag codes, label hold.
   What only the TV proves: real keys accepted, the relay answering on
   the Samsung, a real picture from Apple's videos, g1/ge CORS on Tizen. */
"use strict";
var fs = require("fs"), path = require("path"), vm = require("vm");
var ROOT = path.join(__dirname, "..");
var failures = 0, checks = 0;
function ok(cond, name) {
    checks++;
    if (cond) console.log("  ok  " + name);
    else { failures++; console.log("FAIL  " + name); }
}

/* ---------- fake timers ---------- */
function makeTimers() {
    var now = 0, seq = 0, queue = [];
    return {
        setTimeout: function (fn, ms) { var id = ++seq; queue.push({ id: id, at: now + (ms || 0), fn: fn }); return id; },
        clearTimeout: function (id) { queue = queue.filter(function (t) { return t.id !== id; }); },
        setInterval: function () { return ++seq; },
        clearInterval: function () {},
        tick: function (ms) {
            var end = now + ms, guard = 0;
            for (;;) {
                queue.sort(function (a, b) { return a.at - b.at || a.id - b.id; });
                if (!queue.length || queue[0].at > end || ++guard > 500) break;
                var t = queue.shift(); now = Math.max(now, t.at); t.fn();
            }
            now = end;
        }
    };
}

/* ---------- fake DOM ---------- */
function El(tag) {
    this.tagName = (tag || "div").toUpperCase(); this.children = []; this.style = {};
    this._cls = {}; this.textContent = ""; this.offsetTop = 0; this.offsetHeight = 40; this.scrollHeight = 400;
    var self = this;
    this.classList = {
        add: function (c) { self._cls[c] = true; },
        remove: function (c) { delete self._cls[c]; },
        contains: function (c) { return !!self._cls[c]; },
        toggle: function (c, on) { if (on) self._cls[c] = true; else delete self._cls[c]; }
    };
}
El.prototype.appendChild = function (c) { this.children.push(c); c.parentNode = this; return c; };
El.prototype.insertBefore = function (c) { this.children.unshift(c); c.parentNode = this; return c; };
El.prototype.removeChild = function (c) { this.children = this.children.filter(function (x) { return x !== c; }); };
El.prototype.setAttribute = function (k, v) { this[k] = v; };
El.prototype.removeAttribute = function (k) { delete this[k]; };
El.prototype.addEventListener = function () {};
El.prototype.querySelector = function () { return new El("div"); };
El.prototype.focus = function () {}; El.prototype.blur = function () {}; El.prototype.select = function () {};
Object.defineProperty(El.prototype, "innerHTML", { get: function () { return ""; }, set: function () { this.children = []; } });
Object.defineProperty(El.prototype, "className", {
    get: function () { return Object.keys(this._cls).join(" "); },
    set: function (v) { var s = this; this._cls = {}; String(v || "").split(/\s+/).forEach(function (c) { if (c) s._cls[c] = true; }); }
});
function VideoEl() { El.call(this, "video"); this.currentTime = 0; this.videoWidth = 0; this.paused = false; }
VideoEl.prototype = Object.create(El.prototype);
VideoEl.prototype.play = function () {
    this.paused = false;
    var v = this;
    queueMicrotask(function () { if (v.onplaying && !v.paused) v.onplaying(); });
    return { catch: function () {} };
};
VideoEl.prototype.pause = function () { this.paused = true; };
VideoEl.prototype.load = function () {};

function makeWorld(opts) {
    opts = opts || {};
    var timers = makeTimers();
    var store = {};
    var prefs = opts.prefs || {};
    var xhrLog = [];
    var world = { timers: timers, store: store, prefs: prefs, xhrLog: xhrLog, toasts: [] };
    var document = {
        body: new El("body"), visibilityState: "visible", activeElement: null,
        createElement: function (tag) { return tag === "video" ? new VideoEl() : new El(tag); },
        addEventListener: function () {}, hasFocus: function () { return true; }
    };
    world.document = document;
    var APL = {
        t: function (s, p) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return p && p[k] != null ? p[k] : m; }); },
        toast: function (m) { world.toasts.push(m); },
        addHotkey: function () {}, pushNav: function () {}, popNav: function () {},
        Nav: function (o) { this.o = o; },
        sys: {
            pref: function (k) { return prefs[k]; },
            setPref: function (k, v) { prefs[k] = v; },
            PREVIEW: !!opts.preview,
            aerialBase: opts.aerialBase || function () { return Promise.resolve(null); },
            aerialAgain: function () {}
        },
        allApps: function () { return []; },
        wallpapers: { list: function () { return []; }, isVideo: function () { return false; } }
    };
    APL.Nav.prototype.setTiles = function (t) { this.tiles = t; };
    APL.Nav.prototype.focus = function (i) { this.focused = i; if (this.o.onFocus) this.o.onFocus(i, this.tiles && this.tiles[i]); };
    world.APL = APL;
    var sandbox = {
        console: console, Promise: Promise, JSON: JSON, Math: Math, Date: Date,
        setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout,
        setInterval: timers.setInterval, clearInterval: timers.clearInterval,
        document: document, navigator: {},
        localStorage: {
            getItem: function (k) { return k in store ? store[k] : null; },
            setItem: function (k, v) { store[k] = String(v); },
            removeItem: function (k) { delete store[k]; },
            key: function (i) { return Object.keys(store)[i]; },
            get length() { return Object.keys(store).length; }
        },
        performance: { now: function () { return 0; } },
        Image: function () { var im = { set src(v) { this._src = v; if (opts.imageFails && this.onerror) this.onerror(); else if (this.onload) this.onload(); }, get src() { return this._src; } }; return im; },
        XMLHttpRequest: function () {
            var x = { headers: {}, status: 0, responseText: "" };
            x.open = function (m, u) { x.method = m; x.url = u; };
            x.setRequestHeader = function (k, v) { x.headers[k] = v; };
            x.send = function (body) {
                x.body = body; xhrLog.push(x);
                var r = opts.xhr ? opts.xhr(x) : { status: 0, text: "" };
                if (r && r.error) { if (x.onerror) x.onerror(); return; }
                x.status = r.status; x.responseText = r.text || "";
                if (x.onload) x.onload();
            };
            return x;
        }
    };
    sandbox.addEventListener = function () {}; sandbox.location = { reload: function () {} };
    sandbox.window = sandbox; sandbox.global = sandbox; sandbox.APL = APL;
    sandbox.APL_KEYS = opts.keys || {};
    sandbox.APL_AERIALS = opts.aerials || [];
    world.sandbox = sandbox;
    world.load = function (file) {
        vm.runInNewContext(fs.readFileSync(path.join(ROOT, file), "utf8"), sandbox, { filename: file });
    };
    return world;
}
function flush() { return new Promise(function (r) { setImmediate(r); }); }
/* Timers and promises interleaved: the relay ask resolves in a microtask,
   so a single synchronous tick would starve the next video. */
async function advance(w, ms) {
    var left = ms;
    while (left > 0) { var step = Math.min(1000, left); w.timers.tick(step); await flush(); left -= step; }
}

/* ================= diagnostics ================= */
async function diagTests() {
    console.log("service diagnostics");
    var hex32 = "0123456789abcdef0123456789abcdef";
    var w = makeWorld({
        keys: { tmdb: hex32, spotify: "x".repeat(37), trakt: "a".repeat(64), anilist: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig" },
        prefs: { newsOn: true },
        xhr: function (x) {
            if (/themoviedb/.test(x.url)) return { status: 200, text: "{}" };
            if (/anilist/.test(x.url)) return { status: 200, text: '{"data":{"Viewer":{"id":1}}}' };
            if (/g1\.globo/.test(x.url)) return { status: 200, text: "<rss><item><title>x</title></item></rss>" };
            if (/omdbapi/.test(x.url)) return { status: 200, text: '{"Response":"False","Error":"Invalid API key!"}' };
            return { status: 401, text: "" };
        }
    });
    w.store["apl.trakt.auth"] = JSON.stringify({ access: "tok" });
    w.load("launcher/js/liveshelf.js");
    var S = w.APL.serviceState, T = w.APL.serviceStateText;
    ok(S("tmdb") === "configured", "tmdb configured");
    ok(S("youtube") === "absent", "youtube absent");
    ok(S("spotify") === "bad-format", "spotify 37-char value is wrong format (Soloist case)");
    ok(/Wrong format \(37/.test(T("spotify")), "spotify state shows masked hint, not the value");
    ok(T("spotify").indexOf("xxxx") === -1, "no key value in state text");
    ok(S("trakt") === "connected", "trakt connected with saved login");
    ok(S("anilist") === "configured", "anilist token configured (not claimed connected)");
    ok(S("news") === "on-nokey", "g1/ge on, no key");
    ok(S("traktsecret") === "absent" && /optional/.test(T("traktsecret")), "trakt secret absent (optional)");

    function test(id) { return new Promise(function (res) { w.APL.live.test(id, res); }); }
    ok(await test("tmdb") === "ok", "tmdb test accepted (simulated 200)");
    ok(/last test accepted/.test(T("tmdb")), "tmdb state keeps last test");
    ok(await test("youtube") === "absent", "youtube test reports absent, no network");
    ok(await test("spotify") === "bad-format", "spotify test reports wrong format, no network");
    ok(w.xhrLog.every(function (x) { return !/spotify/.test(x.url); }), "no spotify network call with a wrong-format id");
    ok(await test("anilist") === "ok", "anilist Viewer test accepted (simulated)");
    ok(await test("news") === "ok", "g1 feed test accepted (simulated RSS)");
    w.sandbox.APL_KEYS.omdb = "abcd1234";
    ok(await test("omdb") === "bad", "omdb 200 + Invalid API key body is refused");
    ok(/last test refused/.test(T("omdb")), "omdb state keeps refusal");
    w.sandbox.APL_KEYS.tmdb = "f".repeat(32);
    ok(!/last test/.test(T("tmdb")), "changing the key drops the old test result");
    // spotify shape-only once the id is the right shape
    w.sandbox.APL_KEYS.spotify = hex32;
    ok(S("spotify") === "configured", "spotify 32-char id configured, not connected");
    ok(await test("spotify") === "shape", "spotify test is shape-only (no fake green)");
    ok(/shape checked/.test(T("spotify")), "spotify state says sign-in proves it");
    w.store["apl.spotify.auth"] = JSON.stringify({ access: "tok" });
    ok(S("spotify") === "connected", "spotify connected only with saved login");
}

/* ================= aerial ================= */
var AERIAL = [["Place", "place", "day", "https://sylvan.apple.com/a4k.mov", "https://sylvan.apple.com/a1080.mov"]];
function saverWorld(opts) {
    opts = opts || {};
    var w = makeWorld({
        aerials: AERIAL,
        prefs: Object.assign({ screensaverStyle: "aerial", saverShuffleAerial: true, saverShuffleArt: false, saverShufflePhotos: false }, opts.prefs || {}),
        aerialBase: opts.aerialBase,
        imageFails: opts.imageFails
    });
    w.load("launcher/js/screensaver.js");
    w.root = w.document.body.children.filter(function (c) { return c._cls.saver; })[0];
    return w;
}
function saverParts(w) {
    w.root = w.document.body.children.filter(function (c) { return c._cls.saver; })[0];
    var kids = w.root.children;
    return {
        base: kids.filter(function (c) { return c._cls["saver__base"]; })[0],
        imgs: kids.filter(function (c) { return c._cls["saver__img"]; }),
        vids: kids.filter(function (c) { return c._cls["saver__video"]; }),
        label: kids.filter(function (c) { return c._cls["saver__label"]; })[0]
    };
}

async function aerialTests() {
    console.log("aerial screen saver");

    /* relay missing + videos never load: photos, reason, diag, still on screen */
    var w = saverWorld({});
    w.APL.screensaver.start(); await flush();
    var p = saverParts(w);
    ok(p.base && p.imgs.some(function (i) { return i._cls["is-on"]; }), "still/gradient under the clock from the first second");
    ok(p.vids.every(function (v) { return !v._cls["is-on"]; }), "unconfirmed video does not cover the still");
    await advance(w, 40000);
    ok(w.APL.screensaver.diag().result === "aerial-no-relay", "diag: relay missing recorded for Showing");
    ok(w.APL.screensaver.diag().relay === "off", "diag: relay off recorded");
    ok(p.imgs.some(function (i) { return i._cls["is-on"]; }), "fallback photos showing after watchdog tries");
    ok(/relay is missing/.test(p.label.textContent), "fallback reason label shown (hold not overwritten)");
    w.APL.screensaver.stop();

    /* black video: playing, stale currentTime, no size/progress/frames */
    var w2 = saverWorld({ aerialBase: function () { return Promise.resolve("http://127.0.0.1:9/aerial/"); } });
    w2.APL.screensaver.start();
    var p2 = saverParts(w2);
    p2.vids.forEach(function (v) { v.currentTime = 5; });       // stale time from a previous source, before any poll
    await flush();
    var playing = p2.vids.filter(function (v) { return v.onplaying; })[0];
    ok(!!playing, "video source started through the relay");
    ok(/^http:\/\/127\.0\.0\.1:9\/aerial\//.test(playing.src || ""), "relay address used");
    playing.onplaying(); await advance(w2, 3000);
    ok(!playing._cls["is-on"], "stale currentTime alone does not confirm a picture");
    await advance(w2, 60000);
    ok(w2.APL.screensaver.diag().result === "aerial-black", "diag: black video recorded after grace");
    ok(p2.imgs.some(function (i) { return i._cls["is-on"]; }), "photos after black video, clock not alone");
    w2.APL.screensaver.stop();

    /* real picture: playing with a video size confirms */
    var w3 = saverWorld({ aerialBase: function () { return Promise.resolve("http://127.0.0.1:9/aerial/"); } });
    w3.APL.screensaver.start(); await flush();
    var p3 = saverParts(w3);
    var v3 = p3.vids.filter(function (v) { return v.onplaying; })[0];
    v3.videoWidth = 1920; v3.onplaying(); await flush();
    ok(v3._cls["is-on"], "playing with size confirms and shows the video");
    ok(w3.APL.screensaver.diag().result === "aerial-ok", "diag: aerial ok recorded");
    ok(p3.label.textContent === "Place", "place label shown");
    w3.APL.screensaver.stop();

    /* shuffle: aerial fails, art/photos off -> shuffle result kept, not overwritten */
    var w4 = saverWorld({ prefs: { screensaverStyle: "shuffle" } });
    w4.APL.screensaver.start(); await flush();
    await advance(w4, 60000);
    ok(w4.APL.screensaver.diag().result === "aerial-no-relay",
        "shuffle keeps the aerial result (got " + w4.APL.screensaver.diag().result + ")");
    w4.APL.screensaver.stop();

    /* every backdrop image fails: gradient base remains, no opaque layer */
    var w5 = saverWorld({ imageFails: true });
    w5.APL.screensaver.start(); await flush();
    var p5 = saverParts(w5);
    ok(p5.base && p5.imgs.every(function (i) { return !i._cls["is-on"] || !i.style.backgroundImage; }),
        "failed backdrop leaves the drawn gradient, not black");
    w5.APL.screensaver.stop();
}

(async function () {
    await diagTests();
    await aerialTests();
    console.log(checks + " checks, " + failures + " failures");
    process.exit(failures ? 1 : 0);
})().catch(function (e) { console.error(e && e.stack || e); process.exit(1); });
