/* Seamless same-document navigation: keeps the persistent shell + BGM audio alive while swapping page content. */
(function () {
    "use strict";
    if (!window.fetch || !window.history || !window.DOMParser || !window.Promise) return;
    window.ChePjaxBooted = true;
    try { if ("scrollRestoration" in history) history.scrollRestoration = "manual"; } catch (e) {}

    var nativeAdd = EventTarget.prototype.addEventListener;
    var nativeRemove = EventTarget.prototype.removeEventListener;
    var nativeST = window.setTimeout, nativeSI = window.setInterval, nativeCT = window.clearTimeout, nativeCI = window.clearInterval;
    var nativeRAF = window.requestAnimationFrame, nativeCAF = window.cancelAnimationFrame;
    var NativeMO = window.MutationObserver, NativeRO = window.ResizeObserver, NativeIO = window.IntersectionObserver;
    var pageRecs = [];
    var navToken = 0;
    var busy = false;
    var scriptCache = {};
    var GLOBAL_SCRIPT_RE = /\/js\/(main|pjax|animated-tab-favicon)\.js$/i;

    function captureRun(fn) {
        var rec = { listeners: [], timers: [], frames: [], observers: [] };
        var armed = true;
        function trackTimer(id) { if (armed) rec.timers.push(id); return id; }
        EventTarget.prototype.addEventListener = function (type, listener, options) {
            if (armed && listener) rec.listeners.push({
                target: this, type: type, listener: listener,
                capture: typeof options === "boolean" ? options : !!(options && options.capture)
            });
            return nativeAdd.call(this, type, listener, options);
        };
        window.setTimeout = function (fn, delay) {
            var args = Array.prototype.slice.call(arguments, 2);
            var id = nativeST.call(window, function () {
                var idx = rec.timers.indexOf(id); if (idx >= 0) rec.timers.splice(idx, 1);
                if (typeof fn === "function") fn.apply(window, args);
            }, delay);
            return trackTimer(id);
        };
        window.setInterval = function (fn, delay) {
            var args = Array.prototype.slice.call(arguments, 2);
            return trackTimer(nativeSI.call(window, function () {
                if (typeof fn === "function") fn.apply(window, args);
            }, delay));
        };
        window.clearTimeout = function (id) {
            var idx = rec.timers.indexOf(id); if (idx >= 0) rec.timers.splice(idx, 1);
            return nativeCT.call(window, id);
        };
        window.clearInterval = function (id) {
            var idx = rec.timers.indexOf(id); if (idx >= 0) rec.timers.splice(idx, 1);
            return nativeCI.call(window, id);
        };
        window.requestAnimationFrame = function (fn) {
            var id = nativeRAF.call(window, function (ts) {
                var idx = rec.frames.indexOf(id); if (idx >= 0) rec.frames.splice(idx, 1);
                if (typeof fn === "function") fn(ts);
            });
            if (armed) rec.frames.push(id);
            return id;
        };
        window.cancelAnimationFrame = function (id) {
            var idx = rec.frames.indexOf(id); if (idx >= 0) rec.frames.splice(idx, 1);
            return nativeCAF.call(window, id);
        };
        if (NativeMO) {
            var WMO = function (cb) { var o = new NativeMO(cb); if (armed) rec.observers.push(o); return o; };
            WMO.prototype = NativeMO.prototype; window.MutationObserver = WMO;
        }
        if (NativeRO) {
            var WRO = function (cb) { var o = new NativeRO(cb); if (armed) rec.observers.push(o); return o; };
            WRO.prototype = NativeRO.prototype; window.ResizeObserver = WRO;
        }
        if (NativeIO) {
            var WIO = function (cb, opts) { var o = new NativeIO(cb, opts); if (armed) rec.observers.push(o); return o; };
            WIO.prototype = NativeIO.prototype; window.IntersectionObserver = WIO;
        }
        function restore() {
            armed = false;
            EventTarget.prototype.addEventListener = nativeAdd;
            window.setTimeout = nativeST; window.setInterval = nativeSI; window.clearTimeout = nativeCT; window.clearInterval = nativeCI;
            window.requestAnimationFrame = nativeRAF; window.cancelAnimationFrame = nativeCAF;
            if (NativeMO) window.MutationObserver = NativeMO;
            if (NativeRO) window.ResizeObserver = NativeRO;
            if (NativeIO) window.IntersectionObserver = NativeIO;
        }
        try {
            var res = fn();
            if (res && typeof res.then === "function") {
                return res.then(function (v) { restore(); return { rec: rec, value: v }; }, function (e) { restore(); throw e; });
            }
            restore();
            return Promise.resolve({ rec: rec, value: res });
        } catch (e) { restore(); return Promise.reject(e); }
    }

    function cleanupPage() {
        pageRecs.forEach(function (rec) {
            rec.observers.forEach(function (o) { try { o.disconnect(); } catch (e) {} });
            rec.timers.forEach(function (id) { try { nativeCT.call(window, id); } catch (e) {} try { nativeCI.call(window, id); } catch (e) {} });
            rec.frames.forEach(function (id) { try { nativeCAF.call(window, id); } catch (e) {} });
            rec.listeners.forEach(function (l) { try { nativeRemove.call(l.target, l.type, l.listener, l.capture); } catch (e) {} });
        });
        pageRecs = [];
    }

    function fetchScript(url) {
        if (!scriptCache[url]) {
            scriptCache[url] = fetch(url, { credentials: "same-origin" }).then(function (r) {
                if (!r.ok) throw new Error("script HTTP " + r.status);
                return r.text();
            });
        }
        return scriptCache[url];
    }

    function runPageScripts(urls) {
        var chain = Promise.resolve();
        (urls || []).forEach(function (url) {
            chain = chain.then(function () {
                return fetchScript(url).then(function (code) {
                    return captureRun(function () {
                        (new Function(code + "\n//# sourceURL=" + url))();
                    }).then(function (res) { pageRecs.push(res.rec); });
                }).catch(function (err) { console.warn("[pjax] script skipped:", url, err); });
            });
        });
        return chain;
    }

    function canPjaxUrl(href) {
        var u;
        try { u = new URL(href, location.href); } catch (e) { return false; }
        if (u.origin !== location.origin) return false;
        var p = u.pathname;
        if (/^\/(downloads|media|images|previews|icons|css|js|fonts)\//.test(p)) return false;
        if (/\.(zip|apk|exe|dmg|m4a|mp3|mp4|mov|webm|png|jpe?g|gif|webp|svg|ico|pdf|json|xml|txt)$/i.test(p)) return false;
        if (/^\/(19|20)\d\d\/\d\d\//.test(p)) return false; // article posts keep native navigation
        return true;
    }

    function collectPageScripts(doc, baseUrl) {
        var out = [];
        var jsonEl = doc.getElementById("ap-page-scripts");
        if (jsonEl) {
            try {
                var parsed = JSON.parse(jsonEl.textContent || "[]");
                if (Array.isArray(parsed)) return parsed.map(function (u) { return new URL(u, baseUrl).href; });
            } catch (e) {}
        }
        Array.prototype.forEach.call(doc.querySelectorAll("script[src]"), function (sc) {
            var src = sc.getAttribute("src"); if (!src) return;
            var u; try { u = new URL(src, baseUrl); } catch (e) { return; }
            if (u.origin !== location.origin) return;
            if (GLOBAL_SCRIPT_RE.test(u.pathname)) return;
            if (u.pathname.indexOf("/js/") !== 0) return;
            out.push(u.pathname + u.search);
        });
        return out;
    }

    function syncMeta(doc) {
        document.title = doc.title || document.title;
        var targetLang = doc.documentElement.getAttribute("lang");
        if (targetLang) document.documentElement.setAttribute("lang", targetLang);
        var pairs = [
            ['meta[name="description"]', 'content'], ['meta[name="keywords"]', 'content'], ['meta[name="author"]', 'content'],
            ['meta[property="og:title"]', 'content'], ['meta[property="og:description"]', 'content'], ['meta[property="og:url"]', 'content'],
            ['meta[property="og:image"]', 'content'], ['meta[property="og:type"]', 'content'], ['meta[property="og:site_name"]', 'content'],
            ['meta[name="twitter:card"]', 'content'], ['meta[name="twitter:title"]', 'content'], ['meta[name="twitter:description"]', 'content'],
            ['meta[name="twitter:image"]', 'content'], ['link[rel="canonical"]', 'href']
        ];
        pairs.forEach(function (pr) {
            var src = doc.head.querySelector(pr[0]); if (!src) return;
            var val = src.getAttribute(pr[1]); if (val == null) return;
            var cur = document.head.querySelector(pr[0]);
            if (!cur) {
                cur = document.createElement(src.tagName.toLowerCase());
                Array.prototype.forEach.call(src.attributes, function (a) { if (a.name !== pr[1]) cur.setAttribute(a.name, a.value); });
                document.head.appendChild(cur);
            }
            cur.setAttribute(pr[1], val);
        });
        var ldSrc = doc.head.querySelector('script[type="application/ld+json"]');
        if (ldSrc) {
            var ldCur = document.head.querySelector('script[type="application/ld+json"]');
            if (ldCur) ldCur.textContent = ldSrc.textContent;
        }
        Array.prototype.forEach.call(doc.head.querySelectorAll('link[rel="stylesheet"]'), function (link) {
            var href = link.getAttribute("href"); if (!href) return;
            var abs; try { abs = new URL(href, location.href).href; } catch (e) { return; }
            var exists = false;
            Array.prototype.forEach.call(document.head.querySelectorAll('link[rel="stylesheet"]'), function (l) {
                try { if (new URL(l.getAttribute("href"), location.href).href === abs) exists = true; } catch (e) {}
            });
            if (!exists) document.head.appendChild(document.importNode(link, true));
        });
    }

    function syncNavActive(doc) {
        var curLinks = document.querySelectorAll(".ap-nav-links a[href]");
        if (!curLinks.length) return;
        var nextLinks = doc ? doc.querySelectorAll(".ap-nav-links a[href]") : null;
        if (nextLinks && nextLinks.length === curLinks.length) {
            for (var i = 0; i < curLinks.length; i++) {
                curLinks[i].classList.toggle("active", nextLinks[i].classList.contains("active"));
            }
            return;
        }
        var curPath = location.pathname.replace(/\/index\.html$/i, "/");
        for (var j = 0; j < curLinks.length; j++) {
            var a = curLinks[j];
            try {
                var u = new URL(a.getAttribute("href"), location.href);
                var p = u.pathname.replace(/\/index\.html$/i, "/");
                var on = p === "/" ? (curPath === "/") : (curPath === p || curPath.indexOf(p) === 0);
                if (!on && p === "/categories/" && curPath.indexOf("/tags/") === 0) on = true;
                a.classList.toggle("active", on);
            } catch (e) {}
        }
    }

    function swapContent(doc) {
        var newMain = doc.getElementById("ap-main");
        var curMain = document.getElementById("ap-main");
        if (!newMain || !curMain) throw new Error("missing #ap-main");
        document.documentElement.classList.remove("as-gutter", "as-dock-refract", "ai-page", "nkl-js", "st-story-open", "modal-open");
        document.body.classList.remove("st-story-open", "modal-open");
        document.documentElement.style.overflow = "";
        document.documentElement.style.position = "";
        document.body.style.overflow = "";
        document.body.style.position = "";
        document.body.style.height = "";
        curMain.innerHTML = newMain.innerHTML;
        Array.prototype.forEach.call(curMain.querySelectorAll("script"), function (old) {
            var sc = document.createElement("script");
            Array.prototype.slice.call(old.attributes).forEach(function (a) { sc.setAttribute(a.name, a.value); });
            sc.textContent = old.textContent;
            old.parentNode.replaceChild(sc, old);
        });
        var curFooter = document.querySelector(".ap-footer");
        var newFooter = doc.querySelector(".ap-footer");
        if (newFooter) {
            var f = document.importNode(newFooter, true);
            if (curFooter) curFooter.parentNode.replaceChild(f, curFooter);
            else curMain.insertAdjacentElement("afterend", f);
        } else if (curFooter) {
            curFooter.remove();
        }
        Array.prototype.forEach.call(document.querySelectorAll("#st-ov, #st-ov-scrim, [data-story-template]"), function (el) { el.remove(); });
        var anchor = document.getElementById("ap-preview");
        Array.prototype.forEach.call(doc.querySelectorAll("#st-ov, #st-ov-scrim, [data-story-template]"), function (el) {
            var c = document.importNode(el, true);
            if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(c, anchor);
            else document.body.appendChild(c);
        });
        document.body.setAttribute("data-page-type", (doc.body && doc.body.getAttribute("data-page-type")) || "");
        if (document.getElementById("ap-main") && document.querySelector("#ap-main .nkl")) document.documentElement.classList.add("nkl-js");
        var newHtmlClass = doc.documentElement.getAttribute("class") || "";
        if (/\bnkl-js\b/.test(newHtmlClass)) document.documentElement.classList.add("nkl-js");
    }

    function loadScriptElement(src) {
        return new Promise(function (resolve) {
            var el = document.createElement("script");
            el.src = src;
            el.async = false;
            el.setAttribute("data-pjax-lib", "1");
            el.onload = function () { resolve(true); };
            el.onerror = function () { resolve(false); };
            document.head.appendChild(el);
            setTimeout(function () { resolve(true); }, 2500);
        });
    }

    function prepareComments(doc, baseUrl) {
        var scripts = Array.prototype.slice.call(doc.querySelectorAll("script[src]"));
        var twikooSrc = null, giscusOrig = null;
        scripts.forEach(function (sc) {
            var src = sc.getAttribute("src") || "";
            if (/twikoo/i.test(src) && !twikooSrc) { try { twikooSrc = new URL(src, baseUrl).href; } catch (e) {} }
            if (/giscus/i.test(src) && !giscusOrig) giscusOrig = sc;
        });
        var inlineInit = "";
        Array.prototype.slice.call(doc.querySelectorAll("script:not([src])")).forEach(function (sc) {
            var tx = sc.textContent || "";
            if (/twikoo\.init/.test(tx)) inlineInit = tx;
        });
        var chain = Promise.resolve();
        if (twikooSrc && inlineInit && !window.twikoo) {
            chain = chain.then(function () { return loadScriptElement(twikooSrc); });
        }
        if (giscusOrig) {
            chain = chain.then(function () {
                if (document.querySelector('script[src*="giscus"]')) return;
                var el = document.createElement("script");
                Array.prototype.forEach.call(giscusOrig.attributes, function (a) { el.setAttribute(a.name, a.value); });
                el.async = true;
                document.body.appendChild(el);
            });
        }
        if (inlineInit) {
            chain = chain.then(function () {
                return captureRun(function () {
                    (new Function(inlineInit + "\n//# sourceURL=" + (twikooSrc || "comment-init") + ".inline.js"))();
                }).then(function (res) { pageRecs.push(res.rec); }).catch(function (e) { console.warn("[pjax] comment init skipped", e); });
            });
        }
        return chain;
    }

    function ensurePageScrollable() {
        try {
            var type = document.body.getAttribute("data-page-type") || "";
            var html = document.documentElement, body = document.body;
            if (type !== "ai") {
                html.classList.remove("ai-page");
                if (html.style.overflow === "hidden") html.style.overflow = "";
                if (html.style.height) html.style.height = "";
            }
            var overlayOpen = type === "ai" || document.documentElement.classList.contains("st-story-open") ||
                document.querySelector(".st-ov.open, #as-detail-page:not([hidden]), #in-detail.open, .bk-reader-open, .as-modal-backdrop.open, .nk-modal:not([hidden])");
            if (!overlayOpen) {
                if (body.style.overflow === "hidden") body.style.overflow = "";
                if (body.style.height === "100%" || body.style.height === "100vh") body.style.height = "";
                if (body.style.position === "fixed") { body.style.position = ""; body.style.top = ""; }
            }
        } catch (e) {}
    }
    window.CheEnsureScrollable = ensurePageScrollable;

    function navigate(href, opts) {
        opts = opts || {};
        var targetUrl;
        try { targetUrl = new URL(href, location.href); } catch (e) { location.href = href; return; }
        if (!opts.force && !canPjaxUrl(targetUrl.href)) { location.href = targetUrl.href; return; }
        if (busy && !opts.fromHistory) return;
        busy = true;
        var token = ++navToken;
        var oldScrollY = window.scrollY || 0;
        var oldHref = location.href;
        fetch(targetUrl.href, { credentials: "same-origin", headers: { "X-Che-Pjax": "1" } }).then(function (r) {
            if (!r.ok) throw new Error("HTTP " + r.status);
            if (r.redirected) throw new Error("redirected");
            return r.text();
        }).then(function (html) {
            if (token !== navToken) return;
            var doc = new DOMParser().parseFromString(html, "text/html");
            if (!doc || !doc.getElementById("ap-main")) throw new Error("invalid document");
            cleanupPage();
            if (!opts.fromHistory) {
                try { history.replaceState({ pjax: true, scrollY: oldScrollY }, "", oldHref); } catch (e) {}
                try { history.pushState({ pjax: true, scrollY: 0 }, "", targetUrl.href); } catch (e) {}
            }
            syncMeta(doc);
            syncNavActive(doc);
            swapContent(doc);
            if (window.CheTrackHit) { try { window.CheTrackHit(); } catch (e) {} }
            try {
                document.documentElement.style.scrollBehavior = "auto";
                window.scrollTo(0, 0);
                document.documentElement.style.scrollBehavior = "";
            } catch (e) { window.scrollTo(0, 0); }
            if (window.CheTheme && window.CheTheme.set) {
                try { window.CheTheme.set(window.CheTheme.get()); } catch (e) {}
            }
            var scripts = collectPageScripts(doc, targetUrl.href);
            return captureRun(function () {
                if (window.CheInitPageFeatures) window.CheInitPageFeatures();
            }).then(function (res) {
                pageRecs.push(res.rec);
                return runPageScripts(scripts);
            }).then(function () {
                return prepareComments(doc, targetUrl.href);
            }).then(function () {
                if (window.CheDownloads && window.CheDownloads.refresh) window.CheDownloads.refresh();
                if (!window.CheTrackHit && window.CheVisitorStats && window.CheVisitorStats.refresh) window.CheVisitorStats.refresh();
                ensurePageScrollable();
                try { window.dispatchEvent(new Event("load")); } catch (e) {}
                ensurePageScrollable();
                setTimeout(ensurePageScrollable, 350);
                window.dispatchEvent(new CustomEvent("ap:pjax", { detail: { path: location.pathname, url: location.href } }));
                if (opts.restoreScroll != null) {
                    window.scrollTo(0, opts.restoreScroll);
                } else if (targetUrl.hash) {
                    var id = decodeURIComponent(targetUrl.hash.slice(1));
                    var el = document.getElementById(id);
                    if (el) setTimeout(function () { el.scrollIntoView(); }, 60);
                }
                busy = false;
            });
        }).catch(function (err) {
            if (token !== navToken) return;
            busy = false;
            console.warn("[pjax] fallback to native navigation:", err && err.message || err);
            location.href = targetUrl.href;
        });
    }
    window.CheNavigate = function (href) { navigate(href); };

    function onClick(e) {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
        if (!a) return;
        if (a.target && a.target !== "_self") return;
        if (a.hasAttribute("download")) return;
        var href = a.getAttribute("href") || "";
        if (!href || href.charAt(0) === "#" || /^(mailto:|tel:|javascript:)/i.test(href)) return;
        var u; try { u = new URL(href, location.href); } catch (err) { return; }
        if (u.origin !== location.origin) return;
        if (document.documentElement.classList.contains("st-story-open")) return;
        if (a.matches && a.matches("a.st-card[data-story-id]") && document.getElementById("st-ov") && document.querySelector('template[data-story-template="' + a.getAttribute("data-story-id") + '"]')) return;
        if (u.pathname === location.pathname && u.search === location.search) {
            if (u.hash) return;
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: "smooth" });
            return;
        }
        if (!canPjaxUrl(u.href)) return;
        e.preventDefault();
        navigate(u.href);
    }

    window.addEventListener("popstate", function (e) {
        var st = e.state;
        var stOv = document.getElementById("st-ov");
        if (stOv && ((st && st.stStory && document.querySelector('template[data-story-template="' + st.stStory + '"]')) || !stOv.hidden)) return;
        navigate(location.href, { fromHistory: true, restoreScroll: st && typeof st.scrollY === "number" ? st.scrollY : null });
    });

    document.addEventListener("click", onClick, false);

    var initialScripts = Array.isArray(window.__AP_PAGE_SCRIPTS__) ? window.__AP_PAGE_SCRIPTS__.slice() : [];
    captureRun(function () {
        if (window.CheInitPageFeatures) window.CheInitPageFeatures();
    }).then(function (res) {
        pageRecs.push(res.rec);
        return runPageScripts(initialScripts);
    }).then(function () {
        if (window.CheDownloads && window.CheDownloads.refresh) window.CheDownloads.refresh();
        if (document.readyState === "complete") {
            try { window.dispatchEvent(new Event("load")); } catch (e) {}
        }
    }).catch(function (err) { console.warn("[pjax] boot skipped:", err); });
})();
