/* ============================================================
   settings.js — the Settings app, Apple TV–style split view:
   large icon on the left (+ description of the selected row),
   list on the right, selected row in white, values on the right.
   OK enters a submenu / changes a value; Back goes up a level.
   ============================================================ */
(function (global) {
    "use strict";

    var APL = global.APL, sys = APL.sys;
    var root, titleEl, cardEl, descEl, pathEl, listEl, wrapEl, nav;
    var levels = [];
    var listY = 0;
    var isOpen = false;
    /* LG: the focused row's white plate is one layer that slides from row to row (launcher.css .srow__plate),
       as on tvOS. A row turning white repainted its whole layer on every frame of the change. */
    var PLATE = !!(APL.platform && APL.platform.focusLayers), plate = null;

    function el(tag, cls, html) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (html !== undefined) e.innerHTML = html;
        return e;
    }

    function buildDom() {
        root = el("section", "settings");
        root.appendChild(el("div", "settings__bg"));
        titleEl = el("h1", "settings__title");
        var hero = el("div", "settings__hero");
        cardEl = el("div", "settings__card");
        descEl = el("p", "settings__desc");
        pathEl = el("p", "settings__path");
        hero.appendChild(cardEl); hero.appendChild(descEl); hero.appendChild(pathEl);
        var wrap = wrapEl = el("div", "settings__listwrap");
        listEl = el("div", "settings__list");
        wrap.appendChild(listEl);
        root.appendChild(titleEl); root.appendChild(hero); root.appendChild(wrap);
        document.body.appendChild(root);

        nav = new APL.Nav({
            onFocus: onFocus,
            onSelect: onSelect,
            onBack: back,
            onKey: onKey
        });
    }

    function cur() { return levels[levels.length - 1]; }

    /* ---------- values shown on the right ---------- */
    function onOff(v) { return v ? APL.t("On") : APL.t("Off"); }
    /* A wallpaper address inside url("…"): quotes escaped, as in launcher.js. */
    function escUrl(u) { return String(u || "").replace(/"/g, "%22").replace(/'/g, "%27"); }

    function escHtml(s) {
        return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }
    /* A value row's text comes from outside the launcher (a Wi-Fi name,
       a city, the screen's model): it is shown as text, never as HTML,
       so a name like <img src=x onerror=...> cannot run. The bar
       fragments (volume, screen settings, TV settings) are built here
       from numbers and are the only values still written as HTML. */
    function isBarHtml(txt) { return typeof txt === "string" && txt.indexOf('<span class="srow__bar">') === 0; }
    function setValue(slot, txt) {
        if (txt === undefined || txt === null) { slot.textContent = ""; return; }
        if (isBarHtml(txt)) { slot.innerHTML = txt; return; }
        slot.textContent = String(txt);
    }

    /* Without Vetro on the screen (sys.noVetro), the screen's own settings and what closes apps can't work:
       their rows say so instead of "Unavailable" a minute later, or a switch that does nothing. */
    var VETRO_TYPES = { tv: true, tvmode: true, game: true, native: true, service: true };
    function needsVetro(item) { return !!item && sys.noVetro() && (VETRO_TYPES[item.type] || item.vetro === true); }

    /* A choice's values: a list, or a function for a list that changes (the wallpapers, with the user's own) */
    function optionsOf(item) { return typeof item.options === "function" ? item.options() : item.options; }
    function valueHtml(item) {
        switch (item.type) {
            case "info": return item.get();
            case "toggle": return onOff(sys.pref(item.key));
            case "choice":
                var v = sys.pref(item.key), options = optionsOf(item);
                for (var i = 0; i < options.length; i++) if (!options[i].section && options[i][0] === v) return options[i][1];
                return String(v);
            case "volume":
                var vol = Number(sys.audio.getVolume()) || 0;
                return '<span class="srow__bar"><i style="width:' + vol + '%"></i></span>' + vol;
            case "mute": return onOff(sys.audio.isMute());
            case "hide": return ((sys.pref("hiddenApps") || []).indexOf(item.id) === -1) ? APL.t("Visible") : APL.t("Hidden");
            case "tvmode":
                return sys.tvItem("pictureMode").then(function (it) { return it ? sys.pictureModeName(it.value) : APL.t("Unavailable"); },
                                                      function () { return APL.t("Unavailable"); });
            case "game":
                return sys.game.get().then(function (g) { return onOff(g && g.on); }, function () { return APL.t("Unavailable"); });
            case "flag": return (sys.pref("aerialHidden") || []).indexOf(item.token) === -1 ? APL.t("Show") : APL.t("Hide");
            case "service": return APL.services.isCut(item.group) ? APL.t("Blocked") : APL.t("Active");
            case "native":
                return sys.native.get(item.id).then(function (n) { return nativeText(item, n); }, function () { return APL.t("Unavailable"); });
            default: return "";
        }
    }

    /* A native write the screen confirmed on read-back says so, short:
       silence read as "did it work?" (Auto Volume, TV test 1.99.51). The
       toast replaces itself, so adjusting never stacks messages. */
    function nativeConfirm(label, valueLabel) {
        var note = sys.native.note ? sys.native.note() : "";
        APL.toast(APL.t("{setting}: {value}", { setting: label, value: valueLabel }) + (note ? " " + note : ""), true);
    }
    /* Screen setting: a slider, or the list of its values. */
    function nativeText(item, n) {
        if (item.options) {
            for (var i = 0; i < item.options.length; i++) if (item.options[i][0] === n) return item.options[i][1];
            return String(n);
        }
        var d = sys.native.info(item.id) || { min: 0, max: 1 };
        var pct = Math.round(100 * (n - d.min) / Math.max(1, d.max - d.min));
        return '<span class="srow__bar"><i style="width:' + pct + '%"></i></span>' + escHtml(item.format ? item.format(n) : n);
    }
    function nativeChoice(item, row) {
        var L = cur();
        sys.native.get(item.id).then(function (n) {
            // Two values: OK switches straight from one to the other
            if ((item.options || []).length === 2) {
                var next = item.options[0][0] === n ? item.options[1] : item.options[0];
                // The other screen settings of the menu too: one switch can change another (Start on APL Launcher, Autorun)
                var slot = row.querySelector(".srow__value");
                if (slot) slot.textContent = "…";                         // the screen is being asked: shown at once
                // Any failure says so, even one thrown before the write starts: "…" must never stay on its own
                Promise.resolve().then(function () { return sys.native.set(item.id, next[0]); })
                    .then(function () { refreshNativeRows(row); nativeConfirm(item.label, next[1]); },
                          function (e) { APL.toast((e && e.message) || APL.t("The TV did not accept this setting. Try it in the Samsung settings.")); refreshNativeRows(row); });
                return;
            }
            var at = 0;
            var opts = item.options.map(function (o, k) {
                if (o[0] === n) at = k;
                return { type: "nativeoption", id: item.id, label: o[1], v: o[0], selected: o[0] === n, desc: item.desc, parentLabel: item.label };
            });
            levels.push({ node: { label: item.label, icon: L.node.icon, children: opts }, index: at });
            render("fwd");
        }, function (e) { APL.toast((e && e.message) || APL.t("The TV did not accept this setting. Try it in the Samsung settings.")); });
    }
    /* Slider: the value shown changes right away, the write goes out after
       the last key press. One timer per item: with a single shared timer,
       adjusting slider A and then slider B within 350 ms cancelled A's
       write (the shown value stayed, but it was never saved). */
    /* Slider state lives here, keyed by the setting's id — not on the tree item, so rebuilding
       or reorganising the tree can never carry a stale value, step count or timer with it. */
    var sliderState = {};
    function nativeSlide(item, row, direction) {
        var d = sys.native.info(item.id) || { min: 0, max: 1, step: 1 }, slot = row.querySelector(".srow__value");
        var st = sliderState[item.id] || (sliderState[item.id] = {});
        function step(steps) {
            st.value = Math.max(d.min, Math.min(d.max, st.value + steps * (d.step || 1)));
            setValue(slot, nativeText(item, st.value));
            clearTimeout(st.timer);
            var gen = st.gen || 0, value = st.value;
            st.timer = setTimeout(function () {
                st.timer = null;
                /* Closed (or closed and reopened) since the key press: the cancelled
                   value must not be written, nor come back on the next open. */
                if (!isOpen || (st.gen || 0) !== gen) return;
                sys.native.set(item.id, value).then(function () {
                    if (!isOpen || (st.gen || 0) !== gen) return;
                    nativeConfirm(item.label, item.format ? item.format(value) : String(value));
                }, function (e) {
                    if (!isOpen || (st.gen || 0) !== gen) return;
                    APL.toast((e && e.message) || APL.t("The TV did not accept this setting. Try it in the Samsung settings."));
                    st.value = undefined;
                    fillValue(row);
                });
            }, 350);
        }
        if (st.value !== undefined) { step(direction); return; }
        // Value not read yet: key presses add up while waiting for the screen's answer
        st.steps = (st.steps || 0) + direction;
        if (st.reading) return;
        st.reading = true;
        var gen = st.gen || 0;
        sys.native.get(item.id).then(function (v) {
            if (!isOpen || (st.gen || 0) !== gen) return;   // closed while reading: steps are cancelled
            var steps = st.steps;
            st.reading = false;
            st.steps = 0;
            st.value = v;
            step(steps);
        }, function (e) {
            if ((st.gen || 0) !== gen) return;
            st.reading = false; st.steps = 0;
            if (isOpen) APL.toast((e && e.message) || APL.t("The TV did not accept this setting. Try it in the Samsung settings."));
        });
    }

    /* Chevron rule (1.99.48, from the TV test): › means OK opens another screen
       (submenu, list, panel or picker); no › means OK acts on this row itself;
       ◀ ▶ adjusts a value on the row (slider, choice, toggle); ✓ is the chosen
       option; ↗ leaves the launcher. Rows that open a panel say so with
       item.opens (settings-tree.js), so they carry the chevron too. */
    function accessory(item) {
        if (needsVetro(item)) return "";
        if (item.opens || item.type === "menu" || item.type === "choice" || item.type === "tvmode" || item.type === "dynamic" || (item.type === "native" && item.options && item.options.length > 2)) return APL.icon("chevron", 26, 2.4);
        if (item.type === "nativeoption" && item.selected) return APL.icon("check", 28, 2.6);
        if (item.type === "samsung") return APL.icon("external", 24, 2);
        if ((item.type === "option" || item.type === "tvoption") && item.selected) return APL.icon("check", 28, 2.6);
        return "";
    }

    function tvHtml(item, v) {
        if (v === null || v === undefined) return APL.t("Unavailable");
        var it = item._meta || { min: 0, max: 50 };
        var pct = Math.round(100 * (v - it.min) / Math.max(1, it.max - it.min));
        return '<span class="srow__bar"><i style="width:' + pct + '%"></i></span>' + escHtml(v);
    }

    function fillValue(row) {
        var item = row._item;
        if (needsVetro(item)) { row.querySelector(".srow__value").textContent = APL.t("Needs Vetro"); return; }
        if (item.type === "tv") {
            var slot0 = row.querySelector(".srow__value");
            slot0.textContent = "…";
            sys.tvItem(item.id).then(function (it) {
                item._meta = it;
                setValue(slot0, tvHtml(item, it ? (it.target !== undefined ? it.target : it.value) : null));
            }, function () { slot0.textContent = APL.t("Unavailable"); });
            return;
        }
        var v = valueHtml(item);
        var slot = row.querySelector(".srow__value");
        if (v && typeof v.then === "function") {
            slot.textContent = "…";
            v.then(function (txt) {
                setValue(slot, txt);
                if (nav && nav.current() === row) describe(row);      // arrived while the row is selected
            });
        } else {
            setValue(slot, v);
        }
    }

    function makeRow(item, noChevron) {
        var row = el("div", "srow" + (item.type === "info" ? " srow--info" : ""));
        row._item = item;
        /* Section tile, iOS/tvOS Settings style: the section is known by its
           colour before it is opened (icons.js iconTile). */
        if (item.type === "menu" && item.icon) row.appendChild(el("span", "srow__tile", APL.iconTile(item.icon, 46)));
        row.appendChild(el("span", "srow__label", ""));
        row.querySelector(".srow__label").textContent = item.label;
        row.appendChild(el("span", "srow__value"));
        row.appendChild(el("span", "srow__acc", noChevron ? "" : accessory(item)));
        fillValue(row);
        return row;
    }

    function render(enterDir) {
        var L = cur(), node = L.node;
        titleEl.textContent = node.label;
        // Top level of Settings: Apple's large Settings icon, as on tvOS.
        if (levels.length === 1) {
            // Apple's real Settings icon (fallback: the drawn version)
            var src = global.APL_ASSET ? global.APL_ASSET("images/settings-icon.png") : "images/settings-icon.png";
            cardEl.innerHTML = '<img class="settings__appicon" alt="" src="' + src + '">';
            if (cardEl.firstChild) cardEl.firstChild.onerror = function () { cardEl.innerHTML = APL.settingsArt(430); };
        } else {
            cardEl.innerHTML = APL.icon(node.icon || "gear", 250, 1.3);
        }
        cardEl.classList.toggle("is-app", levels.length === 1);
        // The menu of a clock (weather.js): the card is the clock itself, drawn with the settings
        var clockCard = !!(node.preview && APL.weather && APL.weather.preview);
        cardEl.classList.toggle("is-clock", clockCard);
        if (clockCard) APL.weather.preview(cardEl, node.preview, null);
        else cardEl.classList.remove("is-light");
        listEl.innerHTML = "";
        listY = 0;
        listEl.style.transform = "translateY(0)";
        if (PLATE) { plate = el("i", "srow__plate"); listEl.appendChild(plate); }
        // Section titles ("VIDEO", "AUDIO"…): shown, never selectable
        var rows = [];
        node.children.forEach(function (item) {
            if (item.type === "section") {
                var h = el("div", "srow__section");
                h.textContent = item.label;
                listEl.appendChild(h);
                return;
            }
            /* Incremental render: a row already built for this item is reused (its value is
               read again), instead of rebuilding every row on every entry. Long lists
               (apps, Aerial places) then cost a refresh, not dozens of new nodes. */
            var r = item._srow;
            if (r) { r.classList.remove("is-focused"); refreshRow(r); }
            else { r = makeRow(item); item._srow = r; }
            listEl.appendChild(r);
            rows.push(r);
        });
        // Entry animation on the container: the list keeps its own
        // transform for scrolling (otherwise the animation blocks it).
        if (enterDir) {
            wrapEl.classList.remove("is-enter-fwd", "is-enter-back");
            void wrapEl.offsetWidth;
            wrapEl.classList.add(enterDir === "back" ? "is-enter-back" : "is-enter-fwd");
        }
        var want = L.index || 0;        // setTiles refocuses the 1st row: keep the position we want
        nav.setTiles(rows);
        nav.focus(Math.min(want, rows.length - 1));
    }

    /* ---------- focus ---------- */
    function ensureVisible(row) {
        // Margins to stay out of the list's top / bottom fade zones.
        var view = 880, top = row.offsetTop, h = row.offsetHeight;
        if (top + listY < 30) listY = -top + 30;
        else if (top + h + listY > view - 80) listY = view - 80 - top - h;
        listEl.style.transform = "translateY(" + listY + "px)";
    }

    /* The plate under the focused row: in place at once the first time, then sliding */
    function placePlate(row) {
        if (!plate || plate.parentNode !== listEl) return;
        var first = !plate.classList.contains("is-on");
        if (first) plate.style.transition = "none";
        plate.style.height = row.offsetHeight + "px";
        // the row's place in the list (the list, being moved by a transform, is the row's offset parent in Chromium)
        var y = row.offsetParent === listEl ? row.offsetTop : row.offsetTop - listEl.offsetTop;
        plate.style.transform = "translate3d(0," + y + "px,0) scale(1.04)";
        if (first) { void plate.offsetWidth; plate.style.transition = ""; plate.classList.add("is-on"); }
    }

    function onFocus(i, row) {
        cur().index = i;
        ensureVisible(row);
        placePlate(row);
        describe(row);
        pathEl.style.display = "none";
    }

    /* The row's description, under the big icon. An information row whose value the column cuts
       (Link to Vetro and its reason, a long model name) also shows the whole value there: the column
       stops at 380 px, and "Bridge: Vetro refused (450 ms, …" hid the reason (Reddit, S95C). */
    var saverPreviewValue = "";
    function describe(row) {
        var item = row._item, slot = row.querySelector(".srow__value"), pre = cur().node.preview;
        if (item.type === "option" && item.key === "screensaverStyle") saverPreviewValue = item.v;
        // On a clock's card, the option under the cursor shows what it would do
        if (pre && APL.weather && APL.weather.preview) {
            APL.weather.preview(cardEl, pre, item.type === "option" && item.key ? APL.weather.previewOver(pre, item.key, item.v) : null);
        }
        descEl.textContent = item.desc || "";
        if (item.type !== "info" || !slot || slot.scrollWidth <= slot.clientWidth + 1) return;
        var full = el("span", "settings__full");
        full.textContent = slot.textContent;
        descEl.appendChild(full);
    }

    function refreshRow(row) { fillValue(row); row.querySelector(".srow__acc").innerHTML = accessory(row._item); }
    function refreshNativeRows(row) {
        var rows = row.parentNode ? row.parentNode.children : [row];
        for (var i = 0; i < rows.length; i++) if (rows[i]._item && rows[i]._item.type === "native") refreshRow(rows[i]);
    }

    function onSelect(i, row) {
        var item = row._item, L = cur();
        if (needsVetro(item)) { APL.toast(APL.t("This needs Vetro, which isn't on this screen.")); return; }
        switch (item.type) {
            case "menu":
                L.index = i;
                /* Widgets / the screen saver's Clock: the visual picker (above), not the list */
                if (item.preview && APL.weather && APL.weather.makeClock) { openClockMenu(item); break; }
                if (item.visual) { openGridPicker(item); break; }
                levels.push({ node: item, index: 0 });
                render("fwd");
                break;
            case "choice":
                L.index = i;
                if (item.visual) { openGridPicker(item); break; }
                var sel = sys.pref(item.key), selIndex = 0, tileAt = 0;
                /* An option is [value, label] or [value, label, description];
                   { section: label } is a quiet heading between options
                   (the screen saver Type: the tvOS three, then our extras).
                   selIndex counts selectable rows only, as render() does. */
                var opts = optionsOf(item).map(function (o) {
                    if (o.section) return { type: "section", label: o.section };
                    if (o[0] === sel) selIndex = tileAt;
                    tileAt++;
                    return { type: "option", label: o[1], v: o[0], key: item.key, apply: item.apply,
                             selected: o[0] === sel, desc: o[2] || item.desc, stay: item.stay };
                });
                if (item.saverType) {
                    saverPreviewValue = sel;
                    opts.push({ type: "action", label: APL.t("Preview"),
                                desc: APL.t("Shows the focused type in full screen now. Press any button to exit."),
                                run: function () { if (APL.screensaver) APL.screensaver.start(saverPreviewValue); } });
                }
                levels.push({ node: { label: item.label, icon: L.node.icon, preview: L.node.preview, children: opts }, index: selIndex });
                render("fwd");
                break;
            case "option":
                sys.setPref(item.key, item.v);
                if (item.apply) item.apply(item.v);
                if (item.stay) {
                    /* The Type list, as on tvOS: OK marks the choice and stays,
                       so Preview below can show it (or another focused type). */
                    saverPreviewValue = item.v;
                    cur().node.children.forEach(function (o) { if (o.type === "option") o.selected = o.v === item.v; });
                    [].forEach.call(listEl.children, function (r) { if (r._item && r._item.type === "option") refreshRow(r); });
                    describe(row);
                    break;
                }
                back();
                break;
            case "toggle":
                sys.setPref(item.key, !sys.pref(item.key));
                refreshRow(row);
                break;
            case "flag":
                var off = (sys.pref("aerialHidden") || []).slice(), at = off.indexOf(item.token);
                if (at === -1) off.push(item.token); else off.splice(at, 1);
                sys.setPref("aerialHidden", off);
                refreshRow(row);
                break;
            case "mute":
                sys.audio.setMute(!sys.audio.isMute());
                refreshRow(row);
                break;
            case "hide":
                var hidden = (sys.pref("hiddenApps") || []).slice();
                var k = hidden.indexOf(item.id);
                if (k === -1) hidden.push(item.id); else hidden.splice(k, 1);
                sys.setPref("hiddenApps", hidden);
                refreshRow(row);
                if (APL.reloadApps) APL.reloadApps();
                break;
            case "samsung":
                sys.openSamsungSettings().catch(function (e) { APL.toast((e && e.message) || APL.t("The TV did not accept this setting. Try it in the Samsung settings.")); });
                break;
            /* A page whose rows are read when it opens (the pictures of a USB stick): load() gives its rows,
               or fails with the sentence to show */
            case "dynamic":
                L.index = i;
                var slot = row.querySelector(".srow__value");
                if (slot) slot.textContent = "…";
                item.load().then(function (children) {
                    if (slot) slot.textContent = "";
                    if (!isOpen) return;
                    levels.push({ node: { label: item.label, icon: L.node.icon, children: children }, index: 0 });
                    render("fwd");
                }, function (e) {
                    if (slot) slot.textContent = "";
                    APL.toast((e && e.message) || APL.t("Unavailable"));
                });
                break;
            case "tvmode":
                L.index = i;
                sys.tvItem("pictureMode").then(function (it) {
                    var curMode = it ? it.value : null, at = 0;
                    var modes = sys.PICTURE_MODES.map(function (m, n) {
                        if (m[0] === curMode) at = n;
                        return { type: "tvoption", label: m[1], v: m[0], selected: m[0] === curMode, desc: item.desc };
                    });
                    levels.push({ node: { label: item.label, icon: L.node.icon, children: modes }, index: at });
                    render("fwd");
                }, function (e) { APL.toast((e && e.message) || APL.t("The TV did not accept this setting. Try it in the Samsung settings.")); });
                break;
            case "tvoption":
                sys.setPictureMode(item.v).then(function () {
                    APL.toast(APL.t("Picture Mode: {mode}", { mode: item.label }), true);
                    back();
                }, function (e) { APL.toast((e && e.message) || APL.t("The TV did not accept this setting. Try it in the Samsung settings.")); });
                break;
            case "game":
                sys.game.get().then(function (g) {
                    return sys.game.set(!g.on);
                }).then(function (g) {
                    APL.toast(g.pending ? APL.t("Game Mode requested: it will turn on as soon as you switch to HDMI or USB-C")
                                        : (g.on ? APL.t("Game Mode on") : APL.t("Game Mode off")), true);
                    refreshRow(row);
                }, function (e) { APL.toast((e && e.message) || APL.t("The TV did not accept this setting. Try it in the Samsung settings.")); });
                break;
            case "native":
                L.index = i;
                if (item.options) nativeChoice(item, row);
                break;
            case "nativeoption":
                sys.native.set(item.id, item.v).then(function () { nativeConfirm(item.parentLabel || item.label, item.label); back(); }, function (e) { APL.toast((e && e.message) || APL.t("The TV did not accept this setting. Try it in the Samsung settings.")); });
                break;
            case "service":
                APL.services.toggle(item.group).then(function () { refreshRow(row); },
                    function (e) { APL.toast((e && e.message) || APL.t("The TV did not accept this setting. Try it in the Samsung settings.")); refreshRow(row); });
                break;
            case "action":
                // done(): the rows of this page show their new values (Android: the keys removed)
                item.run(function () {
                    var rows = row.parentNode ? row.parentNode.children : [];
                    for (var r = 0; r < rows.length; r++) if (rows[r]._item) refreshRow(rows[r]);
                });
                break;
            case "info":
                // A value row that can be changed on some platforms (Android: the API keys, typed on the TV)
                if (item.run) item.run(function () { refreshRow(row); });
                break;
            case "volume":
            case "tv":
                APL.toast(APL.t("Use ◀ ▶ to adjust."));
                break;
            default:
                if (item.type === "native" && !item.options) APL.toast(APL.t("Use ◀ ▶ to adjust."));
                break;
        }
    }

    function onKey(code) {
        var row = nav.current();
        // A slider of the screen's settings without Vetro: ◀ ▶ do nothing (no request that can't be answered)
        if (row && (row._item.type === "native" || row._item.type === "tv") && needsVetro(row._item) &&
            (code === APL.KEY.LEFT || code === APL.KEY.RIGHT)) return true;
        if (row && row._item.type === "native" && !row._item.options && (code === APL.KEY.LEFT || code === APL.KEY.RIGHT)) {
            nativeSlide(row._item, row, code === APL.KEY.RIGHT ? 1 : -1);
            return true;
        }
        if (row && row._item.type === "tv" && (code === APL.KEY.LEFT || code === APL.KEY.RIGHT)) {
            var item = row._item;
            sys.tvAdjust(item.id, code === APL.KEY.RIGHT ? 1 : -1, function (nv) {
                setValue(row.querySelector(".srow__value"), tvHtml(item, nv));
            }, function (back) { nativeConfirm(item.label, String(back)); })
              .catch(function (e) { APL.toast((e && e.message) || APL.t("The TV did not accept this setting. Try it in the Samsung settings.")); });
            return true;
        }
        /* ◀ ▶ on a choice/toggle cycles it here, as in the Widgets menu:
           OK still opens the list (choice) or flips it (toggle). */
        if (row && (code === APL.KEY.LEFT || code === APL.KEY.RIGHT) &&
            (row._item.type === "choice" || row._item.type === "toggle")) {
            var it = row._item, dir = code === APL.KEY.RIGHT ? 1 : -1;
            if (it.type === "toggle") sys.setPref(it.key, dir > 0);
            else if (it.options && it.options.length) {
                var at = 0, v = sys.pref(it.key);
                var plain = it.options.filter(function (o) { return !o.section; });
                plain.forEach(function (o, k) { if (o[0] === v) at = k; });
                var next = plain[(at + dir + plain.length) % plain.length];
                sys.setPref(it.key, next[0]);
                if (it.apply) it.apply(next[0]);
            }
            refreshRow(row); describe(row);
            return true;
        }
        if (!row || row._item.type !== "volume") return false;
        if (code === APL.KEY.LEFT || code === APL.KEY.RIGHT) {
            sys.audio.setVolume(sys.audio.getVolume() + (code === APL.KEY.RIGHT ? 1 : -1));
            fillValue(row);
            return true;
        }
        return false;
    }

    function back() {
        if (levels.length > 1) { levels.pop(); render("back"); }
        else close();
    }

    /* ---------- the Widgets menu: the phone's widget picker, on the TV ----------
       Settings > Home Screen > Widgets and Settings > Screen Saver > Clock open this instead of the
       list: a live preview on top, then Layout | Font | Color | Options below, as in the phone's
       lock-screen widget settings the owner sent. The tiles are the real clock drawn small
       (weather.js, makeClock in preview mode), never pictures. Focusing a tile shows it in the
       preview; OK applies it and stays here, so several looks can be tried in a row. Options are
       the usual Settings rows (the same items, so the same preferences and apply hooks), changed
       with ◀ ▶ or OK. Up from the first row goes back to the tabs; Back leaves. Its own Nav sits
       on top of Settings' in the stack, so no other screen's navigation changes. */
    var wm = null, wmRoot = null, wmTitle = null, wmPreview = null, wmTabs = null, wmHint = null, wmBody = null, wmNav = null;
    var WM_TABS = ["Layout", "Font", "Color", "Options"];
    var WM_DOTS = { auto: "linear-gradient(135deg, #ffffff 50%, #23262e 50%)", light: "#ffffff", dark: "#23262e",
                    cyan: "#7cf5ea", green: "#8df58a", yellow: "#ffe46b", orange: "#ffb15c", pink: "#ff8fc2", violet: "#c4a1ff" };
    /* Position/disposition lives in Layout (the Position tile), not mixed into
       Options (TV test 1.99.41): same items, same preference keys. */
    var WM_OPTION_KEYS = ["Opacity", "Date", "Weather", "Forecast", "Card", "CardContent", "BorderTime", "BorderDate", "BorderForecast", "BorderCard"];
    var WM_POS_KEYS = ["Size", "Align", "VPos", "Arrange", "WxPos"];

    function wmBuild() {
        wmRoot = el("section", "wmenu");
        wmTitle = el("h1", "wmenu__title");
        wmPreview = el("div", "wmenu__preview");
        var panel = el("div", "wmenu__panel");
        wmTabs = el("div", "wmenu__tabs");
        wmHint = el("p", "wmenu__hint");
        wmBody = el("div", "wmenu__body");
        panel.appendChild(wmTabs); panel.appendChild(wmHint); panel.appendChild(wmBody);
        wmRoot.appendChild(wmTitle); wmRoot.appendChild(wmPreview); wmRoot.appendChild(panel);
        document.body.appendChild(wmRoot);
        wmNav = new APL.Nav({ onFocus: wmFocus, onSelect: wmSelect, onBack: wmBack, onKey: wmKey });
    }

    function wmItem(suffix) {
        var kids = wm.node.children || [];
        for (var i = 0; i < kids.length; i++) if (kids[i].key === wm.pre + suffix) return kids[i];
        return null;
    }
    function wmPreviewShow(over) {
        if (!wm || !wm.preview) return;
        wm.preview.over = over || null;
        wm.preview.apply();
        /* Choosing a colour shows the clock at full strength even when Widgets
           are off, or the dark tone reads as an empty white card. */
        wmPreview.classList.toggle("is-off", wm.pre === "bigClock" && !sys.pref("bigClock") && wm.tab !== 2);
    }
    /* A mini clock in a tile: the real clock, with the date, the weather and the card off and a
       light tone, so every tile reads the same way; scaled to fit its tile after it is drawn. */
    function wmMini(host, over) {
        var o = {}, k;
        for (k in over) if (Object.prototype.hasOwnProperty.call(over, k)) o[k] = over[k];
        o[wm.pre + "Align"] = "center"; o[wm.pre + "VPos"] = "standard"; o[wm.pre + "WxPos"] = "below";
        o[wm.pre + "Size"] = "medium"; o[wm.pre + "Tone"] = "light"; o[wm.pre + "Opacity"] = 100;
        o[wm.pre + "Date"] = false; o[wm.pre + "Weather"] = false; o[wm.pre + "Forecast"] = false; o[wm.pre + "Card"] = "off";
        o[wm.pre + "Arrange"] = "stack"; o[wm.pre + "BorderTime"] = false;
        var c = APL.weather.makeClock(wm.pre, "preview", host);
        c.over = o;
        c.apply();
        var w = c.el.offsetWidth, h = c.el.offsetHeight;
        if (w && h) {
            var s = Math.min((host.clientWidth - 18) / w, (host.clientHeight - 8) / h);
            c.el.style.transform = "translate(-50%, -50%) scale(" + s.toFixed(3) + ")";
        }
        wm.minis.push(c);
        return c;
    }
    function wmTile(kind, id, label, selected) {
        var t = el("div", "wmenu__tile" + (kind === "color" ? " wmenu__tile--color" : "") + (selected ? " is-selected" : ""));
        t._kind = kind; t._id = id; t._label = label;
        return t;
    }
    function wmLabel(tile, label) {
        var l = el("div", "wmenu__tlabel");
        l.textContent = label;
        tile.appendChild(l);
    }

    function wmContent() {
        wmBody.innerHTML = "";
        wm.minis = [];
        wm.optRows = [];
        var tiles = [], i, item, opts, cur;
        if (wm.tab === 0 && wm.posMode) {
            /* Layout > Position: size and where the widgets/weather sit. */
            var pwrap = el("div", "wmenu__opts"), plist = el("div", "wmenu__optslist");
            wm.optsY = 0; wm.optsList = plist;
            (wm.node.children || []).forEach(function (it) {
                if (!it.key || it.key.indexOf(wm.pre) !== 0) return;
                if (WM_POS_KEYS.indexOf(it.key.slice(wm.pre.length)) === -1) return;
                var prow = makeRow(it, true);
                prow._kind = "option";
                plist.appendChild(prow); tiles.push(prow); wm.optRows.push(prow);
            });
            pwrap.appendChild(plist); wmBody.appendChild(pwrap);
        } else if (wm.tab === 0 || wm.tab === 1) {
            item = wmItem(wm.tab === 0 ? "Theme" : "Font");
            opts = (item && item.options) || [];
            cur = sys.pref(wm.pre + (wm.tab === 0 ? "Theme" : "Font"));
            if (wm.tab === 0 && !opts.some(function (o) { return o[0] === cur; })) cur = "custom";
            var grid = el("div", "wmenu__grid" + (wm.tab === 1 ? " wmenu__grid--font" : ""));
            wmBody.appendChild(grid);          // in the page before the mini clocks are measured to fit
            opts.forEach(function (o) {
                var tile = wmTile(wm.tab === 0 ? "layout" : "font", o[0], o[1], o[0] === cur);
                var mini = el("div", "wmenu__mini");
                tile.appendChild(mini);
                wmLabel(tile, o[1]);
                grid.appendChild(tile);
                tiles.push(tile);
                var over = {};
                if (wm.tab === 0) {
                    over = (o[0] === "custom" ? {} : APL.weather.previewOver(wm.pre, wm.pre + "Theme", o[0])) || {};
                    tile._over = o[0] === "custom" ? null : over;
                } else {
                    over[wm.pre + "Style"] = "digital"; over[wm.pre + "Orient"] = "horizontal";
                    over[wm.pre + "Detail"] = "none"; over[wm.pre + "Font"] = o[0];
                    tile._over = {}; tile._over[wm.pre + "Font"] = o[0];
                }
                wmMini(mini, over);
            });
            if (wm.tab === 0) {
                /* 12th tile: position/disposition, inside Layout as asked on the TV. */
                var ptile = wmTile("position", "position", APL.t("Position"), false);
                var pmini = el("div", "wmenu__mini wmenu__mini--icon");
                pmini.innerHTML = APL.icon("arrows", 64, 1.6);
                ptile.appendChild(pmini);
                wmLabel(ptile, APL.t("Position"));
                ptile._over = null;
                grid.appendChild(ptile); tiles.push(ptile);
            }
        } else if (wm.tab === 2) {
            item = wmItem("Tone");
            opts = (item && item.options) || [];
            cur = sys.pref(wm.pre + "Tone");
            var cgrid = el("div", "wmenu__grid wmenu__grid--color");
            opts.forEach(function (o) {
                var tile = wmTile("color", o[0], o[1], o[0] === cur);
                tile.classList.add("is-tone-" + o[0]);
                var dot = el("div", "wmenu__dot");
                dot.style.background = WM_DOTS[o[0]] || "#ffffff";
                tile.appendChild(dot);
                wmLabel(tile, o[1]);
                /* Normalised preview, like the mini clocks: centred, medium, full
                   opacity, no card — the tone is what is being judged, and a small
                   faint clock on the light card read as an empty white box. */
                tile._over = {}; tile._over[wm.pre + "Tone"] = o[0];
                tile._over[wm.pre + "Align"] = "center"; tile._over[wm.pre + "VPos"] = "standard";
                tile._over[wm.pre + "WxPos"] = "below"; tile._over[wm.pre + "Size"] = "medium";
                tile._over[wm.pre + "Opacity"] = 100; tile._over[wm.pre + "Card"] = "off";
                tile._over[wm.pre + "Detail"] = "none"; tile._over[wm.pre + "Arrange"] = "stack";
                cgrid.appendChild(tile);
                tiles.push(tile);
            });
            wmBody.appendChild(cgrid);
        } else {
            var wrap = el("div", "wmenu__opts"), list = el("div", "wmenu__optslist");
            wm.optsY = 0;
            wm.optsList = list;
            (wm.node.children || []).forEach(function (it) {
                var keep = it.key === "bigClock" || (it.key && WM_OPTION_KEYS.indexOf(it.key.slice(wm.pre.length)) !== -1 && it.key.indexOf(wm.pre) === 0);
                if (!keep) return;
                var row = makeRow(it, true);   // ◀ ▶/OK cycle here: nothing opens, so no chevron
                row._kind = "option";
                list.appendChild(row);
                tiles.push(row);
                wm.optRows.push(row);
            });
            wrap.appendChild(list);
            wmBody.appendChild(wrap);
        }
        return tiles;
    }

    function wmShowTab(tab, focusMode) {
        if (tab !== 0) wm.posMode = false;
        wm.tab = tab;
        wm.building = true;
        [].forEach.call(wmTabs.children, function (t, i) { t.classList.toggle("is-active", i === tab); });
        var content = wmContent();
        var all = [].slice.call(wmTabs.children).concat(content);
        wm.content = content;
        wmNav.setTiles(all);
        var at = tab;
        if (focusMode === "selected" || focusMode === "first") {
            at = 4;
            if (focusMode === "selected") {
                for (var i = 0; i < content.length; i++) if (content[i].classList.contains("is-selected")) { at = 4 + i; break; }
            }
        }
        wm.building = false;
        wmNav.focus(Math.min(at, all.length - 1));
    }

    function wmHintText(txt) { wmHint.textContent = txt || ""; }
    function wmOptVisible(row) {
        var view = 348, top = row.offsetTop, h = row.offsetHeight;
        if (top + wm.optsY < 30) wm.optsY = -top + 30;
        else if (top + h + wm.optsY > view - 36) wm.optsY = view - 36 - top - h;
        if (wm.optsList) wm.optsList.style.transform = "translateY(" + wm.optsY + "px)";
    }

    function wmFocus(i, elm) {
        if (!wm || wm.building) return;
        if (elm._tab !== undefined) {
            if (elm._tab !== wm.tab) { wmShowTab(elm._tab, "tab"); return; }
            wmPreviewShow(null);
            wmHintText(APL.t("▼ to choose, ◀ ▶ for the other tabs, Back to leave."));
            return;
        }
        if (elm._kind === "option") {
            wmPreviewShow(null);
            wmOptVisible(elm);
            wmHintText(elm._item.desc || elm._item.label);
            return;
        }
        wmPreviewShow(elm._over || null);
        wmHintText(elm._kind === "position" ? APL.t("Size and where the widgets sit. OK to open.")
                 : elm._id === "custom" ? APL.t("Your own mix of the settings below, kept as it is. OK changes nothing.")
                                            : elm._label + " — " + APL.t("OK to apply."));
    }

    function wmReselect(kind, id) {
        (wm.content || []).forEach(function (t) {
            if (t._kind === kind) t.classList.toggle("is-selected", t._id === id);
        });
    }
    function wmChangeOption(row, dir) {
        var item = row._item;
        if (item.type === "toggle") {
            sys.setPref(item.key, dir > 0 ? true : dir < 0 ? false : !sys.pref(item.key));
        } else if (item.type === "choice" && item.options && item.options.length) {
            var at = 0, v = sys.pref(item.key);
            item.options.forEach(function (o, k) { if (o[0] === v) at = k; });
            var next = item.options[(at + (dir || 1) + item.options.length) % item.options.length];
            sys.setPref(item.key, next[0]);
            if (item.apply) item.apply(next[0]);
        } else return;
        refreshRow(row);
        wmPreviewShow(null);
        wmHintText(item.desc || item.label);
    }

    function wmSelect(i, elm) {
        if (!wm) return;
        if (elm._tab !== undefined) { wmShowTab(elm._tab, "selected"); return; }
        if (elm._kind === "layout") {
            if (elm._id !== "custom" && APL.weather.setTheme) APL.weather.setTheme(wm.pre, elm._id);
            wmReselect("layout", elm._id);
            wmPreviewShow(null);
            wmHintText(elm._label + " — " + APL.t("Applied."));
        } else if (elm._kind === "font") {
            sys.setPref(wm.pre + "Font", elm._id);
            sys.setPref(wm.pre + "Theme", "custom");
            wmReselect("font", elm._id);
            wmPreviewShow(null);
            wmHintText(elm._label + " — " + APL.t("Applied."));
        } else if (elm._kind === "color") {
            sys.setPref(wm.pre + "Tone", elm._id);
            wmReselect("color", elm._id);
            wmPreviewShow(null);
            wmHintText(elm._label + " — " + APL.t("Applied."));
        } else if (elm._kind === "position") {
            wm.posMode = true;
            wmShowTab(0, "first");
        } else if (elm._kind === "option") {
            wmChangeOption(elm, 0);
        }
    }

    function wmKey(code) {
        var elm = wmNav && wmNav.current();
        if (elm && elm._kind === "option" && (code === APL.KEY.LEFT || code === APL.KEY.RIGHT)) {
            wmChangeOption(elm, code === APL.KEY.RIGHT ? 1 : -1);
            return true;
        }
        return false;
    }

    function wmTick() {
        if (!wm) return;
        if (wm.preview) wm.preview.tick();
        wm.minis.forEach(function (c) { c.tick(); });
        wm.timer = global.setTimeout(wmTick, 60000 - (Date.now() % 60000) + 80);
    }

    function openClockMenu(node) {
        if (!wmRoot) wmBuild();
        wm = { pre: node.preview, node: node, tab: 0, posMode: false, preview: null, minis: [], content: [], optRows: [], optsY: 0, optsList: null, timer: null, building: false };
        wmTitle.textContent = node.label;
        wmTabs.innerHTML = "";
        WM_TABS.forEach(function (label, i) {
            var t = el("div", "wmenu__tab");
            t.textContent = APL.t(label);
            t._tab = i;
            wmTabs.appendChild(t);
        });
        wmPreview.innerHTML = "";
        wmPreview.classList.remove("is-light", "is-off");
        wmRoot.classList.add("is-open");       // shown first: the preview and the tiles are measured to fit
        wm.preview = APL.weather.makeClock(wm.pre, "preview", wmPreview);
        wmPreviewShow(null);
        APL.pushNav(wmNav);
        wmShowTab(0, "selected");
        wmTick();
    }

    function wmBack() {
        if (wm && wm.posMode) { wm.posMode = false; wmShowTab(0, "selected"); return; }
        wmClose();
    }
    function wmClose() {
        if (!wm) return;
        global.clearTimeout(wm.timer);
        wm = null;
        wmRoot.classList.remove("is-open");
        APL.popNav(wmNav);
        var row = nav && nav.current();
        if (row && isOpen) describe(row);
    }


    /* ---------- the visual grid picker (tvOS 27) ----------
       One reusable picker for everything whose content is visual, in the spirit of the Widgets
       menu above: a preview on top, a grid of real tiles below, focus previews, OK applies and
       stays, Back leaves. Used by Wallpaper, Theme, Language, the screen saver Type, the Aerial
       Themes/Places and Show on Home Screen (apps with their icons). Everything else stays a
       tvOS list. Tiles are drawn from data already here (wallpaper pictures/gradients, app
       icons, line icons): nothing is fetched to draw the grid. */
    var gp = null, gpRoot = null, gpTitle = null, gpPreview = null, gpHint = null, gpBody = null, gpNav = null;
    var GP_ICONS = { aerial: "photo", shuffle: "shuffle", photos: "photo", art: "apps", clock: "timer", dark: "moon",
                     cityscape: "display", space: "sparkle", underwater: "drop", landscape: "photo" };
    function gpBuild() {
        gpRoot = el("section", "wmenu gpick");
        gpTitle = el("h1", "wmenu__title");
        gpPreview = el("div", "wmenu__preview gpick__preview");
        var panel = el("div", "wmenu__panel gpick__panel");
        gpHint = el("p", "wmenu__hint");
        gpBody = el("div", "wmenu__body gpick__body");
        panel.appendChild(gpHint); panel.appendChild(gpBody);
        gpRoot.appendChild(gpTitle); gpRoot.appendChild(gpPreview); gpRoot.appendChild(panel);
        document.body.appendChild(gpRoot);
        gpNav = new APL.Nav({ onFocus: gpFocus, onSelect: gpSelect, onBack: gpBack, onKey: function () { return false; } });
    }
    function gpWallpaper(id) {
        var all = APL.wallpapers ? APL.wallpapers.list() : [], i;
        for (i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
        return null;
    }
    /* 1.99.57: the gpick classes had no CSS at all, and the preview was an
       empty blue box for every kind but Wallpaper/Theme, its label cut in
       the top-left corner and the description one truncated line (the
       screen saver Type screen showed all three; Type is a clean tvOS
       list now, settings-tree.js, and this picker keeps Wallpaper, Theme,
       Language, Aerial Themes/Places and apps). A picture over a drawn
       gradient, so a missing file still shows something. */
    var GP_GRADIENT = "linear-gradient(160deg, #2b4a7a 0%, #1a2c50 48%, #0d1830 100%)";
    function gpPicture(url) { return 'url("' + escUrl(url) + '"), ' + GP_GRADIENT; }
    function gpArt(tile, item, value, label) {
        var art = el("div", "gpick__art"), kind = gp.kind;
        if (kind === "wallpaper") {
            var w = gpWallpaper(value);
            if (w && w.url) art.style.backgroundImage = 'url("' + escUrl(w.url) + '")';
            else if (w && w.css) art.style.background = w.css;
        } else if (kind === "theme") {
            art.style.background = value === "light" ? "linear-gradient(160deg,#f5f5f7,#cfd6e4)"
                : value === "dark" ? "linear-gradient(160deg,#3b5080,#101d3d)"
                : "linear-gradient(90deg,#f5f5f7 50%,#172544 50%)";
        } else if (kind === "language") {
            var big = el("div", "gpick__big"); big.textContent = label; art.appendChild(big);
        } else if (kind === "apps") {
            if (item && item.icon) {
                var img = el("img", "gpick__icon"); img.alt = ""; img.src = item.icon;
                img.onerror = function () { img.style.display = "none"; };
                art.appendChild(img);
            } else {
                var letter = el("div", "gpick__big"); letter.textContent = (label || "?").charAt(0); art.appendChild(letter);
            }
        } else {
            art.innerHTML = APL.icon(GP_ICONS[value] || (item && item.icon) || "photo", 72, 1.5);
        }
        tile.appendChild(art);
    }
    function gpTile(label, selected, state) {
        var t = el("div", "wmenu__tile gpick__tile" + (selected ? " is-selected" : ""));
        t._label = label;
        return t;
    }
    function gpFinishTile(tile, label, state) {
        var l = el("div", "wmenu__tlabel"); l.textContent = label; tile.appendChild(l);
        if (state !== undefined) {
            var st = el("div", "gpick__state"); st.textContent = state; tile.appendChild(st); tile._state = st;
        }
    }
    function gpShow(item) {
        gp.item = item; gp.kind = item.visual;
        gpTitle.textContent = item.label;
        gpBody.innerHTML = "";
        var wrap = el("div", "gpick__wrap"), grid = el("div", "wmenu__grid gpick__grid");
        gp.wrap = wrap; gp.grid = grid; gp.y = 0;
        wrap.appendChild(grid); gpBody.appendChild(wrap);
        var tiles = [], selAt = 0;
        if (item.type === "choice") {
            var cur = sys.pref(item.key);
            (item.options || []).forEach(function (o, i) {
                var tile = gpTile(o[1], o[0] === cur);
                tile._value = o[0];
                gpArt(tile, item, o[0], o[1]);
                gpFinishTile(tile, o[1]);
                grid.appendChild(tile); tiles.push(tile);
                if (o[0] === cur) selAt = i;
            });
        } else {
            (item.children || []).forEach(function (child, i) {
                var isMenu = child.type === "menu";
                var on = isMenu ? false
                    : child.type === "hide" ? (sys.pref("hiddenApps") || []).indexOf(child.id) === -1
                    : (sys.pref("aerialHidden") || []).indexOf(child.token) === -1;
                var tile = gpTile(child.label, on && !isMenu);
                tile._child = child;
                gpArt(tile, child, child.token || child.id, child.label);
                gpFinishTile(tile, child.label, isMenu ? APL.t("Choose") + " ›" : on ? (child.type === "hide" ? APL.t("Visible") : APL.t("Show"))
                                                                                  : (child.type === "hide" ? APL.t("Hidden") : APL.t("Hide")));
                grid.appendChild(tile); tiles.push(tile);
            });
        }
        gp.tiles = tiles;
        /* A short grid gets a short panel: two rows of tiles, not a tall
           empty box under them (1.99.57). */
        gpBody.classList.toggle("is-short", tiles.length > 4 && tiles.length <= 8);
        gpBody.classList.toggle("is-one-row", tiles.length <= 4);
        gpNav.setTiles(tiles);
        gpNav.focus(Math.min(selAt, tiles.length - 1));
    }
    function gpPreviewShow(tile) {
        gpPreview.innerHTML = "";
        gpPreview.style.background = "";
        gpPreview.style.backgroundImage = "";
        var label = el("div", "gpick__prevlabel");
        label.textContent = tile._label || "";
        if (gp.kind === "wallpaper") {
            var w = gpWallpaper(tile._value);
            if (w && w.url) gpPreview.style.backgroundImage = gpPicture(w.url);
            else if (w && w.css) gpPreview.style.background = w.css;
        } else if (gp.kind === "theme") {
            gpPreview.style.background = tile._value === "light" ? "linear-gradient(160deg,#f5f5f7,#cfd6e4)"
                : tile._value === "dark" ? "linear-gradient(160deg,#3b5080,#101d3d)"
                : "linear-gradient(90deg,#f5f5f7 50%,#172544 50%)";
        } else {
            /* Themes, places, apps, language: the tile's own icon, large and
               centred — never an empty card. */
            var big = el("div", "gpick__previcon");
            var child = tile._child;
            if (gp.kind === "apps" && child && child.icon) {
                var img = el("img", "gpick__icon");
                img.alt = ""; img.src = child.icon;
                img.onerror = function () { img.style.display = "none"; };
                big.appendChild(img);
            } else if (gp.kind === "language") {
                big.textContent = tile._label || "";
                big.className += " gpick__previcon--text";
            } else {
                big.innerHTML = APL.icon(GP_ICONS[child && (child.token || child.id)] ||
                                         (child && child.icon) || "photo", 150, 1.2);
            }
            gpPreview.appendChild(big);
        }
        if (gp.kind === "theme" && tile._value === "light") label.classList.add("is-dark");
        gpPreview.appendChild(label);
    }
    function gpVisible(tile) {
        var view = gp.wrap ? gp.wrap.clientHeight : 348, top = tile.offsetTop, h = tile.offsetHeight;
        if (top + gp.y < 30) gp.y = -top + 30;
        else if (top + h + gp.y > view - 36) gp.y = view - 36 - top - h;
        if (gp.grid) gp.grid.style.transform = "translateY(" + gp.y + "px)";
    }
    function gpFocus(i, tile) {
        if (!gp || !tile) return;
        gpVisible(tile);
        gpPreviewShow(tile);
        var child = tile._child;
        gpHint.textContent = (child && child.desc) || gp.item.desc || (tile._label + " — " + APL.t("OK to apply."));
    }
    function gpSelect(i, tile) {
        if (!gp || !tile) return;
        if (gp.item.type === "choice") {
            sys.setPref(gp.item.key, tile._value);
            if (gp.item.apply) gp.item.apply(tile._value);
            gp.tiles.forEach(function (t) { t.classList.toggle("is-selected", t === tile); });
            gpHint.textContent = tile._label + " — " + APL.t("Applied.");
            return;
        }
        var child = tile._child;
        if (!child) return;
        if (child.type === "menu") { gp.stack.push(gp.item); gpShow(child); return; }
        var key = child.type === "hide" ? "hiddenApps" : "aerialHidden";
        var id = child.type === "hide" ? child.id : child.token;
        var off = (sys.pref(key) || []).slice(), at = off.indexOf(id);
        if (at === -1) off.push(id); else off.splice(at, 1);
        sys.setPref(key, off);
        var on = at !== -1;
        tile.classList.toggle("is-selected", on);
        if (tile._state) tile._state.textContent = on ? (child.type === "hide" ? APL.t("Visible") : APL.t("Show"))
                                                      : (child.type === "hide" ? APL.t("Hidden") : APL.t("Hide"));
        if (child.type === "hide" && APL.reloadApps) APL.reloadApps();
    }
    function openGridPicker(item) {
        if (!gpRoot) gpBuild();
        gp = { item: null, kind: null, tiles: [], stack: [], y: 0, wrap: null, grid: null };
        gpRoot.classList.add("is-open");
        APL.pushNav(gpNav);
        gpShow(item);
    }
    function gpBack() {
        if (!gp) return;
        if (gp.stack.length) { gpShow(gp.stack.pop()); return; }
        gpCloseAll();
        /* The picker may have changed a sibling row too (Wallpaper also sets
           App Background): refresh every row, not only the focused one. */
        if (isOpen) { refreshAll(); var row = nav && nav.current(); if (row) describe(row); }
    }
    function gpCloseAll() {
        if (!gp) return;
        gp = null;
        gpRoot.classList.remove("is-open");
        APL.popNav(gpNav);
    }

    /* ---------- open / close ---------- */
    /* sectionLabel: the English name of a top-level menu ("Connection"), translated or not. */
    function open(sectionLabel) {
        if (!root) buildDom();
        levels = [{ node: APL.settingsTree(), index: 0 }];
        if (sectionLabel) {
            var kids = levels[0].node.children;
            for (var i = 0; i < kids.length; i++) {
                if ((kids[i].label === sectionLabel || kids[i].label === APL.t(sectionLabel)) && kids[i].type === "menu") {
                    levels[0].index = i;
                    levels.push({ node: kids[i], index: 0 });
                    break;
                }
            }
        }
        render();
        // Performance mode: background = pre-blurred artwork of the selected app (no live blur).
        var bl = document.getElementById("bgBlur"), bgEl = root.firstChild;
        bgEl.style.background = (document.body.classList.contains("perf") && bl && bl.style.background)
            ? "linear-gradient(160deg, rgba(44,68,118,0.72), rgba(13,23,52,0.90)), " + bl.style.background
            : "";
        root.classList.add("is-open");
        document.body.classList.add("has-settings");
        APL.pushNav(nav);
        isOpen = true;
    }

    function close() {
        if (wm) wmClose();
        if (gp) gpCloseAll();
        if (!root) return;
        // A slider write pending when Settings closes must not fire later
        // for a row that is gone, and its cancelled value must not come back
        // on the next open: clear timer, value and accumulated steps, and
        // bump the generation so a late read/write continuation is dropped.
        Object.keys(sliderState).forEach(function (id) {
            var st = sliderState[id];
            clearTimeout(st.timer); st.timer = null;
            st.value = undefined; st.steps = 0; st.reading = false; st.gen = (st.gen || 0) + 1;
        });
        root.classList.remove("is-open");
        document.body.classList.remove("has-settings");
        APL.popNav(nav);
        isOpen = false;
    }

    /* The values on screen read again (weather.js after a city is picked: City and Show the Weather changed
       behind the open page) */
    function refreshAll() {
        if (!isOpen || !listEl) return;
        [].forEach.call(listEl.querySelectorAll(".srow"), function (row) { if (row._item) refreshRow(row); });
    }
    APL.settings = { open: open, close: close, isOpen: function () { return isOpen; }, refresh: refreshAll };
})(window);
