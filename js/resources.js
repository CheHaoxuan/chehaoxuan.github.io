/* Che's Books — Apple Books-inspired PDF library & reader */
(function () {
    var shell = document.getElementById("books-shell");
    if (!shell) return;

    var STATE_KEY = "che-books-state-v1";
    var PDFJS_BASE = "/js/vendor/pdfjs/";
    var $ = function (id) { return document.getElementById(id); };
    function esc(s) {
        return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
        });
    }
    function pad2(n) { return (n < 10 ? "0" : "") + n; }
    function todayKey() {
        var d = new Date();
        return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
    }
    function fmtClock(sec) {
        sec = Math.max(0, Math.floor(sec || 0));
        var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
        if (h > 0) return h + ":" + pad2(m) + ":" + pad2(s);
        return m + ":" + pad2(s);
    }
    function fmtDuration(sec) {
        sec = Math.max(0, Math.floor(sec || 0));
        if (sec < 60) return sec + " 秒";
        var m = Math.round(sec / 60);
        if (m < 60) return m + " 分钟";
        return Math.floor(m / 60) + " 小时 " + (m % 60) + " 分钟";
    }
    function fmtDate(ts) {
        if (!ts) return "";
        var d = new Date(ts);
        return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
    }
    function hashCode(str) {
        var h = 0;
        for (var i = 0; i < str.length; i++) { h = ((h << 5) - h + str.charCodeAt(i)) | 0; }
        return h;
    }
    function isTypingTarget(el) {
        if (!el || !el.tagName) return false;
        var tag = el.tagName.toLowerCase();
        if (tag !== "input" && tag !== "textarea" && !el.isContentEditable) return false;
        if (el.disabled || el.readOnly) return false;
        if (el.closest && el.closest("[hidden]")) return false;
        return true;
    }

    /* ---------- Local library state ---------- */
    function defaultState() { return { goal: 30, books: {}, daily: {} }; }
    function loadState() {
        try {
            var raw = JSON.parse(localStorage.getItem(STATE_KEY) || "null");
            var st = defaultState();
            if (raw && typeof raw === "object") {
                if (Number(raw.goal) > 0) st.goal = Math.max(5, Math.min(600, Math.round(Number(raw.goal))));
                if (raw.books && typeof raw.books === "object") st.books = raw.books;
                if (raw.daily && typeof raw.daily === "object") st.daily = raw.daily;
            }
            return st;
        } catch (e) { return defaultState(); }
    }
    var state = loadState();
    function saveState() {
        try {
            var cutoff = Date.now() - 120 * 86400000;
            Object.keys(state.daily).forEach(function (k) {
                var parts = k.split("-");
                var t = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).getTime();
                if (!Number.isFinite(t) || t < cutoff) delete state.daily[k];
            });
            localStorage.setItem(STATE_KEY, JSON.stringify(state));
        } catch (e) {}
    }
    function getBookState(id) {
        var b = state.books[id];
        if (!b || typeof b !== "object") b = state.books[id] = {};
        if (typeof b.want !== "boolean") b.want = false;
        if (typeof b.finished !== "boolean") b.finished = false;
        if (typeof b.page !== "number" || b.page < 1) b.page = 1;
        if (typeof b.total !== "number" || b.total < 0) b.total = 0;
        if (typeof b.progress !== "number" || b.progress < 0 || b.progress > 1) b.progress = 0;
        if (typeof b.updatedAt !== "number") b.updatedAt = 0;
        if (!Array.isArray(b.bookmarks)) b.bookmarks = [];
        b.bookmarks = Array.from(new Set(b.bookmarks.map(function (n) { return Math.round(Number(n)); }).filter(function (n) { return Number.isFinite(n) && n > 0; }))).sort(function (x, y) { return x - y; });
        if (!b.drawings || typeof b.drawings !== "object" || Array.isArray(b.drawings)) b.drawings = {};
        if (!Array.isArray(b.annotations)) b.annotations = [];
        b.annotations = b.annotations.filter(function (a) { return a && a.id && Number.isFinite(Number(a.page)) && typeof a.text === "string"; }).map(function (a) {
            var page = Math.max(1, Math.round(Number(a.page) || 1));
            var x = Number(a.x), y = Number(a.y);
            if (!Number.isFinite(x)) x = 0.5;
            if (!Number.isFinite(y)) y = 0.5;
            return { id: String(a.id), page: page, x: Math.max(0.015, Math.min(0.985, x)), y: Math.max(0.015, Math.min(0.985, y)), color: /^#[0-9a-f]{3,8}$/i.test(String(a.color || "")) ? String(a.color) : "#ffd60a", text: String(a.text), createdAt: Number(a.createdAt) || Date.now() };
        });
        return b;
    }

    /* ---------- Theme ---------- */
    var themeBtn = $("bk-theme-toggle");
    if (window.CheTheme) {
        window.CheTheme.set(window.CheTheme.get());
        if (themeBtn) themeBtn.addEventListener("click", function () { window.CheTheme.toggle(); });
    }
    document.documentElement.classList.add("as-gutter");

    /* ---------- API & books ---------- */
    function urlParam(name) {
        try { var m = location.search.match(new RegExp("[?&]" + name + "=([^&]+)")); return m ? decodeURIComponent(m[1]) : ""; } catch (e) { return ""; }
    }
    var isMainHost = /^(?:www\.)?chechehx\.cn$/i.test(location.hostname || "");
    var explicitApi = (window.CHE_STATS_API || urlParam("api") || "").replace(/\/+$/, "");
    var API_BASE = explicitApi || (isMainHost ? "" : "https://chechehx.cn");
    var API_BASES = explicitApi ? [explicitApi] : (isMainHost ? ["", "https://stats.chechehx.cn"] : ["https://chechehx.cn", "https://stats.chechehx.cn"]);
    var books = [], bookById = {}, booksStatus = "loading";
    var autoCovers = {};
    (function loadAutoCoverCache() {
        try {
            for (var i = 0; i < localStorage.length; i++) {
                var k = localStorage.key(i);
                if (k && k.indexOf("che-book-auto-cover:") === 0) autoCovers[k.slice("che-book-auto-cover:".length)] = localStorage.getItem(k) || "";
            }
        } catch (e) {}
    })();
    var autoCoverBusy = {}, autoCoverQueue = [], autoCoverRunning = false, autoCoverTask = null, autoCoverTimer = null;
    function stopAutoCovers() {
        if (autoCoverTimer) { clearTimeout(autoCoverTimer); autoCoverTimer = null; }
        if (autoCoverTask) {
            try { if (autoCoverTask.destroy) autoCoverTask.destroy(); } catch (e) {}
            autoCoverTask = null;
        }
        if (autoCoverRunning) autoCoverRunning = false;
    }
    function scheduleAutoCovers(delay) {
        if (autoCoverTimer) clearTimeout(autoCoverTimer);
        autoCoverTimer = setTimeout(function () { autoCoverTimer = null; pumpAutoCovers(); }, typeof delay === "number" ? delay : 350);
    }
    function queueAutoCovers() {
        if (!window.fetch) return;
        books.forEach(function (b) {
            if (b.coverUrl || autoCovers[b.id] || autoCoverBusy[b.id]) return;
            autoCoverBusy[b.id] = true;
            autoCoverQueue.push(b.id);
        });
        scheduleAutoCovers(450);
    }
    function pumpAutoCovers() {
        if (autoCoverRunning || !autoCoverQueue.length) return;
        if (typeof readerState !== "undefined" && readerState.open) return;
        var id = autoCoverQueue.shift(); var book = bookById[id];
        if (!book || book.coverUrl || autoCovers[id]) { autoCoverBusy[id] = false; pumpAutoCovers(); return; }
        autoCoverRunning = true;
        var activeDoc = null;
        loadPdfJs().then(function (pdfjsLib) {
            if (typeof readerState !== "undefined" && readerState.open) return null;
            autoCoverTask = pdfjsLib.getDocument({ url: book.url, disableAutoFetch: true, disableStream: true, rangeChunkSize: 65536 });
            return autoCoverTask.promise;
        }).then(function (doc) {
            if (!doc) return;
            activeDoc = doc;
            return doc.getPage(1).then(function (page) {
                var W = 360, H = 540;
                var base = page.getViewport({ scale: 1 });
                var scale = Math.min((W - 16) / base.width, (H - 16) / base.height);
                var vp = page.getViewport({ scale: scale });
                var c = document.createElement("canvas"); c.width = W; c.height = H;
                var ctx = c.getContext("2d");
                ctx.fillStyle = "#f2f2ee"; ctx.fillRect(0, 0, W, H);
                var ox = (W - vp.width) / 2, oy = (H - vp.height) / 2;
                return page.render({ canvasContext: ctx, viewport: vp, transform: [1, 0, 0, 1, ox, oy] }).promise.then(function () {
                    var url = c.toDataURL("image/jpeg", 0.82);
                    autoCovers[id] = url;
                    try { localStorage.setItem("che-book-auto-cover:" + id, url); } catch (e) {}
                    var imgs = document.querySelectorAll('img[data-cover-book="' + id + '"]');
                    Array.prototype.forEach.call(imgs, function (img) {
                        img.style.opacity = "0";
                        img.src = url; img.hidden = false;
                        requestAnimationFrame(function () { requestAnimationFrame(function () { img.style.opacity = "1"; }); });
                    });
                });
            });
        }).catch(function () {
        }).then(function () {
            try { if (activeDoc) activeDoc.destroy(); } catch (e) {}
            try { if (autoCoverTask && autoCoverTask.destroy) autoCoverTask.destroy(); } catch (e) {}
            autoCoverTask = null;
            if (typeof readerState !== "undefined" && readerState.open && !autoCovers[id] && !book.coverUrl) { autoCoverQueue.unshift(id); }
            else { autoCoverBusy[id] = false; }
            autoCoverRunning = false;
            if (!(typeof readerState !== "undefined" && readerState.open)) scheduleAutoCovers(120);
        });
    }
    function alternateBookUrl(u) {
        if (!u) return "";
        if (u.indexOf("https://chechehx.cn/") === 0) return "https://stats.chechehx.cn/" + u.slice("https://chechehx.cn/".length);
        if (u.indexOf("https://stats.chechehx.cn/") === 0) return "https://chechehx.cn/" + u.slice("https://stats.chechehx.cn/".length);
        return "";
    }
    function loadBooks() {
        booksStatus = "loading";
        renderAll();
        var idx = 0;
        function applyData(d) {
            books = d.resources.filter(function (b) { return b && b.id && b.title && b.url; }).map(function (b) {
                return {
                    id: String(b.id), title: String(b.title), author: String(b.author || ""), category: String(b.category || "其他"),
                    description: String(b.description || ""), tags: Array.isArray(b.tags) ? b.tags : [],
                    fileName: String(b.fileName || "book.pdf"), fileSize: Number(b.fileSize) || 0, size: String(b.size || ""),
                    url: String(b.url), downloadUrl: String(b.downloadUrl || (b.url + "?download=1")), coverUrl: String(b.coverUrl || ""),
                    createdAt: Number(b.createdAt) || 0
                };
            });
            bookById = {};
            books.forEach(function (b) { bookById[b.id] = b; });
            booksStatus = "ready";
            renderAll();
            queueAutoCovers();
        }
        function tryNext() {
            if (idx >= API_BASES.length) { booksStatus = "error"; renderAll(); return; }
            var base = API_BASES[idx++];
            var ctrl = window.AbortController ? new AbortController() : null;
            var t = setTimeout(function () { try { if (ctrl) ctrl.abort(); } catch (e) {} }, 10000);
            fetch(base + "/api/resources", { method: "GET", cache: "no-store", signal: ctrl ? ctrl.signal : undefined }).then(function (r) {
                if (!r.ok) throw new Error("bad status");
                return r.json();
            }).then(function (d) {
                clearTimeout(t);
                if (!d || !d.ok || !Array.isArray(d.resources)) throw new Error("bad payload");
                applyData(d);
            }).catch(function () {
                clearTimeout(t);
                tryNext();
            });
        }
        tryNext();
    }

    /* ---------- Covers ---------- */
    var PALETTES = [
        ["#f2b77a", "#f8d9a8", "#5b2c16"],
        ["#1f2937", "#0b1220", "#f8fafc"],
        ["#b91c1c", "#7f1d1d", "#fee2e2"],
        ["#0f766e", "#134e4a", "#ecfeff"],
        ["#4c1d95", "#2e1065", "#ede9fe"],
        ["#1d4ed8", "#1e3a8a", "#eff6ff"],
        ["#92400e", "#451a03", "#fef3c7"],
        ["#334155", "#0f172a", "#f1f5f9"],
        ["#be123c", "#831843", "#ffe4e6"],
        ["#3f6212", "#1a2e05", "#ecfccb"],
        ["#c2410c", "#7c2d12", "#fff7ed"],
        ["#0369a1", "#0c4a6e", "#e0f2fe"]
    ];
    function coverHTML(book) {
        var title = book.title || "未命名";
        var author = book.author || "佚名";
        var chars = Array.from(title.replace(/\s+/g, ""));
        var vertical = chars.length <= 8 && !/[A-Za-z0-9]/.test(title);
        var long = chars.length > 16;
        var pal = PALETTES[Math.abs(hashCode(title + "|" + book.id)) % PALETTES.length];
        var gen = '<div class="bk-gen-cover' + (vertical ? " is-vertical" : "") + (long ? " is-long" : "") +
            '" style="--c1:' + pal[0] + ';--c2:' + pal[1] + ';--c-ink:' + pal[2] + ';">' +
            '<span class="bk-gen-title">' + esc(title) + '</span>' +
            '<span class="bk-gen-author">' + esc(author) + '</span></div>';
        var coverSrc = book.coverUrl || autoCovers[book.id] || "";
        var img = '<img class="bk-cover-img" data-cover-book="' + esc(book.id) + '"' + (coverSrc ? ' src="' + esc(coverSrc) + '"' : " hidden") + ' alt="' + esc(title) + '" loading="lazy" onerror="this.remove()">';
        return gen + img;
    }

    /* ---------- Views & filters ---------- */
    var currentNav = "home";
    var navBeforeSearch = "home";
    var searchQuery = "";
    var searchInput = $("bk-search-input");
    var searchClear = $("bk-search-clear");
    var mobileSearchWrap = $("bk-mobile-search-wrap");
    var mobileSearchInput = $("bk-mobile-search-input");
    var mobileSearchClear = $("bk-mobile-search-clear");
    var mobileSearchBtn = $("bk-dock-search-btn");
    var mobileSearchClose = $("bk-mobile-search-close");
    var dockSearchEl = $("bk-dock-search");
    var dockWrapEl = $("bk-mobile-dock");
    var mobileSearchCloseAnim = null;

    /* 移动端键盘：visualViewport 缩小时把底栏抬到键盘上方 */
    var dockKbLift = 0;
    function syncDockKbLift() {
        if (!dockWrapEl) return;
        var vv = window.visualViewport, lift = 0;
        if (vv) {
            var overlap = window.innerHeight - vv.height - vv.offsetTop;
            if (overlap > 40) lift = Math.round(Math.min(overlap, 460));
        }
        if (lift === dockKbLift) return;
        dockKbLift = lift;
        if (lift > 0) dockWrapEl.style.setProperty("--bk-kb-lift", lift + "px");
        else dockWrapEl.style.removeProperty("--bk-kb-lift");
    }
    if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", syncDockKbLift);
        window.visualViewport.addEventListener("scroll", syncDockKbLift);
    }
    window.addEventListener("resize", syncDockKbLift);
    document.addEventListener("focusin", function (e) {
        if (e.target && e.target.id === "bk-mobile-search-input") { setTimeout(syncDockKbLift, 60); setTimeout(syncDockKbLift, 320); }
    });
    document.addEventListener("focusout", function (e) {
        if (e.target && e.target.id === "bk-mobile-search-input") { setTimeout(syncDockKbLift, 60); setTimeout(syncDockKbLift, 320); }
    });
    var moreSheet = $("bk-more-sheet");
    var moreBackdrop = $("bk-more-backdrop");
    var dockMoreBtn = $("bk-dock-more");
    var moreCloseBtn = $("bk-more-close");
    var navButtons = Array.prototype.slice.call(document.querySelectorAll("[data-bk-nav]"));
    var NAV_TITLES = { home: "主页", all: "全部", want: "欲读清单", finished: "已读完", reading: "在读", pdf: "PDF 文档", recent: "最近阅读" };
    var MORE_NAVS = { want: 1, finished: 1, pdf: 1, recent: 1 };

    function setNavActive(nav) {
        navButtons.forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-bk-nav") === nav); });
        if (dockMoreBtn) dockMoreBtn.classList.toggle("active", !!MORE_NAVS[nav]);
        if (typeof syncDockPill === "function") syncDockPill(true);
    }
    function setSearchFieldValue(v) {
        var val = String(v == null ? "" : v);
        if (searchInput && searchInput.value !== val) searchInput.value = val;
        if (mobileSearchInput && mobileSearchInput.value !== val) mobileSearchInput.value = val;
        if (searchClear) searchClear.hidden = !val;
        if (mobileSearchClear) mobileSearchClear.hidden = !val;
    }
    function performSearch(raw) {
        var val = String(raw == null ? "" : raw);
        setSearchFieldValue(val);
        var q = val.trim().toLowerCase();
        if (q) {
            if (!searchQuery) navBeforeSearch = currentNav;
            searchQuery = q;
            setNavActive("");
        } else {
            searchQuery = "";
            currentNav = navBeforeSearch || "home";
            setNavActive(currentNav);
        }
        renderAll();
    }
    function openMobileSearch() {
        if (!mobileSearchWrap) return;
        closeMoreSheet();
        if (mobileSearchCloseAnim) { var ca = mobileSearchCloseAnim; mobileSearchCloseAnim = null; try { ca.cancel(); } catch (e) {} }
        if (mobileSearchWrap._searchOpenAnim) { var oa = mobileSearchWrap._searchOpenAnim; mobileSearchWrap._searchOpenAnim = null; try { oa.cancel(); } catch (e) {} }
        mobileSearchWrap.style.width = ""; mobileSearchWrap.style.opacity = "";
        mobileSearchWrap.hidden = false;
        // Desktop: anchor the dock where it currently sits so the search button expands purely rightwards.
        if (dockWrapEl && dockNav && window.innerWidth > 900) {
            var dockLeft = dockNav.getBoundingClientRect().left;
            dockWrapEl.style.justifyContent = "flex-start";
            dockWrapEl.style.paddingLeft = Math.max(0, dockLeft).toFixed(1) + "px";
        }
        if (dockSearchEl) dockSearchEl.classList.add("is-open");
        if (dockWrapEl) dockWrapEl.classList.add("is-searching");
        if (mobileSearchBtn) { mobileSearchBtn.classList.add("is-active"); mobileSearchBtn.setAttribute("aria-expanded", "true"); }
        if (mobileSearchInput && searchInput) mobileSearchInput.value = searchInput.value;
        if (mobileSearchClear && mobileSearchInput) mobileSearchClear.hidden = !mobileSearchInput.value;
        if (typeof scanLiquidGlass === "function") scanLiquidGlass();
        var narrow = window.innerWidth <= 900;
        if (narrow && dockWrapEl) {
            var activeDockItem = dockActiveItem();
            var activeDockIdx = activeDockItem ? dockItems.indexOf(activeDockItem) : -1;
            if (activeDockIdx >= 0) {
                var oldDockW = activeDockItem.offsetWidth, oldDockLeft = activeDockItem.offsetLeft;
                if (!dockReduced) dockWrapEl.classList.add("bk-dock-morphing");
                dockMorphKey = currentNav || "";
                var nextW = dockItemSearchWidth();
                dockPillMorphTo(oldDockLeft + activeDockIdx * (nextW - oldDockW), nextW);
                dockMorphSettle(390);
            }
        } else if (typeof syncDockPill === "function") syncDockPill(false);
        if (mobileSearchWrap.animate && !dockReduced) {
            var targetW = mobileSearchWrap.getBoundingClientRect().width;
            if (targetW > 1) {
                var anim = mobileSearchWrap.animate([
                    { width: "54px", opacity: 0 },
                    { width: targetW + "px", opacity: 1 }
                ], { duration: 340, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
                mobileSearchWrap._searchOpenAnim = anim;
                anim.onfinish = function () {
                    if (mobileSearchWrap._searchOpenAnim === anim) { mobileSearchWrap._searchOpenAnim = null; try { anim.cancel(); } catch (e) {} }
                };
            }
        }
        setTimeout(function () {
            if (mobileSearchInput && mobileSearchWrap && !mobileSearchWrap.hidden) {
                try { mobileSearchInput.focus({ preventScroll: true }); mobileSearchInput.select(); } catch (e) { try { mobileSearchInput.focus(); } catch (e2) {} }
                syncDockKbLift();
            }
        }, 60);
    }
    function closeMobileSearch(clear) {
        if (!mobileSearchWrap || mobileSearchWrap.hidden) return;
        if (mobileSearchBtn) { mobileSearchBtn.classList.remove("is-active"); mobileSearchBtn.setAttribute("aria-expanded", "false"); }
        if (mobileSearchInput) { try { mobileSearchInput.blur(); } catch (e) {} }
        if (clear && (searchQuery || (mobileSearchInput && mobileSearchInput.value))) performSearch("");
        if (mobileSearchWrap._searchOpenAnim) { var oa = mobileSearchWrap._searchOpenAnim; mobileSearchWrap._searchOpenAnim = null; try { oa.cancel(); } catch (e) {} }
        if (mobileSearchCloseAnim) { var prev = mobileSearchCloseAnim; mobileSearchCloseAnim = null; try { prev.cancel(); } catch (e) {} }
        var narrow = window.innerWidth <= 900;
        var curW = mobileSearchWrap.getBoundingClientRect().width;
        if (narrow && dockWrapEl) {
            /* 先让底栏开始展开，和搜索框收起同时进行 */
            var activeDockItem = dockActiveItem();
            var activeDockIdx = activeDockItem ? dockItems.indexOf(activeDockItem) : -1;
            var oldDockW = activeDockItem ? activeDockItem.offsetWidth : 0;
            var oldDockLeft = activeDockItem ? activeDockItem.offsetLeft : 0;
            dockWrapEl.classList.remove("is-searching");
            if (activeDockIdx >= 0) {
                if (!dockReduced) dockWrapEl.classList.add("bk-dock-morphing");
                dockMorphKey = currentNav || "";
                var nextW = dockItemNormalWidth();
                dockPillMorphTo(oldDockLeft + activeDockIdx * (nextW - oldDockW), nextW);
                dockMorphSettle(420);
            }
        }
        var finish = function () {
            mobileSearchWrap.hidden = true;
            mobileSearchWrap.style.width = ""; mobileSearchWrap.style.opacity = "";
            if (dockSearchEl) dockSearchEl.classList.remove("is-open");
            if (dockWrapEl) {
                dockWrapEl.classList.remove("is-searching");
                dockWrapEl.style.justifyContent = "";
                dockWrapEl.style.paddingLeft = "";
            }
            if (!narrow && typeof syncDockPill === "function") syncDockPill(false);
        };
        if (mobileSearchWrap.animate && !dockReduced && curW > 1) {
            var a = mobileSearchWrap.animate([
                { width: curW + "px", opacity: 1 },
                { width: "54px", opacity: 0 }
            ], { duration: 190, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" });
            mobileSearchCloseAnim = a;
            var done = function () {
                if (mobileSearchCloseAnim !== a) return;
                mobileSearchCloseAnim = null;
                try { a.cancel(); } catch (e) {}
                finish();
            };
            a.onfinish = done;
            setTimeout(done, 240);
        } else {
            finish();
        }
    }
    var moreOpenAnim = null, moreCloseAnim = null, moreOrigin = null;
    function moreOriginFromDock() {
        if (!moreSheet) return { x: 0, y: 0 };
        var mr = moreSheet.getBoundingClientRect();
        var br = dockMoreBtn ? dockMoreBtn.getBoundingClientRect() : { left: window.innerWidth / 2 - 20, top: window.innerHeight - 44, width: 40, height: 40 };
        return { x: (br.left + br.width / 2) - mr.left, y: (br.top + br.height / 2) - mr.top };
    }
    function openMoreSheet() {
        if (!moreSheet) return;
        if (!moreSheet.hidden && !moreCloseAnim) return;
        closeMobileSearch(false);
        if (moreCloseAnim) { var prevClose = moreCloseAnim; moreCloseAnim = null; try { prevClose.cancel(); } catch (e) {} }
        moreSheet.hidden = false;
        if (moreBackdrop) moreBackdrop.hidden = false;
        document.body.style.overflow = "hidden";
        // Rebuild the hidden sheet's refraction filter synchronously so it always matches the current theme (spec/blur) from the first frame
        if (typeof lgApply === "function") lgApply(moreSheet);
        if (typeof scanLiquidGlass === "function") scanLiquidGlass();
        if (dockMoreBtn) { dockMoreBtn.classList.add("is-open"); dockMoreBtn.setAttribute("aria-expanded", "true"); }
        var o = moreOriginFromDock();
        moreOrigin = o;
        moreSheet.style.transformOrigin = o.x.toFixed(1) + "px " + o.y.toFixed(1) + "px";
        if (moreOpenAnim) { var prevOpen = moreOpenAnim; moreOpenAnim = null; try { prevOpen.cancel(); } catch (e) {} }
        if (dockReduced || !moreSheet.animate) { moreSheet.style.transform = "none"; moreSheet.style.opacity = "1"; return; }
        var anim = moreSheet.animate([
            { transform: "scale(0.06)", opacity: 0, borderRadius: "999px" },
            { transform: "scale(1)", opacity: 1, borderRadius: "30px" }
        ], { duration: 320, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "both" });
        moreOpenAnim = anim;
        anim.onfinish = function () {
            if (moreOpenAnim === anim) { moreOpenAnim = null; try { anim.cancel(); } catch (e) {} }
        };
        anim.oncancel = function () { if (moreOpenAnim === anim) moreOpenAnim = null; };
    }
    function closeMoreSheet(immediate) {
        if (!moreSheet || moreSheet.hidden) return;
        if (moreCloseAnim) return;
        if (dockMoreBtn) { dockMoreBtn.classList.remove("is-open"); dockMoreBtn.setAttribute("aria-expanded", "false"); }
        var finish = function () {
            var closing = moreCloseAnim;
            moreCloseAnim = null;
            moreSheet.hidden = true;
            if (moreBackdrop) moreBackdrop.hidden = true;
            moreSheet.style.transform = ""; moreSheet.style.opacity = ""; moreSheet.style.transformOrigin = "";
            if (closing) { try { closing.cancel(); } catch (e) {} }
            if (!sheetOpen() && !goalModalOpen() && !readerState.open) document.body.style.overflow = "";
        };
        if (moreOpenAnim) { var prevOpen = moreOpenAnim; moreOpenAnim = null; try { prevOpen.cancel(); } catch (e) {} }
        if (moreSheet.getAnimations) { var leftover = moreSheet.getAnimations(); for (var li = 0; li < leftover.length; li++) { try { leftover[li].cancel(); } catch (e) {} } }
        if (immediate === true || dockReduced || !moreSheet.animate) { finish(); return; }
        var o = moreOrigin || moreOriginFromDock();
        moreSheet.style.transformOrigin = o.x.toFixed(1) + "px " + o.y.toFixed(1) + "px";
        var anim = moreSheet.animate([
            { transform: "scale(1)", opacity: 1, borderRadius: "30px" },
            { transform: "scale(0.08)", opacity: 0, borderRadius: "999px" }
        ], { duration: 180, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "both" });
        moreCloseAnim = anim;
        anim.onfinish = function () { if (moreCloseAnim === anim) finish(); };
        setTimeout(function () { if (moreCloseAnim === anim) finish(); }, 260);
    }
    function navigate(nav) {
        setSearchFieldValue("");
        searchQuery = "";
        closeMoreSheet();
        if (mobileSearchWrap && !mobileSearchWrap.hidden) closeMobileSearch(false);
        currentNav = nav || "home";
        navBeforeSearch = currentNav;
        setNavActive(currentNav);
        renderAll();
        try { window.scrollTo({ top: 0, behavior: "instant" }); } catch (e) { window.scrollTo(0, 0); }
    }

    /* ---------- Liquid glass dock: spring pill, press-drag, SVG refraction ---------- */
    var dockNav = document.querySelector(".bk-mobile-dock");
    var dockPill = $("bk-dock-pill");
    var dockItems = dockNav ? Array.prototype.slice.call(dockNav.querySelectorAll(".bk-dock-item")) : [];
    var dockReduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    var dockPillState = {
        visible: false, placed: false, w: 0, h: 0, x: 0, y: 0, vx: 0, lift: 0, vlift: 0, sx: 1, vsx: 0, sy: 1, vsy: 0,
        homeX: 0, homeY: 0, raf: 0, last: 0, pressing: false, dragging: false, pointerId: null, pressItem: null, dropItem: null,
        startX: 0, startY: 0, dragX: 0, pressLift: 7, suppressClick: false
    };
    var dockRefractRaf = 0;

    function dockActiveItem() {
        if (!dockItems.length) return null;
        for (var i = 0; i < dockItems.length; i++) {
            if (dockItems[i].classList.contains("active")) return dockItems[i];
        }
        return null;
    }
    function measureDockPill() {
        var item = dockActiveItem(); if (!item || !dockNav || !dockPill) return null;
        var w = item.offsetWidth, h = item.offsetHeight;
        if (w < 2 || h < 2) return null;
        return { x: item.offsetLeft, y: item.offsetTop, w: w, h: h, item: item };
    }
    function applyDockPill() {
        if (!dockPill) return;
        var s = dockPillState; if (!s.w || !s.h) return;
        dockPill.style.width = s.w + "px";
        dockPill.style.height = s.h + "px";
        dockPill.style.transform = "translate3d(" + s.x.toFixed(2) + "px," + (s.y + s.lift).toFixed(2) + "px,0) scale(" + s.sx.toFixed(4) + "," + s.sy.toFixed(4) + ")";
    }
    function dockSpringStep(cur, vel, target, k, d, h) {
        var a = -k * (cur - target) - d * vel;
        vel += a * h;
        cur += vel * h;
        return [cur, vel];
    }
    function dockPillSettle() {
        var s = dockPillState;
        return !s.pressing && !s.dragging &&
            Math.abs(s.x - s.homeX) < 0.12 && Math.abs(s.vx) < 0.8 &&
            Math.abs(s.lift) < 0.12 && Math.abs(s.vlift) < 0.8 &&
            Math.abs(s.sx - 1) < 0.0015 && Math.abs(s.vsx) < 0.02 &&
            Math.abs(s.sy - 1) < 0.0015 && Math.abs(s.vsy) < 0.02;
    }
    function dockPillSnap() {
        var s = dockPillState;
        s.x = s.homeX; s.vx = 0; s.lift = 0; s.vlift = 0; s.sx = 1; s.vsx = 0; s.sy = 1; s.vsy = 0;
        applyDockPill();
        if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; }
        s.last = 0;
    }
    function dockPillTick(now) {
        var s = dockPillState;
        if (!s.visible) { s.raf = 0; s.last = 0; return; }
        if (dockPillSettle()) {
            s.raf = 0; s.last = 0;
            s.x = s.homeX; s.vx = 0; s.lift = 0; s.vlift = 0; s.sx = 1; s.vsx = 0; s.sy = 1; s.vsy = 0;
            applyDockPill(); return;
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
            var r = dockSpringStep(s.x, s.vx, tx, kx, dx, h); s.x = r[0]; s.vx = r[1];
            r = dockSpringStep(s.lift, s.vlift, tlift, 330, 14, h); s.lift = r[0]; s.vlift = r[1];
            r = dockSpringStep(s.sx, s.vsx, tsx, ks, ds, h); s.sx = r[0]; s.vsx = r[1];
            r = dockSpringStep(s.sy, s.vsy, tsy, ks, ds, h); s.sy = r[0]; s.vsy = r[1];
        }
        applyDockPill();
        s.raf = requestAnimationFrame(dockPillTick);
    }
    function startDockPillLoop() {
        var s = dockPillState;
        if (!s.visible || !dockPill) return;
        if (dockReduced) { dockPillSnap(); return; }
        if (!s.raf) { s.last = 0; s.raf = requestAnimationFrame(dockPillTick); }
    }
    function syncDockPill(bounce) {
        if (!dockPill || !dockNav) return;
        if (dockWrapEl && dockWrapEl.classList.contains("bk-dock-morphing")) return;
        var s = dockPillState;
        var m = measureDockPill();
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
            applyDockPill();
            if (s.placed && !dockReduced) {
                s.vsx = 0.7; s.vsy = 0.7; s.vlift = -22; startDockPillLoop();
            }
            s.placed = true;
            return;
        }
        if (s.dragging || s.pressing) { applyDockPill(); return; }
        if (sizeChanged && !bounce) {
            s.x = m.x; s.vx = 0; dockPillSnap(); return;
        }
        if (bounce && !dockReduced) {
            var dir = m.x >= s.x ? 1 : -1;
            s.vx += dir * 130;
            s.vsx += 1.85; s.vsy += 1.85; s.vlift -= 46;
        }
        if (sizeChanged) { s.x = m.x; s.vx = 0; }
        startDockPillLoop();
    }
    /* 移动端搜索展开 / 收起：镜片跟着弹簧移到新位置并同步收窄（CSS 过渡宽度） */
    function dockItemSearchWidth() {
        var vw = window.innerWidth || document.documentElement.clientWidth || 390;
        return vw <= 340 ? 34 : (vw <= 380 ? 38 : 40);
    }
    function dockItemNormalWidth() {
        var vw = window.innerWidth || document.documentElement.clientWidth || 390;
        return vw <= 340 ? 52 : (vw <= 380 ? 58 : 68);
    }
    function dockPillMorphTo(targetLeft, targetW) {
        var s = dockPillState;
        if (!dockPill || !s.visible || dockReduced) return;
        s.homeX = targetLeft;
        s.w = targetW;
        applyDockPill();
        if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; }
        s.last = 0;
        startDockPillLoop();
    }
    var dockMorphTimer = 0, dockMorphSeq = 0, dockMorphKey = "";
    function dockPillResync(bounce) {
        var s = dockPillState;
        var m = measureDockPill();
        if (!m) { syncDockPill(false); return; }
        if (bounce && !dockReduced && s.visible && !s.pressing && !s.dragging) {
            s.w = m.w; s.h = m.h; s.y = m.y; s.homeY = m.y; s.homeX = m.x; s.pressLift = 0;
            applyDockPill();
            if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; }
            s.last = 0;
            startDockPillLoop();
        } else {
            syncDockPill(false);
        }
    }
    function dockMorphSettle(delay) {
        var seq = ++dockMorphSeq;
        if (dockMorphTimer) clearTimeout(dockMorphTimer);
        dockMorphTimer = setTimeout(function () {
            dockMorphTimer = 0;
            if (seq !== dockMorphSeq) return;
            if (dockWrapEl) dockWrapEl.classList.remove("bk-dock-morphing");
            var changed = dockMorphKey !== currentNav;
            dockMorphKey = "";
            dockPillResync(changed);
            updateDockRefraction();
        }, delay);
    }
    function setDockDropHighlight(target) {
        var s = dockPillState;
        s.dropItem = target && target !== s.pressItem ? target : null;
        dockItems.forEach(function (it) {
            var on = it === s.dropItem;
            it.classList.toggle("is-drop", on);
            it.classList.toggle("is-pill-over", on);
        });
    }
    function setDockDragX(clientX) {
        var s = dockPillState; if (!dockNav) return;
        var r = dockNav.getBoundingClientRect();
        var bx = parseFloat(getComputedStyle(dockNav).borderLeftWidth) || 0;
        var maxX = Math.max(0, r.width - bx * 2 - s.w);
        s.dragX = Math.max(0, Math.min(maxX, clientX - r.left - bx - s.w / 2));
    }
    function nearestDockItem(clientX) {
        var best = null, bestD = Infinity;
        dockItems.forEach(function (it) {
            var r = it.getBoundingClientRect();
            var d = Math.abs(clientX - (r.left + r.width / 2));
            if (d < bestD) { bestD = d; best = it; }
        });
        return best;
    }
    function endDockPointer(e, cancelled) {
        var s = dockPillState;
        if (!s.pressing || (e && e.pointerId !== undefined && s.pointerId !== null && e.pointerId !== s.pointerId)) return;
        var wasDragging = s.dragging, dropItem = s.dropItem, pressItem = s.pressItem, pid = s.pointerId;
        if (wasDragging && !cancelled && e && dockNav) {
            var dr = dockNav.getBoundingClientRect();
            if (e.clientY < dr.top - 36 || e.clientY > dr.bottom + 36 || e.clientX < dr.left - 24 || e.clientX > dr.right + 24) dropItem = null;
        }
        s.pressing = false; s.dragging = false; s.pointerId = null; s.pressItem = null; s.dropItem = null;
        if (dockPill) dockPill.classList.remove("is-pressed", "is-dragging");
        if (dockNav) dockNav.classList.remove("is-dragging");
        dockItems.forEach(function (it) { it.classList.remove("is-drop", "is-pill-over"); });
        if (pressItem && pid !== null) { try { pressItem.releasePointerCapture(pid); } catch (err) {} }
        if (wasDragging && !cancelled) {
            s.suppressClick = true;
            setTimeout(function () { s.suppressClick = false; }, 420);
            if (dropItem && dropItem !== pressItem) {
                if (dropItem === dockMoreBtn) {
                    syncDockPill(false);
                    setTimeout(function () { openMoreSheet(); }, 10);
                } else {
                    var nav = dropItem.getAttribute("data-bk-nav");
                    if (nav) navigate(nav); else syncDockPill(false);
                }
            } else {
                syncDockPill(false);
            }
        } else {
            syncDockPill(false);
        }
        startDockPillLoop();
    }
    function bindDockPointer() {
        if (!dockNav || !dockPill) return;
        dockNav.addEventListener("click", function (e) {
            if (!dockPillState.suppressClick) return;
            e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
            dockPillState.suppressClick = false;
        }, true);
        dockNav.addEventListener("pointerdown", function (e) {
            if (e.pointerType === "mouse" && e.button !== 0) return;
            var item = e.target && e.target.closest ? e.target.closest(".bk-dock-item") : null;
            if (!item || !dockNav.contains(item)) return;
            if (!item.classList.contains("active")) return;
            var s = dockPillState;
            if (s.pressing || s.dragging) return;
            if (!s.visible) syncDockPill(false);
            s.pressing = true; s.dragging = false; s.pointerId = e.pointerId; s.pressItem = item; s.dropItem = null;
            s.startX = e.clientX; s.startY = e.clientY; s.dragX = s.homeX;
            dockPill.classList.add("is-pressed");
            try { item.setPointerCapture(e.pointerId); } catch (err) {}
            startDockPillLoop();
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
            setDockDragX(e.clientX);
            setDockDropHighlight(nearestDockItem(e.clientX));
            startDockPillLoop();
        }, { passive: false });
        window.addEventListener("pointerup", function (e) { endDockPointer(e, false); });
        window.addEventListener("pointercancel", function (e) { endDockPointer(e, true); });
        window.addEventListener("blur", function () { if (dockPillState.pressing) endDockPointer(null, true); });
    }

    function dockSvgEl(name, attrs) {
        var el = document.createElementNS("http://www.w3.org/2000/svg", name);
        Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
        return el;
    }
    function dockRefractionProfile(thickness, bezel, ior, samples) {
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
    function dockDisplacementMap(w, h, radius, bezel, profile, maxDisp, res) {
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
                var bi = Math.min(typeof fromSide === "number" ? ((fromSide / bezel) * S) | 0 : 0, S - 1);
                if (bi < 0) bi = 0;
                var disp = profile[bi] || 0;
                var idx = (y1 * mw + x1) * 4;
                d[idx] = Math.max(0, Math.min(255, (128 + (-(x / dist) * disp / maxDisp) * 127 * op + 0.5) | 0));
                d[idx + 1] = Math.max(0, Math.min(255, (128 + (-(y / dist) * disp / maxDisp) * 127 * op + 0.5) | 0));
            }
        }
        ctx.putImageData(img, 0, 0);
        return c.toDataURL();
    }
    function isChromiumEngine() {
        var ua = navigator.userAgent || "";
        return /Chrome|Chromium|Edg\//.test(ua) && !/CriOS|FxiOS|Firefox/.test(ua);
    }
    function lgSpecularMap(w, h, radius, bezel, res) {
        res = res || 1;
        var mw = Math.max(8, Math.round(w * res)), mh = Math.max(8, Math.round(h * res));
        var c = document.createElement("canvas"); c.width = mw; c.height = mh;
        var ctx = c.getContext("2d"); var img = ctx.createImageData(mw, mh); var d = img.data;
        d.fill(0);
        var r = radius, rSq = r * r, r1Sq = (r + 1) * (r + 1), rBSq = Math.max(r - bezel, 0) * Math.max(r - bezel, 0);
        var wB = w - r * 2, hB = h - r * 2;
        // Directional key light from top-left; only the lit side gets one soft specular arc (no double rim)
        var lx = -0.6, ly = 0.8;
        for (var y1 = 0; y1 < mh; y1++) {
            for (var x1 = 0; x1 < mw; x1++) {
                var px = (x1 + 0.5) / res, py = (y1 + 0.5) / res;
                var x = px < r ? px - r : px >= w - r ? px - r - wB : 0;
                var y = py < r ? py - r : py >= h - r ? py - r - hB : 0;
                var dSq = x * x + y * y;
                if (dSq > r1Sq || dSq < rBSq) continue;
                var dist = Math.sqrt(dSq);
                if (dist === 0) continue;
                var fromSide = r - dist;
                if (fromSide < 0 || fromSide > bezel) continue;
                var op = dSq < rSq ? 1 : 1 - (dist - Math.sqrt(rSq)) / (Math.sqrt(r1Sq) - Math.sqrt(rSq));
                if (op <= 0) continue;
                var cos = x / dist, sin = -y / dist;
                var dot = Math.max(0, cos * lx + sin * ly);
                if (dot <= 0.001) continue;
                var dn = fromSide / bezel;
                // single highlight band hugging the outer edge, fading inward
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
    function lgBuildFilter(filterEl, w, h, radius, opts) {
        opts = opts || {};
        var half = Math.min(w, h) / 2;
        var bezel = opts.bezel != null ? opts.bezel : Math.round(Math.min(w, h) * 0.16);
        bezel = Math.max(1, Math.min(bezel, Math.max(1, radius - 1), Math.max(1, half - 1)));
        var thickness = opts.thickness || bezel * 1.35;
        var profile = dockRefractionProfile(thickness, bezel, opts.ior || 1.5, 96);
        var maxDisp = 1;
        for (var i = 0; i < profile.length; i++) maxDisp = Math.max(maxDisp, Math.abs(profile[i]));
        var res = opts.res || Math.max(0.4, Math.min(1, 520 / Math.max(w, h)));
        var mapUrl = dockDisplacementMap(w, h, radius, bezel, profile, maxDisp, res);
        var specUrl = lgSpecularMap(w, h, radius, Math.max(bezel * 1.6, 4), res);
        var blur = opts.blur != null ? opts.blur : 0.35;
        filterEl.setAttribute("x", "0"); filterEl.setAttribute("y", "0");
        filterEl.setAttribute("width", String(w)); filterEl.setAttribute("height", String(h));
        filterEl.setAttribute("filterUnits", "userSpaceOnUse");
        filterEl.setAttribute("color-interpolation-filters", "sRGB");
        while (filterEl.firstChild) filterEl.removeChild(filterEl.firstChild);
        var source = "SourceGraphic";
        if (blur > 0.05) {
            filterEl.appendChild(dockSvgEl("feGaussianBlur", { "in": "SourceGraphic", stdDeviation: String(blur), result: "soft" }));
            source = "soft";
        }
        filterEl.appendChild(dockSvgEl("feImage", { href: mapUrl, x: "0", y: "0", width: String(w), height: String(h), preserveAspectRatio: "none", result: "map" }));
        filterEl.appendChild(dockSvgEl("feDisplacementMap", { "in": source, in2: "map", scale: (maxDisp * (opts.scale || 1)).toFixed(2), xChannelSelector: "R", yChannelSelector: "G", result: "refracted" }));
        filterEl.appendChild(dockSvgEl("feImage", { href: specUrl, x: "0", y: "0", width: String(w), height: String(h), preserveAspectRatio: "none", result: "spec" }));
        var darkTheme = document.documentElement.getAttribute("data-theme") === "dark";
        // Dark mode: no white specular arc at all (keeps the same filter graph so theme switches stay cheap)
        var specFactor = darkTheme ? 0 : 1;
        var transfer = dockSvgEl("feComponentTransfer", { "in": "spec", result: "spec_faded" });
        transfer.appendChild(dockSvgEl("feFuncA", { type: "linear", slope: String((opts.specOpacity != null ? opts.specOpacity : 0.24) * specFactor) }));
        filterEl.appendChild(transfer);
        filterEl.appendChild(dockSvgEl("feBlend", { "in": "spec_faded", in2: "refracted", mode: "screen", result: "final" }));
    }

    var lgDefsEl = document.querySelector(".bk-dock-filter-svg defs");
    var lgCanRefract = isChromiumEngine() && !!lgDefsEl;
    function bkGlassBlurMode() { return !!(window.CheGlass && window.CheGlass.isBlur()); }
    var lgSeq = 0, lgRaf = 0, lgQueue = [];
    var lgTargets = [
        { sel: ".bk-goal-card", opts: { bezel: 34, blur: 0.5, scale: 1.0, res: 0.5, specOpacity: 0.24, filter: "saturate(1.12)" } },
        { sel: ".bk-ring-center", opts: { bezel: 18, blur: 0.25, scale: 1.0, specOpacity: 0.2, filter: "saturate(1.12)" } },
        { sel: ".bk-status", opts: { bezel: 12, blur: 0.2, specOpacity: 0.2, filter: "saturate(1.1)" } },
        { sel: ".bk-pill", opts: { bezel: 8, blur: 0.15, specOpacity: 0.18, filter: "saturate(1.1)" } },
        { sel: ".bk-cont-card", opts: { bezel: 16, blur: 0.3, specOpacity: 0.2, filter: "saturate(1.12)" } },
        { sel: ".bk-small-btn", opts: { bezel: 9, blur: 0.15, specOpacity: 0.2, filter: "saturate(1.12)" } },
        { sel: ".bk-sheet", opts: { bezel: 22, blur: 0.5, specOpacity: 0.22, filter: "saturate(1.1)" } },
        { sel: ".bk-more-sheet", opts: { bezel: 24, blur: 20, specOpacity: 0.22, filter: "saturate(1.25)" } },
        { sel: ".bk-mobile-search-box", opts: { bezel: 16, blur: 0.35, specOpacity: 0.22, filter: "saturate(1.1)" } },
        { sel: ".bk-dock-search-btn", opts: { bezel: 12, blur: 0.3, specOpacity: 0.24, radius: "h", filter: "saturate(1.12)" } },
        { sel: ".bk-btn", opts: { bezel: 8, blur: 0.15, specOpacity: 0.18, filter: "saturate(1.1)" } }
    ];
    function lgOptsFor(el) {
        for (var i = 0; i < lgTargets.length; i++) {
            var t = lgTargets[i];
            if (el.matches && el.matches(t.sel)) return t.opts;
        }
        return null;
    }
    function lgApply(el) {
        if (!lgCanRefract || bkGlassBlurMode() || !el) return;
        var opts = lgOptsFor(el); if (!opts) return;
        var w = el.offsetWidth, h = el.offsetHeight;
        if (w < 6 || h < 6) return;
        var cs = getComputedStyle(el);
        var radius;
        if (opts.radius === "h") radius = h / 2;
        else {
            var br = cs.borderTopLeftRadius || "0px";
            radius = br.indexOf("%") >= 0 ? Math.min(w, h) * (parseFloat(br) / 100) : (parseFloat(br) || 0);
        }
        radius = Math.max(0, Math.min(radius, w / 2, h / 2));
        if (radius < 2) return;
        var key = w + "x" + h + "r" + Math.round(radius);
        if (el.dataset.bkLgKey === key && el.style.getPropertyValue("--bk-lg-filter")) return;
        var id = el.dataset.bkLgId;
        if (!id) { id = "bkLgFilter" + (++lgSeq); el.dataset.bkLgId = id; }
        var filter = document.getElementById(id);
        if (!filter) { filter = dockSvgEl("filter", { id: id }); lgDefsEl.appendChild(filter); }
        lgBuildFilter(filter, w, h, radius, opts);
        el.dataset.bkLgKey = key;
        el.style.setProperty("--bk-lg-filter", 'url("#' + id + '") ' + (opts.filter || "saturate(1.16)"));
        el.classList.add("bk-lg-refract");
    }
    function lgFlush() {
        lgRaf = 0; var q = lgQueue; lgQueue = [];
        for (var i = 0; i < q.length; i++) lgApply(q[i]);
    }
    function lgSchedule(el) {
        if (lgQueue.indexOf(el) === -1) lgQueue.push(el);
        if (!lgRaf) lgRaf = requestAnimationFrame(lgFlush);
    }
    var lgObserver = (window.ResizeObserver ? new ResizeObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) lgSchedule(entries[i].target);
    }) : null);
    function scanLiquidGlass() {
        if (!lgCanRefract || bkGlassBlurMode()) return;
        for (var i = 0; i < lgTargets.length; i++) {
            var t = lgTargets[i];
            var els = document.querySelectorAll(t.sel);
            for (var j = 0; j < els.length; j++) {
                var el = els[j];
                if (el.dataset.bkLgBound) continue;
                el.dataset.bkLgBound = "1";
                if (lgObserver) lgObserver.observe(el);
                lgApply(el);
            }
        }
    }
    function updateDockRefraction() {
        if (!dockNav) return;
        if (bkGlassBlurMode()) { try { shell.classList.remove("bk-dock-refract"); } catch (e) {} if (dockPill) dockPill.style.removeProperty("--bk-pill-filter"); return; }
        var filter = document.getElementById("bkDockFilter"); if (!filter) return;
        if (!isChromiumEngine()) return;
        var w = dockNav.offsetWidth, h = dockNav.offsetHeight;
        if (w < 20 || h < 10) return;
        var key = w + "x" + h;
        if (filter.getAttribute("data-size") !== key) {
            var bezel = Math.max(4, Math.min(18, Math.round(h * 0.18)));
            lgBuildFilter(filter, w, h, Math.floor(h / 2), { bezel: bezel, thickness: bezel * 1.35, ior: 1.5, blur: 0.5, scale: 1.0, specOpacity: 0.26, res: Math.min(1, 480 / Math.max(w, h)) });
            filter.setAttribute("data-size", key);
        }
        shell.classList.add("bk-dock-refract");
        if (dockPill && lgDefsEl) {
            var m = measureDockPill();
            if (m) {
                var pf = document.getElementById("bkPillFilter");
                if (!pf) { pf = dockSvgEl("filter", { id: "bkPillFilter" }); lgDefsEl.appendChild(pf); }
                var pkey = m.w + "x" + m.h;
                if (pf.getAttribute("data-size") !== pkey) {
                    var pb = Math.max(7, Math.min(15, Math.round(m.h * 0.25)));
                    lgBuildFilter(pf, m.w, m.h, Math.floor(m.h / 2), { bezel: pb, thickness: pb * 1.7, ior: 1.75, blur: 0.15, scale: 1.3, specOpacity: 0.34, res: 1 });
                    pf.setAttribute("data-size", pkey);
                }
                dockPill.style.setProperty("--bk-pill-filter", 'url("#bkPillFilter") saturate(1.22) brightness(1.04)');
            }
        }
    }

    function matchesSearch(book, q) {
        var hay = [book.title, book.author, book.description, book.category, book.fileName, (book.tags || []).join(" ")].join(" ").toLowerCase();
        return hay.indexOf(q) !== -1;
    }
    function filterBooks(nav) {
        if (nav === "all" || nav === "pdf") return books.slice();
        if (nav === "want") return books.filter(function (b) { var s = getBookState(b.id); return s.want && !s.finished; });
        if (nav === "finished") return books.filter(function (b) { return getBookState(b.id).finished; });
        if (nav === "reading") return books.filter(function (b) { var s = getBookState(b.id); return !s.finished && s.progress > 0.001; });
        if (nav === "recent") return books.filter(function (b) { return getBookState(b.id).updatedAt > 0; }).sort(function (a, b) { return getBookState(b.id).updatedAt - getBookState(a.id).updatedAt; });
        return books.slice();
    }

    function updateCounts() {
        var want = 0, fin = 0, read = 0, recent = 0;
        books.forEach(function (b) {
            var s = getBookState(b.id);
            if (s.want && !s.finished) want++;
            if (s.finished) fin++;
            if (!s.finished && s.progress > 0.001) read++;
            if (s.updatedAt > 0) recent++;
        });
        if ($("bk-count-all")) $("bk-count-all").textContent = String(books.length);
        if ($("bk-count-want")) $("bk-count-want").textContent = String(want);
        if ($("bk-count-finished")) $("bk-count-finished").textContent = String(fin);
        if ($("bk-count-reading")) $("bk-count-reading").textContent = String(read);
        if ($("bk-count-pdf")) $("bk-count-pdf").textContent = String(books.length);
        var counts = { all: books.length, want: want, finished: fin, reading: read, pdf: books.length, recent: recent };
        Object.keys(counts).forEach(function (key) {
            Array.prototype.forEach.call(document.querySelectorAll('[data-bk-count="' + key + '"]'), function (el) { el.textContent = String(counts[key]); });
        });
        if ($("bk-total-pill")) $("bk-total-pill").textContent = "共 " + books.length + " 本书";
    }

    function bookFootHTML(book) {
        var st = getBookState(book.id);
        var pct = Math.round((st.progress || 0) * 100);
        var prog;
        if (st.finished) prog = '<span class="bk-book-done"><i class="fa-solid fa-circle-check"></i> 已读完</span>';
        else if (pct > 0) prog = '<span class="bk-book-progress"><span class="bk-book-bar"><span style="width:' + pct + '%"></span></span><span class="bk-book-progress-text">' + pct + '%</span></span>';
        else prog = '<span class="bk-book-new">新增</span>';
        return prog + '<button class="bk-book-menu" type="button" data-bk-menu="' + esc(book.id) + '" aria-label="更多操作" title="更多操作">⋯</button>';
    }
    function bookCardHTML(book) {
        var metaSub = esc(book.author || "佚名") + (book.category ? ' · ' + esc(book.category) : "");
        return '<article class="bk-book" data-book-id="' + esc(book.id) + '">' +
            '<button class="bk-book-cover-btn" type="button" data-bk-open="' + esc(book.id) + '" aria-label="阅读《' + esc(book.title) + '》" title="' + esc(book.title) + '">' +
            '<span class="bk-cover">' + coverHTML(book) + '</span></button>' +
            '<div class="bk-book-info">' +
            '<button class="bk-book-title-btn" type="button" data-bk-open="' + esc(book.id) + '" title="' + esc(book.title) + '">' + esc(book.title) + '</button>' +
            '<span class="bk-book-author" title="' + metaSub + '">' + metaSub + '</span>' +
            '</div>' +
            '<div class="bk-book-foot">' + bookFootHTML(book) + '</div></article>';
    }
    function continueCardHTML(book) {
        var st = getBookState(book.id);
        var pct = Math.round((st.progress || 0) * 100);
        var detail = st.finished ? "已读完" : (pct > 0 ? pct + "%" + (st.total ? " · " + (st.page || 1) + " / " + st.total + " 页" : " · 继续阅读") : "刚刚加入书库");
        return '<button class="bk-cont-card" type="button" data-bk-open="' + esc(book.id) + '">' +
            '<span class="bk-cont-cover">' + coverHTML(book) + '</span>' +
            '<span class="bk-cont-info">' +
            '<span class="bk-cont-title">' + esc(book.title) + '</span>' +
            '<span class="bk-cont-author">' + esc(book.author || "佚名") + '</span>' +
            '<span class="bk-cont-progress">' + esc(detail) + '</span>' +
            '</span></button>';
    }

    function renderHomeStats() {
        var today = state.daily[todayKey()] || 0;
        var goalMin = state.goal || 30;
        var goalSec = goalMin * 60;
        var remain = Math.max(0, goalSec - today);
        var dot = $("bk-status-dot"), nowText = $("bk-now-text");
        if (dot) dot.className = "bk-status-dot" + (today <= 0 ? "" : (remain > 0 ? " is-active" : " is-done"));
        if (nowText) {
            if (today <= 0) nowText.textContent = "今天还没有开始阅读 · 选一本书开始吧";
            else if (remain > 0) nowText.textContent = "今日阅读进度 · 已读 " + fmtDuration(today) + "，还剩 " + fmtDuration(remain);
            else nowText.textContent = "今日阅读目标已达成 · 已读 " + fmtDuration(today);
        }
        var ring = $("bk-ring-fg");
        if (ring) {
            var C = 2 * Math.PI * 86;
            var ratio = Math.min(1, today / goalSec);
            ring.style.strokeDasharray = C.toFixed(3);
            ring.style.strokeDashoffset = (C * (1 - ratio)).toFixed(3);
        }
        if ($("bk-ring-time")) $("bk-ring-time").textContent = fmtClock(today);
        if ($("bk-ring-goal")) $("bk-ring-goal").textContent = "目标 " + goalMin + " 分钟";
    }

    function renderHome(silent) {
        renderHomeStats();
        var cont = $("bk-continue"), row = $("bk-continue-row");
        var recent = books.filter(function (b) { return getBookState(b.id).updatedAt > 0; })
            .sort(function (a, b) { return getBookState(b.id).updatedAt - getBookState(a.id).updatedAt; });
        if (cont && row) {
            if (recent.length) {
                cont.hidden = false;
                row.classList.toggle("bk-silent-anim", Boolean(silent));
                row.innerHTML = recent.slice(0, 8).map(continueCardHTML).join("");
                if ($("bk-continue-note")) $("bk-continue-note").textContent = "共 " + recent.length + " 本";
            } else {
                cont.hidden = true;
                row.innerHTML = "";
            }
        }
        var grid = $("bk-home-grid"), empty = $("bk-home-empty");
        if (grid) {
            grid.classList.toggle("bk-silent-anim", Boolean(silent));
            grid.innerHTML = books.slice(0, 8).map(bookCardHTML).join("");
        }
        if (empty) {
            if (books.length) { empty.hidden = true; }
            else {
                empty.hidden = false;
                var bookIcon = '<div class="bk-empty-icon"><svg class="bk-empty-svg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 4.5A1.5 1.5 0 0 1 5 3h4.2A1.8 1.8 0 0 1 11 4.8V16a1.6 1.6 0 0 0-1.6-1.4H5a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M16.5 4.5A1.5 1.5 0 0 0 15 3h-4.2A1.8 1.8 0 0 0 9 4.8V16a1.6 1.6 0 0 1 1.6-1.4H15a1.5 1.5 0 0 0 1.5-1.5z"/></svg></div>';
                if (booksStatus === "loading") empty.innerHTML = bookIcon + '<p>正在加载书库…</p>';
                else if (booksStatus === "error") empty.innerHTML = '<div class="bk-empty-icon"><i class="fa-solid fa-triangle-exclamation" style="font-size:26px"></i></div><p>书库暂时无法加载，请稍后重试</p><button class="bk-retry" type="button" data-bk-retry>重新加载</button>';
                else empty.innerHTML = bookIcon + '<p>书库正在整理中，来投稿第一本书吧。</p><a class="bk-retry" href="/submit-book/">投稿书籍</a>';
            }
        }
        if (typeof scanLiquidGlass === "function") scanLiquidGlass();
    }

    function renderCollection(nav, isSearch, silent) {
        var titleEl = $("bk-collection-title"), subEl = $("bk-collection-sub"), grid = $("bk-collection-grid"), empty = $("bk-collection-empty"), emptyText = $("bk-collection-empty-text");
        var list, title, sub, emptyMsg;
        if (isSearch) {
            list = books.filter(function (b) { return matchesSearch(b, searchQuery); });
            title = "搜索结果";
            sub = "找到 " + list.length + " 本与「" + searchQuery + "」相关的书籍";
            emptyMsg = "没有找到相关书籍，换个关键词试试。";
        } else {
            title = NAV_TITLES[nav] || "全部";
            list = filterBooks(nav);
            sub = "共 " + list.length + " 本";
            if (nav === "want") { sub = "共 " + list.length + " 本 · 想读的书先放在这里"; emptyMsg = "欲读清单还是空的，可以点书籍右下角的 ⋯ 加入欲读清单。"; }
            else if (nav === "finished") { sub = "共 " + list.length + " 本 · 每一本读完的书都值得纪念"; emptyMsg = "还没有读完的书，继续加油。"; }
            else if (nav === "reading") { sub = "共 " + list.length + " 本 · 正在阅读中的书"; emptyMsg = "还没有在读的书，挑一本开始吧。"; }
            else if (nav === "recent") { sub = "共 " + list.length + " 本 · 按最近阅读排序"; emptyMsg = "还没有阅读记录。"; }
            else if (nav === "pdf") { sub = "共 " + list.length + " 本 · 全部为 PDF 文档"; emptyMsg = "书库正在整理中，站长上传 PDF 书籍后会显示在这里。"; }
            else { sub = "共 " + list.length + " 本 · 按上传时间排列"; emptyMsg = "书库正在整理中，站长上传 PDF 书籍后会显示在这里。"; }
        }
        if ($("bk-page-title")) $("bk-page-title").textContent = title;
        if (subEl) subEl.textContent = sub;
        if (grid) {
            grid.innerHTML = list.map(bookCardHTML).join("");
            grid.classList.toggle("bk-silent-anim", Boolean(silent));
        }
        if (empty && emptyText) {
            empty.hidden = list.length > 0;
            emptyText.textContent = emptyMsg;
        }
        if (typeof scanLiquidGlass === "function") scanLiquidGlass();
    }
    function refreshAfterReader() {
        updateCounts();
        var homeGrid = $("bk-home-grid");
        if (homeGrid) homeGrid.classList.add("bk-silent-anim");
        Array.prototype.forEach.call(document.querySelectorAll(".bk-book"), function (card) {
            var id = card.getAttribute("data-book-id"), book = bookById[id]; if (!book) return;
            var foot = card.querySelector(".bk-book-foot"); if (foot) foot.innerHTML = bookFootHTML(book);
        });
        var cont = $("bk-continue"), row = $("bk-continue-row");
        var recent = books.filter(function (b) { return getBookState(b.id).updatedAt > 0; })
            .sort(function (a, b) { return getBookState(b.id).updatedAt - getBookState(a.id).updatedAt; });
        if (cont && row) {
            if (recent.length) {
                cont.hidden = false;
                row.innerHTML = recent.slice(0, 8).map(continueCardHTML).join("");
                row.classList.add("bk-silent-anim");
                if ($("bk-continue-note")) $("bk-continue-note").textContent = "共 " + recent.length + " 本";
            } else {
                cont.hidden = true;
                row.innerHTML = "";
            }
        }
        renderHomeStats();
        if (searchQuery) renderCollection(null, true, true);
        else if (currentNav !== "home") renderCollection(currentNav, false, true);
        if (typeof scanLiquidGlass === "function") scanLiquidGlass();
    }

    var lastViewMarker = "";
    function playViewEnter(viewEl, marker) {
        if (!viewEl) return;
        if (lastViewMarker === marker) return;
        lastViewMarker = marker;
        viewEl.classList.remove("bk-view-enter");
        void viewEl.offsetWidth;
        viewEl.classList.add("bk-view-enter");
    }
    function renderAll() {
        updateCounts();
        var titleEl = $("bk-page-title"), homeView = $("bk-view-home"), colView = $("bk-view-collection"), pill = $("bk-total-pill");
        var isSearch = Boolean(searchQuery);
        var fromSearch = lastViewMarker === "search";
        if (isSearch) {
            if (homeView) { homeView.hidden = true; homeView.classList.remove("bk-view-enter"); }
            if (colView) colView.hidden = false;
            if (pill) pill.hidden = false;
            renderCollection(null, true, true);
            if (!fromSearch) playViewEnter(colView, "search");
            return;
        }
        if (currentNav === "home") {
            if (colView) { colView.hidden = true; colView.classList.remove("bk-view-enter"); }
            if (homeView) homeView.hidden = false;
            if (titleEl) titleEl.textContent = "主页";
            if (pill) pill.hidden = false;
            if (fromSearch) {
                // Closing search returns to the page that was already rendered underneath: no entrance replay / flicker.
                lastViewMarker = "home";
                if (homeView) homeView.classList.remove("bk-view-enter");
                renderHome(true);
            } else {
                renderHome(false);
                playViewEnter(homeView, "home");
            }
        } else {
            if (homeView) { homeView.hidden = true; homeView.classList.remove("bk-view-enter"); }
            if (colView) colView.hidden = false;
            if (pill) pill.hidden = false;
            if (fromSearch) {
                lastViewMarker = "nav:" + currentNav;
                if (colView) colView.classList.remove("bk-view-enter");
                renderCollection(currentNav, false, true);
            } else {
                renderCollection(currentNav, false);
                playViewEnter(colView, "nav:" + currentNav);
            }
        }
    }

    /* ---------- Book info sheet ---------- */
    var sheet = $("bk-sheet"), sheetScrim = $("bk-sheet-scrim"), sheetBody = $("bk-sheet-body");
    var sheetBookId = "", sheetOpenAnim = null, sheetCloseAnim = null, sheetScrimAnim = null;
    var sheetReduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    function sheetOpen() { return sheet && !sheet.hidden && !sheetCloseAnim; }
    function openSheet(id) {
        var book = bookById[id]; if (!book || !sheet) return;
        closeMoreSheet();
        if (sheetCloseAnim) { try { sheetCloseAnim.cancel(); } catch (e) {} sheetCloseAnim = null; }
        if (sheetOpenAnim) { try { sheetOpenAnim.cancel(); } catch (e) {} sheetOpenAnim = null; }
        if (sheetScrimAnim) { try { sheetScrimAnim.cancel(); } catch (e) {} sheetScrimAnim = null; }
        sheetBookId = id;
        var st = getBookState(id);
        var pct = Math.round((st.progress || 0) * 100);
        var chips = ['<span class="bk-chip">' + esc(book.category || "其他") + '</span>', '<span class="bk-chip">PDF</span>'];
        if (book.size) chips.push('<span class="bk-chip">' + esc(book.size) + '</span>');
        if (st.total) chips.push('<span class="bk-chip">' + st.total + ' 页</span>');
        if (book.createdAt) chips.push('<span class="bk-chip">' + esc(fmtDate(book.createdAt)) + '</span>');
        if (st.annotations.length) chips.push('<span class="bk-chip">批注 ' + st.annotations.length + '</span>');
        if (st.bookmarks.length) chips.push('<span class="bk-chip">书签 ' + st.bookmarks.length + '</span>');
        (book.tags || []).slice(0, 4).forEach(function (t) { chips.push('<span class="bk-chip">' + esc(t) + '</span>'); });
        var wantOn = st.want && !st.finished;
        var readLabel = pct > 0 && !st.finished ? "继续阅读" : (st.finished ? "重新阅读" : "开始阅读");
        sheetBody.innerHTML = '<div class="bk-sheet-grid">' +
            '<div class="bk-sheet-cover">' + coverHTML(book) + '</div>' +
            '<div class="bk-sheet-info">' +
            '<h2 class="bk-sheet-title" id="bk-sheet-title">' + esc(book.title) + '</h2>' +
            '<p class="bk-sheet-author">' + esc(book.author || "佚名") + '</p>' +
            '<div class="bk-sheet-meta">' + chips.join("") + '</div>' +
            '<p class="bk-sheet-desc">' + esc(book.description || "暂无简介。") + '</p>' +
            '<div class="bk-sheet-actions">' +
            '<button class="bk-btn bk-btn-pri" type="button" data-bk-action="read"><i class="fa-solid fa-book-open"></i> ' + readLabel + '</button>' +
            '<button class="bk-btn' + (wantOn ? " is-on" : "") + '" type="button" data-bk-action="want" aria-pressed="' + (wantOn ? "true" : "false") + '"><i class="fa-solid fa-clock"></i> ' + (wantOn ? "移出欲读清单" : "加入欲读清单") + '</button>' +
            '<button class="bk-btn' + (st.finished ? " is-on" : "") + '" type="button" data-bk-action="finished" aria-pressed="' + (st.finished ? "true" : "false") + '"><i class="fa-solid fa-check"></i> ' + (st.finished ? "标记为未读完" : "标记已读完") + '</button>' +
            '<button class="bk-btn" type="button" data-bk-action="download"><i class="fa-solid fa-arrow-down"></i> 下载 PDF</button>' +
            '</div></div></div>';
        sheetScrim.hidden = false; sheet.hidden = false;
        document.body.style.overflow = "hidden";
        if (typeof scanLiquidGlass === "function") scanLiquidGlass();
        if (!sheetReduced && sheet.animate) {
            if (sheetScrim && sheetScrim.animate) {
                sheetScrimAnim = sheetScrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out", fill: "both" });
            }
            var sa = sheet.animate(
                [{ opacity: 0, transform: "translate(-50%, -46%) scale(0.93)" }, { opacity: 1, transform: "translate(-50%, -50%) scale(1)" }],
                { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" }
            );
            sheetOpenAnim = sa;
            sa.onfinish = function () { if (sheetOpenAnim === sa) { sheetOpenAnim = null; try { sa.cancel(); } catch (e) {} } };
        }
        var closeBtn = $("bk-sheet-close"); if (closeBtn) { try { closeBtn.focus({ preventScroll: true }); } catch (e) {} }
    }
    function closeSheet(keepOverflow) {
        if (!sheet || sheet.hidden || sheetCloseAnim) return;
        if (sheetOpenAnim) { try { sheetOpenAnim.cancel(); } catch (e) {} sheetOpenAnim = null; }
        if (sheetScrimAnim) { try { sheetScrimAnim.cancel(); } catch (e) {} sheetScrimAnim = null; }
        function finishSheetClose() {
            var sc = sheetCloseAnim; sheetCloseAnim = null;
            if (sheetScrimAnim) { try { sheetScrimAnim.cancel(); } catch (e) {} sheetScrimAnim = null; }
            sheet.hidden = true; sheetScrim.hidden = true; sheetBookId = "";
            if (!keepOverflow && !readerState.open) document.body.style.overflow = "";
            if (sc) { try { sc.cancel(); } catch (e) {} }
        }
        if (keepOverflow || sheetReduced || !sheet.animate) { finishSheetClose(); return; }
        if (sheetScrim && sheetScrim.animate) {
            sheetScrimAnim = sheetScrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "ease-in", fill: "both" });
        }
        var sc = sheet.animate(
            [{ opacity: 1, transform: "translate(-50%, -50%) scale(1)" }, { opacity: 0, transform: "translate(-50%, -46%) scale(0.94)" }],
            { duration: 190, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "both" }
        );
        sheetCloseAnim = sc;
        sc.onfinish = finishSheetClose;
        setTimeout(function () { if (sheetCloseAnim === sc) finishSheetClose(); }, 250);
    }
    if (sheetScrim) sheetScrim.addEventListener("click", function () { closeSheet(); });
    if ($("bk-sheet-close")) $("bk-sheet-close").addEventListener("click", function () { closeSheet(); });
    if (sheetBody) sheetBody.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-bk-action]"); if (!btn) return;
        var action = btn.getAttribute("data-bk-action");
        var book = bookById[sheetBookId]; if (!book) return;
        var st = getBookState(book.id);
        if (action === "read") {
            closeSheet(true);
            openReader(book, findBookTrigger(book.id));
            return;
        }
        if (action === "want") {
            if (st.finished) st.finished = false;
            st.want = !st.want;
            saveState();
            openSheet(book.id);
            renderAll();
            return;
        }
        if (action === "download") { downloadBookPdf(book); return; }
        if (action === "finished") {
            st.finished = !st.finished;
            if (st.finished) {
                st.want = false; st.progress = 1; st.updatedAt = Date.now();
            } else {
                st.progress = st.total > 1 ? Math.min(0.99, (st.total - 1) / st.total) : 0;
                if (st.total > 1) st.page = Math.max(1, Math.min(st.page || 1, st.total - 1));
                st.updatedAt = Date.now();
            }
            saveState();
            openSheet(book.id);
            renderAll();
        }
    });

    /* ---------- PDF reader ---------- */
    var goalModal = $("bk-goal-modal"), goalInput = $("bk-goal-input"), goalRange = $("bk-goal-range"), goalPresets = $("bk-goal-presets");
    var goalDialog = goalModal ? goalModal.querySelector(".bk-goal-dialog") : null, goalBackdropEl = goalModal ? goalModal.querySelector(".bk-goal-backdrop") : null;
    var reader = $("bk-reader"), readerScrim = $("bk-reader-scrim"), readerStage = $("bk-reader-stage");
    var readerWrap = $("bk-reader-wrap"), readerPins = $("bk-reader-pins");
    var readerCanvas = $("bk-reader-canvas"), readerLoading = $("bk-reader-loading"), readerLoadingText = $("bk-reader-loading-text");
    var readerError = $("bk-reader-error"), readerErrorText = $("bk-reader-error-text"), readerRetry = $("bk-reader-retry"), readerDownload2 = $("bk-reader-download2");
    var readerFoot = $("bk-reader-foot"), readerPrev = $("bk-reader-prev"), readerNext = $("bk-reader-next");
    var readerPageInput = $("bk-reader-page"), readerTotal = $("bk-reader-total"), readerFill = $("bk-reader-fill"), readerProgress = $("bk-reader-progress");
    var readerPanelBtn = $("bk-reader-panel-btn"), readerBookmarkBtn = $("bk-reader-bookmark-btn"), readerFullBtn = $("bk-reader-fullscreen-btn"), spreadBadge = $("bk-spread-badge");
    var readerPanel = $("bk-reader-panel"), readerPanelBody = $("bk-panel-body");
    var drawbar = $("bk-drawbar"), drawCanvas = $("bk-draw-canvas");
    var toolBtns = Array.prototype.slice.call(document.querySelectorAll("[data-bk-tool]"));
    var colorDots = Array.prototype.slice.call(document.querySelectorAll("[data-draw-color]"));
    var widthDots = Array.prototype.slice.call(document.querySelectorAll("[data-draw-width]"));
    var colorWrap = $("bk-draw-colors"), widthWrap = $("bk-draw-widths");
    var undoBtn = $("bk-undo-btn"), redoBtn = $("bk-redo-btn"), clearBtn = $("bk-clear-btn");
    var annotateTip = $("bk-annotate-tip"), annotateCancel = $("bk-annotate-cancel");
    var noteEditor = $("bk-note-editor"), noteText = $("bk-note-text"), noteTitle = $("bk-note-title"), notePageText = $("bk-note-page"), noteSave = $("bk-note-save"), noteCancel = $("bk-note-cancel"), noteDelete = $("bk-note-delete"), noteColors = $("bk-note-colors");
    var zoomOutBtn = $("bk-zoom-out"), zoomFitBtn = $("bk-zoom-fit"), zoomInBtn = $("bk-zoom-in");
    var ZOOM_STEP = 0.15, ZOOM_MIN = 0.5, ZOOM_MAX = 2.5;
    var pdfjsPromise = null;
    var readerState = {
        open: false, book: null, doc: null, loadingTask: null, page: 1, total: 0, mode: "", token: 0, renderToken: 0, timer: null, ticks: 0,
        zoom: 1, outline: null, outlineLoaded: false, panelOpen: false, panelTab: "thumbs", annotating: false,
        editingNoteId: "", pendingPos: null, noteColor: "#ffd60a", activeNoteId: "",
        tool: "pointer", drawColor: "#1d1d1f", drawWidth: 1, drawCssW: 0, drawCssH: 0,
        undoStack: [], redoStack: [], thumbs: {}, thumbToken: 0, thumbObserver: null, thumbQueue: [], thumbBusy: false, thumbActiveToken: 0,
        webFull: false, activePage: 1, pageLayout: null, spread: false, renderedKey: "", zoomFocus: null
    };
    var PEN_WIDTHS = [0.0022, 0.004, 0.0068], HL_WIDTHS = [0.02, 0.032, 0.046];
    var drawingState = { active: false, stroke: null, before: null, erasedAny: false };
    var zoomWheelTimer = null, zoomWheelPoint = null, stagePan = null;
    var wheelTurnSum = 0, wheelTurnLock = false, wheelTurnResetTimer = null, touchSwipe = null, touchPan = null, pinchState = null;
    function clearReaderPinchPreview() {
        if (!readerWrap) return;
        readerWrap.style.transform = ""; readerWrap.style.transformOrigin = ""; readerWrap.style.willChange = "";
    }
    var readerOpenAnim = null, readerCloseAnim = null, readerCloseFade = null, readerClosing = false, readerPanelRect = null;
    var goalDraft = 30;

    function loadPdfJs() {
        if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
        if (pdfjsPromise) return pdfjsPromise;
        pdfjsPromise = new Promise(function (resolve, reject) {
            var s = document.createElement("script");
            s.src = PDFJS_BASE + "pdf.min.js";
            s.async = true;
            s.onload = function () {
                if (!window.pdfjsLib) { reject(new Error("PDF.js 未加载")); return; }
                try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_BASE + "pdf.worker.min.js"; } catch (e) {}
                resolve(window.pdfjsLib);
            };
            s.onerror = function () { pdfjsPromise = null; reject(new Error("PDF.js 加载失败")); };
            document.head.appendChild(s);
        });
        return pdfjsPromise;
    }
    function readerLoadingShow(text) {
        if (readerLoadingText) readerLoadingText.textContent = text || "正在打开 PDF…";
        if (readerLoading) readerLoading.hidden = false;
    }
    function updateReaderUI() {
        var rs = readerState;
        var spread = isSpreadMode();
        var act = activePageNum();
        var visibleEnd = rs.total ? (spread ? Math.min(rs.total, (spreadStartFor(act)) + 1) : act) : 0;
        var pct = rs.total ? Math.round(visibleEnd / rs.total * 100) : 0;
        if (readerPageInput) {
            readerPageInput.max = String(rs.total || 1);
            if (document.activeElement !== readerPageInput) readerPageInput.value = String(act || 1);
        }
        if (readerTotal) readerTotal.textContent = String(rs.total || 0);
        if (readerPrev) readerPrev.disabled = spread ? rs.page <= 1 : rs.page <= 1;
        if (readerNext) readerNext.disabled = spread ? (rs.page + 2 > rs.total) : rs.page >= rs.total;
        if (readerFill) readerFill.style.width = pct + "%";
        if (readerProgress) readerProgress.textContent = pct + "%";
        if (spreadBadge) spreadBadge.hidden = !(spread && rs.pageLayout && rs.pageLayout.pages.length > 1);
        updateBookmarkBtn();
        updateActiveThumb();
        updateDrawbarUI();
    }
    function startReaderTimer() {
        stopReaderTimer();
        readerState.timer = setInterval(function () {
            if (!readerState.open || document.hidden) return;
            var key = todayKey();
            state.daily[key] = (Number(state.daily[key]) || 0) + 1;
            readerState.ticks++;
            if (readerState.ticks % 5 === 0) saveState();
        }, 1000);
    }
    function stopReaderTimer() {
        if (readerState.timer) { clearInterval(readerState.timer); readerState.timer = null; }
    }
    function activePageNum() {
        var rs = readerState;
        return Math.max(1, Math.min(rs.total || 1, Math.round(Number(rs.activePage) || Number(rs.page) || 1)));
    }
    function isSpreadMode() {
        var rs = readerState;
        return !!(rs.webFull && rs.open && rs.mode === "pdfjs" && rs.total > 1 && window.innerWidth > window.innerHeight && window.innerWidth >= 760);
    }
    function spreadStartFor(p) {
        var rs = readerState;
        p = Math.max(1, Math.min(rs.total || 1, Math.round(Number(p) || 1)));
        if (p % 2 === 0) p -= 1;
        return Math.max(1, p);
    }
    function updateFullscreenBtn() {
        var rs = readerState;
        if (reader) reader.classList.toggle("is-webfull", !!rs.webFull);
        if (readerFullBtn) {
            readerFullBtn.classList.toggle("is-on", !!rs.webFull);
            readerFullBtn.setAttribute("aria-pressed", rs.webFull ? "true" : "false");
            readerFullBtn.title = rs.webFull ? "退出网页全屏" : "网页全屏（横向自动双页）";
            readerFullBtn.innerHTML = '<i class="fa-solid ' + (rs.webFull ? "fa-compress" : "fa-expand") + '"></i>';
        }
    }
    function toggleWebFullscreen() {
        var rs = readerState;
        if (!rs.open) return;
        rs.webFull = !rs.webFull;
        updateFullscreenBtn();
        if (rs.mode === "pdfjs") {
            rs.renderedKey = "";
            rs.zoomFocus = null;
            rs.activePage = activePageNum();
            renderReaderPage();
        }
    }

    function goalModalOpen() { return !!(goalModal && !goalModal.hidden); }
    function clampGoal(v) {
        v = Number(v);
        if (!Number.isFinite(v)) v = 30;
        v = Math.round(v / 5) * 5 || 5;
        return Math.max(5, Math.min(300, v));
    }
    function syncGoalDraftUI(fromInput) {
        goalDraft = clampGoal(goalDraft);
        if (goalInput) {
            if (fromInput) {
                var raw = Number(goalInput.value);
                if (Number.isFinite(raw)) goalDraft = Math.max(5, Math.min(300, Math.round(raw / 5) * 5 || 5));
            } else {
                goalInput.value = String(goalDraft);
            }
        }
        if (goalRange) goalRange.value = String(goalDraft);
        if (goalPresets) Array.prototype.forEach.call(goalPresets.querySelectorAll("[data-goal-preset]"), function (b) {
            b.classList.toggle("is-active", Number(b.getAttribute("data-goal-preset")) === goalDraft);
        });
    }
    var goalOpenAnim = null, goalCloseAnim = null, goalScrimAnim = null, goalOrigin = null;
    function goalOriginFromTrigger() {
        if (!goalDialog) return { x: 0, y: 0 };
        var dr = goalDialog.getBoundingClientRect();
        var btn = $("bk-goal-edit"), tr = btn ? btn.getBoundingClientRect() : null;
        var cx = tr && tr.width > 0 ? tr.left + tr.width / 2 : window.innerWidth / 2;
        var cy = tr && tr.height > 0 ? tr.top + tr.height / 2 : window.innerHeight / 2;
        return { x: cx - dr.left, y: cy - dr.top };
    }
    function cancelGoalAnims() {
        if (goalOpenAnim) { var a = goalOpenAnim; goalOpenAnim = null; try { a.cancel(); } catch (e) {} }
        if (goalCloseAnim) { var b = goalCloseAnim; goalCloseAnim = null; try { b.cancel(); } catch (e) {} }
        if (goalScrimAnim) { var c = goalScrimAnim; goalScrimAnim = null; try { c.cancel(); } catch (e) {} }
        if (goalDialog && goalDialog.getAnimations) {
            var list = goalDialog.getAnimations();
            for (var i = 0; i < list.length; i++) { try { list[i].cancel(); } catch (e) {} }
        }
    }
    function openGoalModal() {
        if (!goalModal || !goalDialog) return;
        closeSheet();
        closeMoreSheet();
        if (mobileSearchWrap && !mobileSearchWrap.hidden) closeMobileSearch(false);
        cancelGoalAnims();
        goalDraft = clampGoal(state.goal || 30);
        syncGoalDraftUI(false);
        goalModal.hidden = false;
        goalDialog.style.transform = ""; goalDialog.style.opacity = "";
        if (goalBackdropEl) goalBackdropEl.style.opacity = "";
        document.body.style.overflow = "hidden";
        var o = goalOriginFromTrigger();
        goalOrigin = o;
        goalDialog.style.transformOrigin = o.x.toFixed(1) + "px " + o.y.toFixed(1) + "px";
        if (!dockReduced && goalDialog.animate) {
            var anim = goalDialog.animate([
                { transform: "scale(0.08)", opacity: 0 },
                { transform: "scale(1)", opacity: 1 }
            ], { duration: 320, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "both" });
            goalOpenAnim = anim;
            anim.onfinish = function () { if (goalOpenAnim === anim) { goalOpenAnim = null; try { anim.cancel(); } catch (e) {} } };
            anim.oncancel = function () { if (goalOpenAnim === anim) goalOpenAnim = null; };
            if (goalBackdropEl && goalBackdropEl.animate) {
                var sa = goalBackdropEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out", fill: "both" });
                goalScrimAnim = sa;
                sa.onfinish = function () { if (goalScrimAnim === sa) { goalScrimAnim = null; try { sa.cancel(); } catch (e) {} } };
                sa.oncancel = function () { if (goalScrimAnim === sa) goalScrimAnim = null; };
            }
        }
        setTimeout(function () {
            if (goalInput && goalModalOpen()) {
                try { goalInput.focus({ preventScroll: true }); goalInput.select(); } catch (e) { try { goalInput.focus(); } catch (e2) {} }
            }
        }, 60);
    }
    function closeGoalModal() {
        if (!goalModalOpen() || !goalDialog || goalCloseAnim) return;
        if (goalModal.contains(document.activeElement)) {
            try { document.activeElement.blur(); } catch (e) {}
        }
        var finish = function () {
            var closing = goalCloseAnim;
            goalCloseAnim = null;
            var scrim = goalScrimAnim;
            goalScrimAnim = null;
            goalModal.hidden = true;
            goalDialog.style.transform = ""; goalDialog.style.opacity = ""; goalDialog.style.transformOrigin = "";
            if (closing) { try { closing.cancel(); } catch (e) {} }
            if (scrim) { try { scrim.cancel(); } catch (e) {} }
            if (goalBackdropEl) goalBackdropEl.style.opacity = "";
            if (!sheetOpen() && !readerState.open) document.body.style.overflow = "";
        };
        if (goalOpenAnim) { var po = goalOpenAnim; goalOpenAnim = null; try { po.cancel(); } catch (e) {} }
        if (goalScrimAnim) { var ps = goalScrimAnim; goalScrimAnim = null; try { ps.cancel(); } catch (e) {} }
        if (goalDialog.getAnimations) {
            var leftover = goalDialog.getAnimations();
            for (var li = 0; li < leftover.length; li++) { if (leftover[li].playState !== "running") { try { leftover[li].cancel(); } catch (e) {} } }
        }
        if (dockReduced || !goalDialog.animate) { finish(); return; }
        var o = goalOrigin || goalOriginFromTrigger();
        goalDialog.style.transformOrigin = o.x.toFixed(1) + "px " + o.y.toFixed(1) + "px";
        var anim = goalDialog.animate([
            { transform: "scale(1)", opacity: 1 },
            { transform: "scale(0.08)", opacity: 0 }
        ], { duration: 180, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "both" });
        goalCloseAnim = anim;
        anim.onfinish = function () { if (goalCloseAnim === anim) finish(); };
        setTimeout(function () { if (goalCloseAnim === anim) finish(); }, 260);
        if (goalBackdropEl && goalBackdropEl.animate) {
            var sa = goalBackdropEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "ease-in", fill: "both" });
            goalScrimAnim = sa;
            sa.onfinish = function () { if (goalScrimAnim === sa) { goalScrimAnim = null; try { sa.cancel(); } catch (e) {} } };
        }
    }
    function saveGoalModal() {
        if (!goalModalOpen()) return;
        var raw = goalInput ? goalInput.value.trim() : "";
        var val = Number(raw);
        if (!raw || !Number.isFinite(val) || val < 5 || val > 300) {
            if (goalInput) {
                goalInput.classList.remove("is-error"); void goalInput.offsetWidth; goalInput.classList.add("is-error");
                setTimeout(function () { goalInput.classList.remove("is-error"); }, 700);
                try { goalInput.focus(); } catch (e) {}
            }
            return;
        }
        state.goal = clampGoal(val);
        saveState();
        closeGoalModal();
        renderHomeStats();
    }
    function flipTriggerFrom(el) {
        if (!el) return null;
        var target = el;
        if (el.closest) {
            var book = el.closest(".bk-book");
            if (book) { var cv = book.querySelector(".bk-cover"); if (cv) target = cv; }
            else {
                var cont = el.closest(".bk-cont-card");
                if (cont) { var cc = cont.querySelector(".bk-cont-cover"); if (cc) target = cc; }
            }
        }
        var r = target.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return null;
        var rad = 10;
        try { rad = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 10; } catch (e) {}
        rad = Math.max(8, Math.min(22, rad || 10));
        return { left: r.left, top: r.top, width: r.width, height: r.height, radius: rad };
    }
    function findBookTrigger(id) {
        var els = document.querySelectorAll('[data-bk-open="' + id + '"]');
        var first = null;
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (el.offsetParent !== null) {
                var r = el.getBoundingClientRect();
                if (r.width > 2 && r.height > 2) return el;
                if (!first) first = el;
            }
        }
        return first;
    }
    function rectToTransform(rect, panel) {
        var sx = Math.max(0.001, rect.width / panel.width), sy = Math.max(0.001, rect.height / panel.height);
        var tx = rect.left - panel.left, ty = rect.top - panel.top;
        return { transform: "translate(" + tx.toFixed(2) + "px, " + ty.toFixed(2) + "px) scale(" + sx.toFixed(5) + ", " + sy.toFixed(5) + ")" };
    }
    function clearReaderAnimStyles() {
        if (!reader) return;
        reader.style.transform = ""; reader.style.opacity = ""; reader.style.borderRadius = ""; reader.style.boxShadow = "";
        reader.classList.remove("is-transform-anim");
    }
    function prefersReducedMotion() {
        try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
    }

    function openReader(bookOrId, trigger) {
        var book = typeof bookOrId === "string" ? bookById[bookOrId] : bookOrId;
        if (!book || readerState.open || readerClosing) return;
        closeSheet(true);
        stopAutoCovers();
        var rs = readerState;
        if (rs.loadingTask && rs.loadingTask.destroy) { try { rs.loadingTask.destroy(); } catch (e) {} }
        rs.loadingTask = null;
        pinchState = null; touchSwipe = null; touchPan = null; clearReaderPinchPreview();
        if (readerOpenAnim) { var oa0 = readerOpenAnim; readerOpenAnim = null; try { oa0.cancel(); } catch (e) {} }
        if (readerCloseAnim) { var ca0 = readerCloseAnim; readerCloseAnim = null; try { ca0.cancel(); } catch (e) {} }
        if (readerCloseFade) { var cf0 = readerCloseFade; readerCloseFade = null; try { cf0.cancel(); } catch (e) {} }
        clearReaderAnimStyles();
        if (goalModalOpen()) closeGoalModal();
        closeMoreSheet();
        if (mobileSearchWrap && !mobileSearchWrap.hidden) closeMobileSearch(false);
        trigger = trigger || findBookTrigger(book.id);
        rs.readerTrigger = trigger || null;
        rs.readerReturnRect = flipTriggerFrom(trigger);
        rs.open = true; rs.book = book; rs.doc = null; rs.page = 1; rs.total = 0; rs.mode = "";
        var token = ++rs.token; rs.renderToken++;
        var st = getBookState(book.id);
        rs.page = Math.max(1, Number(st.page) || 1);
        rs.activePage = rs.page;
        rs.total = Math.max(0, Number(st.total) || 0);
        rs.zoom = 1; rs.outline = null; rs.outlineLoaded = false; rs.annotating = false; rs.editingNoteId = ""; rs.pendingPos = null; rs.activeNoteId = ""; rs.noteColor = "#ffd60a";
        rs.webFull = false; rs.pageLayout = null; rs.spread = false; rs.renderedKey = ""; rs.zoomFocus = null;
        readerClosing = false;
        if (zoomWheelTimer) { clearTimeout(zoomWheelTimer); zoomWheelTimer = null; zoomWheelPoint = null; }
        updateFullscreenBtn();
        if (spreadBadge) spreadBadge.hidden = true;
        rs.panelTab = "thumbs"; rs.tool = "pointer"; rs.drawColor = "#1d1d1f"; rs.drawWidth = 1;
        rs.undoStack = []; rs.redoStack = []; rs.thumbs = {}; rs.drawCssW = 0; rs.drawCssH = 0;
        drawingState = { active: false, stroke: null, before: null, erasedAny: false };
        setPanelOpen(false);
        setPanelTab("thumbs");
        closeNoteEditor(true);
        if (annotateTip) annotateTip.hidden = true;
        if (drawbar) drawbar.classList.remove("is-disabled");
        if (drawCanvas) { try { drawCanvas.getContext("2d").clearRect(0, 0, drawCanvas.width, drawCanvas.height); } catch (e) {} }
        if (readerStage) readerStage.classList.remove("is-annotating", "is-drawing", "tool-pen", "tool-highlighter", "tool-eraser");
        if ($("bk-reader-title")) $("bk-reader-title").textContent = book.title;
        if ($("bk-reader-sub")) $("bk-reader-sub").textContent = (book.author || "佚名") + " · PDF";
        if (readerProgress) readerProgress.textContent = rs.total ? Math.round(rs.page / rs.total * 100) + "%" : (st.finished ? "已读完" : "PDF");
        if (readerError) readerError.hidden = true;
        if (readerWrap) readerWrap.hidden = true;
        if (readerPins) readerPins.innerHTML = "";
        if (readerFoot) readerFoot.hidden = true;
        if (readerPanelBtn) { readerPanelBtn.disabled = false; }
        if (readerBookmarkBtn) { readerBookmarkBtn.disabled = false; }
        updateZoomUI();
        updateBookmarkBtn();
        readerLoadingShow("正在打开 PDF…");
        reader.hidden = false;
        if (readerScrim) {
            readerScrim.hidden = false;
            readerScrim.classList.remove("is-open");
            void readerScrim.offsetWidth;
            readerScrim.classList.add("is-open");
        }
        shell.classList.add("bk-reader-open");
        document.body.style.overflow = "hidden";
        readerStage.scrollTop = 0;
        setPanelOpen(window.innerWidth > 900);
        updateDrawbarUI();
        var finalRadius = 16, finalShadow = "0 30px 100px rgba(0, 0, 0, 0.5)";
        try {
            var rcs = getComputedStyle(reader);
            finalRadius = parseFloat(rcs.borderTopLeftRadius) || 16;
            if (rcs.boxShadow && rcs.boxShadow !== "none") finalShadow = rcs.boxShadow;
        } catch (e) {}
        var pr = reader.getBoundingClientRect();
        readerPanelRect = { left: pr.left, top: pr.top, width: pr.width, height: pr.height };
        if (rs.readerReturnRect && reader.animate && !prefersReducedMotion() && pr.width > 0 && pr.height > 0) {
            var sr = rs.readerReturnRect, stT = rectToTransform(sr, readerPanelRect);
            reader.style.transform = stT.transform;
            reader.style.opacity = "0.32";
            reader.style.borderRadius = sr.radius + "px";
            reader.classList.add("is-transform-anim");
            var openA = reader.animate([
                { transform: stT.transform, opacity: 0.42, borderRadius: sr.radius + "px", boxShadow: "0 24px 76px rgba(0, 0, 0, 0.42)" },
                { transform: "translate(0px, 0px) scale(1, 1)", opacity: 1, borderRadius: finalRadius + "px", boxShadow: finalShadow }
            ], { duration: 880, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "both" });
            readerOpenAnim = openA;
            openA.onfinish = function () {
                if (readerOpenAnim !== openA) return;
                readerOpenAnim = null;
                try { openA.cancel(); } catch (e) {}
                clearReaderAnimStyles();
            };
            openA.oncancel = function () { if (readerOpenAnim === openA) readerOpenAnim = null; };
        }
        startReaderTimer();
        st.updatedAt = Date.now();
        if (st.want) st.want = false;
        saveState();
        loadBookDocument(book, token);
    }
    function downloadBookPdf(book) {
        if (!book) return;
        var a = document.createElement("a");
        a.href = book.downloadUrl || (book.url + "?download=1");
        a.download = book.fileName || "book.pdf";
        a.rel = "noopener";
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { try { a.remove(); } catch (e) {} }, 200);
    }
    function showReaderError(message) {
        var rs = readerState; if (!rs.open) return;
        rs.mode = "error"; rs.renderToken++; rs.thumbToken++; disconnectThumbObserver(); rs.tool = "pointer"; rs.annotating = false;
        if (annotateTip) annotateTip.hidden = true;
        if (readerStage) readerStage.classList.remove("is-annotating", "is-drawing", "tool-pen", "tool-highlighter", "tool-eraser");
        if (drawbar) drawbar.classList.add("is-disabled");
        if (readerLoading) readerLoading.hidden = true;
        if (readerWrap) readerWrap.hidden = true;
        if (readerFoot) readerFoot.hidden = true;
        setPanelOpen(false);
        if (readerPanelBtn) readerPanelBtn.disabled = true;
        if (readerBookmarkBtn) readerBookmarkBtn.disabled = true;
        if (readerErrorText) readerErrorText.textContent = message || "请检查网络后重试。";
        if (readerError) readerError.hidden = false;
        if ($("bk-reader-sub")) $("bk-reader-sub").textContent = (rs.book && rs.book.author ? rs.book.author : "佚名") + " · PDF";
        if (readerProgress) readerProgress.textContent = "—";
        updateDrawbarUI();
    }
    function loadBookDocument(book, token, overrideUrl) {
        var rs = readerState;
        if (!rs.open || token !== rs.token) return;
        var srcUrl = overrideUrl || book.url;
        var altUrl = overrideUrl ? "" : alternateBookUrl(srcUrl);
        if (altUrl === srcUrl) altUrl = "";
        if (rs.loadingTask && rs.loadingTask.destroy) { try { rs.loadingTask.destroy(); } catch (e) {} }
        rs.loadingTask = null;
        var idleTimer = null, hardTimer = null;
        function clearTimers() {
            if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
            if (hardTimer) { clearTimeout(hardTimer); hardTimer = null; }
        }
        function armIdle() {
            if (idleTimer) clearTimeout(idleTimer);
            idleTimer = setTimeout(function () {
                if (token === rs.token && rs.open && rs.book === book && rs.mode === "") {
                    try { if (rs.loadingTask && rs.loadingTask.destroy) rs.loadingTask.destroy(); } catch (e) {}
                    rs.loadingTask = null;
                    if (altUrl) { clearTimers(); readerLoadingShow("正在切换线路打开 PDF…"); loadBookDocument(book, token, altUrl); }
                    else showReaderError("加载超时，请检查网络后点击「重新加载」。");
                }
            }, 25000);
        }
        armIdle();
        hardTimer = setTimeout(function () {
            if (token === rs.token && rs.open && rs.book === book && rs.mode === "") {
                clearTimers();
                try { if (rs.loadingTask && rs.loadingTask.destroy) rs.loadingTask.destroy(); } catch (e) {}
                rs.loadingTask = null;
                showReaderError("加载超时，请检查网络后点击「重新加载」。");
            }
        }, 120000);
        loadPdfJs().then(function (pdfjsLib) {
            if (token !== rs.token || !rs.open) return null;
            var task = pdfjsLib.getDocument({ url: srcUrl, rangeChunkSize: 262144 });
            rs.loadingTask = task;
            task.onProgress = function (p) {
                if (token !== rs.token || !rs.open || rs.mode !== "") return;
                armIdle();
                if (p && p.total > 0) {
                    var pct = Math.min(99, Math.max(1, Math.round(p.loaded * 100 / p.total)));
                    readerLoadingShow("正在打开 PDF… " + pct + "%");
                } else if (p && p.loaded > 0) {
                    readerLoadingShow("正在打开 PDF… " + (p.loaded / 1048576).toFixed(1) + " MB");
                }
            };
            return task.promise;
        }).then(function (doc) {
            if (!doc) return;
            if (token !== rs.token || !rs.open) { try { doc.destroy(); } catch (e) {} return; }
            clearTimers();
            rs.loadingTask = null;
            rs.doc = doc; rs.total = doc.numPages; rs.mode = "pdfjs";
            var st = getBookState(book.id);
            rs.activePage = Math.max(1, Math.min(rs.total, Number(st.page) || 1));
            rs.page = rs.activePage;
            if (readerError) readerError.hidden = true;
            if (readerFoot) readerFoot.hidden = false;
            if (readerPanelBtn) readerPanelBtn.disabled = false;
            if (readerBookmarkBtn) readerBookmarkBtn.disabled = false;
            if (drawbar) drawbar.classList.remove("is-disabled");
            loadOutline(doc, token);
            if (rs.panelOpen && rs.panelTab === "thumbs") renderPanel();
            else if (window.innerWidth > 900) setPanelOpen(true);
            renderReaderPage();
        }).catch(function () {
            if (token !== rs.token || !rs.open) return;
            clearTimers();
            rs.loadingTask = null;
            if (altUrl) { readerLoadingShow("正在切换线路打开 PDF…"); loadBookDocument(book, token, altUrl); return; }
            showReaderError("无法打开这份 PDF，请确认文件有效或稍后点击「重新加载」。");
        });
    }
    function retryReader() {
        var rs = readerState; if (!rs.open || !rs.book) return;
        stopAutoCovers();
        rs.token++; rs.renderToken++; rs.thumbToken++;
        if (rs.loadingTask && rs.loadingTask.destroy) { try { rs.loadingTask.destroy(); } catch (e) {} }
        rs.loadingTask = null;
        if (rs.doc) { try { rs.doc.destroy(); } catch (e) {} }
        rs.doc = null; rs.total = 0; rs.mode = ""; rs.tool = "pointer"; rs.annotating = false; rs.thumbs = {};
        if (readerError) readerError.hidden = true;
        if (readerWrap) readerWrap.hidden = true;
        if (readerFoot) readerFoot.hidden = true;
        if (readerPanelBtn) readerPanelBtn.disabled = false;
        if (readerBookmarkBtn) readerBookmarkBtn.disabled = false;
        if (drawbar) drawbar.classList.remove("is-disabled");
        readerLoadingShow("正在重新打开 PDF…");
        updateDrawbarUI();
        loadBookDocument(rs.book, rs.token);
    }
    function finishReaderRender(token, renderedKey) {
        var rs = readerState;
        if (token !== rs.renderToken || !rs.open) return;
        clearReaderPinchPreview();
        if (readerWrap) readerWrap.hidden = false;
        if (readerLoading) readerLoading.hidden = true;
        rs.renderedKey = renderedKey;
        setupDrawCanvas();
        renderPins();
        updateActiveThumb();
        var zf = rs.zoomFocus; rs.zoomFocus = null;
        if (zf) {
            var srect = readerStage.getBoundingClientRect(), wrect = readerWrap.getBoundingClientRect();
            var contentLeft = (wrect.left - srect.left) + readerStage.scrollLeft;
            var contentTop = (wrect.top - srect.top) + readerStage.scrollTop;
            readerStage.scrollLeft = Math.max(0, contentLeft + zf.u * wrect.width - (zf.cx - srect.left));
            readerStage.scrollTop = Math.max(0, contentTop + zf.v * wrect.height - (zf.cy - srect.top));
        } else {
            readerStage.scrollTop = 0;
            readerStage.scrollLeft = 0;
        }
        readerStage.classList.toggle("is-pannable", (readerStage.scrollWidth > readerStage.clientWidth + 2 || readerStage.scrollHeight > readerStage.clientHeight + 2) && rs.tool === "pointer");
        var act = activePageNum();
        var spread = isSpreadMode();
        var visibleEnd = spread ? Math.min(rs.total, rs.page + 1) : act;
        var st = getBookState(rs.book.id);
        st.page = act;
        st.total = rs.total;
        st.progress = rs.total > 1 ? visibleEnd / rs.total : 1;
        st.updatedAt = Date.now();
        if (visibleEnd >= rs.total) { st.finished = true; st.want = false; st.progress = 1; }
        saveState();
        updateReaderUI();
        updateZoomUI();
    }
    function renderReaderPage() {
        var rs = readerState;
        if (!rs.open || readerClosing || rs.mode !== "pdfjs" || !rs.doc) return;
        var spread = isSpreadMode();
        rs.spread = spread;
        var act = activePageNum();
        rs.page = spread ? spreadStartFor(act) : act;
        var pageNums = (spread && rs.page + 1 <= rs.total) ? [rs.page, rs.page + 1] : [rs.page];
        var renderedKey = (spread ? "s" : "p") + rs.page;
        var token = ++rs.renderToken;
        readerLoadingShow(pageNums.length > 1 ? ("正在渲染第 " + pageNums[0] + "–" + pageNums[1] + " 页…") : ("正在渲染第 " + pageNums[0] + " 页…"));
        Promise.all(pageNums.map(function (p) { return rs.doc.getPage(p); })).then(function (pages) {
            if (token !== rs.renderToken || !rs.open) return null;
            var bases = pages.map(function (p) { return p.getViewport({ scale: 1 }); });
            var stageW = readerStage.clientWidth || window.innerWidth * 0.8;
            var stageH = readerStage.clientHeight || window.innerHeight * 0.7;
            var pad = window.innerWidth <= 900 ? 22 : 46;
            var availW = Math.max(140, stageW - pad);
            var availH = Math.max(140, stageH - pad);
            var dpr = Math.min(window.devicePixelRatio || 1, 2);
            var canvas = readerCanvas, ctx = canvas.getContext("2d");
            if (pages.length === 1) {
                var base = bases[0];
                var fit = Math.min(availW / base.width, availH / base.height);
                fit = Math.max(0.15, Math.min(fit, 3));
                rs.fitScale = fit;
                var scale = Math.max(0.1, Math.min(fit * (rs.zoom || 1), 5));
                var viewport = pages[0].getViewport({ scale: scale * dpr });
                canvas.width = Math.max(1, Math.floor(viewport.width));
                canvas.height = Math.max(1, Math.floor(viewport.height));
                var cssW = Math.max(1, Math.floor(base.width * scale));
                var cssH = Math.max(1, Math.floor(base.height * scale));
                canvas.style.width = cssW + "px";
                canvas.style.height = cssH + "px";
                if (readerWrap) { readerWrap.style.width = cssW + "px"; readerWrap.style.height = cssH + "px"; }
                rs.pageLayout = { pages: [{ page: pageNums[0], x: 0, y: 0, w: cssW, h: cssH }], totalW: cssW, totalH: cssH, gap: 0 };
                return pages[0].render({ canvasContext: ctx, viewport: viewport }).promise.then(function () {
                    finishReaderRender(token, renderedKey);
                });
            }
            var gap = window.innerWidth <= 900 ? 8 : 16;
            var sumBase = bases[0].width + bases[1].width;
            var fitSpread = Math.min((availW - gap) / sumBase, availH / Math.max(bases[0].height, bases[1].height));
            fitSpread = Math.max(0.08, Math.min(fitSpread, 3));
            rs.fitScale = fitSpread;
            var scaleS = Math.max(0.06, Math.min(fitSpread * (rs.zoom || 1), 5));
            var w1 = Math.max(1, Math.floor(bases[0].width * scaleS)), h1 = Math.max(1, Math.floor(bases[0].height * scaleS));
            var w2 = Math.max(1, Math.floor(bases[1].width * scaleS)), h2 = Math.max(1, Math.floor(bases[1].height * scaleS));
            var totalW = w1 + gap + w2, totalH = Math.max(h1, h2);
            var box1 = { page: pageNums[0], x: 0, y: Math.floor((totalH - h1) / 2), w: w1, h: h1 };
            var box2 = { page: pageNums[1], x: w1 + gap, y: Math.floor((totalH - h2) / 2), w: w2, h: h2 };
            rs.pageLayout = { pages: [box1, box2], totalW: totalW, totalH: totalH, gap: gap };
            canvas.width = Math.max(1, Math.round(totalW * dpr));
            canvas.height = Math.max(1, Math.round(totalH * dpr));
            canvas.style.width = totalW + "px";
            canvas.style.height = totalH + "px";
            if (readerWrap) { readerWrap.style.width = totalW + "px"; readerWrap.style.height = totalH + "px"; }
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            return Promise.all(pages.map(function (page, idx) {
                var box = idx === 0 ? box1 : box2;
                return (async function () {
                    var off = document.createElement("canvas");
                    off.width = Math.max(1, Math.round(box.w * dpr));
                    off.height = Math.max(1, Math.round(box.h * dpr));
                    var octx = off.getContext("2d");
                    octx.fillStyle = "#ffffff"; octx.fillRect(0, 0, off.width, off.height);
                    var vp = page.getViewport({ scale: (box.w / bases[idx].width) * dpr });
                    await page.render({ canvasContext: octx, viewport: vp }).promise;
                    if (token !== rs.renderToken || !rs.open) return;
                    var dx = Math.round(box.x * dpr), dy = Math.round(box.y * dpr);
                    ctx.fillStyle = "#ffffff"; ctx.fillRect(dx, dy, off.width, off.height);
                    ctx.drawImage(off, dx, dy);
                    ctx.save();
                    ctx.strokeStyle = "rgba(0, 0, 0, 0.10)"; ctx.lineWidth = Math.max(1, dpr * 0.5);
                    ctx.strokeRect(dx + 0.5, dy + 0.5, Math.round(box.w * dpr) - 1, Math.round(box.h * dpr) - 1);
                    ctx.restore();
                })();
            })).then(function () { finishReaderRender(token, renderedKey); });
        }).catch(function () {
            if (token !== rs.renderToken || !rs.open) return;
            showReaderError("页面渲染失败，请点击「重新加载」重试。");
        });
    }
    function goPage(n) {
        var rs = readerState;
        if (!rs.open || rs.mode !== "pdfjs" || !rs.total) return;
        var target = Math.max(1, Math.min(rs.total, Math.round(Number(n) || 1)));
        var spread = isSpreadMode();
        rs.activePage = target;
        var start = spread ? spreadStartFor(target) : target;
        var key = (spread ? "s" : "p") + start;
        if (key === rs.renderedKey && rs.pageLayout && rs.spread === spread) {
            rs.page = start;
            updateReaderUI();
            updateActiveThumb();
            renderPins();
            return;
        }
        rs.page = start;
        rs.zoomFocus = null;
        renderReaderPage();
    }
    function stepPage(dir) {
        var rs = readerState;
        if (!rs.open || rs.mode !== "pdfjs" || !rs.total) return;
        if (isSpreadMode()) {
            var next = rs.page + (dir > 0 ? 2 : -2);
            if (next < 1 || next > rs.total) return;
            rs.activePage = next;
            goPage(next);
        } else {
            var t = rs.page + dir;
            if (t < 1 || t > rs.total) return;
            goPage(t);
        }
    }
    function closeReader() {
        var rs = readerState;
        if (!rs.open || readerClosing) return;
        readerClosing = true;
        var wasWebFull = !!rs.webFull;
        var startTransform = "", startOpacity = "1", startRadius = 16, startShadow = "";
        try {
            var cs0 = getComputedStyle(reader);
            if (cs0.transform && cs0.transform !== "none") startTransform = cs0.transform;
            if (cs0.opacity) startOpacity = cs0.opacity;
            var rr0 = parseFloat(cs0.borderTopLeftRadius); if (rr0) startRadius = rr0;
            if (cs0.boxShadow && cs0.boxShadow !== "none") startShadow = cs0.boxShadow;
        } catch (e) {}
        if (readerOpenAnim) { var oa0 = readerOpenAnim; readerOpenAnim = null; try { oa0.cancel(); } catch (e) {} }
        if (readerCloseAnim) { var ca0 = readerCloseAnim; readerCloseAnim = null; try { ca0.cancel(); } catch (e) {} }
        if (readerCloseFade) { var cf0 = readerCloseFade; readerCloseFade = null; try { cf0.cancel(); } catch (e) {} }
        clearReaderAnimStyles();
        var panelRect;
        try {
            var pr = reader.getBoundingClientRect();
            panelRect = { left: pr.left, top: pr.top, width: pr.width, height: pr.height };
        } catch (e) { panelRect = readerPanelRect || { left: 0, top: 0, width: 0, height: 0 }; }
        if (shell) shell.classList.remove("bk-reader-open");
        if (readerScrim) readerScrim.classList.remove("is-open");
        rs.open = false; rs.token++; rs.renderToken++; rs.webFull = false;
        stopReaderTimer(); saveState(); readerState.timer = null; readerState.ticks = 0;
        rs.annotating = false; rs.tool = "pointer"; rs.thumbToken++;
        rs.pageLayout = null; rs.renderedKey = ""; rs.zoomFocus = null;
        disconnectThumbObserver();
        closeNoteEditor(true);
        if (annotateTip) annotateTip.hidden = true;
        if (zoomWheelTimer) { clearTimeout(zoomWheelTimer); zoomWheelTimer = null; zoomWheelPoint = null; }
        pinchState = null; touchSwipe = null; touchPan = null; clearReaderPinchPreview();
        var endRect = rs.readerReturnRect;
        var fadeStart = parseFloat(startOpacity) || 1;
        var finishClose = function () {
            clearReaderAnimStyles();
            if (reader) { reader.hidden = true; reader.classList.remove("is-webfull"); }
            if (readerScrim) { readerScrim.hidden = true; readerScrim.classList.remove("is-open"); }
            if (readerPanel) { readerPanel.hidden = true; readerPanelBody.innerHTML = ""; }
            if (readerPanelBtn) { readerPanelBtn.classList.remove("is-on"); readerPanelBtn.setAttribute("aria-pressed", "false"); }
            try { if (rs.loadingTask && rs.loadingTask.destroy) rs.loadingTask.destroy(); } catch (e) {}
            try { if (rs.doc && rs.doc.destroy) rs.doc.destroy(); } catch (e) {}
            rs.loadingTask = null; rs.doc = null; rs.book = null; rs.mode = ""; rs.total = 0; rs.page = 1; rs.activePage = 1; rs.outline = null; rs.outlineLoaded = false; rs.zoom = 1;
            rs.undoStack = []; rs.redoStack = []; rs.thumbs = {}; rs.drawCssW = 0; rs.drawCssH = 0; rs.spread = false; rs.pageLayout = null;
            rs.readerReturnRect = null; rs.readerTrigger = null; rs.panelOpen = false;
            drawingState = { active: false, stroke: null, before: null, erasedAny: false };
            if (readerError) readerError.hidden = true;
            if (readerWrap) readerWrap.hidden = true;
            if (readerPins) readerPins.innerHTML = "";
            if (drawCanvas) { try { drawCanvas.getContext("2d").clearRect(0, 0, drawCanvas.width, drawCanvas.height); } catch (e) {} }
            if (readerFoot) readerFoot.hidden = true;
            if (spreadBadge) spreadBadge.hidden = true;
            if (drawbar) drawbar.classList.remove("is-disabled");
            updateFullscreenBtn();
            if (readerStage) readerStage.classList.remove("is-annotating", "is-drawing", "tool-pen", "tool-highlighter", "tool-eraser", "is-pannable", "is-panning");
            document.body.style.overflow = "";
            readerClosing = false;
            stagePan = null;
            refreshAfterReader();
            if (autoCoverQueue.length) scheduleAutoCovers(300);
        };
        if (reader.animate && !prefersReducedMotion()) {
            if (endRect && panelRect.width > 0 && panelRect.height > 0) {
                var endT = rectToTransform(endRect, panelRect);
                var total = 640;
                var moveFrames = [
                    { transform: startTransform || "translate(0px, 0px) scale(1, 1)", borderRadius: startRadius + "px", boxShadow: startShadow || (wasWebFull ? "0 0 0 rgba(0, 0, 0, 0)" : "0 30px 100px rgba(0, 0, 0, 0.5)") },
                    { transform: endT.transform, borderRadius: endRect.radius + "px", boxShadow: "0 24px 76px rgba(0, 0, 0, 0.42)" }
                ];
                var fadeFrames = [
                    { opacity: fadeStart, offset: 0 },
                    { opacity: fadeStart, offset: 0.72 },
                    { opacity: 0, offset: 1 }
                ];
                reader.classList.add("is-transform-anim");
                var clA = reader.animate(moveFrames, { duration: total, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "both" });
                readerCloseAnim = clA;
                var clF = reader.animate(fadeFrames, { duration: total, easing: "linear", fill: "both" });
                readerCloseFade = clF;
                clA.onfinish = function () {
                    if (readerCloseAnim !== clA) return;
                    readerCloseAnim = null;
                    if (readerCloseFade === clF) readerCloseFade = null;
                    try { clA.cancel(); } catch (e) {}
                    try { clF.cancel(); } catch (e) {}
                    finishClose();
                };
                clA.oncancel = function () { if (readerCloseAnim === clA) readerCloseAnim = null; };
                clF.onfinish = function () { if (readerCloseFade === clF) readerCloseFade = null; };
                clF.oncancel = function () { if (readerCloseFade === clF) readerCloseFade = null; };
            } else {
                reader.classList.add("is-transform-anim");
                var cl2 = reader.animate([
                    { transform: startTransform || "translate(0px, 0px) scale(1, 1)", opacity: fadeStart },
                    { transform: "translate(0px, 12px) scale(0.96, 0.96)", opacity: 0 }
                ], { duration: 220, easing: "ease", fill: "both" });
                readerCloseAnim = cl2;
                cl2.onfinish = function () {
                    if (readerCloseAnim !== cl2) return;
                    readerCloseAnim = null;
                    try { cl2.cancel(); } catch (e) {}
                    finishClose();
                };
                cl2.oncancel = function () { if (readerCloseAnim === cl2) readerCloseAnim = null; };
            }
        } else {
            finishClose();
        }
    }

    /* ---------- Bookmarks, annotations, drawings, outline, zoom ---------- */
    function fmtNoteTime(ts) {
        var d = new Date(Number(ts) || Date.now());
        return (d.getMonth() + 1) + "月" + d.getDate() + "日 " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
    }
    function currentSt() { return readerState.book ? getBookState(readerState.book.id) : null; }
    function currentAnnotations() { var st = currentSt(); return st ? st.annotations : []; }
    function findAnnotation(id) {
        var list = currentAnnotations();
        for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
        return null;
    }
    function isBookmarked(page) { var st = currentSt(); return !!st && st.bookmarks.indexOf(page) !== -1; }
    function updateBookmarkBtn() {
        if (!readerBookmarkBtn) return;
        var on = readerState.open && readerState.mode === "pdfjs" && isBookmarked(activePageNum());
        readerBookmarkBtn.classList.toggle("is-on", on);
        readerBookmarkBtn.setAttribute("aria-pressed", on ? "true" : "false");
        readerBookmarkBtn.setAttribute("title", on ? "移除当前页书签" : "书签当前页");
        readerBookmarkBtn.innerHTML = '<i class="fa-solid fa-bookmark"></i>';
    }
    function toggleBookmark(page) {
        var rs = readerState;
        if (!rs.open || rs.mode !== "pdfjs" || !rs.total) return;
        page = Math.max(1, Math.min(rs.total, Math.round(Number(page) || rs.page)));
        var st = currentSt(); if (!st) return;
        var i = st.bookmarks.indexOf(page);
        if (i === -1) { st.bookmarks.push(page); st.bookmarks.sort(function (a, b) { return a - b; }); }
        else st.bookmarks.splice(i, 1);
        st.updatedAt = Date.now();
        saveState();
        updateBookmarkBtn();
        if (rs.panelOpen && rs.panelTab === "bookmarks") renderPanel();
    }
    function removeBookmark(page) {
        var rs = readerState, st = currentSt(); if (!st) return;
        var i = st.bookmarks.indexOf(page);
        if (i !== -1) { st.bookmarks.splice(i, 1); st.updatedAt = Date.now(); saveState(); updateBookmarkBtn(); }
        if (rs.panelOpen && rs.panelTab === "bookmarks") renderPanel();
    }
    function updateZoomUI() {
        if (zoomFitBtn) zoomFitBtn.textContent = Math.round((readerState.zoom || 1) * 100) + "%";
        if (zoomOutBtn) zoomOutBtn.disabled = (readerState.zoom || 1) <= ZOOM_MIN + 0.001;
        if (zoomInBtn) zoomInBtn.disabled = (readerState.zoom || 1) >= ZOOM_MAX - 0.001;
    }
    function zoomFocusFromPoint(cx, cy) {
        var r = readerWrap ? readerWrap.getBoundingClientRect() : null;
        if (!r || r.width < 2 || r.height < 2) return null;
        return {
            u: Math.max(0, Math.min(1, (cx - r.left) / r.width)),
            v: Math.max(0, Math.min(1, (cy - r.top) / r.height)),
            cx: cx, cy: cy
        };
    }
    function setZoom(z, cx, cy) {
        var rs = readerState;
        if (zoomWheelTimer) { clearTimeout(zoomWheelTimer); zoomWheelTimer = null; zoomWheelPoint = null; }
        var next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(z * 100) / 100));
        if (next === rs.zoom) { updateZoomUI(); return; }
        var sr = readerStage.getBoundingClientRect();
        if (cx === undefined || cy === undefined) { cx = sr.left + sr.width / 2; cy = sr.top + sr.height / 2; }
        rs.zoomFocus = zoomFocusFromPoint(cx, cy);
        rs.zoom = next;
        updateZoomUI();
        if (rs.open && rs.mode === "pdfjs") { rs.renderedKey = ""; renderReaderPage(); }
    }
    function queueWheelZoom(z, cx, cy) {
        var rs = readerState;
        if (!rs.open || rs.mode !== "pdfjs") return;
        var next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(z * 100) / 100));
        rs.zoom = next;
        updateZoomUI();
        zoomWheelPoint = { cx: cx, cy: cy };
        if (zoomWheelTimer) clearTimeout(zoomWheelTimer);
        zoomWheelTimer = setTimeout(function () {
            zoomWheelTimer = null;
            var r2 = readerState;
            if (!r2.open || r2.mode !== "pdfjs") { zoomWheelPoint = null; return; }
            var sr = readerStage.getBoundingClientRect();
            var p = zoomWheelPoint || { cx: sr.left + sr.width / 2, cy: sr.top + sr.height / 2 };
            zoomWheelPoint = null;
            r2.zoomFocus = zoomFocusFromPoint(p.cx, p.cy);
            r2.renderedKey = "";
            renderReaderPage();
        }, 70);
    }
    function renderPins() {
        if (!readerPins) return;
        var rs = readerState;
        if (!rs.open || rs.mode !== "pdfjs" || !rs.pageLayout) { readerPins.innerHTML = ""; return; }
        var layout = rs.pageLayout;
        var html = "";
        layout.pages.forEach(function (box) {
            var list = currentAnnotations().filter(function (a) { return a.page === box.page; }).sort(function (a, b) { return a.createdAt - b.createdAt; });
            list.forEach(function (a, i) {
                var left = ((box.x + a.x * box.w) / layout.totalW * 100).toFixed(2);
                var top = ((box.y + a.y * box.h) / layout.totalH * 100).toFixed(2);
                html += '<button type="button" class="bk-pin' + (a.id === rs.activeNoteId ? " is-focus" : "") + '" data-note-id="' + esc(a.id) + '" style="left:' + left + '%;top:' + top + '%;--pin:' + esc(a.color) + ';" aria-label="批注 ' + (i + 1) + '：' + esc(a.text.slice(0, 30)) + '">' + (i + 1) + '</button>';
            });
        });
        readerPins.innerHTML = html;
    }
    function setAnnotating(on) {
        setTool(on ? "note" : (readerState.tool === "note" ? "pointer" : readerState.tool));
    }
    function setNoteColor(color) {
        readerState.noteColor = color;
        if (noteColors) Array.prototype.forEach.call(noteColors.querySelectorAll("[data-note-color]"), function (b) {
            b.classList.toggle("is-active", b.getAttribute("data-note-color") === color);
        });
    }
    function openNoteEditor(noteId, pos) {
        var rs = readerState; if (!rs.open) return;
        rs.editingNoteId = noteId || "";
        if (noteId) {
            var a = findAnnotation(noteId); if (!a) return;
            rs.pendingPos = { page: a.page, x: a.x, y: a.y };
            if (noteTitle) noteTitle.textContent = "编辑批注";
            if (notePageText) notePageText.textContent = "第 " + a.page + " 页 · " + fmtNoteTime(a.createdAt);
            if (noteText) noteText.value = a.text;
            setNoteColor(a.color);
            if (noteDelete) noteDelete.hidden = false;
            rs.activeNoteId = a.id;
            rs.activePage = a.page;
            updateReaderUI();
            renderPins();
        } else {
            if (!pos) return;
            rs.pendingPos = pos;
            rs.activePage = pos.page;
            if (noteTitle) noteTitle.textContent = "添加批注";
            if (notePageText) notePageText.textContent = "第 " + pos.page + " 页";
            if (noteText) noteText.value = "";
            setNoteColor(rs.noteColor || "#ffd60a");
            if (noteDelete) noteDelete.hidden = true;
        }
        if (annotateTip) annotateTip.hidden = true;
        if (readerStage) readerStage.classList.remove("is-annotating");
        if (noteEditor) noteEditor.hidden = false;
        setTimeout(function () { if (noteText && noteEditor && !noteEditor.hidden) { try { noteText.focus({ preventScroll: true }); } catch (e) { noteText.focus(); } } }, 30);
    }
    function closeNoteEditor(silent) {
        if (!noteEditor || noteEditor.hidden) { readerState.editingNoteId = ""; readerState.pendingPos = null; return; }
        noteEditor.hidden = true;
        readerState.editingNoteId = ""; readerState.pendingPos = null;
        if (readerState.annotating && annotateTip) annotateTip.hidden = false;
        if (!silent) { try { noteText.blur(); } catch (e) {} }
    }
    function saveNoteFromEditor() {
        var rs = readerState; if (!rs.pendingPos) return;
        var text = noteText ? noteText.value.trim() : "";
        if (!text) {
            if (noteText) { noteText.focus(); noteText.classList.add("is-error"); setTimeout(function () { noteText.classList.remove("is-error"); }, 900); }
            return;
        }
        var st = currentSt(); if (!st) return;
        if (rs.editingNoteId) {
            var a = findAnnotation(rs.editingNoteId);
            if (a) { a.text = text; a.color = rs.noteColor; }
        } else {
            var id = "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            st.annotations.push({ id: id, page: rs.pendingPos.page, x: rs.pendingPos.x, y: rs.pendingPos.y, color: rs.noteColor, text: text, createdAt: Date.now() });
            rs.activeNoteId = id;
        }
        st.updatedAt = Date.now();
        saveState();
        closeNoteEditor(true);
        setAnnotating(false);
        renderPins();
        if (rs.panelOpen && rs.panelTab === "notes") renderPanel();
    }
    function deleteAnnotation(id) {
        var rs = readerState, st = currentSt(); if (!st) return;
        var before = st.annotations.length;
        st.annotations = st.annotations.filter(function (a) { return a.id !== id; });
        if (st.annotations.length === before) return;
        st.updatedAt = Date.now();
        saveState();
        if (rs.editingNoteId === id) closeNoteEditor(true);
        if (rs.activeNoteId === id) rs.activeNoteId = "";
        renderPins();
        if (rs.panelOpen && rs.panelTab === "notes") renderPanel();
    }
    function exportNotes() {
        var st = currentSt(), book = readerState.book || {};
        if (!st || !st.annotations.length) return;
        var lines = ["# 《" + (book.title || "未命名") + "》批注", "作者：" + (book.author || "佚名"), "导出时间：" + new Date().toLocaleString(), ""];
        st.annotations.slice().sort(function (a, b) { return a.page - b.page || a.createdAt - b.createdAt; }).forEach(function (a, i) {
            lines.push("## " + (i + 1) + ". 第 " + a.page + " 页 · " + fmtNoteTime(a.createdAt));
            lines.push("");
            lines.push(a.text);
            lines.push("");
        });
        var blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url; a.download = (book.title || "book") + "-批注.md";
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }
    function updatePanelTabsUI() {
        if (!readerPanel) return;
        Array.prototype.forEach.call(readerPanel.querySelectorAll("[data-bk-ptab]"), function (b) {
            var on = b.getAttribute("data-bk-ptab") === readerState.panelTab;
            b.classList.toggle("active", on);
            b.setAttribute("aria-selected", on ? "true" : "false");
        });
    }
    function setPanelOpen(open) {
        var rs = readerState;
        var next = Boolean(open) && rs.open;
        var changed = next !== rs.panelOpen;
        rs.panelOpen = next;
        if (readerPanel) readerPanel.hidden = !next;
        if (readerPanelBtn) {
            readerPanelBtn.classList.toggle("is-on", next);
            readerPanelBtn.setAttribute("aria-pressed", next ? "true" : "false");
        }
        if (next) renderPanel();
        else { rs.thumbToken++; disconnectThumbObserver(); }
        if (changed && rs.open && rs.mode === "pdfjs" && rs.total) {
            setTimeout(function () { if (readerState.open && !readerClosing && readerState.mode === "pdfjs") renderReaderPage(); }, 40);
        }
    }
    function setPanelTab(tab) {
        readerState.panelTab = tab || "thumbs";
        readerState.thumbToken++;
        disconnectThumbObserver();
        updatePanelTabsUI();
        if (readerState.panelOpen) renderPanel();
    }
    function renderPanel() {
        var rs = readerState;
        if (!rs.panelOpen || !readerPanelBody) return;
        var st = currentSt();
        if (!st) { readerPanelBody.innerHTML = '<div class="bk-panel-empty">请先打开一本 PDF 书籍。</div>'; return; }
        var html = "";
        function pulsePanel() {
            if (!readerPanelBody) return;
            readerPanelBody.classList.remove("bk-panel-anim");
            void readerPanelBody.offsetWidth;
            readerPanelBody.classList.add("bk-panel-anim");
        }
        if (rs.panelTab === "thumbs") {
            if (rs.mode !== "pdfjs" || !rs.doc || !rs.total) {
                readerPanelBody.innerHTML = '<div class="bk-panel-empty">正在载入页面缩略图…</div>';
                pulsePanel();
                return;
            }
            var token = ++rs.thumbToken;
            var items = [];
            for (var p = 1; p <= rs.total; p++) {
                var cached = rs.thumbs[p];
                items.push('<button class="bk-thumb-item' + (p === activePageNum() ? " is-current" : "") + '" type="button" data-bk-pact="thumb-go" data-page="' + p + '"><span class="bk-thumb-frame">' +
                    (cached ? '<img src="' + cached + '" alt="第 ' + p + ' 页预览">' : '<span class="bk-thumb-placeholder" data-thumb-page="' + p + '">' + p + '</span>') +
                    '</span><span class="bk-thumb-num">' + p + '</span></button>');
            }
            readerPanelBody.innerHTML = '<div class="bk-thumb-list">' + items.join("") + '</div>';
            pulsePanel();
            observeThumbnails(token);
            return;
        }
        if (rs.panelTab === "bookmarks") {
            var actPage = activePageNum();
            var pages = st.bookmarks.slice().sort(function (a, b) { return a - b; });
            html += '<div class="bk-panel-toolbar"><button class="bk-panel-action" type="button" data-bk-pact="bookmark-toggle">' + (isBookmarked(actPage) ? "移除第 " + actPage + " 页书签" : "书签第 " + actPage + " 页") + '</button></div>';
            if (!pages.length) html += '<div class="bk-panel-empty">还没有书签。翻到想记住的页面，点击上方按钮即可加入书签。</div>';
            else html += pages.map(function (page) {
                return '<div class="bk-bookmark-item"><button class="bk-bookmark-jump" type="button" data-bk-pact="bookmark-go" data-page="' + page + '"><i class="fa-solid fa-bookmark" style="color:var(--bk-blue)"></i><span>第 ' + page + ' 页</span></button><span class="bk-note-item-time">' + (page === actPage ? "当前页" : "") + '</span><button class="bk-note-item-del" type="button" data-bk-pact="bookmark-del" data-page="' + page + '" aria-label="移除书签" title="移除书签"><i class="fa-solid fa-xmark"></i></button></div>';
            }).join("");
        } else if (rs.panelTab === "outline") {
            if (!rs.outlineLoaded) html = '<div class="bk-panel-empty">正在读取目录…</div>';
            else if (!rs.outline || !rs.outline.length) html = '<div class="bk-panel-empty">这份 PDF 没有内置目录。</div>';
            else html = rs.outline.map(function (it) {
                return '<button class="bk-outline-item" type="button" data-bk-pact="outline-go" data-page="' + it.page + '" style="padding-left:' + (8 + Math.min(it.depth, 4) * 14) + 'px">' + esc(it.title) + (it.page > 0 ? '<span class="bk-outline-page">' + it.page + '</span>' : "") + '</button>';
            }).join("");
        } else {
            var list = st.annotations.slice().sort(function (a, b) { return a.page - b.page || a.createdAt - b.createdAt; });
            html += '<div class="bk-panel-toolbar"><button class="bk-panel-action" type="button" data-bk-pact="annotate">' + (rs.annotating ? "取消添加批注" : "＋ 添加批注") + '</button>' + (list.length ? '<button class="bk-panel-ghost" type="button" data-bk-pact="export-notes">导出批注</button>' : "") + '</div>';
            html += '<p class="bk-panel-hint">' + (rs.annotating ? "点击页面任意位置放置批注，点击已有标记可编辑。" : "点击「添加批注」后在页面上点选位置，记录想法、摘录或疑问。") + '</p>';
            if (!list.length) html += '<div class="bk-panel-empty">这一本书还没有批注。' + (rs.mode === "pdfjs" ? "点击上方「添加批注」开始记录吧。" : "当前为浏览器内置阅读器模式，添加批注需等待 PDF.js 加载成功。") + '</div>';
            else html += list.map(function (a) {
                return '<article class="bk-note-item' + (a.id === rs.activeNoteId ? " is-active" : "") + '" data-note-item="' + esc(a.id) + '">' +
                    '<div class="bk-note-item-head"><span class="bk-note-dot" style="--nc:' + esc(a.color) + ';"></span>' +
                    '<button class="bk-note-item-page" type="button" data-bk-pact="note-go" data-note-id="' + esc(a.id) + '">第 ' + a.page + ' 页</button>' +
                    '<span class="bk-note-item-time">' + esc(fmtNoteTime(a.createdAt)) + '</span>' +
                    '<button class="bk-note-item-del" type="button" data-bk-pact="note-edit" data-note-id="' + esc(a.id) + '" aria-label="编辑批注" title="编辑"><i class="fa-solid fa-pen"></i></button>' +
                    '<button class="bk-note-item-del" type="button" data-bk-pact="note-del" data-note-id="' + esc(a.id) + '" aria-label="删除批注" title="删除"><i class="fa-solid fa-trash-can"></i></button>' +
                    '</div><p class="bk-note-item-text">' + esc(a.text) + '</p></article>';
            }).join("");
        }
        readerPanelBody.innerHTML = html;
        pulsePanel();
    }
    async function resolveOutlinePage(doc, dest) {
        try {
            if (!dest) return 0;
            if (typeof dest === "string") dest = await doc.getDestination(dest);
            if (Array.isArray(dest) && dest.length) {
                var ref = dest[0];
                if (typeof ref === "number") return ref + 1;
                try { var idx = await doc.getPageIndex(ref); if (Number.isFinite(idx)) return idx + 1; } catch (e) {}
            }
        } catch (e) {}
        return 0;
    }
    async function flattenOutline(doc, items, depth, out) {
        if (!Array.isArray(items)) return;
        for (var i = 0; i < items.length && out.length < 300; i++) {
            var it = items[i]; if (!it) continue;
            var page = await resolveOutlinePage(doc, it.dest);
            var title = String(it.title || "未命名").replace(/\s+/g, " ").trim() || "未命名";
            out.push({ title: title, page: page, depth: depth || 0 });
            if (Array.isArray(it.items) && it.items.length) await flattenOutline(doc, it.items, (depth || 0) + 1, out);
        }
    }
    function loadOutline(doc, token) {
        var rs = readerState;
        rs.outline = []; rs.outlineLoaded = false;
        if (rs.panelOpen && rs.panelTab === "outline") renderPanel();
        try {
            doc.getOutline().then(function (items) {
                if (token !== rs.token || !rs.open) return;
                if (!items || !items.length) { rs.outline = []; rs.outlineLoaded = true; if (rs.panelOpen && rs.panelTab === "outline") renderPanel(); return; }
                var out = [];
                return flattenOutline(doc, items, 0, out).then(function () {
                    if (token !== rs.token || !rs.open) return;
                    rs.outline = out; rs.outlineLoaded = true;
                    if (rs.panelOpen && rs.panelTab === "outline") renderPanel();
                });
            }).catch(function () {
                if (token !== rs.token || !rs.open) return;
                rs.outline = []; rs.outlineLoaded = true;
                if (rs.panelOpen && rs.panelTab === "outline") renderPanel();
            });
        } catch (e) { rs.outline = []; rs.outlineLoaded = true; }
    }
    /* ---------- GoodNotes-style drawing tools, thumbnails & auto-fit ---------- */
    function updateActiveThumb() {
        var rs = readerState;
        if (!rs.open || !rs.panelOpen || rs.panelTab !== "thumbs" || !readerPanelBody) return;
        var items = readerPanelBody.querySelectorAll(".bk-thumb-item");
        var cur = null;
        var active = activePageNum();
        Array.prototype.forEach.call(items, function (it) {
            var on = Number(it.getAttribute("data-page")) === active;
            it.classList.toggle("is-current", on);
            if (on) cur = it;
        });
        if (cur) {
            var br = readerPanelBody.getBoundingClientRect(), cr = cur.getBoundingClientRect();
            if (cr.top < br.top + 4) readerPanelBody.scrollTop -= (br.top - cr.top + 12);
            else if (cr.bottom > br.bottom - 4) readerPanelBody.scrollTop += (cr.bottom - br.bottom + 12);
        }
    }
    function applyThumb(p, url) {
        if (!readerPanelBody) return;
        var holder = readerPanelBody.querySelector('[data-thumb-page="' + p + '"]');
        if (!holder) return;
        var frame = holder.parentNode;
        if (frame && !frame.querySelector("img")) {
            var img = document.createElement("img");
            img.src = url; img.alt = "第 " + p + " 页预览";
            holder.parentNode.replaceChild(img, holder);
        }
    }
    function disconnectThumbObserver() {
        var rs = readerState;
        if (rs.thumbObserver) { try { rs.thumbObserver.disconnect(); } catch (e) {} rs.thumbObserver = null; }
        rs.thumbQueue = []; rs.thumbActiveToken = 0;
    }
    function observeThumbnails(token) {
        var rs = readerState;
        disconnectThumbObserver();
        rs.thumbActiveToken = token;
        var holders = readerPanelBody ? readerPanelBody.querySelectorAll(".bk-thumb-placeholder") : [];
        if (!holders.length) return;
        if (!("IntersectionObserver" in window)) {
            Array.prototype.forEach.call(holders, function (h) { queueThumb(Number(h.getAttribute("data-thumb-page")), token); });
            return;
        }
        rs.thumbObserver = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                var holder = entry.target;
                var p = Number(holder.getAttribute("data-thumb-page"));
                rs.thumbObserver && rs.thumbObserver.unobserve(holder);
                queueThumb(p, token);
            });
        }, { root: readerPanelBody, rootMargin: "360px 0px" });
        Array.prototype.forEach.call(holders, function (h) { rs.thumbObserver.observe(h); });
    }
    function queueThumb(p, token) {
        var rs = readerState;
        if (!p || token !== rs.thumbToken) return;
        if (rs.thumbs[p]) { applyThumb(p, rs.thumbs[p]); return; }
        if (rs.thumbQueue.indexOf(p) !== -1) return;
        rs.thumbQueue.push(p);
        pumpThumbs(token);
    }
    async function pumpThumbs(token) {
        var rs = readerState;
        if (rs.thumbBusy) return;
        if (token !== rs.thumbToken || !rs.open || !rs.panelOpen || rs.panelTab !== "thumbs" || !rs.doc) { rs.thumbQueue = []; return; }
        var p = rs.thumbQueue.shift();
        if (!p) return;
        rs.thumbBusy = true;
        try {
            if (!rs.thumbs[p]) {
                var page = await rs.doc.getPage(p);
                if (token !== rs.thumbToken || !rs.open) { rs.thumbBusy = false; rs.thumbQueue = []; return; }
                var base = page.getViewport({ scale: 1 });
                var dpr = Math.min(window.devicePixelRatio || 1, 2);
                var vp = page.getViewport({ scale: (150 / base.width) * dpr });
                var c = document.createElement("canvas");
                c.width = Math.max(1, Math.round(vp.width)); c.height = Math.max(1, Math.round(vp.height));
                var ctx = c.getContext("2d");
                ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
                await page.render({ canvasContext: ctx, viewport: vp }).promise;
                if (token !== rs.thumbToken || !rs.open) { rs.thumbBusy = false; rs.thumbQueue = []; return; }
                rs.thumbs[p] = c.toDataURL("image/jpeg", 0.78);
            }
            applyThumb(p, rs.thumbs[p]);
        } catch (e) {}
        rs.thumbBusy = false;
        if (rs.thumbQueue.length) pumpThumbs(token);
    }
    function currentWidthNorm() {
        var rs = readerState;
        var arr = rs.tool === "highlighter" ? HL_WIDTHS : PEN_WIDTHS;
        return arr[rs.drawWidth] || arr[1];
    }
    function getPageStrokes(page) {
        var st = currentSt(); if (!st) return [];
        if (!Array.isArray(st.drawings[page])) st.drawings[page] = [];
        return st.drawings[page];
    }
    function cloneStrokes(list) {
        if (!Array.isArray(list)) return [];
        return list.map(function (s) {
            return { tool: s.tool || "pen", color: s.color || "#1d1d1f", width: Number(s.width) || 0.004, points: (s.points || []).map(function (p) { return { x: Number(p.x) || 0, y: Number(p.y) || 0 }; }) };
        });
    }
    function updateStageClasses() {
        var rs = readerState, st = readerStage; if (!st) return;
        var drawing = rs.mode === "pdfjs" && !rs.annotating && (rs.tool === "pen" || rs.tool === "highlighter" || rs.tool === "eraser");
        st.classList.toggle("is-annotating", Boolean(rs.annotating));
        st.classList.toggle("is-drawing", drawing);
        st.classList.toggle("tool-pen", drawing && rs.tool === "pen");
        st.classList.toggle("tool-highlighter", drawing && rs.tool === "highlighter");
        st.classList.toggle("tool-eraser", drawing && rs.tool === "eraser");
        var canPan = rs.open && rs.mode === "pdfjs" && !drawing && !rs.annotating && rs.tool === "pointer" && (st.scrollWidth > st.clientWidth + 2 || st.scrollHeight > st.clientHeight + 2);
        st.classList.toggle("is-pannable", canPan);
    }
    function updateDrawbarUI() {
        var rs = readerState;
        var disabled = !rs.open || rs.mode !== "pdfjs";
        if (drawbar) drawbar.classList.toggle("is-disabled", disabled);
        toolBtns.forEach(function (b) {
            b.disabled = disabled;
            b.classList.toggle("is-active", !disabled && b.getAttribute("data-bk-tool") === rs.tool);
        });
        colorDots.forEach(function (d) {
            d.disabled = disabled;
            d.classList.toggle("is-active", d.getAttribute("data-draw-color") === rs.drawColor);
        });
        widthDots.forEach(function (w) {
            w.disabled = disabled;
            w.classList.toggle("is-active", Number(w.getAttribute("data-draw-width")) === rs.drawWidth);
        });
        if (undoBtn) undoBtn.disabled = disabled || !rs.undoStack.length;
        if (redoBtn) redoBtn.disabled = disabled || !rs.redoStack.length;
        if (clearBtn) clearBtn.disabled = disabled || !currentSt() || getPageStrokes(activePageNum()).length === 0;
    }
    function setTool(tool) {
        var rs = readerState;
        if (!rs.open) return;
        if (rs.mode !== "pdfjs") tool = "pointer";
        if (tool === "note" && rs.mode !== "pdfjs") tool = "pointer";
        if (rs.tool === "note" && tool !== "note") {
            rs.annotating = false;
            if (annotateTip) annotateTip.hidden = true;
        }
        rs.tool = tool || "pointer";
        if (rs.tool === "note") {
            rs.annotating = true;
            if (annotateTip) annotateTip.hidden = false;
        }
        drawingState.active = false; drawingState.stroke = null;
        updateStageClasses();
        updateDrawbarUI();
        if (rs.panelOpen && rs.panelTab === "notes") renderPanel();
    }
    function setupDrawCanvas() {
        var rs = readerState;
        if (!drawCanvas || !readerWrap) return;
        var r = readerWrap.getBoundingClientRect();
        var w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
        rs.drawCssW = w; rs.drawCssH = h;
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        drawCanvas.width = Math.round(w * dpr);
        drawCanvas.height = Math.round(h * dpr);
        drawCanvas.dataset.dpr = String(dpr);
        redrawDrawings();
        updateDrawbarUI();
    }
    function drawOneStroke(ctx, s, box) {
        var pts = s.points || []; if (!pts.length) return;
        var ox = box.x, oy = box.y, w = box.w, h = box.h;
        ctx.save();
        ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = s.color || "#1d1d1f";
        var lw = Math.max(0.8, (Number(s.width) || 0.004) * w);
        if (s.tool === "highlighter") {
            lw = Math.max(6, (Number(s.width) || 0.03) * w);
            ctx.globalAlpha = 0.32;
        } else {
            ctx.globalAlpha = 1;
        }
        ctx.lineWidth = lw;
        var xAt = function (p) { return ox + p.x * w; }, yAt = function (p) { return oy + p.y * h; };
        if (pts.length === 1) {
            ctx.beginPath(); ctx.arc(xAt(pts[0]), yAt(pts[0]), Math.max(0.7, lw / 2), 0, Math.PI * 2);
            ctx.fillStyle = s.color || "#1d1d1f"; ctx.fill(); ctx.restore(); return;
        }
        ctx.beginPath(); ctx.moveTo(xAt(pts[0]), yAt(pts[0]));
        for (var i = 1; i < pts.length - 1; i++) {
            var mx = (xAt(pts[i]) + xAt(pts[i + 1])) / 2, my = (yAt(pts[i]) + yAt(pts[i + 1])) / 2;
            ctx.quadraticCurveTo(xAt(pts[i]), yAt(pts[i]), mx, my);
        }
        var last = pts[pts.length - 1];
        ctx.lineTo(xAt(last), yAt(last));
        ctx.stroke(); ctx.restore();
    }
    function redrawDrawings(tempStroke) {
        var rs = readerState;
        if (!drawCanvas) return;
        var ctx = drawCanvas.getContext("2d");
        var w = rs.drawCssW, h = rs.drawCssH, dpr = Number(drawCanvas.dataset.dpr) || 1;
        if (!w || !h) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        if (!rs.open || rs.mode !== "pdfjs" || !rs.pageLayout) return;
        rs.pageLayout.pages.forEach(function (box) {
            var list = getPageStrokes(box.page);
            for (var i = 0; i < list.length; i++) drawOneStroke(ctx, list[i], box);
            if (tempStroke && drawingState.page === box.page) drawOneStroke(ctx, tempStroke, box);
        });
    }
    function pagePointFromEvent(e, rectSource) {
        var rs = readerState, layout = rs.pageLayout;
        if (!layout || !layout.pages || !layout.pages.length) return null;
        var el = rectSource || readerWrap || drawCanvas;
        var r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return null;
        var px = (e.clientX - r.left) / r.width * layout.totalW;
        var py = (e.clientY - r.top) / r.height * layout.totalH;
        for (var i = 0; i < layout.pages.length; i++) {
            var b = layout.pages[i];
            if (px >= b.x && px <= b.x + b.w && py >= b.y - 2 && py <= b.y + b.h + 2) {
                return { page: b.page, x: Math.max(0, Math.min(1, (px - b.x) / b.w)), y: Math.max(0, Math.min(1, (py - b.y) / b.h)), box: b };
            }
        }
        return null;
    }
    function localPointOnBox(e, box) {
        var rs = readerState, layout = rs.pageLayout;
        var el = readerWrap || drawCanvas;
        var r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return { x: 0.5, y: 0.5 };
        var px = (e.clientX - r.left) / r.width * layout.totalW;
        var py = (e.clientY - r.top) / r.height * layout.totalH;
        return {
            x: Math.max(0, Math.min(1, (px - box.x) / box.w)),
            y: Math.max(0, Math.min(1, (py - box.y) / box.h))
        };
    }
    function commitDrawChange(before, page) {
        var rs = readerState, st = currentSt();
        if (!st) return;
        page = page || activePageNum();
        var after = cloneStrokes(getPageStrokes(page));
        rs.undoStack.push({ page: page, before: before, after: after });
        if (rs.undoStack.length > 80) rs.undoStack.shift();
        rs.redoStack = [];
        st.updatedAt = Date.now();
        saveState();
        redrawDrawings();
        updateDrawbarUI();
    }
    function pageVisible(page) {
        var rs = readerState;
        return !!(rs.pageLayout && rs.pageLayout.pages.some(function (b) { return b.page === page; }));
    }
    function undoDraw() {
        var rs = readerState; if (!rs.undoStack.length || !rs.open || rs.mode !== "pdfjs") return;
        var entry = rs.undoStack.pop(); var st = currentSt(); if (!st) return;
        st.drawings[entry.page] = cloneStrokes(entry.before);
        rs.redoStack.push(entry);
        st.updatedAt = Date.now(); saveState();
        rs.activePage = entry.page;
        if (!pageVisible(entry.page)) { goPage(entry.page); }
        else { redrawDrawings(); updateReaderUI(); updateActiveThumb(); updateDrawbarUI(); }
    }
    function redoDraw() {
        var rs = readerState; if (!rs.redoStack.length || !rs.open || rs.mode !== "pdfjs") return;
        var entry = rs.redoStack.pop(); var st = currentSt(); if (!st) return;
        st.drawings[entry.page] = cloneStrokes(entry.after);
        rs.undoStack.push(entry);
        st.updatedAt = Date.now(); saveState();
        rs.activePage = entry.page;
        if (!pageVisible(entry.page)) { goPage(entry.page); }
        else { redrawDrawings(); updateReaderUI(); updateActiveThumb(); updateDrawbarUI(); }
    }
    function clearPageDrawings() {
        var rs = readerState; if (!rs.open || rs.mode !== "pdfjs") return;
        var page = activePageNum();
        var before = cloneStrokes(getPageStrokes(page));
        if (!before.length) return;
        var st = currentSt(); if (!st) return;
        st.drawings[page] = [];
        commitDrawChange(before, page);
    }
    function strokeHit(s, px, py, w, h, radius) {
        var pts = s.points || []; if (!pts.length) return false;
        var lw = Math.max(4, (Number(s.width) || 0.004) * w);
        var th = Math.max(radius, lw / 2 + 6);
        var th2 = th * th;
        function dist2(x1, y1, x2, y2) { var dx = x1 - x2, dy = y1 - y2; return dx * dx + dy * dy; }
        if (pts.length === 1) return dist2(pts[0].x * w, pts[0].y * h, px, py) <= th2;
        for (var i = 0; i < pts.length - 1; i++) {
            var ax = pts[i].x * w, ay = pts[i].y * h, bx = pts[i + 1].x * w, by = pts[i + 1].y * h;
            var vx = bx - ax, vy = by - ay, len2 = vx * vx + vy * vy;
            var t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len2)) : 0;
            if (dist2(ax + vx * t, ay + vy * t, px, py) <= th2) return true;
        }
        return false;
    }
    function eraseStrokeAtPage(page, x, y, box) {
        var list = getPageStrokes(page);
        var px = x * box.w, py = y * box.h;
        var kept = [], changed = false;
        for (var i = 0; i < list.length; i++) {
            if (strokeHit(list[i], px, py, box.w, box.h, 9)) changed = true;
            else kept.push(list[i]);
        }
        if (changed) {
            var st = currentSt(); if (st) st.drawings[page] = kept;
            drawingState.erasedAny = true;
            redrawDrawings();
            updateDrawbarUI();
        }
    }

    /* ---------- Wiring ---------- */
    navButtons.forEach(function (btn) {
        btn.addEventListener("click", function () { navigate(btn.getAttribute("data-bk-nav")); });
    });
    document.addEventListener("click", function (e) {
        if (!e.target || !e.target.closest) return;
        var open = e.target.closest("[data-bk-open]");
        if (open) { openReader(open.getAttribute("data-bk-open"), open); return; }
        var menu = e.target.closest("[data-bk-menu]");
        if (menu) { openSheet(menu.getAttribute("data-bk-menu")); return; }
        var goto = e.target.closest("[data-bk-goto]");
        if (goto) { navigate(goto.getAttribute("data-bk-goto")); return; }
        var retry = e.target.closest("[data-bk-retry]");
        if (retry) { loadBooks(); return; }
    });
    [ [searchInput, searchClear], [mobileSearchInput, mobileSearchClear] ].forEach(function (pair) {
        var inp = pair[0], clr = pair[1];
        if (inp) {
            inp.addEventListener("input", function () { performSearch(inp.value); });
            inp.addEventListener("keydown", function (e) {
                if (e.key === "Escape") {
                    e.preventDefault(); e.stopPropagation();
                    if (inp.value) performSearch("");
                    else if (inp === mobileSearchInput) closeMobileSearch(false);
                }
            });
        }
        if (clr) clr.addEventListener("click", function () {
            performSearch("");
            if (inp) { try { inp.focus(); } catch (e) {} }
        });
    });
    if (mobileSearchBtn) {
        mobileSearchBtn.addEventListener("click", function () {
            if (mobileSearchWrap && mobileSearchWrap.hidden) openMobileSearch();
            else closeMobileSearch(false);
        });
    }
    if (mobileSearchClose) mobileSearchClose.addEventListener("click", function () { closeMobileSearch(true); });
    if (dockMoreBtn) {
        dockMoreBtn.addEventListener("click", function () {
            if (moreSheet && moreSheet.hidden) openMoreSheet();
            else closeMoreSheet();
        });
    }
    if (moreBackdrop) moreBackdrop.addEventListener("click", function () { closeMoreSheet(); });
    if (moreCloseBtn) moreCloseBtn.addEventListener("click", function () { closeMoreSheet(); });
    if ($("bk-goal-edit")) {
        $("bk-goal-edit").addEventListener("click", openGoalModal);
    }
    if (goalModal) {
        goalModal.addEventListener("click", function (e) {
            if (e.target.closest && e.target.closest("[data-goal-close]")) closeGoalModal();
        });
        Array.prototype.forEach.call(goalModal.querySelectorAll("[data-goal-preset]"), function (b) {
            b.addEventListener("click", function () { goalDraft = Number(b.getAttribute("data-goal-preset")) || 30; syncGoalDraftUI(false); });
        });
        Array.prototype.forEach.call(goalModal.querySelectorAll("[data-goal-step]"), function (b) {
            b.addEventListener("click", function () { goalDraft = clampGoal(goalDraft + Number(b.getAttribute("data-goal-step") || 0)); syncGoalDraftUI(false); });
        });
        if (goalInput) {
            goalInput.addEventListener("input", function () {
                var raw = goalInput.value.trim();
                if (raw === "") return;
                var n = Number(raw);
                if (!Number.isFinite(n)) return;
                goalDraft = Math.max(5, Math.min(300, Math.round(n / 5) * 5 || 5));
                if (goalRange) goalRange.value = String(goalDraft);
                if (goalPresets) Array.prototype.forEach.call(goalPresets.querySelectorAll("[data-goal-preset]"), function (b) {
                    b.classList.toggle("is-active", Number(b.getAttribute("data-goal-preset")) === goalDraft);
                });
            });
            goalInput.addEventListener("blur", function () {
                if (goalInput.value.trim() === "" || !Number.isFinite(Number(goalInput.value))) { syncGoalDraftUI(false); return; }
                goalDraft = clampGoal(Number(goalInput.value)); syncGoalDraftUI(false);
            });
        }
        if (goalRange) goalRange.addEventListener("input", function () { goalDraft = clampGoal(goalRange.value); syncGoalDraftUI(false); });
        if ($("bk-goal-save")) $("bk-goal-save").addEventListener("click", saveGoalModal);
        if ($("bk-goal-cancel")) $("bk-goal-cancel").addEventListener("click", closeGoalModal);
        if ($("bk-goal-close")) $("bk-goal-close").addEventListener("click", closeGoalModal);
    }
    if ($("bk-reader-back")) $("bk-reader-back").addEventListener("click", closeReader);
    if ($("bk-reader-close")) $("bk-reader-close").addEventListener("click", closeReader);
    if (readerScrim) readerScrim.addEventListener("click", closeReader);
    if ($("bk-reader-download")) {
        $("bk-reader-download").addEventListener("click", function () {
            if (readerState.book) downloadBookPdf(readerState.book);
        });
    }
    if (readerDownload2) readerDownload2.addEventListener("click", function () { if (readerState.book) downloadBookPdf(readerState.book); });
    if (readerRetry) readerRetry.addEventListener("click", retryReader);
    if (readerPrev) readerPrev.addEventListener("click", function () { stepPage(-1); });
    if (readerNext) readerNext.addEventListener("click", function () { stepPage(1); });
    if (readerPageInput) {
        readerPageInput.addEventListener("change", function () { goPage(readerPageInput.value); });
        readerPageInput.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); goPage(readerPageInput.value); readerPageInput.blur(); } });
    }
    if (readerPanelBtn) readerPanelBtn.addEventListener("click", function () { setPanelOpen(!readerState.panelOpen); });
    if (readerBookmarkBtn) readerBookmarkBtn.addEventListener("click", function () { toggleBookmark(activePageNum()); });
    if (readerFullBtn) readerFullBtn.addEventListener("click", toggleWebFullscreen);
    toolBtns.forEach(function (b) {
        b.addEventListener("click", function () { setTool(b.getAttribute("data-bk-tool")); });
    });
    colorDots.forEach(function (d) {
        d.addEventListener("click", function () {
            var rs = readerState; rs.drawColor = d.getAttribute("data-draw-color") || "#1d1d1f";
            if (rs.tool === "pointer" || rs.tool === "note") setTool("pen");
            updateDrawbarUI();
        });
    });
    widthDots.forEach(function (w) {
        w.addEventListener("click", function () {
            var rs = readerState; rs.drawWidth = Math.max(0, Math.min(2, Number(w.getAttribute("data-draw-width")) || 0));
            if (rs.tool === "pointer" || rs.tool === "note") setTool("pen");
            updateDrawbarUI();
        });
    });
    if (undoBtn) undoBtn.addEventListener("click", undoDraw);
    if (redoBtn) redoBtn.addEventListener("click", redoDraw);
    if (clearBtn) clearBtn.addEventListener("click", clearPageDrawings);
    if (drawCanvas) {
        drawCanvas.addEventListener("pointerdown", function (e) {
            var rs = readerState;
            if (!rs.open || rs.mode !== "pdfjs") return;
            if (!(rs.tool === "pen" || rs.tool === "highlighter" || rs.tool === "eraser")) return;
            if (e.pointerType === "mouse" && e.button !== 0) return;
            e.preventDefault();
            var pt = pagePointFromEvent(e, drawCanvas);
            if (!pt) return;
            try { drawCanvas.setPointerCapture(e.pointerId); } catch (err) {}
            rs.activePage = pt.page;
            var before = cloneStrokes(getPageStrokes(pt.page));
            drawingState = { active: true, stroke: null, before: before, erasedAny: false, page: pt.page, box: pt.box };
            updateReaderUI();
            if (rs.tool === "eraser") { eraseStrokeAtPage(pt.page, pt.x, pt.y, pt.box); return; }
            drawingState.stroke = { tool: rs.tool, color: rs.drawColor, width: currentWidthNorm(), points: [{ x: pt.x, y: pt.y }] };
            redrawDrawings(drawingState.stroke);
        });
        drawCanvas.addEventListener("pointermove", function (e) {
            if (!drawingState.active) return;
            var rs = readerState; if (!rs.open || rs.mode !== "pdfjs" || !drawingState.box) return;
            e.preventDefault();
            var p = localPointOnBox(e, drawingState.box);
            if (rs.tool === "eraser") { eraseStrokeAtPage(drawingState.page, p.x, p.y, drawingState.box); return; }
            var s = drawingState.stroke; if (!s) return;
            var last = s.points[s.points.length - 1];
            var dx = (p.x - last.x) * drawingState.box.w, dy = (p.y - last.y) * drawingState.box.h;
            if (dx * dx + dy * dy < 2.2) return;
            s.points.push(p);
            redrawDrawings(s);
        });
        function endDraw(e, cancelled) {
            if (!drawingState.active) return;
            drawingState.active = false;
            var rs = readerState;
            if (cancelled) { drawingState.stroke = null; redrawDrawings(); return; }
            if (rs.tool === "eraser") {
                if (drawingState.erasedAny) commitDrawChange(drawingState.before, drawingState.page);
                else { redrawDrawings(); updateDrawbarUI(); }
            } else {
                var s = drawingState.stroke;
                if (s) { getPageStrokes(drawingState.page).push(s); commitDrawChange(drawingState.before, drawingState.page); }
            }
            drawingState.stroke = null;
            try { if (e && e.pointerId !== undefined && drawCanvas.hasPointerCapture && drawCanvas.hasPointerCapture(e.pointerId)) drawCanvas.releasePointerCapture(e.pointerId); } catch (err) {}
        }
        drawCanvas.addEventListener("pointerup", function (e) { endDraw(e, false); });
        drawCanvas.addEventListener("pointercancel", function (e) { endDraw(e, true); });
    }
    if ($("bk-panel-close")) $("bk-panel-close").addEventListener("click", function () { setPanelOpen(false); });
    if (readerPanel) {
        Array.prototype.forEach.call(readerPanel.querySelectorAll("[data-bk-ptab]"), function (tab) {
            tab.addEventListener("click", function () { setPanelTab(tab.getAttribute("data-bk-ptab")); });
        });
    }
    if (readerPanelBody) readerPanelBody.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-bk-pact]"); if (!btn) return;
        var act = btn.getAttribute("data-bk-pact"), rs = readerState, st = currentSt(); if (!st) return;
        if (act === "annotate") { if (rs.mode !== "pdfjs") { alert("当前为浏览器内置阅读器模式，暂不支持批注"); return; } setAnnotating(!rs.annotating); return; }
        if (act === "export-notes") { exportNotes(); return; }
        if (act === "note-go") { var a = findAnnotation(btn.getAttribute("data-note-id")); if (a) { rs.activeNoteId = a.id; goPage(a.page); renderPins(); renderPanel(); } return; }
        if (act === "note-edit") { var a2 = findAnnotation(btn.getAttribute("data-note-id")); if (a2) { if (a2.page !== rs.page) goPage(a2.page); openNoteEditor(a2.id); } return; }
        if (act === "note-del") { if (confirm("删除这条批注吗？")) deleteAnnotation(btn.getAttribute("data-note-id")); return; }
        if (act === "thumb-go") { var tp = Number(btn.getAttribute("data-page")); if (tp > 0) goPage(tp); return; }
        if (act === "bookmark-toggle") { toggleBookmark(activePageNum()); return; }
        if (act === "bookmark-go") { goPage(Number(btn.getAttribute("data-page"))); if (rs.panelOpen && rs.panelTab === "bookmarks") renderPanel(); return; }
        if (act === "bookmark-del") { removeBookmark(Number(btn.getAttribute("data-page"))); return; }
        if (act === "outline-go") { var p = Number(btn.getAttribute("data-page")); if (p > 0) goPage(p); return; }
    });
    if (annotateCancel) annotateCancel.addEventListener("click", function () { setAnnotating(false); });
    if (readerWrap) readerWrap.addEventListener("click", function (e) {
        var rs = readerState; if (!rs.open || rs.mode !== "pdfjs") return;
        var pin = e.target.closest ? e.target.closest(".bk-pin") : null;
        if (pin) { e.stopPropagation(); openNoteEditor(pin.getAttribute("data-note-id")); return; }
        if (!rs.annotating) return;
        var pt = pagePointFromEvent(e, readerWrap); if (!pt) return;
        rs.activePage = pt.page;
        updateReaderUI();
        openNoteEditor(null, { page: pt.page, x: Math.max(0.015, Math.min(0.985, pt.x)), y: Math.max(0.015, Math.min(0.985, pt.y)) });
    });
    if (noteColors) noteColors.addEventListener("click", function (e) {
        var b = e.target.closest("[data-note-color]"); if (b) setNoteColor(b.getAttribute("data-note-color"));
    });
    if (noteSave) noteSave.addEventListener("click", saveNoteFromEditor);
    if (noteCancel) noteCancel.addEventListener("click", function () { closeNoteEditor(); });
    if (noteDelete) noteDelete.addEventListener("click", function () {
        var id = readerState.editingNoteId; if (id && confirm("删除这条批注吗？")) deleteAnnotation(id);
    });
    if (noteEditor) noteEditor.addEventListener("click", function (e) { if (e.target === noteEditor) closeNoteEditor(); });
    if (noteText) noteText.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeNoteEditor(); }
        else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveNoteFromEditor(); }
    });
    if (zoomOutBtn) zoomOutBtn.addEventListener("click", function () { setZoom(readerState.zoom - ZOOM_STEP); });
    if (zoomInBtn) zoomInBtn.addEventListener("click", function () { setZoom(readerState.zoom + ZOOM_STEP); });
    if (zoomFitBtn) zoomFitBtn.addEventListener("click", function () { setZoom(1); });
    if (reader) reader.addEventListener("wheel", function (e) {
        var rs = readerState;
        if (!rs.open || rs.mode !== "pdfjs") return;
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            var delta = Number(e.deltaY) || 0;
            if (!delta) return;
            var stepSize = Math.min(0.25, Math.max(0.06, Math.abs(delta) / 420));
            queueWheelZoom(rs.zoom + (delta < 0 ? stepSize : -stepSize), e.clientX, e.clientY);
            return;
        }
        if (noteEditor && !noteEditor.hidden) return;
        if (e.target.closest && e.target.closest("#bk-reader-panel")) return;
        if (touchSwipe) return;
        var stage = readerStage;
        if (!stage) return;
        var canScroll = stage.scrollWidth > stage.clientWidth + 2 || stage.scrollHeight > stage.clientHeight + 2;
        if ((rs.zoom || 1) > 1.001 || canScroll) return;
        var ax = Math.abs(Number(e.deltaX) || 0), ay = Math.abs(Number(e.deltaY) || 0);
        if (ax < 1 && ay < 1) return;
        var primaryX = ax > ay * 1.25;
        var dv = primaryX ? Number(e.deltaX) : Number(e.deltaY);
        if (!dv || Math.abs(dv) < 0.4) return;
        e.preventDefault();
        if (wheelTurnLock) return;
        wheelTurnSum += dv;
        if (wheelTurnResetTimer) clearTimeout(wheelTurnResetTimer);
        wheelTurnResetTimer = setTimeout(function () { wheelTurnSum = 0; wheelTurnResetTimer = null; }, 200);
        if (Math.abs(wheelTurnSum) > 55) {
            var dir = wheelTurnSum > 0 ? 1 : -1;
            wheelTurnSum = 0;
            wheelTurnLock = true;
            setTimeout(function () { wheelTurnLock = false; }, 420);
            stepPage(dir);
        }
    }, { passive: false });
    if (readerStage) {
        var readerTouchIgnored = function (target) {
            return !!(target && target.closest && target.closest("#bk-reader-panel, .bk-pin, #bk-note-editor, .bk-reader-error, button, a"));
        };
        readerStage.addEventListener("touchstart", function (e) {
            var rs = readerState;
            if (!rs.open || rs.mode !== "pdfjs") return;
            if (readerTouchIgnored(e.target)) return;
            if (e.touches && e.touches.length >= 2) {
                if (rs.tool !== "pointer" || rs.annotating) return;
                e.preventDefault();
                touchSwipe = null; touchPan = null;
                var t1 = e.touches[0], t2 = e.touches[1];
                var mx = (t1.clientX + t2.clientX) / 2, my = (t1.clientY + t2.clientY) / 2;
                var pdx = t2.clientX - t1.clientX, pdy = t2.clientY - t1.clientY;
                pinchState = { startDist: Math.hypot(pdx, pdy) || 1, startZoom: rs.zoom || 1, zoom: rs.zoom || 1, midX: mx, midY: my, startMidX: mx, startMidY: my, originSet: false };
                if (readerWrap) readerWrap.style.willChange = "transform";
                return;
            }
            if (rs.tool !== "pointer" || rs.annotating) { touchSwipe = null; touchPan = null; return; }
            if (!e.touches || e.touches.length !== 1) return;
            e.preventDefault();
            var t = e.touches[0];
            touchSwipe = { x: t.clientX, y: t.clientY, t: Date.now(), moved: false };
            var canScroll = readerStage.scrollWidth > readerStage.clientWidth + 2 || readerStage.scrollHeight > readerStage.clientHeight + 2;
            touchPan = canScroll ? { x: t.clientX, y: t.clientY, left: readerStage.scrollLeft, top: readerStage.scrollTop, moved: false } : null;
        }, { passive: false });
        readerStage.addEventListener("touchmove", function (e) {
            var rs = readerState;
            if (!rs.open || rs.mode !== "pdfjs") return;
            if (pinchState && e.touches && e.touches.length >= 2) {
                e.preventDefault();
                var t1 = e.touches[0], t2 = e.touches[1];
                var pdx = t2.clientX - t1.clientX, pdy = t2.clientY - t1.clientY;
                var dist = Math.hypot(pdx, pdy) || 1;
                var z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, pinchState.startZoom * (dist / pinchState.startDist)));
                pinchState.zoom = Math.round(z * 100) / 100;
                pinchState.midX = (t1.clientX + t2.clientX) / 2;
                pinchState.midY = (t1.clientY + t2.clientY) / 2;
                rs.zoom = pinchState.zoom;
                updateZoomUI();
                if (readerWrap) {
                    if (!pinchState.originSet) {
                        var wrapRect = readerWrap.getBoundingClientRect();
                        pinchState.originSet = true;
                        readerWrap.style.transformOrigin = Math.max(0, Math.min(wrapRect.width, pinchState.startMidX - wrapRect.left)).toFixed(1) + "px " + Math.max(0, Math.min(wrapRect.height, pinchState.startMidY - wrapRect.top)).toFixed(1) + "px";
                    }
                    readerWrap.style.transform = "scale(" + (pinchState.zoom / pinchState.startZoom).toFixed(4) + ")";
                }
                return;
            }
            if (touchPan && e.touches && e.touches.length) {
                var tp = e.touches[0];
                var mdx = tp.clientX - touchPan.x, mdy = tp.clientY - touchPan.y;
                if (!touchPan.moved && (Math.abs(mdx) > 6 || Math.abs(mdy) > 6)) touchPan.moved = true;
                if (touchPan.moved) {
                    e.preventDefault();
                    readerStage.scrollLeft = touchPan.left - mdx;
                    readerStage.scrollTop = touchPan.top - mdy;
                    if (touchSwipe) touchSwipe.moved = true;
                    return;
                }
            }
            if (!touchSwipe || !e.touches || !e.touches.length) return;
            e.preventDefault();
            var t = e.touches[0];
            if (Math.abs(t.clientX - touchSwipe.x) > 8 || Math.abs(t.clientY - touchSwipe.y) > 8) touchSwipe.moved = true;
        }, { passive: false });
        readerStage.addEventListener("touchend", function (e) {
            var rs = readerState;
            if (pinchState) {
                if (e.touches && e.touches.length >= 2) return;
                var p = pinchState; pinchState = null;
                clearReaderPinchPreview();
                touchPan = null; touchSwipe = null;
                if (!rs.open || rs.mode !== "pdfjs") return;
                var finalZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(p.zoom * 100) / 100));
                if (Math.abs(finalZoom - p.startZoom) > 0.004) {
                    rs.zoom = finalZoom;
                    updateZoomUI();
                    rs.zoomFocus = zoomFocusFromPoint(p.midX, p.midY);
                    rs.renderedKey = "";
                    renderReaderPage();
                } else {
                    rs.zoom = p.startZoom;
                    updateZoomUI();
                }
                return;
            }
            if (e.touches && e.touches.length > 0) return;
            touchPan = null;
            if (!touchSwipe) return;
            var t = e.changedTouches && e.changedTouches[0]; var swipe = touchSwipe; touchSwipe = null;
            if (!t || !swipe.moved) return;
            if (!rs.open || rs.mode !== "pdfjs") return;
            var stage = readerStage;
            var canScroll = stage.scrollWidth > stage.clientWidth + 2 || stage.scrollHeight > stage.clientHeight + 2;
            if ((rs.zoom || 1) > 1.001 || canScroll) return;
            var dx = t.clientX - swipe.x, dy = t.clientY - swipe.y, dt = Date.now() - swipe.t;
            if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.25 && dt < 1000) {
                stepPage(dx < 0 ? 1 : -1);
            }
        }, { passive: false });
        readerStage.addEventListener("touchcancel", function () {
            pinchState = null; touchSwipe = null; touchPan = null; clearReaderPinchPreview();
        }, { passive: true });
        ["gesturestart", "gesturechange", "gestureend"].forEach(function (evName) {
            readerStage.addEventListener(evName, function (e) { e.preventDefault(); }, { passive: false });
        });
    }
    if (readerStage) {
        readerStage.addEventListener("pointerdown", function (e) {
            var rs = readerState;
            if (!rs.open || rs.mode !== "pdfjs" || rs.tool !== "pointer" || rs.annotating) return;
            if (e.pointerType === "touch" || (e.pointerType === "mouse" && e.button !== 0)) return;
            if (e.target.closest && e.target.closest(".bk-pin")) return;
            var canScroll = readerStage.scrollWidth > readerStage.clientWidth + 2 || readerStage.scrollHeight > readerStage.clientHeight + 2;
            if (!canScroll) return;
            stagePan = { id: e.pointerId, x: e.clientX, y: e.clientY, left: readerStage.scrollLeft, top: readerStage.scrollTop };
            try { readerStage.setPointerCapture(e.pointerId); } catch (err) {}
            readerStage.classList.add("is-panning");
            e.preventDefault();
        });
        readerStage.addEventListener("pointermove", function (e) {
            if (!stagePan || e.pointerId !== stagePan.id) return;
            e.preventDefault();
            readerStage.scrollLeft = stagePan.left - (e.clientX - stagePan.x);
            readerStage.scrollTop = stagePan.top - (e.clientY - stagePan.y);
        });
        function endStagePan(e) {
            if (!stagePan) return;
            try { if (readerStage.hasPointerCapture && readerStage.hasPointerCapture(stagePan.id)) readerStage.releasePointerCapture(stagePan.id); } catch (err) {}
            stagePan = null;
            readerStage.classList.remove("is-panning");
        }
        readerStage.addEventListener("pointerup", endStagePan);
        readerStage.addEventListener("pointercancel", endStagePan);
    }
    document.addEventListener("keydown", function (e) {
        if (goalModalOpen()) {
            if (e.key === "Escape") { e.preventDefault(); closeGoalModal(); return; }
            if (e.key === "Enter" && e.target === goalInput) { e.preventDefault(); saveGoalModal(); return; }
            return;
        }
        if (moreSheet && !moreSheet.hidden) {
            if (e.key === "Escape") { e.preventDefault(); closeMoreSheet(); }
            return;
        }
        if (mobileSearchWrap && !mobileSearchWrap.hidden && e.key === "Escape" && e.target !== mobileSearchInput) {
            e.preventDefault(); closeMobileSearch(false); return;
        }
        if (readerState.open) {
            if ((e.metaKey || e.ctrlKey) && !e.altKey && readerState.mode === "pdfjs") {
                if (e.key === "+" || e.key === "=") { e.preventDefault(); e.stopPropagation(); setZoom(readerState.zoom + ZOOM_STEP); return; }
                if (e.key === "-" || e.key === "_") { e.preventDefault(); e.stopPropagation(); setZoom(readerState.zoom - ZOOM_STEP); return; }
                if (e.key === "0") { e.preventDefault(); e.stopPropagation(); setZoom(1); return; }
            }
            if (noteEditor && !noteEditor.hidden) {
                if (e.key === "Escape") { e.preventDefault(); closeNoteEditor(); }
                return;
            }
            if (e.key === "Escape") {
                e.preventDefault();
                if (readerState.annotating || readerState.tool === "note") { setTool("pointer"); return; }
                if (readerState.tool !== "pointer") { setTool("pointer"); return; }
                if (readerState.webFull) { toggleWebFullscreen(); return; }
                if (readerState.panelOpen) { setPanelOpen(false); return; }
                closeReader(); return;
            }
            if (readerState.mode === "pdfjs" && !isTypingTarget(e.target)) {
                if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === "z" || e.key === "Z" || e.code === "KeyZ")) {
                    e.preventDefault(); e.stopPropagation();
                    if (e.shiftKey) redoDraw(); else undoDraw();
                    return;
                }
                if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === "y" || e.key === "Y" || e.code === "KeyY")) {
                    e.preventDefault(); e.stopPropagation();
                    redoDraw();
                    return;
                }
                if (readerState.tool === "pointer" && (e.key === "ArrowLeft" || e.key === "PageUp")) { e.preventDefault(); stepPage(-1); }
                else if (readerState.tool === "pointer" && (e.key === "ArrowRight" || e.key === "PageDown")) { e.preventDefault(); stepPage(1); }
                else if (e.key === "+" || e.key === "=") { e.preventDefault(); setZoom(readerState.zoom + ZOOM_STEP); }
                else if (e.key === "-" || e.key === "_") { e.preventDefault(); setZoom(readerState.zoom - ZOOM_STEP); }
                else if (e.key === "0") { e.preventDefault(); setZoom(1); }
                else if (e.key === "b" || e.key === "B") { e.preventDefault(); toggleBookmark(activePageNum()); }
                else if (e.key === "p" || e.key === "P") { e.preventDefault(); setTool(readerState.tool === "pen" ? "pointer" : "pen"); }
                else if (e.key === "h" || e.key === "H") { e.preventDefault(); setTool(readerState.tool === "highlighter" ? "pointer" : "highlighter"); }
                else if (e.key === "e" || e.key === "E") { e.preventDefault(); setTool(readerState.tool === "eraser" ? "pointer" : "eraser"); }
                else if (e.key === "f" || e.key === "F") { e.preventDefault(); toggleWebFullscreen(); }
            }
            return;
        }
        if (sheetOpen()) {
            if (e.key === "Escape") { e.preventDefault(); closeSheet(); }
            return;
        }
        if (e.key === "Escape" && document.activeElement === searchInput && searchInput && searchInput.value) {
            e.preventDefault();
            performSearch("");
        }
    });
    var resizeTimer = null;
    window.addEventListener("resize", function () {
        if (!readerState.open || readerState.mode !== "pdfjs") return;
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () { if (readerState.open) renderReaderPage(); }, 180);
    });
    window.addEventListener("beforeunload", function () { if (readerState.open) saveState(); });
    document.addEventListener("visibilitychange", function () { if (document.hidden) saveState(); });

    bindDockPointer();
    setNavActive("home");
    renderAll();
    scanLiquidGlass();
    loadBooks();
    updateDockRefraction();
    window.addEventListener("load", function () { updateDockRefraction(); syncDockPill(false); scanLiquidGlass(); });
    window.addEventListener("resize", function () {
        if (dockRefractRaf) cancelAnimationFrame(dockRefractRaf);
        dockRefractRaf = requestAnimationFrame(function () {
            dockRefractRaf = 0; updateDockRefraction(); scanLiquidGlass();
            if (!dockPillState.pressing && !dockPillState.dragging) syncDockPill(false);
        });
    });
    if (window.ResizeObserver && dockNav) {
        var dockResizeObserver = new ResizeObserver(function () {
            if (dockRefractRaf) cancelAnimationFrame(dockRefractRaf);
            dockRefractRaf = requestAnimationFrame(function () {
                dockRefractRaf = 0;
                if (!dockPillState.pressing && !dockPillState.dragging) syncDockPill(false);
                updateDockRefraction();
            });
        });
        dockResizeObserver.observe(dockNav);
    }
    document.addEventListener("che-glass-change", function (e) {
        var blur = !!(e.detail && e.detail.blur);
        if (blur) {
            var refr = document.querySelectorAll(".bk-lg-refract");
            for (var i = 0; i < refr.length; i++) { refr[i].classList.remove("bk-lg-refract"); refr[i].style.removeProperty("--bk-lg-filter"); refr[i].dataset.bkLgKey = ""; }
            try { shell.classList.remove("bk-dock-refract"); } catch (e2) {}
            if (dockPill) dockPill.style.removeProperty("--bk-pill-filter");
        } else { scanLiquidGlass(); updateDockRefraction(); }
    });
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
        document.fonts.ready.then(function () { updateDockRefraction(); syncDockPill(false); });
    }
    if (window.MutationObserver) {
        var lastObservedTheme = document.documentElement.getAttribute("data-theme");
        new MutationObserver(function () {
            var t = document.documentElement.getAttribute("data-theme");
            if (t === lastObservedTheme) return;
            lastObservedTheme = t;
            var refr = document.querySelectorAll(".bk-lg-refract");
            for (var ri = 0; ri < refr.length; ri++) { refr[ri].dataset.bkLgKey = ""; lgApply(refr[ri]); }
            var df = document.getElementById("bkDockFilter"); if (df) df.removeAttribute("data-size");
            var pf = document.getElementById("bkPillFilter"); if (pf) pf.removeAttribute("data-size");
            if (dockNav) updateDockRefraction();
            scanLiquidGlass();
        }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    }
})();
