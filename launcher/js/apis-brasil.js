/* ============================================================
   apis-brasil.js — the Brazil APIs (1.99.42), part 2 (1.99.43):
   Spotify, AniList, OMDb ratings and g1/ge headlines, and
   OpenSubtitles Portuguese-subtitle availability (1.99.47).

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
    var TRAKT_AUTH = "https://auth.trakt.tv";   /* OAuth routes live on the auth host (Trakt docs) */
    var FOOTBALL = "https://api.football-data.org/v4";
    var CACHE_KEY = "apl.brasil.cache", AUTH_KEY = "apl.trakt.auth";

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
        var age = Date.now() - (c.t || 0);
        return { data: c.data, fresh: age < ttl, age: age };
    }
    function cachePut(key, data, at) {
        try {
            var all = cacheAll(), keys = Object.keys(all);
            all[key] = { t: at || Date.now(), data: data };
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
    /* An empty answer (null / []) is only kept briefly - a negative cache of at
       most 5 minutes - never for the full TTL: OMDb's "not found" must not sit
       for 7 days, an empty playlist list not for 30 minutes. An error is never
       cached at all: the stale copy (if young enough) is served instead, so a
       blink of the network cannot poison a good shelf with emptiness.
       maxStale: past that age a stale copy is not served as if it were current
       (Spotify Now Playing, headlines); force: re-read even when fresh, but
       keep the stale copy as the fallback if the re-read fails. */
    /* Disconnect / key removed or changed: the account's auth, its cached lists,
       its Home cards (widgets.js) and its Top Shelf rows (liveshelf.js cache)
       all go, so Home never shows the previous account. */
    function purgeAccount(prefix, authKey, cardId) {
        if (authKey) { try { global.localStorage.removeItem(authKey); } catch (e) {} }
        if (prefix) cacheDrop(prefix);
        if (APL.widgets && APL.widgets.clearCards && cardId) APL.widgets.clearCards([cardId]);
        if (APL.clearLiveItems && cardId) APL.clearLiveItems(cardId.replace(/^apl\./, ""));
        if (APL.live && APL.live.clearCache) APL.live.clearCache();
        if (APL.onLiveSources) APL.onLiveSources();
    }
    function purgeForKey(id) {
        if (id === "trakt" || id === "traktsecret") purgeAccount("trakt:", AUTH_KEY, "apl.trakt");
        else if (id === "spotify") purgeAccount("spotify:", "apl.spotify.auth", "apl.spotify");
        else if (id === "football") purgeAccount("football:", null, "apl.football");
        else if (id === "anilist") purgeAccount("anilist:", null, "apl.anilist");
        else if (id === "omdb") cacheDrop("omdb:");
        else if (id === "opensubtitles") cacheDrop("subs:");
    }
    function cached(key, ttl, load, maxStale, force) {
        var hit = cacheGet(key, ttl);
        if (hit && hit.fresh && !force) return Promise.resolve(hit.data);
        return load().then(function (data) {
            var empty = data == null || (Object.prototype.toString.call(data) === "[object Array]" && !data.length);
            if (empty) {
                var neg = Math.min(ttl, 5 * 60 * 1000);
                return cachePut(key, data, Date.now() - (ttl - neg));
            }
            return cachePut(key, data);
        }, function (e) {
            if (hit && (!maxStale || hit.age < maxStale)) return hit.data;
            throw e;
        });
    }
    /* Only a refused credential ends a connection: 400/401 or invalid_grant.
       Offline, a timeout or a 5xx keeps the auth - the next try may work. */
    function authRefused(e) {
        return !!e && (e.status === 400 || e.status === 401 || e.code === "invalid_grant");
    }

    /* ---------- fetch with a timeout, always ----------
       8 s, like liveshelf.js: a service that never answers must
       not leave a shelf or a panel waiting for ever. */
    function httpError(r, body) {
        var e = new Error("HTTP " + r.status);
        e.status = r.status;
        if (body && (body.error || body.error_description)) e.code = body.error || "";
        return e;
    }
    function fetchJson(url, opts) {
        opts = opts || {};
        var init = { method: opts.method || "GET", headers: opts.headers || {} };
        if (opts.body !== undefined) {
            init.body = JSON.stringify(opts.body);
            init.headers["Content-Type"] = "application/json";
        }
        function read(r) {
            if (r.ok) return r.json();
            return r.json().then(function (b) { throw httpError(r, b); },
                                 function () { throw httpError(r, null); });
        }
        if (typeof global.AbortController === "undefined") return global.fetch(url, init).then(read);
        var c = new global.AbortController();
        var t = setTimeout(function () { try { c.abort(); } catch (e) {} }, opts.timeout || 8000);
        init.signal = c.signal;
        /* The timeout covers the body too: it is only cleared once json()
           has settled, so a body that stalls halfway still aborts. */
        return global.fetch(url, init).then(read).then(function (d) {
            clearTimeout(t); return d;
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
                             "&append_to_response=external_ids" +
                             "&language=" + (APL.contentLocale || APL.locale || "pt-BR")).then(function (d) {
                return {
                    title: d.title || d.name || "",
                    year: String(d.release_date || d.first_air_date || "").substr(0, 4),
                    overview: String(d.overview || "").slice(0, 400),
                    rating: d.vote_count >= 20 && d.vote_average ? Math.round(d.vote_average * 10) / 10 : null,
                    backdrop: d.backdrop_path || "", poster: d.poster_path || "",
                    imdb: d.imdb_id || (d.external_ids && d.external_ids.imdb_id) || ""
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
                    /* Streaming first, then rent/buy, priority inside each kind -
                       and only then the cut, so rent/buy can never push a
                       streaming service out of the list. */
                    var rank = { stream: 0, rent: 1, buy: 2 };
                    out.sort(function (a, b) {
                        return (rank[a.kind] - rank[b.kind]) || (a.priority - b.priority);
                    });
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
    /* New Trakt apps are PKCE and issue no Client Secret; the device flow needs only the
       Client ID. A legacy secret, when present, is still sent on token calls. */
    function traktConfigured() { return !!KEYS.trakt; }
    function traktTokenBody(extra) { var b = extra; b.client_id = KEYS.trakt; if (KEYS.traktsecret) b.client_secret = KEYS.traktsecret; return b; }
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
       the screen, like the token itself) trades for a new pair. One refresh at a time
       (single-flight: concurrent shelves share the same POST). Only a refused refresh
       (400/401/invalid_grant) disconnects; offline or a 5xx keeps the auth for the next try. */
    var traktRefresh = null;
    function traktToken() {
        var a = traktAuth();
        if (!traktConfigured() || !a || !a.access) return Promise.resolve(null);
        if (!a.expires || a.expires - Date.now() > 24 * 3600 * 1000) return Promise.resolve(a);
        if (!a.refresh) { traktSaveAuth(null); return Promise.resolve(null); }
        if (traktRefresh) return traktRefresh;
        traktRefresh = fetchJson(TRAKT_AUTH + "/oauth/token", {
            method: "POST", headers: traktHeaders(null),
            body: traktTokenBody({ refresh_token: a.refresh,
                    redirect_uri: "urn:ietf:wg:oauth:2.0:oob", grant_type: "refresh_token" })
        }).then(function (d) {
            traktRefresh = null;
            if (!d || !d.access_token) return null;   // no token in the answer: keep the old auth
            var next = { access: d.access_token, refresh: d.refresh_token || a.refresh,
                         expires: Date.now() + (d.expires_in || 0) * 1000, username: a.username || "" };
            traktSaveAuth(next);
            return next;
        }).catch(function (e) {
            traktRefresh = null;
            if (authRefused(e)) { traktSaveAuth(null); cacheDrop("trakt:"); }
            return null;
        });
        return traktRefresh;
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
                traktGet("/sync/playback/movies?limit=20"),
                traktGet("/sync/playback/episodes?limit=20")
            ]).then(function (res) {
                var out = [];
                (res[0] || []).forEach(function (x) {
                    var t = traktTitle("movie", x.movie, { progress: (x.progress || 0) / 100, at: x.paused_at || "" });
                    if (t) out.push(t);
                });
                (res[1] || []).forEach(function (x) {
                    var ep = x.episode || {};
                    var t = traktTitle("tv", x.show, { progress: (x.progress || 0) / 100, at: x.paused_at || "",
                        isEpisode: true, epIds: ep.ids || null,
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
                traktGet("/sync/watchlist/movies/added/desc?limit=20"),
                traktGet("/sync/watchlist/shows/added/desc?limit=20")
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
                traktGet("/recommendations/movies?limit=10"),
                traktGet("/recommendations/shows?limit=10")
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
        if (!ids.tmdb && !ids.trakt) throw new Error("trakt: no ids");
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
        var body;
        if (t.isEpisode) {
            /* An episode from Continue Watching marks that episode only, never
               the whole series. Without the episode's ids there is no safe
               mark, so it fails instead of claiming success. */
            var ep = t.epIds || {}, ids = {};
            if (ep.trakt) ids.trakt = ep.trakt;
            if (ep.tmdb) ids.tmdb = ep.tmdb;
            if (ep.imdb) ids.imdb = ep.imdb;
            if (!ids.trakt && !ids.tmdb && !ids.imdb) return Promise.reject(new Error("trakt: no episode ids"));
            body = { episodes: [{ ids: ids, watched_at: new Date().toISOString() }] };
        } else {
            body = traktBody(t);
            body[t.kind === "tv" ? "shows" : "movies"][0].watched_at = new Date().toISOString();
        }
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
    var footballFlight = null;
    function footballData(force) {
        if (!footballConfigured()) return Promise.resolve(null);
        if (footballFlight) return footballFlight;   // one bundle in flight, however many clicks
        var key = "football:bsa";
        /* force re-reads but keeps the stale bundle as fallback (cached's force):
           Refresh offline still shows the last table, never an empty panel. */
        footballFlight = cached(key, 20 * 60 * 1000, function () {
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
        }, 0, !!force).then(function (data) {
            footballFlight = null;
            return data;
        }, function () { footballFlight = null; return null; });
        return footballFlight;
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
    var root = null, titleEl, noteEl, listEl, fieldEl, nav = null, isOpen = false, rows = [], backStack = [], pollTimer = null;
    /* Panel generation: every screen that starts async work takes the next
       generation; a continuation only draws (or saves an auth) if it is still
       the current one and the panel is open. Cancel/Back/close bump it, so a
       fetch that lands late can neither reopen the panel nor connect an
       account the user already cancelled. */
    var panelGen = 0, spotifyTimer = null;
    function nextGen() { return ++panelGen; }
    function alive(gen) { return isOpen && gen === panelGen; }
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
        fieldEl = el("input", "wpick__field brasil__field");
        fieldEl.type = "text"; fieldEl.maxLength = 2000;
        fieldEl.setAttribute("autocomplete", "off");
        fieldEl.setAttribute("spellcheck", "false");
        fieldEl.style.display = "none";
        listEl = el("div", "wpick__list brasil__list");
        var wrap = el("div", "wpick__listwrap brasil__listwrap");
        wrap.appendChild(listEl);
        box.appendChild(titleEl); box.appendChild(noteEl); box.appendChild(fieldEl); box.appendChild(wrap);
        root.appendChild(box);
        document.body.appendChild(root);
        nav = new APL.Nav({
            onFocus: function (i, row) {
                /* Long lists (the 20 teams): the wrap clips (620px, 592 of
                   list), the list inside slides so the focused row stays
                   fully in view, first row at the top, last row flush. */
                var view = 592, top = row.offsetTop || 0, h = row.offsetHeight || 0;
                var max = Math.max(0, listEl.scrollHeight - view);
                var y = Math.max(0, Math.min(max, top - 220));
                if (top - y < 0) y = top;
                if (top + h - y > view) y = top + h - view;
                if (y < 0) y = 0;
                if (y > max) y = max;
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
        fieldEl.style.display = "none"; fieldEl.blur();
        var oldQr = root.querySelector(".brasil__qr");
        if (oldQr) oldQr.parentNode.removeChild(oldQr);
        var oldUrl = root.querySelector(".brasil__qrurl");
        if (oldUrl) oldUrl.parentNode.removeChild(oldUrl);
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
        nav.focus(0);   /* no scrollIntoView: it would drag the whole panel, the wrap already clips */
    }
    function closePanel() {
        panelGen++;
        clearTimeout(pollTimer); pollTimer = null;
        clearTimeout(spotifyTimer); spotifyTimer = null;
        if (!isOpen) return;
        isOpen = false; backStack = [];
        root.classList.remove("is-open");
        APL.popNav(nav);
    }
    /* Back while loading goes back to the list it came from, not out of the
       panel altogether (the back stack says where that is). */
    function loading(title, back) {
        showPanel(title, APL.t("Loading…"), [{ label: APL.t("Back"), run: function () {
            if (back) { back(); return; }
            var b = backStack.pop();
            if (b) b(); else closePanel();
        } }]);
    }
    /* The QR goes in the panel box, before the field (both are box children).
       If it cannot be drawn (too long, no canvas), the address itself is shown
       as text instead: showQr never throws into the login flow. */
    function showQr(url) {
        if (!root) return;
        try {
            if (!APL.qr) throw new Error("no qr");
            var qr = APL.qr.canvas(url, 180);
            qr.className = "brasil__qr";
            noteEl.parentNode.insertBefore(qr, fieldEl);
        } catch (e) {
            var line = el("p", "wpick__note brasil__note brasil__qrurl", url);
            noteEl.parentNode.insertBefore(line, fieldEl);
        }
    }
    /* A panel with a text field (Spotify code, AniList search): the screen's keyboard
       types in it, OK on the field or on Save sends the value. */
    function showFieldPanel(title, note, onSave, onBack) {
        showPanel(title, note, [
            { label: APL.t("Save and Activate"), run: function () { onSave(fieldEl.value); } },
            { label: APL.t("Back"), run: onBack }
        ]);
        fieldEl.value = "";
        fieldEl.placeholder = APL.t("Type or paste here");
        fieldEl.style.display = "";
        fieldEl.onkeydown = function (e) {
            var c = e.keyCode;
            if (c === 13 || c === 65376) { e.preventDefault(); e.stopPropagation(); fieldEl.blur(); onSave(fieldEl.value); }
            else if (c === 65385 || c === 10009 || c === 27) { e.preventDefault(); e.stopPropagation(); fieldEl.blur(); onBack(); }
        };
        nav.setTiles([fieldEl].concat(rows));
        nav.focus(0);
        fieldEl.focus();
    }

    function openTitle(t, back) {
        var gen = nextGen();
        backStack.push(back);
        loading(t.title);
        Promise.all([withArt(t), watchProviders(t), traktWatchlist(), omdbRatings(t), subtitles(t)]).then(function (res) {
            if (!alive(gen)) return;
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
            if (ratingsLine(res[3])) note += (note ? "\n" : "") + ratingsLine(res[3]);
            if (subtitlesLine(res[4])) note += (note ? "\n" : "") + subtitlesLine(res[4]) + " · OpenSubtitles";
            if (full.overview) note += "\n" + full.overview;
            showPanel(full.title, note, [
                { label: inList ? APL.t("Remove from Watchlist") : APL.t("Add to Watchlist"), run: function () {
                    APL.toast(APL.t("Saving to Trakt…"));
                    traktToggleWatchlist(t, !inList).then(function () {
                        if (!alive(gen)) return;
                        APL.toast(inList ? APL.t("Removed from your Watchlist") : APL.t("Added to your Watchlist"), true);
                        backStack.pop(); openTitle(t, back);
                    }).catch(function () { if (alive(gen)) APL.toast(APL.t("Trakt did not answer. Try again.")); });
                } },
                { label: APL.t("Mark as Watched"), run: function () {
                    APL.toast(APL.t("Saving to Trakt…"));
                    traktMarkWatched(t).then(function () {
                        if (!alive(gen)) return;
                        APL.toast(APL.t("Marked as watched on Trakt"), true);
                        backStack.pop(); back();
                    }).catch(function () { if (alive(gen)) APL.toast(APL.t("Trakt did not answer. Try again.")); });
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
        var gen = nextGen();
        var titles = { continue: APL.t("Continue Watching"), watchlist: APL.t("Watchlist"), recommendations: APL.t("Recommendations") };
        backStack.push(openTrakt);
        loading(titles[kind]);
        var load = kind === "continue" ? traktContinue : kind === "watchlist" ? traktWatchlist : traktRecommendations;
        load().then(function (list) {
            if (!alive(gen)) return;
            var items = titleItems(list, function () { openTraktList(kind); });
            if (!items.length) items.push({ label: APL.t("Nothing here yet."), run: function () {} });
            items.push({ label: APL.t("Back"), run: function () { var b = backStack.pop(); if (b) b(); } });
            showPanel(titles[kind], "", items);
        });
    }
    function traktConnect() {
        if (!traktConfigured()) {
            showPanel("Trakt", APL.t("First set your Trakt Client ID in Aurora Setup. Create it free at trakt.tv/oauth/applications; new apps issue no Client Secret. The account connects here, on the TV."),
                [{ label: APL.t("Back"), run: openTrakt }]);
            return;
        }
        var gen = nextGen();
        loading("Trakt", openTrakt);
        fetchJson(TRAKT_AUTH + "/oauth/device/code", { method: "POST", headers: traktHeaders(null), body: { client_id: KEYS.trakt } })
            .then(function (d) {
                if (!alive(gen)) return;
                var deadline = Date.now() + (d.expires_in || 600) * 1000, interval = Math.max(2, d.interval || 5) * 1000;
                showPanel("Trakt",
                    APL.t("On your phone or computer, open {url} and type this code:", { url: d.verification_url || "trakt.tv/activate" }) +
                    "\n" + d.user_code + "\n" + APL.t("Waiting for you to approve…"),
                    [{ label: APL.t("Cancel"), run: function () { clearTimeout(pollTimer); pollTimer = null; openTrakt(); } }]);
                showQr(d.verification_url || "https://trakt.tv/activate");
                (function poll(delay) {
                    if (!alive(gen)) return;
                    if (Date.now() > deadline) {
                        showPanel("Trakt", APL.t("The code expired. Try connecting again."),
                            [{ label: APL.t("Back"), run: openTrakt }]);
                        return;
                    }
                    pollTimer = setTimeout(function () {
                        if (!alive(gen)) return;
                        fetchJson(TRAKT_AUTH + "/oauth/device/token", { method: "POST", headers: traktHeaders(null),
                            body: traktTokenBody({ code: d.device_code }) })
                            .then(function (tok) {
                                if (!alive(gen)) return;   // cancelled meanwhile: no auth is saved
                                if (!tok || !tok.access_token) throw new Error("trakt no token");
                                traktSaveAuth({ access: tok.access_token, refresh: tok.refresh_token,
                                                expires: Date.now() + (tok.expires_in || 0) * 1000, username: "" });
                                cacheDrop("trakt:");
                                APL.toast(APL.t("Connected to Trakt"), true);
                                openTrakt();
                            }).catch(function (e) {
                                if (!alive(gen)) return;
                                /* 400: still waiting. 429: slow down (longer backoff).
                                   Offline / timeout / 5xx: keep polling until the deadline. */
                                if (e && e.status === 400) { poll(interval); return; }
                                if (e && e.status === 429) { poll(interval * 2 + 5000); return; }
                                if (!e || !e.status || e.status >= 500) { poll(interval); return; }
                                showPanel("Trakt", APL.t("Trakt refused the connection. Check the Client ID and try again."),
                                    [{ label: APL.t("Back"), run: openTrakt }]);
                            });
                    }, delay == null ? interval : delay);
                })();
            }).catch(function () {
                if (!alive(gen)) return;
                showPanel("Trakt", APL.t("Trakt did not answer. Check the network and the Client ID, then try again."),
                    [{ label: APL.t("Back"), run: openTrakt }]);
            });
    }
    function openTrakt() {
        nextGen();
        backStack = [];
        if (!traktConfigured()) {
            showPanel("Trakt", APL.t("Continue Watching, your Watchlist and recommendations from Trakt. First set your Trakt Client ID in Aurora Setup."),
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
                 purgeAccount("trakt:", AUTH_KEY, "apl.trakt");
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
    /* ready: a bundle already fetched (Refresh/Try Again) is drawn as-is, so a
       refresh is 3 calls in all, never 3 + a second read. */
    function openFootball(ready) {
        var gen = nextGen();
        backStack = [];
        if (!footballConfigured()) {
            showPanel(APL.t("Brasileirão"), APL.t("Next match, last results and the Série A table. First set your free football-data.org token in Aurora Setup. On the free plan, scores are delayed."),
                [{ label: APL.t("Back"), run: closePanel }]);
            return;
        }
        function refresh() {
            var g = panelGen;
            footballData(true).then(function (data) { if (alive(g)) openFootball(data || null); });
        }
        if (ready === undefined) loading(APL.t("Brasileirão"));
        (ready !== undefined ? Promise.resolve(ready) : footballData()).then(function (data) {
            if (!alive(gen)) return;
            if (!data) {
                showPanel(APL.t("Brasileirão"), APL.t("football-data.org did not answer. Check the network and the token, then try again."),
                    [{ label: APL.t("Try Again"), run: refresh },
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
                run: refresh });
            items.push({ label: APL.t("Back"), run: closePanel });
            showPanel(APL.t("Brasileirão"), APL.t("Série A, from football-data.org. On the free plan, scores are delayed."), items);
        });
    }

    /* ============================================================
       APIs part 2 (1.99.43): Spotify, AniList, OMDb, g1/ge RSS.
       Same rules: the user's own keys, typed on the TV and kept
       only there; without a key or the opt-in toggle, no network
       call at all; timeouts, cache, silent offline fallback.
       ============================================================ */
    function fetchRaw(url, opts) {
        opts = opts || {};
        var init = { method: opts.method || "GET", headers: opts.headers || {} };
        if (opts.form) {
            init.body = Object.keys(opts.form).map(function (k) {
                return encodeURIComponent(k) + "=" + encodeURIComponent(opts.form[k]);
            }).join("&");
            init.headers["Content-Type"] = "application/x-www-form-urlencoded";
        } else if (opts.body !== undefined) {
            init.body = JSON.stringify(opts.body);
            init.headers["Content-Type"] = "application/json";
        }
        function done(r) {
            if (!r.ok) {
                return r.json().then(function (b) { throw httpError(r, b); },
                                     function () { throw httpError(r, null); });
            }
            if (r.status === 204) return null;
            return opts.text ? r.text() : r.json().catch(function () { return null; });
        }
        if (typeof global.AbortController === "undefined") return global.fetch(url, init).then(done);
        var c = new global.AbortController();
        var t = setTimeout(function () { try { c.abort(); } catch (e) {} }, opts.timeout || 8000);
        init.signal = c.signal;
        /* Timeout until the body is read, not only until the headers land. */
        return global.fetch(url, init).then(done).then(function (d) {
            clearTimeout(t); return d;
        }, function (e) { clearTimeout(t); throw e; });
    }
    var ENTITIES = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'",
        aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú",
        agrave: "à", acirc: "â", ecirc: "ê", ocirc: "ô", atilde: "ã", otilde: "õ",
        ccedil: "ç", uuml: "ü", ndash: "–", mdash: "—", hellip: "…",
        lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", laquo: "«", raquo: "»" };
    function decodeEntities(s) {
        return String(s || "").replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, function (m, body) {
            if (body.charAt(0) === "#") {
                var n = body.charAt(1) === "x" || body.charAt(1) === "X"
                    ? parseInt(body.substr(2), 16) : parseInt(body.substr(1), 10);
                return isNaN(n) ? m : String.fromCharCode(n);
            }
            var v = ENTITIES[body.toLowerCase()];
            return v === undefined ? m : v;
        });
    }
    /* Decode first, then strip tags: a summary that arrives as &lt;p&gt;text
       shows as text, and the panel renders with textContent either way. */
    function stripHtml(s) {
        return decodeEntities(s).replace(/<[^>]*>/g, " ")
            .replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
    }

    /* ---------- OMDb: IMDb / Rotten Tomatoes / Metascore ----------
       The IMDb id comes from TMDB (external_ids), so the rating is
       for the exact title on the wall. Cached 7 days per title:
       the free key allows 1,000 calls a day and a rating barely
       moves. Without an OMDb key, nothing is asked. */
    function omdbConfigured() { return !!KEYS.omdb; }
    function omdbRatings(t) {
        if (!omdbConfigured() || !t || !t.id || (t.kind !== "movie" && t.kind !== "tv")) return Promise.resolve(null);
        return tmdbDetail(t.kind, t.id).then(function (d) {
            if (!d || !d.imdb) return null;
            return cached("omdb:" + d.imdb, 7 * 24 * 3600 * 1000, function () {
                return fetchJson("https://www.omdbapi.com/?apikey=" + encodeURIComponent(KEYS.omdb) +
                                 "&i=" + encodeURIComponent(d.imdb)).then(function (r) {
                    if (!r || r.Response === "False") return null;
                    var out = { imdb: null, rt: null, meta: null };
                    (r.Ratings || []).forEach(function (x) {
                        if (!x || !x.Value || x.Value === "N/A") return;
                        if (x.Source === "Internet Movie Database") out.imdb = x.Value.replace(/\/10$/, "");
                        else if (x.Source === "Rotten Tomatoes") out.rt = x.Value;
                        else if (x.Source === "Metacritic") out.meta = x.Value.replace(/\/100$/, "");
                    });
                    if (!out.imdb && r.imdbRating && r.imdbRating !== "N/A") out.imdb = r.imdbRating;
                    if (!out.meta && r.Metascore && r.Metascore !== "N/A") out.meta = r.Metascore;
                    return (out.imdb || out.rt || out.meta) ? out : null;
                });
            });
        }).catch(function () { return null; });
    }
    function ratingsLine(r) {
        if (!r) return "";
        var parts = [];
        if (r.imdb) parts.push("IMDb " + String(r.imdb).replace(".", ","));
        if (r.rt) parts.push("Rotten Tomatoes " + r.rt);
        if (r.meta) parts.push("Metascore " + r.meta);
        return parts.join(" · ");
    }

    /* ---------- OpenSubtitles: Portuguese subtitles? (1.99.47) ----------
       Availability only: does this exact title (IMDb id from TMDB, like
       OMDb) have a Portuguese subtitle on OpenSubtitles? Nothing is
       downloaded and no site is opened. The official API
       (api.opensubtitles.com/api/v1) searches with the user's own
       Api-Key alone - the JWT login is for downloads and quotas,
       which this never touches, so searching spends no download
       quota. Request-rate limits may still apply (a 429 just hides
       the badge), so the answer is cached 7 days per title like OMDb;
       "none" is a negative answer and only sits 5 minutes (cached()).
       The API tells Brazilian (pt-br) from European (pt-pt)
       Portuguese: one call asks for both, the badge prefers pt-br
       and falls back to pt-pt, and a count is shown only when the
       answer is the whole list (total_count fits the page), never a
       page size dressed up as a total. Without a key, nothing is
       asked; without a subtitle, nothing is shown. */
    function subsConfigured() { return !!KEYS.opensubtitles; }
    function subtitles(t) {
        if (!subsConfigured() || !t || !t.id || (t.kind !== "movie" && t.kind !== "tv")) return Promise.resolve(null);
        return tmdbDetail(t.kind, t.id).then(function (d) {
            if (!d || !d.imdb) return null;
            var num = String(d.imdb).replace(/^tt/i, "").replace(/^0+(?=\d)/, "");
            if (!/^\d+$/.test(num)) return null;
            return cached("subs:" + num, 7 * 24 * 3600 * 1000, function () {
                /* Canonical form the API asks for: parameters in order,
                   lowercase values, IMDb id without "tt" or leading zeros -
                   anything else earns a 301 redirect to this spelling. */
                return fetchJson("https://api.opensubtitles.com/api/v1/subtitles?imdb_id=" + num +
                                 "&languages=pt-br,pt-pt",
                                 { headers: { "Api-Key": KEYS.opensubtitles } }).then(function (r) {
                    if (!r || Object.prototype.toString.call(r.data) !== "[object Array]") return null;
                    var br = 0, pt = 0;
                    r.data.forEach(function (x) {
                        var lang = String((x && x.attributes && x.attributes.language) || "").toLowerCase();
                        if (lang === "pt-br") br++;
                        else if (lang === "pt-pt" || lang === "pt") pt++;
                    });
                    if (!br && !pt) return null;
                    var total = typeof r.total_count === "number" ? r.total_count : r.data.length;
                    return { br: br, pt: pt, exact: total <= r.data.length };
                });
            });
        }).catch(function () { return null; });
    }
    function subtitlesLine(s) {
        if (!s) return "";
        if (s.br) return APL.t("Portuguese (Brazil) subtitles") + (s.exact && s.br > 1 ? " (" + s.br + ")" : "");
        if (s.pt) return APL.t("Portuguese subtitles") + (s.exact && s.pt > 1 ? " (" + s.pt + ")" : "");
        return "";
    }

    /* ---------- Spotify: now playing, controls, playlists ----------
       Official Web API, Authorization Code with PKCE and the
       user's own Client ID (no secret anywhere). Spotify has no
       device-code flow and the TV cannot receive the redirect,
       so the honest flow is: approve on the phone (QR), the
       browser lands on http://127.0.0.1:8888/callback?code=…
       (the page itself will not load — that is expected), copy
       the code and type/paste it on the TV. The token and the
       refresh token stay only on the TV. Playback control is a
       Premium feature of Spotify's API; reading now playing and
       playlists works without it. */
    var SPOTIFY_API = "https://api.spotify.com/v1", SPOTIFY_AUTH = "apl.spotify.auth";
    var SPOTIFY_REDIRECT = "http://127.0.0.1:8888/callback";
    var SPOTIFY_SCOPES = "user-read-currently-playing user-read-playback-state user-modify-playback-state playlist-read-private";
    function spotifyId() { return APL.cleanKey ? APL.cleanKey("spotify", KEYS.spotify) : String(KEYS.spotify || ""); }
    function spotifyConfigured() { return !!spotifyId(); }
    function spotifyIdOk() { return APL.keyFormatOk ? APL.keyFormatOk("spotify", KEYS.spotify) : /^[a-f0-9]{32}$/i.test(spotifyId()); }
    function spotifyAuth() {
        try { return JSON.parse(global.localStorage.getItem(SPOTIFY_AUTH) || "null"); } catch (e) { return null; }
    }
    function spotifyConnected() { var a = spotifyAuth(); return !!(spotifyConfigured() && a && a.access); }
    function spotifySaveAuth(a) {
        try {
            if (a) global.localStorage.setItem(SPOTIFY_AUTH, JSON.stringify(a));
            else global.localStorage.removeItem(SPOTIFY_AUTH);
        } catch (e) {}
    }
    /* SHA-256 in plain JS: crypto.subtle is missing on some TV
       browsers (and needs a secure context), PKCE needs S256. */
    function sha256(ascii) {
        var K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
                 0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
                 0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
                 0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
                 0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
                 0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
                 0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
                 0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
        var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
        var bytes = [], i, j;
        for (i = 0; i < ascii.length; i++) bytes.push(ascii.charCodeAt(i) & 0xff);
        var bitLen = bytes.length * 8;
        bytes.push(0x80);
        while (bytes.length % 64 !== 56) bytes.push(0);
        for (i = 7; i >= 0; i--) bytes.push(Math.floor(bitLen / Math.pow(2, i * 8)) & 0xff);
        function rr(x, n) { return (x >>> n) | (x << (32 - n)); }
        for (i = 0; i < bytes.length; i += 64) {
            var w = [];
            for (j = 0; j < 16; j++) w[j] = (bytes[i + j * 4] << 24) | (bytes[i + j * 4 + 1] << 16) |
                                            (bytes[i + j * 4 + 2] << 8) | bytes[i + j * 4 + 3];
            for (j = 16; j < 64; j++) {
                var s0 = rr(w[j - 15], 7) ^ rr(w[j - 15], 18) ^ (w[j - 15] >>> 3);
                var s1 = rr(w[j - 2], 17) ^ rr(w[j - 2], 19) ^ (w[j - 2] >>> 10);
                w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
            }
            var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
            for (j = 0; j < 64; j++) {
                var S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25);
                var ch = (e & f) ^ (~e & g);
                var t1 = (h + S1 + ch + K[j] + w[j]) | 0;
                var S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22);
                var maj = (a & b) ^ (a & c) ^ (b & c);
                var t2 = (S0 + maj) | 0;
                h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
            }
            H = [(H[0] + a) | 0, (H[1] + b) | 0, (H[2] + c) | 0, (H[3] + d) | 0,
                 (H[4] + e) | 0, (H[5] + f) | 0, (H[6] + g) | 0, (H[7] + h) | 0];
        }
        var out = [];
        H.forEach(function (x) { for (var k = 3; k >= 0; k--) out.push((x >>> (k * 8)) & 0xff); });
        return out;
    }
    function b64url(bytes) {
        var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_", s = "", i;
        for (i = 0; i < bytes.length; i += 3) {
            var n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
            s += chars.charAt((n >> 18) & 63) + chars.charAt((n >> 12) & 63);
            if (i + 1 < bytes.length) s += chars.charAt((n >> 6) & 63);
            if (i + 2 < bytes.length) s += chars.charAt(n & 63);
        }
        return s;
    }
    function randomText(len) {
        var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~", s = "", i;
        var buf = null;
        try {
            if (global.crypto && global.crypto.getRandomValues) {
                buf = new Uint8Array(len); global.crypto.getRandomValues(buf);
            }
        } catch (e) { buf = null; }
        for (i = 0; i < len; i++) s += chars.charAt((buf ? buf[i] : Math.floor(Math.random() * 256)) % chars.length);
        return s;
    }
    var spotifyVerifier = "";
    function spotifyAuthorizeUrl() {
        spotifyVerifier = randomText(64);
        return "https://accounts.spotify.com/authorize?response_type=code" +
            "&client_id=" + encodeURIComponent(spotifyId()) +
            "&scope=" + encodeURIComponent(SPOTIFY_SCOPES) +
            "&redirect_uri=" + encodeURIComponent(SPOTIFY_REDIRECT) +
            "&code_challenge_method=S256&code_challenge=" + b64url(sha256(spotifyVerifier));
    }
    function spotifyExchange(code, stillWanted) {
        return fetchRaw("https://accounts.spotify.com/api/token", { method: "POST", form: {
            grant_type: "authorization_code", code: code, redirect_uri: SPOTIFY_REDIRECT,
            client_id: spotifyId(), code_verifier: spotifyVerifier
        } }).then(function (d) {
            if (stillWanted && !stillWanted()) return false;   // cancelled meanwhile: nothing is saved
            if (!d || !d.access_token) throw new Error("spotify no token");
            spotifySaveAuth({ access: d.access_token, refresh: d.refresh_token || "",
                              expires: Date.now() + (d.expires_in || 3600) * 1000 });
            cacheDrop("spotify:");
            return true;
        });
    }
    var spotifyRefresh = null;
    function spotifyToken() {
        var a = spotifyAuth();
        if (!spotifyConfigured() || !a || !a.access) return Promise.resolve(null);
        if (!a.expires || a.expires - Date.now() > 60 * 1000) return Promise.resolve(a);
        if (!a.refresh) { spotifySaveAuth(null); return Promise.resolve(null); }
        if (spotifyRefresh) return spotifyRefresh;   // single-flight
        spotifyRefresh = fetchRaw("https://accounts.spotify.com/api/token", { method: "POST", form: {
            grant_type: "refresh_token", refresh_token: a.refresh, client_id: spotifyId()
        } }).then(function (d) {
            spotifyRefresh = null;
            if (!d || !d.access_token) return null;   // invalid answer: keep the old auth
            var next = { access: d.access_token, refresh: d.refresh_token || a.refresh,
                         expires: Date.now() + (d.expires_in || 3600) * 1000 };
            spotifySaveAuth(next);
            return next;
        }).catch(function (e) {
            spotifyRefresh = null;
            if (authRefused(e)) { spotifySaveAuth(null); cacheDrop("spotify:"); }
            return null;
        });
        return spotifyRefresh;
    }
    function spotifyCall(path, method, body) {
        return spotifyToken().then(function (a) {
            if (!a) throw new Error("spotify not connected");
            return fetchRaw(SPOTIFY_API + path, { method: method || "GET",
                headers: { Authorization: "Bearer " + a.access }, body: body });
        });
    }
    function spotifyNow() {
        if (!spotifyConnected()) return Promise.resolve(null);
        return cached("spotify:now", 15 * 1000, function () {
            return spotifyCall("/me/player").then(function (d) {
                if (!d || !d.item) return null;
                var it = d.item, imgs = (it.album && it.album.images) || [];
                return { title: it.name || "",
                         artist: (it.artists || []).map(function (x) { return x.name; }).join(", "),
                         album: (it.album && it.album.name) || "",
                         image: imgs.length ? imgs[0].url : "",
                         playing: !!d.is_playing,
                         progress: it.duration_ms ? (d.progress_ms || 0) / it.duration_ms : null,
                         device: (d.device && d.device.name) || "" };
            });
        }, 3600 * 1000).catch(function () { return null; });   // stale Now Playing: at most 1 h old
    }
    function spotifyPlaylists() {
        if (!spotifyConnected()) return Promise.resolve([]);
        return cached("spotify:playlists", 30 * 60 * 1000, function () {
            return spotifyCall("/me/playlists?limit=20").then(function (d) {
                return ((d && d.items) || []).filter(Boolean).map(function (p) {
                    return { name: p.name || "", uri: p.uri || "",
                             image: p.images && p.images.length ? p.images[0].url : "",
                             tracks: p.tracks ? p.tracks.total : null };
                }).filter(function (p) { return p.name && p.uri; });
            });
        }).catch(function () { return []; });
    }
    function spotifyControl(action, uri) {
        var call;
        if (action === "play") call = spotifyCall("/me/player/play", "PUT", uri ? { context_uri: uri } : undefined);
        else if (action === "pause") call = spotifyCall("/me/player/pause", "PUT");
        else if (action === "next") call = spotifyCall("/me/player/next", "POST");
        else call = spotifyCall("/me/player/previous", "POST");
        return call.then(function () { cacheDrop("spotify:now"); return true; });
    }
    function spotifyShelf() {
        if (!spotifyConnected()) return Promise.resolve(null);
        return Promise.all([spotifyNow(), spotifyPlaylists()]).then(function (res) {
            var items = [];
            if (res[0] && res[0].image) items.push({ bg: res[0].image, bgSmall: res[0].image, card: res[0].image,
                logo: null, title: res[0].title, sub: (res[0].playing ? APL.t("Now Playing") : APL.t("Paused")) +
                " · " + res[0].artist });
            res[1].slice(0, 7).forEach(function (p) {
                if (p.image) items.push({ bg: p.image, bgSmall: p.image, card: p.image, logo: null,
                    title: p.name, sub: "Spotify" + (p.tracks != null ? " · " +
                    APL.t("{count} songs", { count: p.tracks }) : "") });
            });
            return items.length ? items : null;
        }).catch(function () { return null; });
    }
    function spotifyCards() {
        if (!spotifyConnected()) return Promise.resolve([]);
        return Promise.all([spotifyNow(), spotifyPlaylists()]).then(function (res) {
            var cards = [];
            if (res[0] && res[0].image) cards.push({ kind: "music", label: APL.t("Now Playing"),
                title: res[0].title, image: res[0].image, progress: res[0].progress == null ? undefined : res[0].progress,
                sub: res[0].artist });
            res[1].slice(0, 3).forEach(function (p) {
                if (p.image) cards.push({ kind: "music", label: "Spotify", title: p.name, image: p.image,
                    sub: p.tracks != null ? APL.t("{count} songs", { count: p.tracks }) : "" });
            });
            return cards;
        }).catch(function () { return []; });
    }
    function spotifyControlError(e) {
        if (e && e.status === 403) APL.toast(APL.t("Spotify playback control needs Premium."));
        else if (e && e.status === 404) APL.toast(APL.t("No Spotify device is playing. Open Spotify somewhere first."));
        else APL.toast(APL.t("Spotify did not answer. Try again."));
    }
    /* After a control, the panel reopens with the new state - unless it was
       closed meanwhile (the timer is cleared on close and guarded by gen). */
    function reopenSpotify(gen) {
        if (!alive(gen)) return;
        clearTimeout(spotifyTimer);
        spotifyTimer = setTimeout(function () { if (alive(gen)) openSpotify(); }, 600);
    }
    function openSpotifyPlaylists() {
        var gen = nextGen();
        backStack.push(openSpotify);
        loading("Spotify");
        spotifyPlaylists().then(function (list) {
            if (!alive(gen)) return;
            var items = list.map(function (p) {
                return { label: p.name, image: p.image,
                    sub: p.tracks != null ? APL.t("{count} songs", { count: p.tracks }) : "",
                    run: function () {
                        spotifyControl("play", p.uri).then(function () {
                            if (!alive(gen)) return;
                            APL.toast(APL.t("Playing {name} on Spotify", { name: p.name }), true);
                            clearTimeout(spotifyTimer);
                            spotifyTimer = setTimeout(function () { if (alive(gen)) openSpotify(); }, 800);
                        }).catch(function (e) { if (alive(gen)) spotifyControlError(e); });
                    } };
            });
            if (!items.length) items.push({ label: APL.t("Nothing here yet."), run: function () {} });
            items.push({ label: APL.t("Back"), run: function () { var b = backStack.pop(); if (b) b(); } });
            showPanel(APL.t("Your Playlists"), APL.t("OK plays the playlist on your active Spotify device (Premium)."), items);
        });
    }
    function openSpotify() {
        var gen = nextGen();
        backStack = [];
        if (!spotifyConfigured()) {
            showPanel("Spotify", APL.t("Now Playing, controls and your playlists. First set your Spotify Client ID in Aurora Setup. Create the app free at developer.spotify.com/dashboard and add the redirect URI {uri} to it.", { uri: SPOTIFY_REDIRECT }),
                [{ label: APL.t("Back"), run: closePanel }]);
            return;
        }
        if (!spotifyIdOk()) {
            showPanel("Spotify", APL.t("The Spotify Client ID saved here doesn't look right ({hint}): it should be 32 letters and numbers, without a label — a longer value is another service's key. Fix it in Aurora Setup, then install again.",
                { hint: APL.keyHint ? APL.keyHint("spotify", KEYS.spotify) : "" }),
                [{ label: APL.t("Back"), run: closePanel }]);
            return;
        }
        if (!spotifyConnected()) {
            var url = spotifyAuthorizeUrl();
            showPanel("Spotify",
                APL.t("1. Scan the QR code and approve on your phone.") + "\n" +
                APL.t("2. The browser lands on {uri} and the page will not load — that is expected. Copy the code after code= in the address.", { uri: SPOTIFY_REDIRECT }) + "\n" +
                APL.t("3. Come back here and type or paste that code. It works once and expires in minutes.") + "\n" +
                APL.t("Client ID on this TV: {hint}", { hint: APL.keyHint ? APL.keyHint("spotify", KEYS.spotify) : "" }),
                [{ label: APL.t("Type the Code"), run: function () {
                    showFieldPanel("Spotify", APL.t("Type or paste the code from the address (or the whole address)."),
                        function (value) {
                            var m = String(value || "").match(/code=([A-Za-z0-9_\-]+)/);
                            var code = m ? m[1] : String(value || "").replace(/^\s+|\s+$/g, "");
                            if (!code) { openSpotify(); return; }
                            var g = nextGen();
                            loading("Spotify", openSpotify);
                            spotifyExchange(code, function () { return alive(g); }).then(function (saved) {
                                if (!saved || !alive(g)) return;
                                APL.toast(APL.t("Connected to Spotify"), true);
                                openSpotify();
                            }).catch(function () {
                                if (!alive(g)) return;
                                showPanel("Spotify", APL.t("Spotify refused the code. Codes expire in minutes and work once: connect again for a fresh one, and check the redirect URI in your Spotify app."),
                                    [{ label: APL.t("Try Again"), run: openSpotify },
                                     { label: APL.t("Back"), run: closePanel }]);
                            });
                        }, openSpotify);
                } },
                 { label: APL.t("Back"), run: closePanel }]);
            showQr(url);
            return;
        }
        loading("Spotify");
        spotifyNow().then(function (now) {
            if (!alive(gen)) return;
            var note = now ? (now.playing ? APL.t("Now Playing") : APL.t("Paused")) + ": " + now.title +
                (now.artist ? " — " + now.artist : "") + (now.device ? "\n" + now.device : "")
                : APL.t("Nothing is playing right now. Open Spotify on a device and play something.");
            var items = [];
            if (now) {
                items.push({ label: now.playing ? APL.t("Pause") : APL.t("Play"), image: now.image,
                    sub: now.title + (now.artist ? " — " + now.artist : ""), progress: now.progress,
                    run: function () {
                        spotifyControl(now.playing ? "pause" : "play")
                            .then(function () { reopenSpotify(gen); }).catch(function (e) { if (alive(gen)) spotifyControlError(e); });
                    } });
                items.push({ label: APL.t("Next Song"), run: function () {
                    spotifyControl("next").then(function () { reopenSpotify(gen); }).catch(function (e) { if (alive(gen)) spotifyControlError(e); });
                } });
                items.push({ label: APL.t("Previous Song"), run: function () {
                    spotifyControl("previous").then(function () { reopenSpotify(gen); }).catch(function (e) { if (alive(gen)) spotifyControlError(e); });
                } });
            }
            items.push({ label: APL.t("Your Playlists"), run: openSpotifyPlaylists });
            items.push({ label: APL.t("Refresh"), run: function () { cacheDrop("spotify:"); openSpotify(); } });
            items.push({ label: APL.t("Disconnect Spotify"), run: function () {
                purgeAccount("spotify:", SPOTIFY_AUTH, "apl.spotify");
                APL.toast(APL.t("Disconnected from Spotify"), true);
                openSpotify();
            } });
            items.push({ label: APL.t("Back"), run: closePanel });
            showPanel("Spotify", note + "\n" + APL.t("Playback control needs Spotify Premium; Now Playing and playlists do not."), items);
        });
    }

    /* ---------- AniList: trending anime, your list with a token ----------
       Public GraphQL (graphql.anilist.co): trending and search
       need no account, so they are behind an opt-in toggle —
       off, nothing is asked. With the user's own token (implicit
       grant with the PIN redirect, pasted once into API Keys),
       "Watching" shows their list with progress. The token is
       a JWT that lasts about a year; it stays only on the TV. */
    /* The toggle is the switch, token or not: off means no AniList network at
       all. Saving a token turns the toggle on (liveshelf.js kSave). */
    function anilistEnabled() { return !!sys.pref("anilistOn"); }
    function anilistQuery(query, variables, auth) {
        var headers = {};
        if (auth && KEYS.anilist) headers.Authorization = "Bearer " + KEYS.anilist;
        return fetchJson("https://graphql.anilist.co", { method: "POST", headers: headers,
            body: { query: query, variables: variables || {} } }).then(function (d) {
            if (!d || d.errors) throw new Error("anilist");
            return d.data;
        });
    }
    var ANILIST_FIELDS = "id title { romaji english } coverImage { large } bannerImage averageScore episodes seasonYear format";
    function anilistItem(m, extra) {
        if (!m) return null;
        var t = { id: m.id, title: (m.title && (m.title.english || m.title.romaji)) || "",
                  image: (m.coverImage && m.coverImage.large) || "", banner: m.bannerImage || "",
                  score: m.averageScore ? m.averageScore / 10 : null,
                  episodes: m.episodes || null, year: m.seasonYear ? String(m.seasonYear) : "",
                  progress: null, watched: null };
        if (extra) for (var k in extra) if (extra.hasOwnProperty(k)) t[k] = extra[k];
        return t.title ? t : null;
    }
    function anilistTrending() {
        if (!anilistEnabled()) return Promise.resolve([]);
        return cached("anilist:trending", 6 * 3600 * 1000, function () {
            return anilistQuery("query { Page(perPage: 12) { media(type: ANIME, sort: TRENDING_DESC, isAdult: false) { " +
                ANILIST_FIELDS + " } } }").then(function (d) {
                return (((d || {}).Page || {}).media || []).map(function (m) { return anilistItem(m); }).filter(Boolean);
            });
        }).catch(function () { return []; });
    }
    function anilistSearch(q) {
        if (!anilistEnabled() || !q) return Promise.resolve([]);
        return anilistQuery("query ($q: String) { Page(perPage: 12) { media(search: $q, type: ANIME, sort: SEARCH_MATCH, isAdult: false) { " +
            ANILIST_FIELDS + " } } }", { q: q }).then(function (d) {
            return (((d || {}).Page || {}).media || []).map(function (m) { return anilistItem(m); }).filter(Boolean);
        }).catch(function () { return []; });
    }
    function anilistWatching() {
        if (!anilistEnabled() || !KEYS.anilist) return Promise.resolve([]);
        return cached("anilist:watching", 30 * 60 * 1000, function () {
            return anilistQuery("query { Viewer { id } }", null, true).then(function (d) {
                var uid = d && d.Viewer && d.Viewer.id;
                if (!uid) return [];
                return anilistQuery("query ($uid: Int) { MediaListCollection(userId: $uid, type: ANIME, status: CURRENT) { lists { entries { progress media { " +
                    ANILIST_FIELDS + " } } } } }", { uid: uid }, true).then(function (d2) {
                    var out = [];
                    ((((d2 || {}).MediaListCollection || {}).lists) || []).forEach(function (l) {
                        (l.entries || []).forEach(function (e) {
                            var t = anilistItem(e.media, { watched: e.progress || 0,
                                progress: e.media && e.media.episodes ? (e.progress || 0) / e.media.episodes : null });
                            if (t) out.push(t);
                        });
                    });
                    return out.slice(0, 20);
                });
            });
        }).catch(function () { return []; });
    }
    function anilistShelf() {
        if (!anilistEnabled()) return Promise.resolve(null);
        return Promise.all([anilistWatching(), anilistTrending()]).then(function (res) {
            var list = res[0].concat(res[1]).slice(0, 8);
            var items = list.filter(function (t) { return t.banner || t.image; }).map(function (t) {
                var pic = t.banner || t.image;
                return { bg: pic, bgSmall: t.image || pic, card: pic, logo: null, title: t.title,
                    sub: [t.watched != null ? APL.t("Episode {n}", { n: t.watched }) : APL.t("Trending on AniList"),
                          t.score ? "★ " + t.score.toFixed(1).replace(".", ",") : "", t.year].filter(Boolean).join(" · ") };
            });
            return items.length ? items : null;
        }).catch(function () { return null; });
    }
    function anilistCards() {
        if (!anilistEnabled()) return Promise.resolve([]);
        return Promise.all([anilistWatching(), anilistTrending()]).then(function (res) {
            var picks = res[0].slice(0, 3).map(function (t) { t._label = APL.t("Watching"); return t; })
                .concat(res[1].slice(0, 2).map(function (t) { t._label = APL.t("Trending"); return t; }));
            return picks.filter(function (t) { return t.image; }).map(function (t) {
                return { kind: "anime", label: t._label, title: t.title, image: t.image,
                    progress: t.progress == null ? undefined : t.progress,
                    sub: [t.watched != null ? APL.t("Episode {n}", { n: t.watched }) : "",
                          t.score ? "★ " + t.score.toFixed(1).replace(".", ",") : "", t.year].filter(Boolean).join(" · ") };
            });
        }).catch(function () { return []; });
    }
    function anilistItems(list) {
        return list.map(function (t) {
            return { label: t.title, image: t.image, progress: t.progress,
                sub: [t.watched != null ? APL.t("Episode {n}", { n: t.watched }) + (t.episodes ? " / " + t.episodes : "") : "",
                      t.score ? "★ " + t.score.toFixed(1).replace(".", ",") + " AniList" : "", t.year].filter(Boolean).join(" · "),
                run: function () {} };
        });
    }
    function openAnilistList(kind) {
        var gen = nextGen();
        backStack.push(openAnilist);
        loading("AniList");
        var load = kind === "watching" ? anilistWatching : anilistTrending;
        load().then(function (list) {
            if (!alive(gen)) return;
            var items = anilistItems(list);
            if (!items.length) items.push({ label: APL.t("Nothing here yet."), run: function () {} });
            items.push({ label: APL.t("Back"), run: function () { var b = backStack.pop(); if (b) b(); } });
            showPanel(kind === "watching" ? APL.t("Watching") : APL.t("Trending on AniList"), "", items);
        });
    }
    function openAnilist() {
        nextGen();
        backStack = [];
        if (!anilistEnabled()) {
            showPanel("AniList", APL.t("AniList is off. Turn on AniList Anime in Settings › Apps › Online Services to see what is trending and your Watching list."),
                [{ label: APL.t("Back"), run: closePanel }]);
            return;
        }
        var note = KEYS.anilist
            ? APL.t("Your Watching list, with progress, and what is trending. Your token stays only on this TV.")
            : APL.t("What is trending, with cover and score — no account needed. For your Watching list, set your AniList token in Aurora Setup: create a client at anilist.co/settings/developer with the PIN redirect (https://anilist.co/api/v2/oauth/pin), open https://anilist.co/api/v2/oauth/authorize?client_id=YOUR_CLIENT_ID&response_type=token, approve, and copy the token it shows.");
        var items = [];
        if (KEYS.anilist) items.push({ label: APL.t("Watching"), run: function () { openAnilistList("watching"); } });
        items.push({ label: APL.t("Trending on AniList"), run: function () { openAnilistList("trending"); } });
        items.push({ label: APL.t("Search Anime"), run: function () {
            showFieldPanel("AniList", APL.t("Type the anime name."), function (value) {
                var q = String(value || "").replace(/^\s+|\s+$/g, "");
                if (!q) { openAnilist(); return; }
                var gen = nextGen();
                backStack.push(openAnilist);
                loading("AniList");
                anilistSearch(q).then(function (list) {
                    if (!alive(gen)) return;
                    var rows = anilistItems(list);
                    if (!rows.length) rows.push({ label: APL.t("Nothing here yet."), run: function () {} });
                    rows.push({ label: APL.t("Back"), run: function () { var b = backStack.pop(); if (b) b(); } });
                    showPanel(q, "", rows);
                });
            }, openAnilist);
        } });
        items.push({ label: APL.t("Refresh"), run: function () { cacheDrop("anilist:"); openAnilist(); } });
        items.push({ label: APL.t("Back"), run: closePanel });
        showPanel("AniList", note, items);
    }

    /* ---------- g1 / ge / Agência Brasil headlines (public RSS, no key) ----------
       Behind an opt-in toggle: off, nothing is asked. The TV
       shows title, summary, source and time in the panel —
       there is no useful browser on the TV, so no article is
       promised. If the feed refuses a direct read from the TV
       (CORS), the panel says so and nothing else changes. */
    var NEWS_FEEDS = [
        { id: "g1", name: "g1", url: "https://g1.globo.com/rss/g1/" },
        { id: "ge", name: "ge", url: "https://ge.globo.com/rss/ge/" },
        /* Agência Brasil (EBC), its official public feed: free to reproduce
           with the source cited, which the panel does on every item. */
        { id: "agencia", name: "Agência Brasil", url: "https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml" }
    ];
    function newsEnabled() { return !!sys.pref("newsOn"); }
    function parseRss(xml, source) {
        var items = [], blocks = String(xml || "").split(/<item[\s>]/).slice(1);
        blocks.forEach(function (b) {
            function tag(name) {
                var m = b.match(new RegExp("<" + name + "[^>]*>([\\s\\S]*?)</" + name + ">"));
                if (!m) return "";
                return stripHtml(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"));
            }
            var title = tag("title");
            if (!title) return;
            var img = b.match(/<(?:media:content|media:thumbnail|enclosure)[^>]+url=["']([^"']+)["']/) ||
                      b.match(/<img[^>]+src=["']([^"']+)["']/);
            items.push({ title: title, summary: tag("description").slice(0, 300),
                         when: tag("pubDate"), source: source,
                         image: img ? decodeEntities(img[1]) : "" });
        });
        return items.slice(0, 15);
    }
    function newsFeed(feed) {
        /* Stale headlines at most 6 h old: older than that, offline shows none
           rather than yesterday's news as if it were today's. */
        return cached("news:" + feed.id, 30 * 60 * 1000, function () {
            return fetchRaw(feed.url, { text: true }).then(function (xml) {
                var items = parseRss(xml, feed.name);
                if (!items.length) throw new Error("empty feed");
                return items;
            });
        }, 6 * 3600 * 1000);
    }
    function newsAll() {
        if (!newsEnabled()) return Promise.resolve([]);
        return Promise.all(NEWS_FEEDS.map(function (f) {
            return newsFeed(f).catch(function () { return []; });
        })).then(function (res) {
            var out = [];
            res.forEach(function (r) { out = out.concat(r || []); });
            out.sort(function (a, b) { return (Date.parse(b.when) || 0) - (Date.parse(a.when) || 0); });
            return out;
        }).catch(function () { return []; });
    }
    /* ---------- INMET weather alerts (official, no key) ----------
       Only with headlines on AND a Brazilian city configured for the
       weather (weatherPlace): no city, no fetch, and no city is ever
       assumed. The official active-alerts answer lists every affected
       municipality ("Name - UF (code)"); an alert shows only when the
       configured city + state match exactly, so a same-named city in
       another state never triggers it. Only the filtered alerts are
       cached (the full answer carries polygons and icons), 30 min,
       stale at most 1 h and never past the alert's own end. Any
       failure (network, CORS, shape change) is silent: no alert row,
       headlines unchanged. Source cited on the row and the detail. */
    var INMET_URL = "https://apiprevmet3.inmet.gov.br/avisos/ativos";
    var UF_BY_STATE = {
        "acre": "AC", "alagoas": "AL", "amapa": "AP", "amazonas": "AM", "bahia": "BA",
        "ceara": "CE", "distrito federal": "DF", "espirito santo": "ES", "goias": "GO",
        "maranhao": "MA", "mato grosso": "MT", "mato grosso do sul": "MS",
        "minas gerais": "MG", "para": "PA", "paraiba": "PB", "parana": "PR",
        "pernambuco": "PE", "piaui": "PI", "rio de janeiro": "RJ",
        "rio grande do norte": "RN", "rio grande do sul": "RS", "rondonia": "RO",
        "roraima": "RR", "santa catarina": "SC", "sao paulo": "SP", "sergipe": "SE",
        "tocantins": "TO"
    };
    function foldText(s) {
        return String(s || "").toLowerCase()
            .replace(/[àáâãä]/g, "a").replace(/[èéêë]/g, "e").replace(/[ìíîï]/g, "i")
            .replace(/[òóôõö]/g, "o").replace(/[ùúûü]/g, "u").replace(/ç/g, "c").replace(/ñ/g, "n")
            .replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
    }
    /* The configured city as { name, uf }, or null when there is none, it is
       not in Brazil, or its state is unknown (then matching would guess). */
    function inmetCity() {
        var p = sys.pref("weatherPlace");
        if (!p || !p.name || String(p.cc || "").toUpperCase() !== "BR") return null;
        var state = foldText(String(p.region || "").split(",")[0]);
        var uf = UF_BY_STATE[state] || (/^[a-z]{2}$/.test(state) ? state.toUpperCase() : "");
        return uf ? { name: String(p.name), uf: uf } : null;
    }
    function inmetAlerts() {
        var city = newsEnabled() ? inmetCity() : null;
        if (!city) return Promise.resolve([]);
        var needle = foldText(city.name) + " - " + city.uf.toLowerCase() + " (";
        return cached("inmet:" + foldText(city.name) + "-" + city.uf, 30 * 60 * 1000, function () {
            return fetchJson(INMET_URL, { timeout: 15000 }).then(function (j) {
                var all = ((j && j.hoje) || []).concat((j && j.futuro) || []), out = [];
                all.forEach(function (a) {
                    if (!a || foldText(a.municipios).indexOf(needle) === -1) return;
                    var risks = (a.riscos || []).concat(a.instrucoes || [])
                        .map(function (x) { return stripHtml(x); }).filter(Boolean).join(" ");
                    out.push({ title: stripHtml(a.descricao || ""), severity: stripHtml(a.severidade || ""),
                               risks: risks.slice(0, 600), start: a.inicio || "", end: a.fim || "",
                               city: city.name, uf: city.uf });
                });
                return out.slice(0, 4);
            });
        }, 3600 * 1000).then(function (list) {
            var now = Date.now();
            return (list || []).filter(function (a) {
                var end = Date.parse(String(a.end || "").replace(" ", "T"));
                return !end || isNaN(end) || end > now;
            });
        }).catch(function () { return []; });
    }

    function newsWhen(s) {
        var d = new Date(s);
        if (isNaN(d.getTime())) return "";
        var time = two(d.getHours()) + ":" + two(d.getMinutes()), now = new Date();
        var today = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
        return today ? time : two(d.getDate()) + "/" + two(d.getMonth() + 1) + " " + time;
    }
    function newsShelf() {
        if (!newsEnabled()) return Promise.resolve(null);
        return newsAll().then(function (list) {
            var items = list.filter(function (n) { return n.image; }).slice(0, 6).map(function (n) {
                return { bg: n.image, bgSmall: n.image, card: n.image, logo: null, title: n.title,
                    sub: n.source + (newsWhen(n.when) ? " · " + newsWhen(n.when) : "") };
            });
            return items.length ? items : null;
        }).catch(function () { return null; });
    }
    function newsCards() {
        if (!newsEnabled()) return Promise.resolve([]);
        return newsAll().then(function (list) {
            return list.filter(function (n) { return n.image; }).slice(0, 4).map(function (n) {
                return { kind: "news", label: n.source, title: n.title, image: n.image,
                    sub: newsWhen(n.when) };
            });
        }).catch(function () { return []; });
    }
    function openNewsItem(n, back) {
        backStack.push(back);
        showPanel(n.source, n.title + (n.summary ? "\n\n" + n.summary : "") +
            "\n\n" + APL.t("Read the full story on your phone: the TV has no browser for articles."),
            [{ label: APL.t("Back"), run: function () { var b = backStack.pop(); if (b) b(); } }]);
    }
    function openNews() {
        var gen = nextGen();
        backStack = [];
        if (!newsEnabled()) {
            showPanel(APL.t("Headlines"), APL.t("g1, ge and Agência Brasil headlines on the Home Screen. Turn them on in Settings › Apps › Online Services › Headlines."),
                [{ label: APL.t("Back"), run: closePanel }]);
            return;
        }
        loading(APL.t("Headlines"));
        Promise.all([newsAll(), inmetAlerts()]).then(function (both) {
            var list = both[0], alerts = both[1];
            if (!alive(gen)) return;
            if (!list.length && !alerts.length) {
                showPanel(APL.t("Headlines"), APL.t("The headline feeds did not answer from this TV (the network, or a feed refusing a direct read). Nothing else changes; try again later."),
                    [{ label: APL.t("Try Again"), run: function () { cacheDrop("news:"); cacheDrop("inmet:"); openNews(); } },
                     { label: APL.t("Back"), run: closePanel }]);
                return;
            }
            var items = alerts.map(function (a) {
                return { label: "INMET · " + a.title + (a.severity ? " — " + a.severity : ""),
                    sub: a.city + " - " + a.uf + (a.end ? " · " + APL.t("until {when}", { when: newsWhen(a.end) || a.end }) : ""),
                    run: function () {
                        backStack.push(openNews);
                        showPanel("INMET", a.title + (a.severity ? " — " + a.severity : "") +
                            "\n" + a.city + " - " + a.uf + (a.end ? " · " + APL.t("until {when}", { when: newsWhen(a.end) || a.end }) : "") +
                            (a.risks ? "\n\n" + a.risks : "") +
                            "\n\n" + APL.t("Source: INMET (Instituto Nacional de Meteorologia). In an emergency, follow Defesa Civil (199) and Corpo de Bombeiros (193)."),
                            [{ label: APL.t("Back"), run: function () { var b = backStack.pop(); if (b) b(); } }]);
                    } };
            });
            items = items.concat(list.slice(0, 20).map(function (n) {
                return { label: n.title, image: n.image,
                    sub: n.source + (newsWhen(n.when) ? " · " + newsWhen(n.when) : ""),
                    run: function () { openNewsItem(n, openNews); } };
            }));
            items.push({ label: APL.t("Refresh"), run: function () { cacheDrop("news:"); cacheDrop("inmet:"); openNews(); } });
            items.push({ label: APL.t("Back"), run: closePanel });
            showPanel(APL.t("Headlines"), APL.t("From g1, ge and Agência Brasil; weather alerts from INMET for your configured city. OK shows the summary; the full story stays on your phone."), items);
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
        omdbConfigured: omdbConfigured,
        omdbRatings: omdbRatings,
        ratingsLine: ratingsLine,
        subsConfigured: subsConfigured,
        subtitles: subtitles,
        subtitlesLine: subtitlesLine,
        spotifyConfigured: spotifyConfigured,
        spotifyConnected: spotifyConnected,
        spotifyShelf: spotifyShelf,
        spotifyCards: spotifyCards,
        openSpotify: openSpotify,
        anilistEnabled: anilistEnabled,
        anilistShelf: anilistShelf,
        anilistCards: anilistCards,
        openAnilist: openAnilist,
        purgeForKey: purgeForKey,
        cardsOff: function (id) {
            if (id === "apl.anilist") return !anilistEnabled();
            if (id === "apl.news") return !newsEnabled();
            return false;
        },
        newsEnabled: newsEnabled,
        inmetAlerts: inmetAlerts,
        newsShelf: newsShelf,
        newsCards: newsCards,
        openNews: openNews,
        close: closePanel
    };
})(window);
