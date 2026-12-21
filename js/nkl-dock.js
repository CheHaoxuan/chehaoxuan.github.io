/* Changelog platform switcher — copied from Che's Books liquid-glass dock: spring pill, press-drag, SVG refraction */
(function () {
    "use strict";
    var root = document.querySelector(".nkl-cl");
    var dockNav = document.querySelector(".nkl-dock");
    var dockPill = document.getElementById("nkl-cl-pill");
    var tabs = dockNav ? Array.prototype.slice.call(dockNav.querySelectorAll(".nkl-dock-item")) : [];
    var panels = root ? Array.prototype.slice.call(root.querySelectorAll("[data-cl-panel]")) : [];
    if (!root || !dockNav || !dockPill || !tabs.length || !panels.length) return;

    var dockReduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    var dockPillState = {
        visible: false, placed: false, w: 0, h: 0, x: 0, y: 0, vx: 0, lift: 0, vlift: 0, sx: 1, vsx: 0, sy: 1, vsy: 0,
        homeX: 0, homeY: 0, raf: 0, last: 0, pressing: false, dragging: false, pointerId: null, pressItem: null, dropItem: null,
        startX: 0, startY: 0, dragX: 0, pressLift: 7, suppressClick: false
    };

    function activeItem() {
        for (var i = 0; i < tabs.length; i++) if (tabs[i].classList.contains("active")) return tabs[i];
        return null;
    }
    function measurePill() {
        var item = activeItem(); if (!item) return null;
        var w = item.offsetWidth, h = item.offsetHeight;
        if (w < 2 || h < 2) return null;
        return { x: item.offsetLeft, y: item.offsetTop, w: w, h: h, item: item };
    }
    function applyPill() {
        var s = dockPillState; if (!s.w || !s.h) return;
        dockPill.style.width = s.w + "px";
        dockPill.style.height = s.h + "px";
        dockPill.style.transform = "translate3d(" + s.x.toFixed(2) + "px," + (s.y + s.lift).toFixed(2) + "px,0) scale(" + s.sx.toFixed(4) + "," + s.sy.toFixed(4) + ")";
    }
    function springStep(cur, vel, target, k, d, h) {
        var a = -k * (cur - target) - d * vel;
        vel += a * h; cur += vel * h; return [cur, vel];
    }
    function pillSettle() {
        var s = dockPillState;
        return !s.pressing && !s.dragging &&
            Math.abs(s.x - s.homeX) < 0.12 && Math.abs(s.vx) < 0.8 &&
            Math.abs(s.lift) < 0.12 && Math.abs(s.vlift) < 0.8 &&
            Math.abs(s.sx - 1) < 0.0015 && Math.abs(s.vsx) < 0.02 &&
            Math.abs(s.sy - 1) < 0.0015 && Math.abs(s.vsy) < 0.02;
    }
    function pillSnap() {
        var s = dockPillState;
        s.x = s.homeX; s.vx = 0; s.lift = 0; s.vlift = 0; s.sx = 1; s.vsx = 0; s.sy = 1; s.vsy = 0;
        applyPill();
        if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; }
        s.last = 0;
    }
    function pillTick(now) {
        var s = dockPillState;
        if (!s.visible) { s.raf = 0; s.last = 0; return; }
        if (pillSettle()) {
            s.raf = 0; s.last = 0;
            s.x = s.homeX; s.vx = 0; s.lift = 0; s.vlift = 0; s.sx = 1; s.vsx = 0; s.sy = 1; s.vsy = 0;
            applyPill(); return;
        }
        var dt = s.last ? Math.min(0.032, Math.max(0.001, (now - s.last) / 1000)) : 0.016;
        s.last = now;
        var steps = Math.max(1, Math.ceil(dt / 0.005)), h = dt / steps;
        for (var i = 0; i < steps; i++) {
            var tx = s.homeX, tlift = 0, tsx = 1, tsy = 1, kx = 440, dx = 24, ks = 340, ds = 15;
            if (s.dragging) {
                tx = s.dragX; tlift = -s.pressLift; kx = 680; dx = 33;
                var stretch = Math.min(0.14, Math.abs(s.vx) * 0.00032);
                tsx = 1.14 + stretch; tsy = 1.2 - stretch * 0.35; ks = 420; ds = 22;
            } else if (s.pressing) {
                tlift = -s.pressLift; tsx = 1.13; tsy = 1.2;
            }
            var r = springStep(s.x, s.vx, tx, kx, dx, h); s.x = r[0]; s.vx = r[1];
            r = springStep(s.lift, s.vlift, tlift, 330, 14, h); s.lift = r[0]; s.vlift = r[1];
            r = springStep(s.sx, s.vsx, tsx, ks, ds, h); s.sx = r[0]; s.vsx = r[1];
            r = springStep(s.sy, s.vsy, tsy, ks, ds, h); s.sy = r[0]; s.vsy = r[1];
        }
        applyPill();
        s.raf = requestAnimationFrame(pillTick);
    }
    function startLoop() {
        var s = dockPillState;
        if (!s.visible) return;
        if (dockReduced) { pillSnap(); return; }
        if (!s.raf) { s.last = 0; s.raf = requestAnimationFrame(pillTick); }
    }
    function syncPill(bounce) {
        var s = dockPillState;
        var m = measurePill();
        if (!m) {
            s.visible = false; dockPill.classList.remove("is-ready");
            if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; s.last = 0; }
            return;
        }
        var sizeChanged = s.w !== m.w || s.h !== m.h;
        s.w = m.w; s.h = m.h; s.y = m.y; s.homeX = m.x; s.homeY = m.y; s.pressLift = 0;
        if (!s.visible) {
            s.visible = true;
            s.x = m.x; s.vx = 0; s.lift = 0; s.vlift = 0; s.sx = 1; s.vsx = 0; s.sy = 1; s.vsy = 0;
            dockPill.classList.add("is-ready");
            applyPill();
            if (s.placed && !dockReduced) { s.vsx = 0.7; s.vsy = 0.7; s.vlift = -22; startLoop(); }
            s.placed = true;
            return;
        }
        if (s.dragging || s.pressing) { applyPill(); return; }
        if (sizeChanged && !bounce) { s.x = m.x; s.vx = 0; pillSnap(); return; }
        if (bounce && !dockReduced) {
            var dir = m.x >= s.x ? 1 : -1;
            s.vx += dir * 130; s.vsx += 1.85; s.vsy += 1.85; s.vlift -= 46;
        }
        if (sizeChanged) { s.x = m.x; s.vx = 0; }
        startLoop();
    }
    function setDropHighlight(target) {
        var s = dockPillState;
        s.dropItem = target && target !== s.pressItem ? target : null;
        tabs.forEach(function (it) {
            var on = it === s.dropItem;
            it.classList.toggle("is-drop", on);
            it.classList.toggle("is-pill-over", on);
        });
    }
    function setDragX(clientX) {
        var s = dockPillState;
        var r = dockNav.getBoundingClientRect();
        var bx = parseFloat(getComputedStyle(dockNav).borderLeftWidth) || 0;
        var maxX = Math.max(0, r.width - bx * 2 - s.w);
        s.dragX = Math.max(0, Math.min(maxX, clientX - r.left - bx - s.w / 2));
    }
    function nearestItem(clientX) {
        var best = null, bestD = Infinity;
        tabs.forEach(function (it) {
            var r = it.getBoundingClientRect();
            var d = Math.abs(clientX - (r.left + r.width / 2));
            if (d < bestD) { bestD = d; best = it; }
        });
        return best;
    }
    function endPointer(e, cancelled) {
        var s = dockPillState;
        if (!s.pressing || (e && e.pointerId !== undefined && s.pointerId !== null && e.pointerId !== s.pointerId)) return;
        var wasDragging = s.dragging, dropItem = s.dropItem, pressItem = s.pressItem, pid = s.pointerId;
        if (wasDragging && !cancelled && e) {
            var dr = dockNav.getBoundingClientRect();
            if (e.clientY < dr.top - 36 || e.clientY > dr.bottom + 36 || e.clientX < dr.left - 24 || e.clientX > dr.right + 24) dropItem = null;
        }
        s.pressing = false; s.dragging = false; s.pointerId = null; s.pressItem = null; s.dropItem = null;
        dockPill.classList.remove("is-pressed", "is-dragging");
        dockNav.classList.remove("is-dragging");
        tabs.forEach(function (it) { it.classList.remove("is-drop", "is-pill-over"); });
        if (pressItem && pid !== null) { try { pressItem.releasePointerCapture(pid); } catch (err) {} }
        if (wasDragging && !cancelled) {
            s.suppressClick = true;
            setTimeout(function () { s.suppressClick = false; }, 420);
            if (dropItem && dropItem !== pressItem) activate(dropItem.getAttribute("data-cl-tab"), true);
            else syncPill(false);
        } else syncPill(false);
        startLoop();
    }

    function activate(id, updateUrl, instant) {
        var ok = false;
        tabs.forEach(function (t) {
            var on = t.getAttribute("data-cl-tab") === id;
            t.classList.toggle("active", on);
            t.setAttribute("aria-selected", on ? "true" : "false");
            if (on) ok = true;
        });
        if (!ok) return;
        panels.forEach(function (p) { p.classList.toggle("is-active", p.getAttribute("data-cl-panel") === id); });
        root.classList.add("nkl-cl-tabs-ready");
        if (instant) {
            dockPillState.placed = false;
            syncPill(false);
        } else {
            syncPill(true);
            startLoop();
        }
        if (updateUrl && history.replaceState) {
            var u = new URL(location.href);
            u.searchParams.set("platform", id);
            history.replaceState(null, "", u.pathname + u.search + u.hash);
        }
        updateRefraction();
    }

    dockNav.addEventListener("click", function (e) {
        if (dockPillState.suppressClick) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); dockPillState.suppressClick = false; return; }
        var item = e.target && e.target.closest ? e.target.closest(".nkl-dock-item") : null;
        if (!item || !dockNav.contains(item)) return;
        if (item.classList.contains("active")) return;
        activate(item.getAttribute("data-cl-tab"), true);
    }, true);
    dockNav.addEventListener("pointerdown", function (e) {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        var item = e.target && e.target.closest ? e.target.closest(".nkl-dock-item") : null;
        if (!item || !dockNav.contains(item)) return;
        if (!item.classList.contains("active")) return;
        var s = dockPillState;
        if (s.pressing || s.dragging) return;
        if (!s.visible) syncPill(false);
        s.pressing = true; s.dragging = false; s.pointerId = e.pointerId; s.pressItem = item; s.dropItem = null;
        s.startX = e.clientX; s.startY = e.clientY; s.dragX = s.homeX;
        dockPill.classList.add("is-pressed");
        try { item.setPointerCapture(e.pointerId); } catch (err) {}
        startLoop();
    });
    window.addEventListener("pointermove", function (e) {
        var s = dockPillState;
        if (!s.pressing || e.pointerId !== s.pointerId) return;
        var moved = Math.abs(e.clientX - s.startX) > 5 || Math.abs(e.clientY - s.startY) > 5;
        if (!s.dragging && moved) {
            s.dragging = true;
            dockPill.classList.add("is-dragging");
            dockNav.classList.add("is-dragging");
        }
        if (!s.dragging) return;
        if (e.cancelable) e.preventDefault();
        setDragX(e.clientX);
        setDropHighlight(nearestItem(e.clientX));
        startLoop();
    }, { passive: false });
    window.addEventListener("pointerup", function (e) { endPointer(e, false); });
    window.addEventListener("pointercancel", function (e) { endPointer(e, true); });
    window.addEventListener("blur", function () { if (dockPillState.pressing) endPointer(null, true); });

    /* ---------- SVG refraction (copied from Che's Books dock) ---------- */
    function dockSvgEl(name, attrs) {
        var el = document.createElementNS("http://www.w3.org/2000/svg", name);
        Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
        return el;
    }
    function refractionProfile(thickness, bezel, ior, samples) {
        var eta = 1 / ior, profile = new Float64Array(samples);
        function surface(x) { return Math.pow(1 - Math.pow(1 - x, 4), 0.25); }
        for (var i = 0; i < samples; i++) {
            var x = i / samples, y = surface(x);
            var dx = x < 1 ? 0.0001 : -0.0001;
            var deriv = (surface(x + dx) - y) / dx;
            var mag = Math.sqrt(deriv * deriv + 1);
            var nx = -deriv / mag, ny = -1 / mag;
            var dot = ny, k = 1 - eta * eta * (1 - dot * dot);
            if (k < 0) { profile[i] = 0; continue; }
            var sq = Math.sqrt(k);
            var rx = -(eta * dot + sq) * nx, ry = eta - (eta * dot + sq) * ny;
            profile[i] = ry === 0 ? 0 : rx * ((y * bezel + thickness) / ry);
        }
        return profile;
    }
    function displacementMap(w, h, radius, bezel, profile, maxDisp, res) {
        res = res || 1;
        var mw = Math.max(8, Math.round(w * res)), mh = Math.max(8, Math.round(h * res));
        var c = document.createElement("canvas"); c.width = mw; c.height = mh;
        var ctx = c.getContext("2d"); var img = ctx.createImageData(mw, mh); var d = img.data;
        for (var i = 0; i < d.length; i += 4) { d[i] = 128; d[i + 1] = 128; d[i + 3] = 255; }
        var r = radius, rSq = r * r, r1Sq = (r + 1) * (r + 1), rBSq = Math.max(r - bezel, 0) * Math.max(r - bezel, 0);
        var wB = w - r * 2, hB = h - r * 2, S = profile.length;
        for (var y1 = 0; y1 < mh; y1++) {
            for (var x1 = 0; x1 < mw; x1++) {
                var px = (x1 + 0.5) / res, py = (y1 + 0.5) / res;
                var x = px < r ? px - r : px >= w - r ? px - r - wB : 0;
                var y = py < r ? py - r : py >= h - r ? py - r - hB : 0;
                var dSq = x * x + y * y;
                if (dSq > r1Sq || dSq < rBSq) continue;
                var dist = Math.sqrt(dSq);
                var fromSide = r - dist;
                var op = dSq < rSq ? 1 : 1 - (dist - Math.sqrt(rSq)) / (Math.sqrt(r1Sq) - Math.sqrt(rSq));
                if (op <= 0 || dist === 0) continue;
                var bi = Math.min((fromSide / bezel * S) | 0, S - 1); if (bi < 0) bi = 0;
                var disp = profile[bi] || 0;
                var idx = (y1 * mw + x1) * 4;
                d[idx] = Math.max(0, Math.min(255, (128 + (-(x / dist) * disp / maxDisp) * 127 * op + 0.5) | 0));
                d[idx + 1] = Math.max(0, Math.min(255, (128 + (-(y / dist) * disp / maxDisp) * 127 * op + 0.5) | 0));
            }
        }
        ctx.putImageData(img, 0, 0);
        return c.toDataURL();
    }
    function isChromium() { var ua = navigator.userAgent || ""; return /Chrome|Chromium|Edg\//.test(ua) && !/CriOS|FxiOS|Firefox/.test(ua); }
    function specularMap(w, h, radius, bezel, res) {
        res = res || 1;
        var mw = Math.max(8, Math.round(w * res)), mh = Math.max(8, Math.round(h * res));
        var c = document.createElement("canvas"); c.width = mw; c.height = mh;
        var ctx = c.getContext("2d"); var img = ctx.createImageData(mw, mh); var d = img.data;
        var r = radius, rSq = r * r, r1Sq = (r + 1) * (r + 1), rBSq = Math.max(r - bezel, 0) * Math.max(r - bezel, 0);
        var wB = w - r * 2, hB = h - r * 2, lx = -0.6, ly = 0.8;
        for (var y1 = 0; y1 < mh; y1++) {
            for (var x1 = 0; x1 < mw; x1++) {
                var px = (x1 + 0.5) / res, py = (y1 + 0.5) / res;
                var x = px < r ? px - r : px >= w - r ? px - r - wB : 0;
                var y = py < r ? py - r : py >= h - r ? py - r - hB : 0;
                var dSq = x * x + y * y;
                if (dSq > r1Sq || dSq < rBSq) continue;
                var dist = Math.sqrt(dSq); if (dist === 0) continue;
                var fromSide = r - dist; if (fromSide < 0 || fromSide > bezel) continue;
                var op = dSq < rSq ? 1 : 1 - (dist - Math.sqrt(rSq)) / (Math.sqrt(r1Sq) - Math.sqrt(rSq));
                if (op <= 0) continue;
                var cos = x / dist, sin = -y / dist;
                var dot = Math.max(0, cos * lx + sin * ly); if (dot <= 0.001) continue;
                var dn = fromSide / bezel;
                var band = Math.exp(-Math.pow((dn - 0.14) / 0.3, 2));
                var alpha = Math.pow(dot, 1.5) * band * op;
                if (alpha <= 0.004) continue;
                var idx = (y1 * mw + x1) * 4;
                d[idx] = 255; d[idx + 1] = 255; d[idx + 2] = 255;
                d[idx + 3] = Math.max(0, Math.min(255, Math.round(alpha * 255)));
            }
        }
        ctx.putImageData(img, 0, 0);
        return c.toDataURL();
    }
    function buildFilter(filterEl, w, h, radius, opts) {
        opts = opts || {};
        var half = Math.min(w, h) / 2;
        var bezel = opts.bezel != null ? opts.bezel : Math.round(Math.min(w, h) * 0.16);
        bezel = Math.max(1, Math.min(bezel, Math.max(1, radius - 1), Math.max(1, half - 1)));
        var thickness = opts.thickness || bezel * 1.35;
        var profile = refractionProfile(thickness, bezel, opts.ior || 1.5, 96);
        var maxDisp = 1;
        for (var i = 0; i < profile.length; i++) maxDisp = Math.max(maxDisp, Math.abs(profile[i]));
        var res = opts.res || Math.max(0.4, Math.min(1, 520 / Math.max(w, h)));
        var mapUrl = displacementMap(w, h, radius, bezel, profile, maxDisp, res);
        var specUrl = specularMap(w, h, radius, Math.max(bezel * 1.6, 4), Math.max(0.4, Math.min(1, 520 / Math.max(w, h))));
        var blur = opts.blur != null ? opts.blur : 0.35;
        filterEl.setAttribute("x", "0"); filterEl.setAttribute("y", "0");
        filterEl.setAttribute("width", String(w)); filterEl.setAttribute("height", String(h));
        filterEl.setAttribute("filterUnits", "userSpaceOnUse");
        filterEl.setAttribute("color-interpolation-filters", "sRGB");
        while (filterEl.firstChild) filterEl.removeChild(filterEl.firstChild);
        var source = "SourceGraphic";
        if (blur > 0.05) { filterEl.appendChild(dockSvgEl("feGaussianBlur", { "in": "SourceGraphic", stdDeviation: String(blur), result: "soft" })); source = "soft"; }
        filterEl.appendChild(dockSvgEl("feImage", { href: mapUrl, x: "0", y: "0", width: String(w), height: String(h), preserveAspectRatio: "none", result: "map" }));
        filterEl.appendChild(dockSvgEl("feDisplacementMap", { "in": source, in2: "map", scale: (maxDisp * (opts.scale || 1)).toFixed(2), xChannelSelector: "R", yChannelSelector: "G", result: "refracted" }));
        filterEl.appendChild(dockSvgEl("feImage", { href: specUrl, x: "0", y: "0", width: String(w), height: String(h), preserveAspectRatio: "none", result: "spec" }));
        var darkTheme = document.documentElement.getAttribute("data-theme") === "dark";
        var transfer = dockSvgEl("feComponentTransfer", { "in": "spec", result: "spec_faded" });
        transfer.appendChild(dockSvgEl("feFuncA", { type: "linear", slope: String((opts.specOpacity != null ? opts.specOpacity : 0.24) * (darkTheme ? 0 : 1)) }));
        filterEl.appendChild(transfer);
        filterEl.appendChild(dockSvgEl("feBlend", { "in": "spec_faded", in2: "refracted", mode: "screen", result: "final" }));
    }
    var defsEl = document.querySelector(".nkl-dock-filter-svg defs");
    var canRefract = isChromium() && !!defsEl;
    function blurMode() { return !!(window.CheGlass && window.CheGlass.isBlur && window.CheGlass.isBlur()); }
    var refractRaf = 0;
    function updateRefraction() {
        if (!dockNav) return;
        if (blurMode() || !canRefract) {
            dockNav.classList.remove("is-refract");
            dockPill.style.removeProperty("--nkl-pill-filter");
            return;
        }
        var filter = document.getElementById("nklDockFilter"); if (!filter) return;
        var w = dockNav.offsetWidth, h = dockNav.offsetHeight;
        if (w < 20 || h < 10) return;
        var key = w + "x" + h;
        if (filter.getAttribute("data-size") !== key) {
            var bezel = Math.max(4, Math.min(18, Math.round(h * 0.18)));
            buildFilter(filter, w, h, Math.floor(h / 2), { bezel: bezel, thickness: bezel * 1.35, ior: 1.5, blur: 0.5, scale: 1.0, specOpacity: 0.26, res: Math.min(1, 480 / Math.max(w, h)) });
            filter.setAttribute("data-size", key);
        }
        dockNav.classList.add("is-refract");
        var m = measurePill();
        if (m) {
            var pf = document.getElementById("nklPillFilter");
            if (!pf) { pf = dockSvgEl("filter", { id: "nklPillFilter" }); defsEl.appendChild(pf); }
            var pkey = m.w + "x" + m.h;
            if (pf.getAttribute("data-size") !== pkey) {
                var pb = Math.max(7, Math.min(15, Math.round(m.h * 0.25)));
                buildFilter(pf, m.w, m.h, Math.floor(m.h / 2), { bezel: pb, thickness: pb * 1.7, ior: 1.75, blur: 0.15, scale: 1.3, specOpacity: 0.34, res: 1 });
                pf.setAttribute("data-size", pkey);
            }
            dockPill.style.setProperty("--nkl-pill-filter", 'url("#nklPillFilter") saturate(1.22) brightness(1.04)');
        }
    }
    function scheduleRefraction() { if (refractRaf) return; refractRaf = requestAnimationFrame(function () { refractRaf = 0; updateRefraction(); }); }

    function rebuildRefraction() {
        var df = document.getElementById("nklDockFilter"); if (df) df.removeAttribute("data-size");
        var pf = document.getElementById("nklPillFilter"); if (pf) pf.removeAttribute("data-size");
        scheduleRefraction();
    }

    var m = location.search.match(/[?&]platform=(macos|windows|android)/i);
    activate(m ? m[1].toLowerCase() : "macos", false, true);
    setTimeout(function () { syncPill(false); updateRefraction(); }, 120);
    setTimeout(function () { syncPill(false); updateRefraction(); }, 420);
    window.addEventListener("resize", function () { syncPill(false); scheduleRefraction(); });
    document.addEventListener("che-glass-change", rebuildRefraction);
    var lastTheme = document.documentElement.getAttribute("data-theme");
    try {
        new MutationObserver(function () {
            var t = document.documentElement.getAttribute("data-theme");
            if (t === lastTheme) return;
            lastTheme = t;
            rebuildRefraction();
        }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    } catch (e) {}
    if (window.ResizeObserver) { try { new ResizeObserver(scheduleRefraction).observe(dockNav); } catch (e) {} }
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
        document.fonts.ready.then(function () { syncPill(false); updateRefraction(); });
    }
    window.addEventListener("load", function () { syncPill(false); updateRefraction(); });
})();
