(function () {
    var shell = document.getElementById("app-store-shell");
    if (!shell) return;

    var catalogEl = document.getElementById("as-catalog-data");
    var catalog = {};
    try { catalog = JSON.parse(catalogEl ? catalogEl.textContent : "{}"); } catch (e) {}

    var eyebrow = document.getElementById("as-date-eyebrow");
    if (eyebrow) {
        var d = new Date();
        var weeks = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
        eyebrow.textContent = (d.getMonth() + 1) + "月" + d.getDate() + "日 " + weeks[d.getDay()] + " · CHE'S APP STORE";
    }

    var themeBtn = document.getElementById("as-theme-toggle");
    if (window.CheTheme) {
        window.CheTheme.set(window.CheTheme.get());
        if (themeBtn) themeBtn.addEventListener("click", function () { window.CheTheme.toggle(); });
    }

    var activeNav = "today";
    var searchInput = document.getElementById("as-search-input");
    var searchClear = document.getElementById("as-search-clear");
    var todaySection = document.getElementById("as-today-section");
    var shelvesWrap = document.getElementById("as-shelves");
    var pageTitle = document.getElementById("as-page-title");
    var emptyBox = document.getElementById("as-empty");

    function animateStage() {
        [todaySection, shelvesWrap].forEach(function (el) {
            if (!el || el.style.display === "none") return;
            el.classList.remove("as-stage-anim");
            el.offsetHeight;
            el.classList.add("as-stage-anim");
        });
    }

    function applyFilter(withAnim) {
        var kw = (searchInput ? searchInput.value : "").trim().toLowerCase();
        if (searchClear) searchClear.hidden = !kw;
        if (pageTitle) {
            if (kw) pageTitle.textContent = "搜索结果";
            else if (activeNav === "today") pageTitle.textContent = "探索";
            else if (activeNav === "all") pageTitle.textContent = "全部应用";
            else if (activeNav.indexOf("cat:") === 0) pageTitle.textContent = activeNav.slice(4);
        }
        if (todaySection) todaySection.style.display = (!kw && activeNav === "today") ? "" : "none";

        var visible = 0;
        document.querySelectorAll("#as-shelves .as-cat-shelf").forEach(function (shelf) {
            var name = shelf.getAttribute("data-shelf") || "";
            var catOk = Boolean(kw) || activeNav === "today" || activeNav === "all" || activeNav === ("cat:" + name);
            if (!catOk) { shelf.style.display = "none"; return; }
            var cnt = 0;
            shelf.querySelectorAll(".as-lockup-row").forEach(function (row) {
                var hay = row.getAttribute("data-search") || "";
                var ok = !kw || hay.indexOf(kw) !== -1;
                row.style.display = ok ? "" : "none";
                if (ok) cnt++;
            });
            shelf.style.display = cnt > 0 ? "" : "none";
            var seeAll = shelf.querySelector(".as-see-all");
            if (seeAll) seeAll.style.display = (!kw && activeNav === "today") ? "" : "none";
            visible += cnt;
        });
        if (emptyBox) emptyBox.hidden = visible > 0;
        if (withAnim) animateStage();
    }

    function switchNav(targetNav) {
        activeNav = targetNav || "today";
        if (searchInput && searchInput.value) searchInput.value = "";
        shell.querySelectorAll(".as-nav-item").forEach(function (n) {
            n.classList.toggle("active", n.getAttribute("data-nav") === activeNav);
        });
        applyFilter(true);
    }

    var modal = document.getElementById("as-product-modal");
    var closeTimer = null;
    function openDetail(id) {
        var item = catalog[id];
        if (!item || !modal) return;
        if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
        document.getElementById("as-modal-hero").style.background = item.heroBg || "linear-gradient(145deg, #1b2a44, #0e1726)";
        document.getElementById("as-modal-icon").src = item.image || "";
        document.getElementById("as-modal-icon").alt = item.name || "";
        document.getElementById("as-modal-tag").textContent = item.tag || item.category || "原创软件";
        document.getElementById("as-modal-title").textContent = item.name || "";
        document.getElementById("as-modal-subtitle").textContent = item.subtitle || "";
        document.getElementById("as-modal-dev").textContent = "开发者 · " + (item.developer || "CheHaoxuan");
        document.getElementById("as-modal-download").href = item.url || "#";
        document.getElementById("as-modal-desc").textContent = item.description || item.subtitle || "";
        document.getElementById("as-modal-whatsnew").textContent = item.whatsNew || ("当前版本 v" + (item.version || "1.0.0"));
        var shaBlock = document.getElementById("as-modal-sha-block");
        var shaCode = document.getElementById("as-modal-sha");
        if (shaBlock && shaCode) {
            if (item.sha256) { shaCode.textContent = item.sha256; shaBlock.hidden = false; }
            else { shaBlock.hidden = true; }
        }
        var strip = document.getElementById("as-modal-strip");
        strip.innerHTML = "";
        [["版本", "v" + (item.version || "1.0")], ["大小", item.size || "--"], ["系统要求", item.platform || "macOS"], ["架构", item.arch || "x86_64"]].forEach(function (pair) {
            var cell = document.createElement("div"); cell.className = "as-info-cell";
            var k = document.createElement("span"); k.className = "as-info-k"; k.textContent = pair[0];
            var v = document.createElement("span"); v.className = "as-info-v"; v.textContent = pair[1];
            cell.appendChild(k); cell.appendChild(v); strip.appendChild(cell);
        });
        var ul = document.getElementById("as-modal-features");
        ul.innerHTML = "";
        (item.features || [item.subtitle]).forEach(function (ft) {
            var li = document.createElement("li"); li.textContent = ft; ul.appendChild(li);
        });
        modal.hidden = false;
        modal.offsetHeight;
        modal.classList.add("open");
        document.body.style.overflow = "hidden";
    }
    function closeDetail() {
        if (!modal || modal.hidden) return;
        modal.classList.remove("open");
        document.body.style.overflow = "";
        if (closeTimer) clearTimeout(closeTimer);
        closeTimer = setTimeout(function () {
            closeTimer = null;
            if (!modal.classList.contains("open")) modal.hidden = true;
        }, 250);
    }

    shell.addEventListener("click", function (e) {
        var nav = e.target.closest(".as-nav-item");
        if (nav) { switchNav(nav.getAttribute("data-nav")); return; }
        var jump = e.target.closest("[data-jump-nav]");
        if (jump) { switchNav(jump.getAttribute("data-jump-nav")); return; }
        if (e.target.closest("#as-search-clear")) { if (searchInput) { searchInput.value = ""; applyFilter(true); searchInput.focus(); } return; }
        if (e.target.closest("#as-sha-copy")) {
            var code = document.getElementById("as-modal-sha");
            var btn = e.target.closest("#as-sha-copy");
            if (code && navigator.clipboard) {
                navigator.clipboard.writeText(code.textContent).then(function () {
                    btn.textContent = "已复制";
                    setTimeout(function () { btn.textContent = "复制"; }, 1500);
                }).catch(function () {});
            }
            return;
        }
        if (e.target.closest("#as-modal-close") || e.target === modal) { closeDetail(); return; }
        if (e.target.closest(".as-get-btn")) return;
        var trigger = e.target.closest("[data-open-detail]");
        if (trigger) openDetail(trigger.getAttribute("data-open-detail"));
    });
    if (searchInput) searchInput.addEventListener("input", function () { applyFilter(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeDetail(); });
})();
