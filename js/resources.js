/* Che's Books — Apple Books-inspired PDF library & reader */
(function () {
    var shell = document.getElementById("books-shell");
    if (!shell) return;

    var STATE_KEY = "che-books-state-v1";
    var PDFJS_BASE = "https://s4.zstatic.net/ajax/libs/pdf.js/3.11.174/";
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
        if (!el) return false;
        var tag = (el.tagName || "").toLowerCase();
        return tag === "input" || tag === "textarea" || el.isContentEditable;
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
    var API_BASE = (window.CHE_STATS_API || urlParam("api") || "https://stats.chechehx.cn").replace(/\/+$/, "");
    var books = [], bookById = {}, booksStatus = "loading";
    function loadBooks() {
        booksStatus = "loading";
        renderAll();
        var bases = [API_BASE];
        if (!window.CHE_STATS_API && !urlParam("api") && API_BASE === "https://stats.chechehx.cn") bases.push("https://blog-stats.2562676434.workers.dev");
        var settled = false;
        bases.forEach(function (base) {
            fetch(base + "/api/resources", { method: "GET", cache: "no-store" }).then(function (r) {
                if (!r.ok) throw new Error("bad status");
                return r.json();
            }).then(function (d) {
                if (settled) return;
                if (!d || !d.ok || !Array.isArray(d.resources)) return;
                settled = true;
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
            }).catch(function () {});
        });
        setTimeout(function () {
            if (settled || booksStatus !== "loading") return;
            // if both requests hang/fail without rejecting quickly, show error state
            if (!books.length) { booksStatus = "error"; renderAll(); }
        }, 12000);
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
        var img = book.coverUrl ? '<img class="bk-cover-img" src="' + esc(book.coverUrl) + '" alt="' + esc(title) + '" loading="lazy" onerror="this.remove()">' : "";
        return gen + img;
    }

    /* ---------- Views & filters ---------- */
    var currentNav = "home";
    var navBeforeSearch = "home";
    var searchQuery = "";
    var searchInput = $("bk-search-input");
    var searchClear = $("bk-search-clear");
    var navButtons = Array.prototype.slice.call(document.querySelectorAll("[data-bk-nav]"));
    var NAV_TITLES = { home: "主页", all: "全部", want: "欲读清单", finished: "已读完", reading: "在读", pdf: "PDF 文档", recent: "最近阅读" };

    function setNavActive(nav) {
        navButtons.forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-bk-nav") === nav); });
    }
    function navigate(nav) {
        if (searchInput && searchInput.value) { searchInput.value = ""; if (searchClear) searchClear.hidden = true; }
        searchQuery = "";
        currentNav = nav || "home";
        navBeforeSearch = currentNav;
        setNavActive(currentNav);
        renderAll();
        try { window.scrollTo({ top: 0, behavior: "instant" }); } catch (e) { window.scrollTo(0, 0); }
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
        if ($("bk-total-pill")) $("bk-total-pill").textContent = "共 " + books.length + " 本书";
    }

    function bookCardHTML(book) {
        var st = getBookState(book.id);
        var pct = Math.round((st.progress || 0) * 100);
        var prog = st.finished ? '<span class="bk-book-done">已读完</span>' : (pct > 0 ? '<span class="bk-book-progress-text">' + pct + '%</span>' : '<span class="bk-book-new">新增</span>');
        return '<article class="bk-book" data-book-id="' + esc(book.id) + '">' +
            '<button class="bk-book-cover-btn" type="button" data-bk-open="' + esc(book.id) + '" aria-label="阅读《' + esc(book.title) + '》" title="' + esc(book.title) + '">' +
            '<span class="bk-cover">' + coverHTML(book) + '</span></button>' +
            '<div class="bk-book-foot">' + prog +
            '<button class="bk-book-menu" type="button" data-bk-menu="' + esc(book.id) + '" aria-label="更多操作" title="更多操作">⋯</button></div></article>';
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

    function renderHome() {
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

        var cont = $("bk-continue"), row = $("bk-continue-row");
        var recent = books.filter(function (b) { return getBookState(b.id).updatedAt > 0; })
            .sort(function (a, b) { return getBookState(b.id).updatedAt - getBookState(a.id).updatedAt; });
        if (cont && row) {
            if (recent.length) {
                cont.hidden = false;
                row.innerHTML = recent.slice(0, 8).map(continueCardHTML).join("");
                if ($("bk-continue-note")) $("bk-continue-note").textContent = "共 " + recent.length + " 本";
            } else {
                cont.hidden = true;
                row.innerHTML = "";
            }
        }
        var grid = $("bk-home-grid"), empty = $("bk-home-empty");
        if (grid) grid.innerHTML = books.slice(0, 8).map(bookCardHTML).join("");
        if (empty) {
            if (books.length) { empty.hidden = true; }
            else {
                empty.hidden = false;
                var bookIcon = '<div class="bk-empty-icon"><svg class="bk-empty-svg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 4.5A1.5 1.5 0 0 1 5 3h4.2A1.8 1.8 0 0 1 11 4.8V16a1.6 1.6 0 0 0-1.6-1.4H5a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M16.5 4.5A1.5 1.5 0 0 0 15 3h-4.2A1.8 1.8 0 0 0 9 4.8V16a1.6 1.6 0 0 1 1.6-1.4H15a1.5 1.5 0 0 0 1.5-1.5z"/></svg></div>';
                if (booksStatus === "loading") empty.innerHTML = bookIcon + '<p>正在加载书库…</p>';
                else if (booksStatus === "error") empty.innerHTML = '<div class="bk-empty-icon"><i class="fa-solid fa-triangle-exclamation" style="font-size:26px"></i></div><p>书库暂时无法加载，请稍后重试</p><button class="bk-retry" type="button" data-bk-retry>重新加载</button>';
                else empty.innerHTML = bookIcon + '<p>书库正在整理中，站长上传 PDF 书籍后会显示在这里。</p>';
            }
        }
    }

    function renderCollection(nav, isSearch) {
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
        if (grid) grid.innerHTML = list.map(bookCardHTML).join("");
        if (empty && emptyText) {
            empty.hidden = list.length > 0;
            emptyText.textContent = emptyMsg;
        }
    }

    function renderAll() {
        updateCounts();
        var titleEl = $("bk-page-title"), homeView = $("bk-view-home"), colView = $("bk-view-collection"), pill = $("bk-total-pill");
        var isSearch = Boolean(searchQuery);
        if (isSearch) {
            if (homeView) homeView.hidden = true;
            if (colView) colView.hidden = false;
            if (pill) pill.hidden = false;
            renderCollection(null, true);
            return;
        }
        if (currentNav === "home") {
            if (homeView) homeView.hidden = false;
            if (colView) colView.hidden = true;
            if (titleEl) titleEl.textContent = "主页";
            if (pill) pill.hidden = false;
            renderHome();
        } else {
            if (homeView) homeView.hidden = true;
            if (colView) colView.hidden = false;
            if (pill) pill.hidden = false;
            renderCollection(currentNav, false);
        }
    }

    /* ---------- Book info sheet ---------- */
    var sheet = $("bk-sheet"), sheetScrim = $("bk-sheet-scrim"), sheetBody = $("bk-sheet-body");
    var sheetBookId = "";
    function sheetOpen() { return sheet && !sheet.hidden; }
    function openSheet(id) {
        var book = bookById[id]; if (!book || !sheet) return;
        sheetBookId = id;
        var st = getBookState(id);
        var pct = Math.round((st.progress || 0) * 100);
        var chips = ['<span class="bk-chip">' + esc(book.category || "其他") + '</span>', '<span class="bk-chip">PDF</span>'];
        if (book.size) chips.push('<span class="bk-chip">' + esc(book.size) + '</span>');
        if (st.total) chips.push('<span class="bk-chip">' + st.total + ' 页</span>');
        if (book.createdAt) chips.push('<span class="bk-chip">' + esc(fmtDate(book.createdAt)) + '</span>');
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
            '<button class="bk-btn' + (wantOn ? " is-on" : "") + '" type="button" data-bk-action="want" aria-pressed="' + (wantOn ? "true" : "false") + '"><i class="fa-regular fa-clock"></i> ' + (wantOn ? "移出欲读清单" : "加入欲读清单") + '</button>' +
            '<button class="bk-btn' + (st.finished ? " is-on" : "") + '" type="button" data-bk-action="finished" aria-pressed="' + (st.finished ? "true" : "false") + '"><i class="fa-solid fa-check"></i> ' + (st.finished ? "标记为未读完" : "标记已读完") + '</button>' +
            '<a class="bk-btn" href="' + esc(book.downloadUrl) + '" target="_blank" rel="noopener"><i class="fa-solid fa-arrow-down"></i> 下载 PDF</a>' +
            '</div></div></div>';
        sheetScrim.hidden = false; sheet.hidden = false;
        document.body.style.overflow = "hidden";
        var closeBtn = $("bk-sheet-close"); if (closeBtn) { try { closeBtn.focus({ preventScroll: true }); } catch (e) {} }
    }
    function closeSheet(keepOverflow) {
        if (!sheetOpen()) return;
        sheet.hidden = true; sheetScrim.hidden = true; sheetBookId = "";
        if (!keepOverflow && !readerState.open) document.body.style.overflow = "";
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
            openReader(book);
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
    var reader = $("bk-reader"), readerScrim = $("bk-reader-scrim"), readerStage = $("bk-reader-stage");
    var readerCanvas = $("bk-reader-canvas"), readerFrame = $("bk-reader-frame"), readerLoading = $("bk-reader-loading"), readerLoadingText = $("bk-reader-loading-text");
    var readerFoot = $("bk-reader-foot"), readerPrev = $("bk-reader-prev"), readerNext = $("bk-reader-next");
    var readerPageInput = $("bk-reader-page"), readerTotal = $("bk-reader-total"), readerFill = $("bk-reader-fill"), readerProgress = $("bk-reader-progress");
    var pdfjsPromise = null;
    var readerState = { open: false, book: null, doc: null, page: 1, total: 0, mode: "", token: 0, renderToken: 0, timer: null, ticks: 0 };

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
        var pct = rs.total ? Math.round(rs.page / rs.total * 100) : 0;
        if (readerPageInput) { readerPageInput.max = String(rs.total || 1); if (document.activeElement !== readerPageInput) readerPageInput.value = String(rs.page || 1); }
        if (readerTotal) readerTotal.textContent = String(rs.total || 0);
        if (readerPrev) readerPrev.disabled = rs.page <= 1;
        if (readerNext) readerNext.disabled = rs.page >= rs.total;
        if (readerFill) readerFill.style.width = pct + "%";
        if (readerProgress) readerProgress.textContent = pct + "%";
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
    function openReader(bookOrId) {
        var book = typeof bookOrId === "string" ? bookById[bookOrId] : bookOrId;
        if (!book || readerState.open) return;
        closeSheet(true);
        var rs = readerState;
        rs.open = true; rs.book = book; rs.doc = null; rs.page = 1; rs.total = 0; rs.mode = "";
        var token = ++rs.token; rs.renderToken++;
        var st = getBookState(book.id);
        rs.page = Math.max(1, Number(st.page) || 1);
        rs.total = Math.max(0, Number(st.total) || 0);
        if ($("bk-reader-title")) $("bk-reader-title").textContent = book.title;
        if ($("bk-reader-sub")) $("bk-reader-sub").textContent = (book.author || "佚名") + " · PDF";
        if (readerProgress) readerProgress.textContent = rs.total ? Math.round(rs.page / rs.total * 100) + "%" : (st.finished ? "已读完" : "PDF");
        if (readerFrame) { readerFrame.hidden = true; readerFrame.src = "about:blank"; }
        if (readerCanvas) readerCanvas.hidden = true;
        if (readerFoot) readerFoot.hidden = true;
        readerLoadingShow("正在打开 PDF…");
        reader.hidden = false; readerScrim.hidden = false;
        document.body.style.overflow = "hidden";
        readerStage.scrollTop = 0;
        startReaderTimer();
        st.updatedAt = Date.now();
        if (st.want) st.want = false;
        saveState();
        var timer = setTimeout(function () { if (readerState.open && readerState.book === book && readerState.mode === "") fallbackFrameReader("下载 PDF，使用浏览器阅读"); }, 16000);
        loadPdfJs().then(function (pdfjsLib) {
            if (token !== rs.token || !rs.open) return;
            return pdfjsLib.getDocument({ url: book.url }).promise;
        }).then(function (doc) {
            if (!doc) return;
            if (token !== rs.token || !rs.open) { try { doc.destroy(); } catch (e) {} return; }
            clearTimeout(timer);
            rs.doc = doc; rs.total = doc.numPages; rs.mode = "pdfjs";
            rs.page = Math.max(1, Math.min(rs.total, Number(st.page) || 1));
            if (readerFoot) readerFoot.hidden = false;
            renderReaderPage();
        }).catch(function () {
            if (token !== rs.token || !rs.open) return;
            clearTimeout(timer);
            fallbackFrameReader("使用浏览器内置阅读器");
        });
    }
    function fallbackFrameReader(subText) {
        var rs = readerState; if (!rs.open || !rs.book) return;
        rs.mode = "frame"; rs.doc = null; rs.total = 0; rs.renderToken++;
        if (readerLoading) readerLoading.hidden = true;
        if (readerCanvas) readerCanvas.hidden = true;
        if (readerFoot) readerFoot.hidden = true;
        if (readerFrame) { readerFrame.hidden = false; readerFrame.src = rs.book.url; }
        if ($("bk-reader-sub")) $("bk-reader-sub").textContent = (rs.book.author || "佚名") + " · " + (subText || "PDF");
        if (readerProgress) readerProgress.textContent = "PDF";
    }
    function renderReaderPage() {
        var rs = readerState;
        if (!rs.open || rs.mode !== "pdfjs" || !rs.doc) return;
        var pageNum = Math.max(1, Math.min(rs.total || 1, Math.round(Number(rs.page) || 1)));
        rs.page = pageNum;
        updateReaderUI();
        var token = ++rs.renderToken;
        readerLoadingShow("正在渲染第 " + pageNum + " 页…");
        rs.doc.getPage(pageNum).then(function (page) {
            if (token !== rs.renderToken || !rs.open) return null;
            var base = page.getViewport({ scale: 1 });
            var stageW = readerStage.clientWidth || window.innerWidth * 0.8;
            var stageH = readerStage.clientHeight || window.innerHeight * 0.7;
            var pad = window.innerWidth <= 900 ? 22 : 46;
            var availW = Math.max(140, stageW - pad);
            var availH = Math.max(140, stageH - pad);
            var scale = Math.min(availW / base.width, availH / base.height);
            scale = Math.max(0.15, Math.min(scale, 3));
            var dpr = Math.min(window.devicePixelRatio || 1, 2);
            var viewport = page.getViewport({ scale: scale * dpr });
            var canvas = readerCanvas, ctx = canvas.getContext("2d");
            canvas.width = Math.max(1, Math.floor(viewport.width));
            canvas.height = Math.max(1, Math.floor(viewport.height));
            canvas.style.width = Math.max(1, Math.floor(base.width * scale)) + "px";
            canvas.style.height = Math.max(1, Math.floor(base.height * scale)) + "px";
            return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function () {
                if (token !== rs.renderToken || !rs.open) return;
                canvas.hidden = false;
                if (readerLoading) readerLoading.hidden = true;
                readerStage.scrollTop = 0;
                var st = getBookState(rs.book.id);
                st.page = pageNum;
                st.total = rs.total;
                st.progress = rs.total > 1 ? pageNum / rs.total : 1;
                st.updatedAt = Date.now();
                if (pageNum >= rs.total) { st.finished = true; st.want = false; st.progress = 1; }
                saveState();
                updateReaderUI();
            });
        }).catch(function () {
            if (token !== rs.renderToken || !rs.open) return;
            fallbackFrameReader("使用浏览器内置阅读器");
        });
    }
    function goPage(n) {
        var rs = readerState;
        if (!rs.open || rs.mode !== "pdfjs" || !rs.total) return;
        var target = Math.max(1, Math.min(rs.total, Math.round(Number(n) || 1)));
        if (target === rs.page) { updateReaderUI(); return; }
        rs.page = target;
        renderReaderPage();
    }
    function closeReader() {
        var rs = readerState;
        if (!rs.open) return;
        rs.open = false; rs.token++; rs.renderToken++;
        stopReaderTimer();
        saveState();
        readerState.timer = null; readerState.ticks = 0;
        try { if (rs.doc && rs.doc.destroy) rs.doc.destroy(); } catch (e) {}
        rs.doc = null; rs.book = null; rs.mode = ""; rs.total = 0; rs.page = 1;
        if (reader) reader.hidden = true;
        if (readerScrim) readerScrim.hidden = true;
        if (readerFrame) { readerFrame.src = "about:blank"; readerFrame.hidden = true; }
        if (readerCanvas) readerCanvas.hidden = true;
        if (readerFoot) readerFoot.hidden = true;
        document.body.style.overflow = "";
        renderAll();
    }

    /* ---------- Wiring ---------- */
    navButtons.forEach(function (btn) {
        btn.addEventListener("click", function () { navigate(btn.getAttribute("data-bk-nav")); });
    });
    document.addEventListener("click", function (e) {
        if (!e.target || !e.target.closest) return;
        var open = e.target.closest("[data-bk-open]");
        if (open) { openReader(open.getAttribute("data-bk-open")); return; }
        var menu = e.target.closest("[data-bk-menu]");
        if (menu) { openSheet(menu.getAttribute("data-bk-menu")); return; }
        var goto = e.target.closest("[data-bk-goto]");
        if (goto) { navigate(goto.getAttribute("data-bk-goto")); return; }
        var retry = e.target.closest("[data-bk-retry]");
        if (retry) { loadBooks(); return; }
    });
    if (searchInput) {
        searchInput.addEventListener("input", function () {
            var q = searchInput.value.trim().toLowerCase();
            if (searchClear) searchClear.hidden = !searchInput.value;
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
        });
        searchInput.addEventListener("keydown", function (e) {
            if (e.key === "Escape" && searchInput.value) {
                e.preventDefault(); e.stopPropagation();
                searchInput.value = ""; if (searchClear) searchClear.hidden = true;
                searchQuery = ""; currentNav = navBeforeSearch || "home"; setNavActive(currentNav); renderAll();
            }
        });
    }
    if (searchClear) {
        searchClear.addEventListener("click", function () {
            if (searchInput) { searchInput.value = ""; searchInput.focus(); }
            if (searchClear) searchClear.hidden = true;
            searchQuery = ""; currentNav = navBeforeSearch || "home"; setNavActive(currentNav); renderAll();
        });
    }
    if ($("bk-goal-edit")) {
        $("bk-goal-edit").addEventListener("click", function () {
            var cur = state.goal || 30;
            var input = window.prompt("每天阅读目标（分钟，5 ~ 600）：", String(cur));
            if (input === null) return;
            var n = Math.round(Number(input));
            if (!Number.isFinite(n) || n < 5 || n > 600) { alert("请输入 5 ~ 600 之间的分钟数"); return; }
            state.goal = n; saveState();
            if (readerState.open) { /* goal shown on home; refresh on close */ } else renderHome();
        });
    }
    if ($("bk-reader-back")) $("bk-reader-back").addEventListener("click", closeReader);
    if ($("bk-reader-close")) $("bk-reader-close").addEventListener("click", closeReader);
    if (readerScrim) readerScrim.addEventListener("click", closeReader);
    if ($("bk-reader-download")) {
        $("bk-reader-download").addEventListener("click", function () {
            if (readerState.book) window.open(readerState.book.downloadUrl, "_blank", "noopener");
        });
    }
    if (readerPrev) readerPrev.addEventListener("click", function () { goPage(readerState.page - 1); });
    if (readerNext) readerNext.addEventListener("click", function () { goPage(readerState.page + 1); });
    if (readerPageInput) {
        readerPageInput.addEventListener("change", function () { goPage(readerPageInput.value); });
        readerPageInput.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); goPage(readerPageInput.value); readerPageInput.blur(); } });
    }
    document.addEventListener("keydown", function (e) {
        if (readerState.open) {
            if (e.key === "Escape") { e.preventDefault(); closeReader(); return; }
            if (readerState.mode === "pdfjs" && !isTypingTarget(e.target)) {
                if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); goPage(readerState.page - 1); }
                else if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); goPage(readerState.page + 1); }
            }
            return;
        }
        if (sheetOpen()) {
            if (e.key === "Escape") { e.preventDefault(); closeSheet(); }
            return;
        }
        if (e.key === "Escape" && document.activeElement === searchInput && searchInput && searchInput.value) {
            e.preventDefault();
            searchInput.value = ""; if (searchClear) searchClear.hidden = true;
            searchQuery = ""; currentNav = navBeforeSearch || "home"; setNavActive(currentNav); renderAll();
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

    setNavActive("home");
    renderAll();
    loadBooks();
})();
