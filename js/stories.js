/* Editorial Stories overlay: iOS-style whole-panel zoom from the tapped card bounds */
(function () {
    var ov = document.getElementById("st-ov");
    if (!ov) return;
    var ovBody = document.getElementById("st-ov-body");
    var scrim = document.getElementById("st-ov-scrim");
    var ovTopbar = document.getElementById("st-ov-topbar");
    var backBtn = document.getElementById("st-ov-back");
    var topTitle = document.getElementById("st-ov-top-title");
    var storeShell = document.getElementById("app-store-shell");
    var isStore = ov.classList.contains("st-ov-in-store");
    var STORY_BASE = "/stories/";

    var triggerEl = null;
    var openRect = null;
    var panelRect = null;
    var currentId = "";
    var lastFocus = null;
    var openAnim = null;
    var closeAnim = null;
    var closeFade = null;
    var closing = false;
    var navPending = false;

    function prefersReduced() {
        try { return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
    }

    function setBg(open) {
        if (isStore && storeShell) storeShell.classList.toggle("st-story-open", open);
        else document.documentElement.classList.toggle("st-story-open", open);
    }

    function rectOf(el) {
        var r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width, height: r.height };
    }

    function measureTrigger(el) {
        if (!el || !el.getBoundingClientRect) return null;
        var r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return null;
        var rad = 20;
        try {
            rad = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
            if (!rad && el.closest) {
                var card = el.closest(".st-card");
                if (card) rad = parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0;
            }
        } catch (e) {}
        if (!rad) rad = 20;
        rad = Math.max(10, Math.min(26, rad));
        return { left: r.left, top: r.top, width: r.width, height: r.height, radius: rad };
    }

    function rectToTransform(rect, panel) {
        var sx = Math.max(0.001, rect.width / panel.width);
        var sy = Math.max(0.001, rect.height / panel.height);
        var tx = rect.left - panel.left;
        var ty = rect.top - panel.top;
        return {
            transform: "translate(" + tx.toFixed(2) + "px, " + ty.toFixed(2) + "px) scale(" + sx.toFixed(5) + ", " + sy.toFixed(5) + ")"
        };
    }

    function clearOvStyles() {
        ov.style.transform = "";
        ov.style.opacity = "";
        ov.style.borderRadius = "";
        ov.style.boxShadow = "";
        ov.classList.remove("is-transform-anim");
    }

    function cancelOpen() {
        if (openAnim) { var a = openAnim; openAnim = null; try { a.cancel(); } catch (e) {} }
    }

    function cancelClose() {
        if (closeAnim) { var a = closeAnim; closeAnim = null; try { a.cancel(); } catch (e) {} }
        if (closeFade) { var f = closeFade; closeFade = null; try { f.cancel(); } catch (e) {} }
        closing = false;
    }

    function storyUrl(id, trigger) {
        if (trigger && trigger.getAttribute) {
            var href = trigger.getAttribute("href");
            if (href) return href;
        }
        return STORY_BASE + encodeURIComponent(id) + "/";
    }

    function showScrim() {
        if (!scrim) return;
        scrim.hidden = false;
        scrim.classList.remove("open");
        void scrim.offsetWidth;
        scrim.classList.add("open");
    }

    function hideScrim() {
        if (!scrim) return;
        scrim.classList.remove("open");
        scrim.hidden = true;
    }

    function openStory(id, trigger, push) {
        if (!id) return;
        var tpl = document.querySelector('template[data-story-template="' + id + '"]');
        if (!tpl) return;
        cancelOpen();
        cancelClose();
        clearOvStyles();

        triggerEl = trigger || document.querySelector('a.st-card[data-story-id="' + id + '"]');
        lastFocus = document.activeElement;
        openRect = triggerEl ? measureTrigger(triggerEl) : null;

        ovBody.innerHTML = "";
        ovBody.appendChild(tpl.content.cloneNode(true));
        var h1 = ovBody.querySelector(".st-detail-art-copy h1");
        if (topTitle) topTitle.textContent = h1 ? h1.textContent : "编辑精选";
        currentId = id;

        ov.hidden = false;
        ov.classList.add("open");
        ov.scrollTop = 0;
        if (ovTopbar) ovTopbar.classList.remove("is-scrolled");
        panelRect = rectOf(ov);
        var panelRadius = 24;
        try { panelRadius = parseFloat(getComputedStyle(ov).borderTopLeftRadius) || 24; } catch (e) {}
        showScrim();

        if (push !== false && window.history && history.pushState) {
            var url = storyUrl(id, triggerEl);
            try { history.pushState({ stStory: id }, "", url); } catch (e) {
                try { history.replaceState({ stStory: id }, "", url); } catch (e2) {}
            }
        }

        setBg(true);
        document.body.style.overflow = "hidden";

        if (openRect && ov.animate && !prefersReduced() && panelRect.width > 0 && panelRect.height > 0) {
            var startT = rectToTransform(openRect, panelRect);
            ov.style.transform = startT.transform;
            ov.style.opacity = "0.32";
            ov.style.borderRadius = openRect.radius + "px";
            ov.classList.add("is-transform-anim");
            var anim = ov.animate([
                { transform: startT.transform, opacity: 0.42, borderRadius: openRect.radius + "px", boxShadow: "0 24px 76px rgba(0, 0, 0, 0.42)" },
                { transform: "translate(0px, 0px) scale(1, 1)", opacity: 1, borderRadius: panelRadius + "px", boxShadow: "0 30px 90px rgba(0, 0, 0, 0.42)" }
            ], { duration: 880, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "both" });
            openAnim = anim;
            anim.onfinish = function () {
                if (openAnim !== anim) return;
                openAnim = null;
                try { anim.cancel(); } catch (e) {}
                clearOvStyles();
            };
            anim.oncancel = function () { if (openAnim === anim) openAnim = null; };
        }

        try { if (backBtn) backBtn.focus({ preventScroll: true }); } catch (e) { try { if (backBtn) backBtn.focus(); } catch (e2) {} }
    }

    function closeStory() {
        if (ov.hidden || closing) return;
        closing = true;

        var startTransform = "";
        var startOpacity = "1";
        var startRadius = 24;
        var startShadow = "";
        try {
            var startCs = getComputedStyle(ov);
            var curT = startCs.transform;
            if (curT && curT !== "none") startTransform = curT;
            var curO = startCs.opacity;
            if (curO) startOpacity = curO;
            var curR = parseFloat(startCs.borderTopLeftRadius);
            if (curR) startRadius = curR;
            if (startCs.boxShadow && startCs.boxShadow !== "none") startShadow = startCs.boxShadow;
        } catch (e) {}
        cancelOpen();
        if (closeAnim) { var oldA = closeAnim; closeAnim = null; try { oldA.cancel(); } catch (e) {} }
        if (closeFade) { var oldF = closeFade; closeFade = null; try { oldF.cancel(); } catch (e) {} }
        clearOvStyles();

        ov.classList.remove("open");
        if (scrim) scrim.classList.remove("open");
        setBg(false);
        document.body.style.overflow = "";

        var endRect = openRect;
        var panel = panelRect || rectOf(ov);
        var finishClose = function () {
            clearOvStyles();
            if (!closing) return;
            closing = false;
            ov.hidden = true;
            if (scrim) { scrim.classList.remove("open"); scrim.hidden = true; }
            ovBody.innerHTML = "";
            currentId = "";
            triggerEl = null;
            openRect = null;
            var focusEl = lastFocus;
            lastFocus = null;
            try { if (focusEl && focusEl.focus) focusEl.focus({ preventScroll: true }); } catch (e) {}
        };

        if (ov.animate && !prefersReduced() && endRect && panel.width > 0 && panel.height > 0) {
            var endT = rectToTransform(endRect, panel);
            var moveFrames = [
                { transform: startTransform || "translate(0px, 0px) scale(1, 1)", borderRadius: startRadius + "px", boxShadow: startShadow || "0 30px 90px rgba(0, 0, 0, 0.42)" },
                { transform: endT.transform, borderRadius: endRect.radius + "px", boxShadow: "0 24px 76px rgba(0, 0, 0, 0.42)" }
            ];
            var fadeFrames = [
                { opacity: parseFloat(startOpacity) || 1, offset: 0 },
                { opacity: parseFloat(startOpacity) || 1, offset: 0.72 },
                { opacity: 0, offset: 1 }
            ];
            ov.classList.add("is-transform-anim");
            var ca = ov.animate(moveFrames, { duration: 640, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "both" });
            closeAnim = ca;
            var cf = ov.animate(fadeFrames, { duration: 640, easing: "linear", fill: "both" });
            closeFade = cf;
            ca.onfinish = function () {
                if (closeAnim !== ca) return;
                closeAnim = null;
                if (closeFade === cf) closeFade = null;
                try { ca.cancel(); } catch (e) {}
                try { cf.cancel(); } catch (e) {}
                finishClose();
            };
            ca.oncancel = function () { if (closeAnim === ca) closeAnim = null; };
            cf.onfinish = function () { if (closeFade === cf) closeFade = null; };
            cf.oncancel = function () { if (closeFade === cf) closeFade = null; };
        } else {
            finishClose();
        }
    }

    document.addEventListener("click", function (e) {
        if (e.defaultPrevented) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (typeof e.button === "number" && e.button !== 0)) return;
        var card = e.target && e.target.closest ? e.target.closest("a.st-card[data-story-id]") : null;
        if (!card) return;
        if (!ov.hidden) return;
        e.preventDefault();
        openStory(card.getAttribute("data-story-id"), card, true);
    }, true);

    function requestClose() {
        if (ov.hidden || closing || navPending) return;
        if (window.history && history.state && history.state.stStory) {
            navPending = true;
            setTimeout(function () { navPending = false; }, 700);
            history.back();
        } else {
            closeStory();
        }
    }

    if (backBtn) {
        backBtn.addEventListener("click", function (e) {
            e.preventDefault();
            requestClose();
        });
    }
    if (scrim) {
        scrim.addEventListener("click", function () { requestClose(); });
    }

    document.addEventListener("keydown", function (e) {
        if (e.key !== "Escape" || e.repeat || ov.hidden) return;
        e.preventDefault();
        requestClose();
    });

    window.addEventListener("popstate", function (e) {
        navPending = false;
        var st = e.state && e.state.stStory;
        if (st) {
            if (ov.hidden || closing || currentId !== st) openStory(st, null, false);
        } else if (!ov.hidden) {
            closeStory();
        }
    });

    if (ovTopbar) {
        ov.addEventListener("scroll", function () {
            ovTopbar.classList.toggle("is-scrolled", ov.scrollTop > 6);
        }, { passive: true });
    }

    window.addEventListener("resize", function () {
        if (!ov.hidden && !openAnim && !closeAnim) panelRect = rectOf(ov);
    });
})();
