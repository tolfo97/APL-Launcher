/* ============================================================
   apis-brasil.js — the Brazil APIs (1.99.42).

   Trakt          Continue Watching, Watchlist and recommendations,
                  with the user's own Client ID + Client Secret and
                  an OAuth device-code login (trakt.tv/activate).
   TMDB providers Where to watch in Brazil (Globoplay, Netflix,
                  Prime Video, Disney+, Max, Crunchyroll…), from
                  TMDB's watch/providers (data by JustWatch).
                  No unofficial JustWatch/Netflix/Globoplay API.
   football-data  Brasileirão Série A: next match of the chosen
                  team, last results and the table. Free plan:
                  delayed scores, 10 calls a minute — cached hard.

   Every key is the user's, typed on the TV (Settings > Apps >
   Online Services > API Keys) and kept only on the screen, like
   TMDB/YouTube/Fanart. Nothing here is a secret of the launcher.
   Without a key or a network, nothing appears and nothing breaks:
   every call has a timeout and a silent fallback.
   ============================================================ */
(function (global) {
    "use strict";

    var APL = global.APL, sys = APL.sys;
    var KEYS = global.APL_KEYS = global.APL_KEYS || {};
    var TMDB = "https://api.themoviedb.org/3", IMG = "https://image.tmdb.org/t/p/";
    var TRAKT = "https://api.trakt.tv";
    var FOOTBALL = "https://api.football-data.org/v4";
    var CACHE_KEY = "apl.brasil.cache", AUTH_KEY = "apl.trakt.auth";

    function esc(s) { return String(s == null ? "" : s); }
    function two(n) { return (n < 10 ? "0" : "") + n; }

    /* ---------- small cache, kept on the screen ----------
       One store for the three APIs, pruned when it grows. A stale
       copy is served when the network fails, so a shelf never
       empties because a service blinked. */
    function cacheAll() {
        try { return JSON.parse(global.localStorage.getItem(CACHE_KEY) || "{}") || {}; } catch (e) { return {}; }
    }
    function cacheGet(key, ttl) {
        var c = cacheAll()[key];
        if (!c || c.data === undefined) return null;
        return { data: c.data, fresh: Date.now() - (c.t || 0) < ttl };
    }
    function cachePut(key, data) {
        try {
            var all = cacheAll(), keys = Object.keys(all);
            all[key] = { t: Date.now(), data: data };
            keys = Object.keys(all).sort(function (a, b) { return (all[a].t || 0) - (all[b].t || 0); });
            while (keys.length > 80) delete all[keys.shift()];
            global.localStorage.setItem(CACHE_KEY, JSON.stringify(all));
        } catch (e) {}
        return data;
    }
    function cacheDrop(prefix) {
        try {
            var all = cacheAll();
            Object.keys(all).forEach(function (k) { if (k.indexOf(prefix) === 0) delete all[k]; });
            global.localStorage.setItem(CACHE_KEY, JSON.stringify(all));
        } catch (e) {}
    }
    function cached(key, ttl, load) {
        var hit = cacheGet(key, ttl);
        if (hit && hit.fresh) return Promise.resolve(hit.data);
        return load().then(function (data) { return cachePut(key, data); }, function (e) {
            if (hit) return hit.data;
            throw e;
        });
    }

    /* ---------- fetch with a timeout, always ----------
       8 s, like liveshelf.js: a service that never answers must
       not leave a shelf or a panel waiting for ever. */
    function fetchJson(url, opts) {
        opts = opts || {};
        function bad(r) { var e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
        var init = { method: opts.method || "GET", headers: opts.headers || {} };
        if (opts.body !== undefined) {
            init.body = JSON.stringify(opts.body);
            init.headers["Content-Type"] = "application/json";
        }
        if (typeof global.AbortController === "undefined") {
            return global.fetch(url, init).then(function (r) { if (!r.ok) bad(r); return r.json(); });
        }
        var c = new global.AbortController();
        var t = setTimeout(function () { try { c.abort(); } catch (e) {} }, opts.timeout || 8000);
        init.signal = c.signal;
        return global.fetch(url, init).then(function (r) {
            clearTimeout(t);
            if (!r.ok) bad(r);
            return r.json();
        }, function (e) { clearTimeout(t); throw e; });
    }

    /* ---------- TMDB title detail + where to watch (Brazil) ---------- */
    function watchRegion() {
        var r = String(sys.pref("watchRegion") || "BR").toUpperCase();
        return /^[A-Z]{2}$/.test(r) ? r : "BR";
    }
    function tmdbDetail(kind, id) {
        if (!KEYS.tmdb || !id) return Promise.resolve(null);
        return cached("tmdb:" + kind + ":" + id, 7 * 24 * 3600 * 1000, function () {
            return fetchJson(TMDB + "/" + kind + "/" + id + "?api_key=" + encodeURIComponent(KEYS.tmdb) +
                             "&language=" + (APL.contentLocale || APL.locale || "pt-BR")).then(function (d) {
                return {
                    title: d.title || d.name || "",
                    year: String(d.release_date || d.first_air_date || "").substr(0, 4),
                    overview: String(d.overview || "").slice(0, 400),
                    rating: d.vote_count >= 20 && d.vote_average ? Math.round(d.vote_average * 10) / 10 : null,
                    backdrop: d.backdrop_path || "", poster: d.poster_path || ""
                };
            });
        }).catch(function () { return null; });
    }
    /* Where to watch, in the chosen region (Brazil by default): the services with the title in
       their catalogue first (flatrate/free/ads), then rent/buy. Logos are TMDB's own pictures.
       The data is JustWatch's, through TMDB — credited in Settings > System > About and under
       the logos on the wall. Cached a day per title and region. */
    function watchProviders(t) {
        if (!KEYS.tmdb || !t || !t.id || (t.kind !== "movie" && t.kind !== "tv")) return Promise.resolve(null);
        var region = watchRegion();
        return cached("watch:" + region + ":" + t.kind + ":" + t.id, 24 * 3600 * 1000, function () {
            return fetchJson(TMDB + "/" + t.kind + "/" + t.id + "/watch/providers?api_key=" + encodeURIComponent(KEYS.tmdb))
                .then(function (d) {
                    var r = (d.results || {})[region] || {}, seen = {}, out = [];
                    [["flatrate", "stream"], ["free", "stream"], ["ads", "stream"], ["rent", "rent"], ["buy", "buy"]].forEach(function (pair) {
                        (r[pair[0]] || []).forEach(function (p) {
                            if (!p || !p.provider_name || seen[p.provider_id]) return;
                            seen[p.provider_id] = true;
                            out.push({ id: p.provider_id, name: p.provider_name, kind: pair[1],
                                       logo: p.logo_path ? IMG + "w92" + p.logo_path : "",
                                       priority: p.display_priority == null ? 99 : p.display_priority });
                        });
                    });
                    out.sort(function (a, b) { return a.priority - b.priority; });
                    return { region: region, link: r.link || "", providers: out.slice(0, 8) };
                });
        }).catch(function () { return null; });
    }
    function providerNames(t) {
        return watchProviders(t).then(function (w) {
            return w ? w.providers.filter(function (p) { return p.kind === "stream"; }).map(function (p) { return p.name; }) : [];
        });
    }

    /* ---------- Trakt ---------- */
    function traktConfigured() { return !!(KEYS.trakt && KEYS.traktsecret); }
    function traktAuth() {
        try { return JSON.parse(global.localStorage.getItem(AUTH_KEY) || "null"); } catch (e) { return null; }
    }
    function traktConnected() { var a = traktAuth(); return !!(traktConfigured() && a && a.access); }
    function traktSaveAuth(a) {
        try {
            if (a) global.localStorage.setItem(AUTH_KEY, JSON.stringify(a));
            else global.localStorage.removeItem(AUTH_KEY);
        } catch (e) {}
    }
    function traktHeaders(auth) {
        var h = { "Content-Type": "application/json", "trakt-api-version": "2", "trakt-api-key": KEYS.trakt || "" };
        if (auth && auth.access) h.Authorization = "Bearer " + auth.access;
        return h;
    }
    /* The access token lasts months; when it is about to end, the refresh token (kept only on
       the screen, like the token itself) trades for a new pair. A failed refresh disconnects
       quietly: the panel then asks to connect again, the shelves just stop showing. */
    function traktToken() {
        var a = traktAuth();
        if (!traktConfigured() || !a || !a.access) return Promise.resolve(null);
        if (!a.expires || a.expires - Date.now() > 24 * 3600 * 1000) return Promise.resolve(a);
        if (!a.refresh) { traktSaveAuth(null); return Promise.resolve(null); }
        return fetchJson(TRAKT + "/oauth/token", {
            method: "POST", headers: traktHeaders(null),
            body: { refresh_token: a.refresh, client_id: KEYS.trakt, client_secret: KEYS.traktsecret,
                    redirect_uri: "urn:ietf:wg:oauth:2.0:oob", grant_type: "refresh_token" }
        }).then(function (d) {
            var next = { access: d.access_token, refresh: d.refresh_token || a.refresh,
                         expires: Date.now() + (d.expires_in || 0) * 1000, username: a.username || "" };
            traktSaveAuth(next);
            return next;
        }).catch(function () { traktSaveAuth(null); cacheDrop("trakt:"); return null; });
    }
    function traktGet(path) {
        return traktToken().then(function (a) {
            if (!a) throw new Error("trakt not connected");
            return fetchJson(TRAKT + path, { headers: traktHeaders(a) });
        });
    }
    function traktPost(path, body) {
        return traktToken().then(function (a) {
            if (!a) throw new Error("trakt not connected");
            return fetchJson(TRAKT + path, { method: "POST", headers: traktHeaders(a), body: body });
        });
    }
    /* One title, whatever list it came from: { kind, id (TMDB), traktId, title, year, progress, sub, at } */
    function traktTitle(kind, obj, extra) {
        obj = obj || {};
        var ids = obj.ids || {};
        var t = { kind: kind, id: ids.tmdb || null, traktId: ids.trakt || null,
                  title: obj.title || "", year: obj.year ? String(obj.year) : "",
                  progress: null, sub: "", at: "" };
        if (extra) for (var k in extra) if (extra.hasOwnProperty(k)) t[k] = extra[k];
        return t.title ? t : null;
    }
    function traktContinue() {
        if (!traktConnected()) return Promise.resolve([]);
        return cached("trakt:continue", 15 * 60 * 1000, function () {
            return Promise.all([
                traktGet("/sync/playback/movies?limit=20").catch(function () { return []; }),
                traktGet("/sync/playback/episodes?limit=20").catch(function () { return []; })
            ]).then(function (res) {
                var out = [];
                (res[0] || []).forEach(function (x) {
                    var t = traktTitle("movie", x.movie, { progress: (x.progress || 0) / 100, at: x.paused_at || "" });
                    if (t) out.push(t);
                });
                (res[1] || []).forEach(function (x) {
                    var ep = x.episode || {};
                    var t = traktTitle("tv", x.show, { progress: (x.progress || 0) / 100, at: x.paused_at || "",
                        sub: ep.season != null && ep.number != null ? "S" + ep.season + " E" + ep.number : "" });
                    if (t) out.push(t);
                });
                out.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
                return out.slice(0, 12);
            });
        }).catch(function () { return []; });
    }
    function traktWatchlist() {
        if (!traktConnected()) return Promise.resolve([]);
        return cached("trakt:watchlist", 15 * 60 * 1000, function () {
            return Promise.all([
                traktGet("/sync/watchlist/movies/added/desc?limit=20").catch(function () { return []; }),
                traktGet("/sync/watchlist/shows/added/desc?limit=20").catch(function () { return []; })
            ]).then(function (res) {
                var out = [];
                (res[0] || []).forEach(function (x) {
                    var t = traktTitle("movie", x.movie, { at: x.listed_at || "" });
                    if (t) out.push(t);
                });
                (res[1] || []).forEach(function (x) {
                    var t = traktTitle("tv", x.show, { at: x.listed_at || "" });
                    if (t) out.push(t);
                });
                out.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
                return out.slice(0, 12);
            });
        }).catch(function () { return []; });
    }
    function traktRecommendations() {
        if (!traktConnected()) return Promise.resolve([]);
        return cached("trakt:recommendations", 6 * 3600 * 1000, function () {
            return Promise.all([
                traktGet("/recommendations/movies?limit=10").catch(function () { return []; }),
                traktGet("/recommendations/shows?limit=10").catch(function () { return []; })
            ]).then(function (res) {
                var out = [];
                (res[0] || []).forEach(function (m) { var t = traktTitle("movie", m); if (t) out.push(t); });
                (res[1] || []).forEach(function (s) { var t = traktTitle("tv", s); if (t) out.push(t); });
                return out.slice(0, 12);
            });
        }).catch(function () { return []; });
    }
    function traktBody(t) {
        var ids = {};
        if (t.id) ids.tmdb = t.id;
        if (t.traktId) ids.trakt = t.traktId;
        var body = {};
        body[t.kind === "tv" ? "shows" : "movies"] = [{ ids: ids }];
        return body;
    }
    function traktToggleWatchlist(t, add) {
        return traktPost(add ? "/sync/watchlist" : "/sync/watchlist/remove", traktBody(t)).then(function () {
            cacheDrop("trakt:watchlist");
            return true;
        });
    }
    function traktMarkWatched(t) {
        var body = traktBody(t), list = body[t.kind === "tv" ? "shows" : "movies"];
        list[0].watched_at = new Date().toISOString();
        return traktPost("/sync/history", body).then(function () {
            cacheDrop("trakt:");
            return true;
        });
    }
    /* Art for a Trakt title: TMDB by id (the same pictures the Top Shelf uses), else none. */
    function withArt(t) {
        return tmdbDetail(t.kind, t.id).then(function (d) {
            var out = {}, k;
            for (k in t) if (t.hasOwnProperty(k)) out[k] = t[k];
            if (d) {
                out.title = d.title || out.title;
                out.year = d.year || out.year;
                out.overview = d.overview || "";
                out.rating = d.rating;
                out.backdrop = d.backdrop; out.poster = d.poster;
            }
            return out;
        });
    }
    function traktShelf() {
        if (!traktConnected()) return Promise.resolve(null);
        return Promise.all([traktContinue(), traktWatchlist()]).then(function (res) {
            var list = res[0].concat(res[1]).slice(0, 8);
            if (!list.length) return null;
            return Promise.all(list.map(withArt)).then(function (titles) {
                var items = titles.filter(function (t) { return t.backdrop || t.poster; }).map(function (t) {
                    var pic = t.backdrop || t.poster;
                    return { bg: IMG + "w1280" + pic, bgSmall: IMG + "w300" + pic, card: IMG + "w780" + pic,
                             title: t.title, overview: t.overview || "", rating: t.rating || null,
                             ratingFrom: "TMDB", year: t.year || "", type: t.kind,
                             tmdbId: t.id, tmdbKind: t.kind, sub: t.sub || "" };
                });
                return items.length ? items : null;
            });
        }).catch(function () { return null; });
    }
    function traktCards() {
        if (!traktConnected()) return Promise.resolve([]);
        return Promise.all([traktContinue(), traktWatchlist()]).then(function (res) {
            var picks = res[0].slice(0, 4).map(function (t) { t._label = APL.t("Continue Watching"); return t; })
                .concat(res[1].slice(0, 2).map(function (t) { t._label = APL.t("Watchlist"); return t; }));
            return Promise.all(picks.map(withArt)).then(function (titles) {
                return titles.map(function (t) {
                    var pic = t.backdrop || t.poster;
                    return { kind: "video", label: t._label, title: t.title,
                             image: pic ? IMG + "w780" + pic : "", progress: t.progress == null ? undefined : t.progress,
                             sub: [t.sub, t.year].filter(Boolean).join(" · ") };
                }).filter(function (c) { return c.image; });
            });
        }).catch(function () { return []; });
    }

    /* ---------- football-data.org: Brasileirão Série A ---------- */
    function footballConfigured() { return !!KEYS.football; }
    function footballGet(path) {
        return fetchJson(FOOTBALL + path, { headers: { "X-Auth-Token": KEYS.football || "" } });
    }
    function dayStr(d) { return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()); }
    /* One bundle, cached 20 minutes: teams + table + matches around today. The free plan allows
       10 calls a minute and delayed scores; three calls every 20 minutes is far inside it, and
       a stale bundle is served when the network fails. */
    function footballData(force) {
        if (!footballConfigured()) return Promise.resolve(null);
        var key = "football:bsa";
        if (force) cacheDrop(key);
        return cached(key, 20 * 60 * 1000, function () {
            var now = new Date(), from = new Date(now.getTime() - 14 * 24 * 3600 * 1000),
                to = new Date(now.getTime() + 30 * 24 * 3600 * 1000);
            return Promise.all([
                footballGet("/competitions/BSA/teams"),
                footballGet("/competitions/BSA/standings"),
                footballGet("/competitions/BSA/matches?dateFrom=" + dayStr(from) + "&dateTo=" + dayStr(to))
            ]).then(function (res) {
                var teams = ((res[0] && res[0].teams) || []).map(function (t) {
                    return { id: t.id, name: t.name || t.shortName || "", short: t.shortName || t.tla || "", crest: t.crest || "" };
                }).filter(function (t) { return t.id && t.name; });
                var table = [];
                ((res[1] && res[1].standings) || []).forEach(function (s) {
                    if (s.type && s.type !== "TOTAL") return;
                    (s.table || []).forEach(function (r) {
                        table.push({ position: r.position, teamId: r.team && r.team.id,
                                     name: (r.team && (r.team.shortName || r.team.name)) || "",
                                     points: r.points, played: r.playedGames });
                    });
                });
                var matches = ((res[2] && res[2].matches) || []).map(function (m) {
                    return { id: m.id, utcDate: m.utcDate || "", status: m.status || "",
                             homeId: m.homeTeam && m.homeTeam.id, awayId: m.awayTeam && m.awayTeam.id,
                             home: (m.homeTeam && (m.homeTeam.shortName || m.homeTeam.name)) || "",
                             away: (m.awayTeam && (m.awayTeam.shortName || m.awayTeam.name)) || "",
                             homeCrest: (m.homeTeam && m.homeTeam.crest) || "",
                             awayCrest: (m.awayTeam && m.awayTeam.crest) || "",
                             homeGoals: m.score && m.score.fullTime ? m.score.fullTime.home : null,
                             awayGoals: m.score && m.score.fullTime ? m.score.fullTime.away : null };
                });
                return { teams: teams, table: table, matches: matches };
            });
        }).catch(function () { return null; });
    }
    function chosenTeam(data) {
        var id = sys.pref("footballTeam");
        if (!data || !id) return null;
        return data.teams.filter(function (t) { return String(t.id) === String(id); })[0] || null;
    }
    function matchWhen(m) {
        var d = new Date(m.utcDate);
        if (isNaN(d.getTime())) return "";
        try {
            return d.toLocaleDateString(APL.locale || "pt-BR", { weekday: "short", day: "numeric", month: "short" }) +
                   " · " + two(d.getHours()) + ":" + two(d.getMinutes());
        } catch (e) { return two(d.getDate()) + "/" + two(d.getMonth() + 1) + " · " + two(d.getHours()) + ":" + two(d.getMinutes()); }
    }
    function matchLine(m) {
        var score = m.homeGoals != null && m.awayGoals != null ? " " + m.homeGoals + "–" + m.awayGoals + " " : " – ";
        return m.home + score + m.away;
    }
    function footballPicks(data) {
        if (!data) return null;
        var team = chosenTeam(data), now = Date.now();
        var mine = data.matches.filter(function (m) {
            return !team || String(m.homeId) === String(team.id) || String(m.awayId) === String(team.id);
        });
        var next = mine.filter(function (m) { return new Date(m.utcDate).getTime() >= now - 3 * 3600 * 1000 && m.status !== "FINISHED"; })
                       .sort(function (a, b) { return String(a.utcDate).localeCompare(String(b.utcDate)); })[0] || null;
        var last = mine.filter(function (m) { return m.status === "FINISHED"; })
                       .sort(function (a, b) { return String(b.utcDate).localeCompare(String(a.utcDate)); }).slice(0, 3);
        var row = team ? data.table.filter(function (r) { return String(r.teamId) === String(team.id); })[0] : null;
        return { team: team, next: next, last: last, row: row, table: data.table.slice(0, 5) };
    }
    function footballShelf() {
        return footballData().then(function (data) {
            var p = footballPicks(data);
            if (!p || (!p.next && !p.table.length)) return null;
            var items = [];
            if (p.next) items.push({ bg: p.next.homeCrest || p.next.awayCrest, bgSmall: p.next.homeCrest || p.next.awayCrest,
                card: p.next.homeCrest || p.next.awayCrest, logo: null, title: matchLine(p.next),
                sub: APL.t("Brasileirão") + " · " + matchWhen(p.next) });
            if (p.table.length) items.push({ bg: p.table[0] && data.teams.filter(function (t) { return String(t.id) === String(p.table[0].teamId); })[0] ?
                data.teams.filter(function (t) { return String(t.id) === String(p.table[0].teamId); })[0].crest : "",
                bgSmall: "", card: "", logo: null, title: APL.t("Brasileirão"),
                sub: p.table.map(function (r) { return r.position + "º " + r.name + " " + r.points; }).join(" · ") });
            items = items.filter(function (i) { return i.bg; });
            return items.length ? items : null;
        }).catch(function () { return null; });
    }
    function footballCards() {
        return footballData().then(function (data) {
            var p = footballPicks(data);
            if (!p) return [];
            var cards = [];
            if (p.next) cards.push({ kind: "football", label: APL.t("Next Match"), title: matchLine(p.next),
                image: p.next.homeCrest || p.next.awayCrest || "", sub: APL.t("Brasileirão") + " · " + matchWhen(p.next) });
            p.last.slice(0, 2).forEach(function (m) {
                cards.push({ kind: "football", label: APL.t("Last Result"), title: matchLine(m),
                    image: m.homeCrest || m.awayCrest || "", sub: APL.t("Brasileirão") + " · " + matchWhen(m) });
            });
            if (p.row) cards.push({ kind: "football", label: APL.t("Brasileirão"), title: p.row.position + "º · " + p.row.name,
                image: p.team ? p.team.crest : "", sub: APL.t("{points} points in {played} matches", { points: p.row.points, played: p.row.played }) });
            return cards.filter(function (c) { return c.image; }).slice(0, 4);
        }).catch(function () { return []; });
    }

    /* ---------- panels (Trakt / Brasileirão), tvOS 27 glass ---------- */
    var root = null, titleEl, noteEl, listEl, nav = null, isOpen = false, rows = [], backStack = [], pollTimer = null;
    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
    function buildPanel() {
        root = el("section", "wpick brasil");
        var box = el("div", "wpick__box brasil__box");
        titleEl = el("h2", "wpick__title", "");
        noteEl = el("p", "wpick__note brasil__note", "");
        listEl = el("div", "wpick__list brasil__list");
        var wrap = el("div", "brasil__listwrap");
        wrap.appendChild(listEl);
        box.appendChild(titleEl); box.appendChild(noteEl); box.appendChild(wrap);
        root.appendChild(box);
        document.body.appendChild(root);
        nav = new APL.Nav({
            onFocus: function (i, row) {
                /* Long lists (the 20 teams): the list slides so the focused row stays in view. */
                var max = Math.max(0, listEl.scrollHeight - 620);
                var y = Math.max(0, Math.min(max, (row.offsetTop || 0) - 220));
                listEl.style.transform = "translateY(" + (-y) + "px)";
            },
            onSelect: function (i) { var r = rows[i]; if (r && r._run) r._run(); },
            onBack: function () {
                var back = backStack.pop();
                if (back) back(); else closePanel();
            }
        });
    }
    function showPanel(title, note, items) {
        if (!root) buildPanel();
        if (!isOpen) { isOpen = true; root.classList.add("is-open"); APL.pushNav(nav); }
        titleEl.textContent = title;
        noteEl.textContent = note || "";
        noteEl.style.display = note ? "" : "none";
        listEl.innerHTML = "";
        listEl.style.transform = "";
        rows = items.map(function (it) {
            var row = el("div", "wpick__row brasil__row");
            if (it.image) {
                var img = el("img", "brasil__thumb");
                img.src = it.image;
                img.onerror = function () { img.style.display = "none"; };
                row.appendChild(img);
            }
            var txt = el("div", "brasil__txt");
            txt.appendChild(el("span", "wpick__name", it.label));
            if (it.sub) txt.appendChild(el("span", "wpick__region", it.sub));
            row.appendChild(txt);
            if (it.progress != null) {
                var bar = el("div", "brasil__bar"), fill = el("i", "");
                fill.style.width = Math.round(Math.max(0, Math.min(1, it.progress)) * 100) + "%";
                bar.appendChild(fill); txt.appendChild(bar);
            }
            row._run = it.run;
            listEl.appendChild(row);
            return row;
        });
        nav.setTiles(rows);
        nav.focus(0);
        var focused = rows[0];
        if (focused && focused.scrollIntoView) focused.scrollIntoView({ block: "nearest" });
    }
    function closePanel() {
        if (!isOpen) return;
        clearTimeout(pollTimer); pollTimer = null;
        isOpen = false; backStack = [];
        root.classList.remove("is-open");
        APL.popNav(nav);
    }
    function loading(title) { showPanel(title, APL.t("Loading…"), [{ label: APL.t("Back"), run: closePanel }]); }

    function openTitle(t, back) {
        backStack.push(back);
        loading(t.title);
        Promise.all([withArt(t), watchProviders(t), traktWatchlist()]).then(function (res) {
            var full = res[0], watch = res[1], inList = res[2].some(function (x) {
                return x.kind === t.kind && ((x.id && x.id === t.id) || (x.traktId && x.traktId === t.traktId));
            });
            var providers = watch ? watch.providers.filter(function (p) { return p.kind === "stream"; }) : [];
            var note = [full.year, full.rating ? "★ " + full.rating.toFixed(1).replace(".", ",") + " TMDB" : "", t.sub]
                .filter(Boolean).join(" · ");
            if (providers.length) note += (note ? "\n" : "") + APL.t("Where to watch ({region}): {list}",
                { region: watch.region, list: providers.map(function (p) { return p.name; }).join(", ") }) +
                " · " + APL.t("Data by JustWatch, via TMDB");
            else if (KEYS.tmdb) note += (note ? "\n" : "") + APL.t("No streaming service found in {region}.", { region: watchRegion() });
            if (full.overview) note += "\n" + full.overview;
            showPanel(full.title, note, [
                { label: inList ? APL.t("Remove from Watchlist") : APL.t("Add to Watchlist"), run: function () {
                    APL.toast(APL.t("Saving to Trakt…"));
                    traktToggleWatchlist(t, !inList).then(function () {
                        APL.toast(inList ? APL.t("Removed from your Watchlist") : APL.t("Added to your Watchlist"), true);
                        backStack.pop(); openTitle(t, back);
                    }).catch(function () { APL.toast(APL.t("Trakt did not answer. Try again.")); });
                } },
                { label: APL.t("Mark as Watched"), run: function () {
                    APL.toast(APL.t("Saving to Trakt…"));
                    traktMarkWatched(t).then(function () {
                        APL.toast(APL.t("Marked as watched on Trakt"), true);
                        backStack.pop(); back();
                    }).catch(function () { APL.toast(APL.t("Trakt did not answer. Try again.")); });
                } },
                { label: APL.t("Back"), run: function () { var b = backStack.pop(); if (b) b(); } }
            ]);
        });
    }
    function titleItems(list, back) {
        return list.map(function (t) {
            return { label: t.title, sub: [t.sub, t.year, t.progress != null ? Math.round(t.progress * 100) + "%" : ""].filter(Boolean).join(" · "),
                     progress: t.progress, run: function () { openTitle(t, back); } };
        });
    }
    function openTraktList(kind) {
        var titles = { continue: APL.t("Continue Watching"), watchlist: APL.t("Watchlist"), recommendations: APL.t("Recommendations") };
        backStack.push(openTrakt);
        loading(titles[kind]);
        var load = kind === "continue" ? traktContinue : kind === "watchlist" ? traktWatchlist : traktRecommendations;
        load().then(function (list) {
            var items = titleItems(list, function () { openTraktList(kind); });
            if (!items.length) items.push({ label: APL.t("Nothing here yet."), run: function () {} });
            items.push({ label: APL.t("Back"), run: function () { var b = backStack.pop(); if (b) b(); } });
            showPanel(titles[kind], "", items);
        });
    }
    function traktConnect() {
        if (!traktConfigured()) {
            showPanel("Trakt", APL.t("First type your Trakt Client ID and Client Secret in Settings › Apps › Online Services › API Keys. Create them free at trakt.tv/oauth/applications; they stay only on this TV."),
                [{ label: APL.t("Back"), run: openTrakt }]);
            return;
        }
        loading("Trakt");
        fetchJson(TRAKT + "/oauth/device/code", { method: "POST", headers: traktHeaders(null), body: { client_id: KEYS.trakt } })
            .then(function (d) {
                var deadline = Date.now() + (d.expires_in || 600) * 1000, interval = Math.max(2, d.interval || 5) * 1000;
                showPanel("Trakt",
                    APL.t("On your phone or computer, open {url} and type this code:", { url: d.verification_url || "trakt.tv/activate" }) +
                    "\n" + d.user_code + "\n" + APL.t("Waiting for you to approve…"),
                    [{ label: APL.t("Cancel"), run: function () { clearTimeout(pollTimer); pollTimer = null; openTrakt(); } }]);
                var oldQr = root.querySelector(".brasil__qr");
                if (oldQr) oldQr.parentNode.removeChild(oldQr);
                if (APL.qr) {
                    var qr = APL.qr.canvas(d.verification_url || "https://trakt.tv/activate", 180);
                    qr.className = "brasil__qr";
                    noteEl.parentNode.insertBefore(qr, listEl);
                }
                (function poll() {
                    if (!isOpen || Date.now() > deadline) {
                        if (isOpen) showPanel("Trakt", APL.t("The code expired. Try connecting again."),
                            [{ label: APL.t("Back"), run: openTrakt }]);
                        return;
                    }
                    pollTimer = setTimeout(function () {
                        fetchJson(TRAKT + "/oauth/device/token", { method: "POST", headers: traktHeaders(null),
                            body: { code: d.device_code, client_id: KEYS.trakt, client_secret: KEYS.traktsecret } })
                            .then(function (tok) {
                                traktSaveAuth({ access: tok.access_token, refresh: tok.refresh_token,
                                                expires: Date.now() + (tok.expires_in || 0) * 1000, username: "" });
                                cacheDrop("trakt:");
                                APL.toast(APL.t("Connected to Trakt"), true);
                                openTrakt();
                            }).catch(function (e) {
                                if (e && (e.status === 400 || e.status === 429)) { poll(); return; }   // still waiting / slow down
                                showPanel("Trakt", APL.t("Trakt refused the connection. Check the Client ID and Secret and try again."),
                                    [{ label: APL.t("Back"), run: openTrakt }]);
                            });
                    }, interval);
                })();
            }).catch(function () {
                showPanel("Trakt", APL.t("Trakt did not answer. Check the network and the Client ID, then try again."),
                    [{ label: APL.t("Back"), run: openTrakt }]);
            });
    }
    function openTrakt() {
        backStack = [];
        if (!traktConfigured()) {
            showPanel("Trakt", APL.t("Continue Watching, your Watchlist and recommendations from Trakt. First type your Trakt Client ID and Client Secret in Settings › Apps › Online Services › API Keys."),
                [{ label: APL.t("Back"), run: closePanel }]);
            return;
        }
        if (!traktConnected()) {
            showPanel("Trakt", APL.t("Connect your Trakt account with a code on your phone. Your token stays only on this TV."),
                [{ label: APL.t("Connect Trakt"), run: traktConnect },
                 { label: APL.t("Back"), run: closePanel }]);
            return;
        }
        showPanel("Trakt", APL.t("Connected. Continue Watching and your Watchlist also appear on the Home Screen."),
            [{ label: APL.t("Continue Watching"), run: function () { openTraktList("continue"); } },
             { label: APL.t("Watchlist"), run: function () { openTraktList("watchlist"); } },
             { label: APL.t("Recommendations"), run: function () { openTraktList("recommendations"); } },
             { label: APL.t("Refresh"), run: function () { cacheDrop("trakt:"); APL.toast(APL.t("Refreshing Trakt…")); openTrakt(); } },
             { label: APL.t("Disconnect Trakt"), run: function () {
                 traktSaveAuth(null); cacheDrop("trakt:");
                 APL.toast(APL.t("Disconnected from Trakt"), true);
                 openTrakt();
             } },
             { label: APL.t("Back"), run: closePanel }]);
    }

    function openFootballTeams(data) {
        backStack.push(openFootball);
        var team = chosenTeam(data);
        var items = [{ label: APL.t("No Team (the league)"), sub: team ? "" : APL.t("Chosen"),
            run: function () { sys.setPref("footballTeam", ""); sys.setPref("footballTeamName", ""); backStack.pop(); openFootball(); } }];
        data.teams.slice().sort(function (a, b) { return a.name.localeCompare(b.name, APL.locale); }).forEach(function (t) {
            items.push({ label: t.name, image: t.crest, sub: team && String(team.id) === String(t.id) ? APL.t("Chosen") : "",
                run: function () {
                    sys.setPref("footballTeam", t.id); sys.setPref("footballTeamName", t.name);
                    APL.toast(APL.t("{team} chosen", { team: t.name }), true);
                    backStack.pop(); openFootball();
                } });
        });
        items.push({ label: APL.t("Back"), run: function () { var b = backStack.pop(); if (b) b(); } });
        showPanel(APL.t("Choose Your Team"), APL.t("The next match, the last results and the table follow this team."), items);
    }
    function openFootball() {
        backStack = [];
        if (!footballConfigured()) {
            showPanel(APL.t("Brasileirão"), APL.t("Next match, last results and the Série A table. First type your free football-data.org token in Settings › Apps › Online Services › API Keys. On the free plan, scores are delayed."),
                [{ label: APL.t("Back"), run: closePanel }]);
            return;
        }
        loading(APL.t("Brasileirão"));
        footballData().then(function (data) {
            if (!data) {
                showPanel(APL.t("Brasileirão"), APL.t("football-data.org did not answer. Check the network and the token, then try again."),
                    [{ label: APL.t("Try Again"), run: function () { footballData(true).then(openFootball); } },
                     { label: APL.t("Back"), run: closePanel }]);
                return;
            }
            var p = footballPicks(data), items = [];
            if (p.next) items.push({ label: matchLine(p.next), image: p.next.homeCrest || p.next.awayCrest,
                sub: APL.t("Next Match") + " · " + matchWhen(p.next), run: function () {} });
            p.last.forEach(function (m) {
                items.push({ label: matchLine(m), image: m.homeCrest || m.awayCrest,
                    sub: APL.t("Last Result") + " · " + matchWhen(m), run: function () {} });
            });
            p.table.forEach(function (r) {
                items.push({ label: r.position + "º · " + r.name,
                    sub: APL.t("{points} points in {played} matches", { points: r.points, played: r.played }), run: function () {} });
            });
            if (p.row && p.row.position > 5) items.push({ label: p.row.position + "º · " + p.row.name,
                sub: APL.t("{points} points in {played} matches", { points: p.row.points, played: p.row.played }), run: function () {} });
            items.push({ label: APL.t("Choose Your Team"), sub: p.team ? p.team.name : APL.t("No Team (the league)"),
                run: function () { openFootballTeams(data); } });
            items.push({ label: APL.t("Refresh"), sub: APL.t("Free plan: delayed scores, updated at most every 20 minutes."),
                run: function () { footballData(true).then(openFootball); } });
            items.push({ label: APL.t("Back"), run: closePanel });
            showPanel(APL.t("Brasileirão"), APL.t("Série A, from football-data.org. On the free plan, scores are delayed."), items);
        });
    }

    APL.brasil = {
        watchProviders: watchProviders,
        providerNames: providerNames,
        watchRegion: watchRegion,
        traktConfigured: traktConfigured,
        traktConnected: traktConnected,
        traktShelf: traktShelf,
        traktCards: traktCards,
        openTrakt: openTrakt,
        footballConfigured: footballConfigured,
        footballShelf: footballShelf,
        footballCards: footballCards,
        openFootball: openFootball,
        close: closePanel
    };
})(window);
