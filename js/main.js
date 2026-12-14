(function () {
    var root = document.documentElement;
    var themeMeta = document.getElementById("ap-theme-color");
    var navThemeBtn = document.getElementById("ap-theme-toggle");

    function syncGiscus(mode) {
        var frame = document.querySelector("iframe.giscus-frame");
        if (frame && frame.contentWindow) {
            frame.contentWindow.postMessage(
                { giscus: { setConfig: { theme: mode === "dark" ? "dark_dimmed" : "light" } } },
                "https://giscus.app"
            );
        }
    }

    function applyTheme(mode) {
        var next = mode === "dark" ? "dark" : "light";
        root.setAttribute("data-theme", next);
        if (themeMeta) themeMeta.setAttribute("content", next === "dark" ? "#161617" : "#fbfbfd");
        var icon = next === "dark" ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>';
        if (navThemeBtn) navThemeBtn.innerHTML = icon;
        var shell = document.getElementById("app-store-shell");
        if (shell) shell.setAttribute("data-theme", next);
        var asBtn = document.getElementById("as-theme-toggle");
        if (asBtn) asBtn.innerHTML = icon;
        try {
            localStorage.setItem("che-site-theme", next);
            localStorage.setItem("as-store-theme", next);
        } catch (e) {}
        syncGiscus(next);
    }

    window.CheTheme = {
        get: function () { return root.getAttribute("data-theme") === "dark" ? "dark" : "light"; },
        set: applyTheme,
        toggle: function () { applyTheme(this.get() === "dark" ? "light" : "dark"); }
    };

    applyTheme(root.getAttribute("data-theme") || "light");
    if (navThemeBtn) navThemeBtn.addEventListener("click", function () { window.CheTheme.toggle(); });

    /* Apple GlobalNav Flyout Curtain & Mobile Menu */
    var flyout = document.getElementById("ap-flyout");
    var scrim = document.getElementById("ap-scrim");
    var exploreBtn = document.getElementById("ap-explore-btn");
    var burgerBtn = document.getElementById("ap-burger");
    var flyoutOpen = false;

    function setFlyout(open) {
        if (!flyout) return;
        flyoutOpen = open;
        if (exploreBtn) exploreBtn.setAttribute("aria-expanded", open ? "true" : "false");
        if (burgerBtn) burgerBtn.setAttribute("aria-expanded", open ? "true" : "false");
        flyout.setAttribute("aria-hidden", open ? "false" : "true");
        if (open) {
            flyout.classList.add("open");
            flyout.style.maxHeight = Math.min(flyout.scrollHeight, window.innerHeight - 52) + "px";
            if (scrim) scrim.classList.add("open");
        } else {
            flyout.style.maxHeight = "0px";
            flyout.classList.remove("open");
            if (scrim) scrim.classList.remove("open");
        }
    }
    if (exploreBtn) exploreBtn.addEventListener("click", function () { setFlyout(!flyoutOpen); });
    if (burgerBtn) burgerBtn.addEventListener("click", function () { setFlyout(!flyoutOpen); });
    if (scrim) scrim.addEventListener("click", function () { setFlyout(false); });
    if (flyout) flyout.addEventListener("click", function (e) { if (e.target.closest("a")) setFlyout(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && flyoutOpen) setFlyout(false); });

    /* Safari-13-Safe Smooth Accordion Expand/Collapse */
    document.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-acc-btn]");
        if (!btn) return;
        var panel = document.getElementById(btn.getAttribute("data-acc-btn"));
        if (!panel) return;
        var isOpen = btn.getAttribute("aria-expanded") === "true";
        if (isOpen) {
            panel.style.maxHeight = panel.scrollHeight + "px";
            panel.offsetHeight;
            panel.style.maxHeight = "0px";
            panel.classList.remove("open");
            panel.setAttribute("aria-hidden", "true");
            btn.setAttribute("aria-expanded", "false");
        } else {
            panel.classList.add("open");
            panel.setAttribute("aria-hidden", "false");
            panel.style.maxHeight = panel.scrollHeight + "px";
            btn.setAttribute("aria-expanded", "true");
            var unlock = function (ev) {
                if (ev.propertyName !== "max-height") return;
                if (btn.getAttribute("aria-expanded") === "true") panel.style.maxHeight = "none";
                panel.removeEventListener("transitionend", unlock);
            };
            panel.addEventListener("transitionend", unlock);
        }
    });

    /* Apple GPU Scroll-Reveal (handles tall articles cleanly) */
    var reveals = document.querySelectorAll(".ap-reveal");
    function showReveal(el) {
        var delay = Number(el.getAttribute("data-delay") || 0);
        if (delay > 0) {
            el.style.transitionDelay = delay + "ms";
            setTimeout(function () { el.style.transitionDelay = ""; }, delay + 660);
        }
        el.classList.add("in");
    }
    if ("IntersectionObserver" in window && reveals.length) {
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                showReveal(entry.target);
                io.unobserve(entry.target);
            });
        }, { threshold: 0.01, rootMargin: "0px 0px -8px 0px" });
        reveals.forEach(function (el) {
            var r = el.getBoundingClientRect();
            if (r.top < window.innerHeight && r.bottom > 0) showReveal(el);
            else io.observe(el);
        });
    } else {
        reveals.forEach(showReveal);
    }

    /* Article Image Lightbox & Code Highlight */
    var preview = document.getElementById("ap-preview");
    var previewImg = document.getElementById("ap-preview-img");
    if (preview && previewImg) {
        document.querySelectorAll(".ap-prose img").forEach(function (img) {
            img.addEventListener("click", function () {
                previewImg.src = img.src;
                previewImg.alt = img.alt || "";
                preview.classList.add("open");
                preview.setAttribute("aria-hidden", "false");
            });
        });
        preview.addEventListener("click", function () {
            preview.classList.remove("open");
            preview.setAttribute("aria-hidden", "true");
        });
    }
    /* Apple Horizontal Carousel Controller (Home + App Store Today) */
    document.querySelectorAll("[data-carousel]").forEach(function (wrap) {
        var track = wrap.querySelector("[data-carousel-track]");
        var slides = wrap.querySelectorAll("[data-carousel-slide]");
        var dots = wrap.querySelectorAll("[data-carousel-dot]");
        var prevBtn = wrap.querySelector("[data-carousel-prev]");
        var nextBtn = wrap.querySelector("[data-carousel-next]");
        var toggleBtn = wrap.querySelector("[data-carousel-toggle]");
        if (!track || slides.length < 2) return;

        var current = 0;
        var pausedByUser = false;
        var hovered = false;
        var delay = Number(wrap.getAttribute("data-autoplay") || 5200);
        var scrollTick = null;

        function setDot(idx) {
            current = idx;
            dots.forEach(function (d, i) { d.classList.toggle("active", i === idx); });
        }
        function goTo(idx) {
            var target = (idx + slides.length) % slides.length;
            var left = slides[target].offsetLeft - track.offsetLeft;
            try { track.scrollTo({ left: left, behavior: "smooth" }); } catch (e) { track.scrollLeft = left; }
            setDot(target);
        }
        if (prevBtn) prevBtn.addEventListener("click", function () { goTo(current - 1); });
        if (nextBtn) nextBtn.addEventListener("click", function () { goTo(current + 1); });
        dots.forEach(function (d, i) { d.addEventListener("click", function () { goTo(i); }); });
        if (toggleBtn) {
            toggleBtn.addEventListener("click", function () {
                pausedByUser = !pausedByUser;
                toggleBtn.innerHTML = pausedByUser ? '<i class="fa-solid fa-play"></i>' : '<i class="fa-solid fa-pause"></i>';
            });
        }
        track.addEventListener("scroll", function () {
            if (scrollTick) clearTimeout(scrollTick);
            scrollTick = setTimeout(function () {
                var best = 0;
                var bestDist = Infinity;
                var cur = track.scrollLeft + track.offsetLeft;
                slides.forEach(function (s, i) {
                    var dist = Math.abs(s.offsetLeft - cur);
                    if (dist < bestDist) { bestDist = dist; best = i; }
                });
                setDot(best);
            }, 90);
        }, { passive: true });

        wrap.addEventListener("mouseenter", function () { hovered = true; });
        wrap.addEventListener("mouseleave", function () { hovered = false; });
        wrap.addEventListener("touchstart", function () { hovered = true; }, { passive: true });
        setInterval(function () {
            if (pausedByUser || hovered || document.hidden || wrap.offsetParent === null) return;
            if (wrap.querySelector('.ap-acc-body.open')) return;
            var modal = document.getElementById("as-product-modal");
            if (modal && modal.classList.contains("open")) return;
            goTo(current + 1);
        }, delay);
    });

    /* Reading Progress Bar & Sticky TOC ScrollSpy */
    var readBar = document.getElementById("ap-read-bar");
    var tocBox = document.getElementById("ap-desktop-toc");
    var tocLinks = tocBox ? Array.prototype.slice.call(tocBox.querySelectorAll("a[href^='#']")) : [];
    var tocTargets = tocLinks.map(function (a) {
        var id = decodeURIComponent(a.getAttribute("href").slice(1));
        return { link: a, el: document.getElementById(id) };
    }).filter(function (t) { return Boolean(t.el); });

    if (readBar || tocTargets.length) {
        var updateRead = function () {
            var doc = document.documentElement;
            var max = doc.scrollHeight - window.innerHeight;
            if (readBar) readBar.style.width = (max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0) + "%";
            if (tocTargets.length) {
                var active = tocTargets[0];
                for (var i = 0; i < tocTargets.length; i++) {
                    if (tocTargets[i].el.getBoundingClientRect().top <= 110) active = tocTargets[i];
                }
                tocTargets.forEach(function (t) { t.link.classList.toggle("active", t === active); });
            }
        };
        window.addEventListener("scroll", updateRead, { passive: true });
        updateRead();
    }

    /* Hero Ambient Video Auto-Pause Out of View & Manual Toggle */
    var heroVideo = document.getElementById("ap-hero-video");
    var heroVideoBtn = document.getElementById("ap-hero-video-toggle");
    if (heroVideo) {
        var heroPausedByUser = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        function syncHeroIcon(paused) {
            if (heroVideoBtn) heroVideoBtn.innerHTML = paused ? '<i class="fa-solid fa-play"></i>' : '<i class="fa-solid fa-pause"></i>';
        }
        if (heroPausedByUser) { heroVideo.pause(); syncHeroIcon(true); }
        if (heroVideoBtn) {
            heroVideoBtn.addEventListener("click", function () {
                heroPausedByUser = !heroVideo.paused;
                if (heroPausedByUser) { heroVideo.pause(); syncHeroIcon(true); }
                else { var p = heroVideo.play(); if (p && p.catch) p.catch(function () {}); syncHeroIcon(false); }
            });
        }
        if ("IntersectionObserver" in window) {
            var vio = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (heroPausedByUser) return;
                    if (entry.isIntersecting) { var p = heroVideo.play(); if (p && p.catch) p.catch(function () {}); }
                    else { heroVideo.pause(); }
                });
            }, { threshold: 0.05 });
            vio.observe(heroVideo);
        }
    }

    /* Lightweight Private Visitor Beacon (IP / Geo / Device -> Cloudflare D1) */
    (function () {
        var host = location.hostname || "";
        if (!host || host === "localhost" || host === "127.0.0.1") return;
        var payload = JSON.stringify({
            path: location.pathname || "/",
            title: (document.title || "").slice(0, 120),
            referer: (document.referrer || "").slice(0, 300),
            screen: (window.screen ? window.screen.width + "x" + window.screen.height : "")
        });
        try {
            fetch("https://stats.chechehx.cn/api/hit", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: payload,
                keepalive: true
            }).catch(function () {});
        } catch (e) {}
    })();

    window.addEventListener("load", function () {
        if (window.hljs && typeof window.hljs.highlightAll === "function") window.hljs.highlightAll();
        setTimeout(function () { syncGiscus(window.CheTheme.get()); }, 1200);
    });
})();
