/* ============================================================
   profiles.js — the household's profiles, as on Apple TV.

   Below the time, at the top right: one circle per person (their color,
   their initial) and a check mark on the active profile. Each profile
   keeps its own Home Screen layout, hidden apps, preferences and
   recent apps (shown here).
   OK: switch profile. Creating, renaming, editing or deleting a
   profile is done in Aurora Setup (lean TV, 1.99.61); the profiles
   already on the screen keep working exactly as they are.
   Avatars: your own Memoji (the installer takes them from "Pictures\APL
   Launcher avatars" on the PC), Apple's Memoji (downloaded by
   the installer from wimell/tapback-memojis), then 3D animals in the style
   of Animoji (Microsoft's Fluent Emoji, MIT license — images/avatars/).
   Memoji stay in the screen's package, never in this repository.
   Opens from Control Center (avatar) or Settings.
   ============================================================ */
(function (global) {
    "use strict";

    var APL = global.APL, sys = APL.sys, P = sys.profiles;
    var root, grid, recentTitle, recentRow, nav, isOpen = false;
    function asset(p) { return global.APL_ASSET ? global.APL_ASSET(p) : p; }
    /* An avatar's image: personal Memoji stay on the screen (never on GitHub) */
    function avatarSrc(k) {
        return k.indexOf("/") > -1 ? "images/avatars/" + k : asset("images/avatars/" + k + ".png");
    }
    /* Pastel color behind an avatar, as on Apple TV */
    function pastel(hex) {
        var h = String(hex || "#0a84ff").replace("#", ""), out = "#";
        for (var i = 0; i < 3; i++) {
            var v = parseInt(h.substr(i * 2, 2), 16);
            out += ("0" + Math.round(v + (255 - v) * 0.55).toString(16)).slice(-2);
        }
        return out;
    }

    function el(tag, cls, html) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (html !== undefined) e.innerHTML = html;
        return e;
    }
    function initial(name) { return (String(name || "").trim().charAt(0) || "?").toUpperCase(); }

    /* A profile's badge: its color and its initial */
    function paint(node, p) {
        if (p.avatar) {
            node.style.background = pastel(p.color);
            node.innerHTML = '<img class="pavatar' + (p.avatar.indexOf("/") > -1 ? ' pavatar--memoji' : '') + '" alt="" src="' + avatarSrc(p.avatar) + '">';
            return;
        }
        node.style.background = "radial-gradient(circle at 35% 28%, rgba(255,255,255,0.45), rgba(255,255,255,0) 55%), " + p.color;
        node.textContent = initial(p.name);
    }
    function paintStatus() {
        var a = document.querySelector(".status__avatar");
        if (a) { a.classList.add("is-profile"); paint(a, P.current()); }
        // A single profile: nothing to tell apart, the time stays alone (profiles are still in Control Center)
        var s = document.querySelector(".status");
        if (s) s.classList.toggle("is-alone", P.list().length < 2);
    }

    function buildDom() {
        root = el("section", "profiles");
        root.appendChild(el("div", "profiles__dim"));
        var panel = el("div", "profiles__panel");
        grid = el("div", "profiles__grid");
        recentTitle = el("div", "profiles__section");
        recentRow = el("div", "profiles__recents");
        panel.appendChild(grid); panel.appendChild(recentTitle); panel.appendChild(recentRow);
        root.appendChild(panel);
        document.body.appendChild(root);
        nav = new APL.Nav({
            onSelect: function (i, t) { if (t._run) t._run(); },
            onLongPress: function (i, t) {
                if (t._profile) APL.toast(APL.t("Profiles are created and edited in Aurora Setup. Here you only switch."));
            },
            onBack: close
        });
    }

    function render(focusId) {
        grid.innerHTML = ""; recentRow.innerHTML = "";
        var tiles = [], cur = P.current(), focus = 0;
        P.list().forEach(function (p) {
            var t = el("div", "pitem" + (p.id === cur.id ? " is-current" : ""));
            var av = el("span", "pitem__avatar");
            paint(av, p);
            t.appendChild(av);
            if (p.id === cur.id) t.appendChild(el("span", "pitem__check", APL.icon("check", 22, 3)));
            var name = el("span", "pitem__name");
            name.textContent = p.name;
            t.appendChild(name);
            t._profile = p;
            t._run = function () { choose(p); };
            if (p.id === (focusId || cur.id)) focus = tiles.length;
            grid.appendChild(t); tiles.push(t);
        });
        // The profile's history: its latest apps
        var all = APL.allApps ? APL.allApps() : [], byId = {};
        all.forEach(function (a) { byId[a.id] = a; });
        var recent = (sys.pref("recentApps") || []).map(function (id) { return byId[id]; }).filter(Boolean).slice(0, 6);
        recentTitle.textContent = recent.length ? APL.t("Recently Opened · {name}", { name: cur.name }) : "";
        recent.forEach(function (a) {
            var t = el("div", "precent");
            var art = el("span", "precent__art");
            var pic = APL.tileOf ? APL.tileOf(a) : a.tile;
            if (pic) art.style.background = "#111 center / cover no-repeat url('" + pic + "')";
            else if (a.icon) art.innerHTML = '<img alt="" src="' + a.icon + '">';
            else art.textContent = initial(a.name);
            t.appendChild(art);
            t._run = function () { close(); if (APL.launchById) APL.launchById(a.id); };
            recentRow.appendChild(t); tiles.push(t);
        });
        nav.setTiles(tiles);
        nav.focus(focus);
    }

    function choose(p) {
        if (p.id !== P.current().id) {
            P.switchTo(p.id);
            APL.toast(APL.t("Hello, {name}!", { name: p.name }), true);
        }
        close();
    }

    function open() {
        if (!root) buildDom();
        render();
        root.classList.add("is-open");
        document.body.classList.add("has-profiles");
        APL.pushNav(nav);
        isOpen = true;
    }
    function close() {
        if (!isOpen) return;
        root.classList.remove("is-open");
        document.body.classList.remove("has-profiles");
        APL.popNav(nav);
        isOpen = false;
    }

    P.onChange(paintStatus);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", paintStatus);
    else paintStatus();

    APL.profilesUI = { open: open, close: close, isOpen: function () { return isOpen; }, paint: paint };
})(window);
