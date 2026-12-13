(function () {
    const shell = document.getElementById("app-store-shell");
    if (!shell) return;

    const catalogEl = document.getElementById("as-catalog-data");
    let catalog = {};
    try { catalog = JSON.parse(catalogEl ? catalogEl.textContent : "{}"); } catch (e) {}

    /* Dynamic Apple Today date eyebrow */
    const eyebrow = document.getElementById("as-date-eyebrow");
    if (eyebrow) {
        const d = new Date();
        const weeks = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
        eyebrow.textContent = (d.getMonth() + 1) + "月" + d.getDate() + "日 " + weeks[d.getDay()] + " · CHE'S APP STORE";
    }

    /* Apple Dark / Light theme toggle synced with global nav */
    const themeBtn = document.getElementById("as-theme-toggle");
    if (window.CheTheme) {
        window.CheTheme.set(window.CheTheme.get());
        if (themeBtn) themeBtn.addEventListener("click", function () { window.CheTheme.toggle(); });
    }

    /* Navigation & search filter */
    let activeNav = "today";
    const searchInput = document.getElementById("as-search-input");
    const searchClear = document.getElementById("as-search-clear");
    const todaySection = document.getElementById("as-today-section");
    const pageTitle = document.getElementById("as-page-title");
    const emptyBox = document.getElementById("as-empty");

    function applyFilter() {
        const kw = (searchInput ? searchInput.value : "").trim().toLowerCase();
        if (searchClear) searchClear.hidden = !kw;
        if (pageTitle) {
            if (kw) pageTitle.textContent = "搜索结果";
            else if (activeNav === "today") pageTitle.textContent = "Today";
            else if (activeNav === "all") pageTitle.textContent = "全部应用";
            else if (activeNav.indexOf("cat:") === 0) pageTitle.textContent = activeNav.slice(4);
        }
        if (todaySection) todaySection.style.display = (!kw && activeNav === "today") ? "" : "none";

        let visible = 0;
        document.querySelectorAll("#as-shelves .as-cat-shelf").forEach(function (shelf) {
            const name = shelf.getAttribute("data-shelf") || "";
            const catOk = activeNav === "today" || activeNav === "all" || activeNav === ("cat:" + name);
            if (!catOk) { shelf.style.display = "none"; return; }
            let cnt = 0;
            shelf.querySelectorAll(".as-lockup-row").forEach(function (row) {
                const hay = row.getAttribute("data-search") || "";
                const ok = !kw || hay.indexOf(kw) !== -1;
                row.style.display = ok ? "" : "none";
                if (ok) cnt++;
            });
            shelf.style.display = cnt > 0 ? "" : "none";
            visible += cnt;
        });
        if (emptyBox) emptyBox.hidden = visible > 0;
    }

    /* Product Detail Sheet Modal */
    const modal = document.getElementById("as-product-modal");
    function openDetail(id) {
        const item = catalog[id];
        if (!item || !modal) return;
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
        const shaBlock = document.getElementById("as-modal-sha-block");
        const shaCode = document.getElementById("as-modal-sha");
        if (shaBlock && shaCode) {
            if (item.sha256) { shaCode.textContent = item.sha256; shaBlock.hidden = false; }
            else { shaBlock.hidden = true; }
        }

        const strip = document.getElementById("as-modal-strip");
        strip.innerHTML = "";
        [["版本", "v" + (item.version || "1.0")], ["大小", item.size || "--"], ["系统要求", item.platform || "macOS"], ["架构", item.arch || "x86_64"]].forEach(function (pair) {
            const cell = document.createElement("div"); cell.className = "as-info-cell";
            const k = document.createElement("span"); k.className = "as-info-k"; k.textContent = pair[0];
            const v = document.createElement("span"); v.className = "as-info-v"; v.textContent = pair[1];
            cell.appendChild(k); cell.appendChild(v); strip.appendChild(cell);
        });
        const ul = document.getElementById("as-modal-features");
        ul.innerHTML = "";
        (item.features || [item.subtitle]).forEach(function (ft) {
            const li = document.createElement("li"); li.textContent = ft; ul.appendChild(li);
        });
        modal.hidden = false;
        requestAnimationFrame(function () {
            requestAnimationFrame(function () { modal.classList.add("open"); });
        });
        document.body.style.overflow = "hidden";
    }
    function closeDetail() {
        if (!modal || modal.hidden) return;
        modal.classList.remove("open");
        document.body.style.overflow = "";
        setTimeout(function () {
            if (!modal.classList.contains("open")) modal.hidden = true;
        }, 260);
    }

    shell.addEventListener("click", function (e) {
        const nav = e.target.closest(".as-nav-item");
        if (nav) {
            shell.querySelectorAll(".as-nav-item").forEach(function (n) { n.classList.remove("active"); });
            nav.classList.add("active");
            activeNav = nav.getAttribute("data-nav") || "today";
            applyFilter();
            return;
        }
        if (e.target.closest("#as-search-clear")) { if (searchInput) { searchInput.value = ""; applyFilter(); searchInput.focus(); } return; }
        if (e.target.closest("#as-sha-copy")) {
            const code = document.getElementById("as-modal-sha");
            const btn = e.target.closest("#as-sha-copy");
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
        const trigger = e.target.closest("[data-open-detail]");
        if (trigger) openDetail(trigger.getAttribute("data-open-detail"));
    });
    if (searchInput) searchInput.addEventListener("input", applyFilter);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeDetail(); });
})();
