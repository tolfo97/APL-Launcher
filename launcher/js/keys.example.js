/* ============================================================
   keys.example.js — TEMPLATE. Aurora Setup creates keys.local.js from
   your answers. keys.local.js is never uploaded to GitHub (.gitignore):
   it stays on your PC (copy in %APPDATA%\APL-Launcher) and in the
   package installed on your screen.

   tmdb     Live Top Shelf: trending films and series per service
            themoviedb.org › Settings › API › API Key (v3)
   youtube  Trending videos in TizenTube's Top Shelf (optional)
            console.cloud.google.com › YouTube Data API v3 › Credentials
   fanart   Textless HD backgrounds (optional)
            fanart.tv › your profile › API Key
   trakt / traktsecret
            Trakt Continue Watching, Watchlist and recommendations (optional):
            your own app at trakt.tv/oauth/applications (Client ID; secret only on older apps)
   football Brasileirão Série A (optional): free token at football-data.org
            (free plan: delayed scores)
   spotify  Now Playing, controls and playlists (optional): your own app's
            Client ID at developer.spotify.com/dashboard, with the redirect
            URI http://127.0.0.1:8888/callback (control needs Premium)
   omdb     IMDb / Rotten Tomatoes / Metascore ratings (optional):
            free key at omdbapi.com/apikey.aspx (1,000 calls a day)
   anilist  Your Watching list with progress (optional): token from your
            own client at anilist.co/settings/developer (PIN redirect)
   opensubtitles
            Portuguese subtitle availability badge (optional): free
            Api-Key at opensubtitles.com/consumers (nothing is downloaded)
   webApps  Websites shown as apps, opened in Samsung Internet
            e.g. [{ name: "My site", url: "https://example.com/" }]
   ============================================================ */
window.APL_KEYS = {
    tmdb: "",
    youtube: "",
    fanart: "",
    trakt: "",
    traktsecret: "",
    football: "",
    spotify: "",
    omdb: "",
    anilist: "",
    opensubtitles: "",
    webApps: []
};
