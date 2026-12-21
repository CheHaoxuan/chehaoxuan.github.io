(function () {
    "use strict";
    var root = document.querySelector(".nkl");
    if (!root) return;
    var LANG_LS = "nkl_lang";
    var lang = "zh";
    try { lang = localStorage.getItem(LANG_LS) === "en" ? "en" : "zh"; } catch (e) {}
    function L(zh, en) { return lang === "en" ? en : zh; }
    var EN = {
        "nav.start": "Get Started",
        "nav.features": "Features",
        "nav.changelog": "Changelog",
        "nav.insider": "Insider",
        "cl.title": "Changelog",
        "cl.lead": "Release notes for the macOS channels and Windows and Android clients.",
        "cl.statsTotal": "${count} version records",
        "cl.dockWrap": "Changelog platform navigation",
        "cl.dockAria": "Changelog platforms",
        "cl.tabAria": "${platform} changelog",
        "cl.desc.macos": "Stable / Preview / Canary channels",
        "cl.desc.windows": "Native portable client for Windows 10/11",
        "cl.desc.android": "Native mobile client for Android 7.0+",
        "cl.empty": "No changelog entries for this platform yet.",
        "cl.back": "Go to downloads",
        "in.title": "Insider Preview Channel",
        "in.lead": "Try Canary and Preview test builds still being polished — synced in real time with Che's App Store Insider and ready to download.",
        "in.statsCount": "${count} test builds",
        "in.statsSync": "Synced with App Store Insider",
        "in.statsDirect": "Ready to download",
        "in.daysLeft": "${days} days left",
        "in.expired": "Expired",
        "in.whatsNew": "What's New",
        "in.expiredBuild": "This test build has expired",
        "in.viewStore": "View on App Store",
        "in.shaTitle": "SHA-256 checksum",
        "in.empty": "No Insider test builds are available right now.",
        "in.foot": "Insider builds are still in development and may be unstable; feedback is welcome. The list stays in sync with Che's App Store Insider data.",
        "in.back": "Download the stable version",
        "hero.eyebrow": "C.AI Novokitezhgrad (C.AI Novo) Agent Workspace",
        "hero.sub": "Read and write files, run commands, build web pages, organize docs.<br />One sentence to your local Agent — done.",
        "chip.stable": "Stable",
        "chip.latest": "Latest",
        "chip.beta": "Beta",
        "start.title": "Get started",
        "start.sub": "macOS defaults to the stable 2.0 release, with Canary and Preview Insider channels plus Windows and Android 1.0.1.",
        "desktop.desc": "Full desktop experience: read and write local files, run commands, live previews and approval guardrails.",
        "dl.mac": "Download 2.1.2",
        "dl.win": "Download for Windows",
        "dl.android": "Download for Android",
        "mobile.desc": "Put a local Agent in your pocket — import files on your phone and keep working.",
        "mobile.p1": "Isolated sandbox workspace; import phone files and continue tasks",
        "mobile.p2": "Four thinking depths with live HTML / Markdown preview",
        "mobile.p3": "217 KB native APK, compatible with Android 7.0+",
        "dl.canary": "Download Canary",
        "dl.preview": "Download Preview",
        "start.footnote": "Canary and Preview are Insider test channels and can be downloaded directly. Visit <a href=\"/software/?insider=novokitezhgrad-mac-2-1-canary\">Che's App Store Insider</a> for checksums and older builds, or see the <a href=\"/novokitezhgrad/changelog\">changelog</a> for what's new.",
        "feat.title": "Built for your desktop",
        "feat.sub": "Not a web wrapper — a native AppKit + Liquid Glass local Agent.",
        "feat1.t": "Local workspace",
        "feat1.d": "Read and write files inside authorized folders, inspect diffs and roll back in one click.",
        "feat2.t": "Terminal & preview",
        "feat2.d": "Built-in PTY terminal, Monaco editor and live web / Markdown preview.",
        "feat3.t": "Model sync",
        "feat3.d": "Syncs the ChengGe AI model library with GPT-6 Astra first and automatic fallback.",
        "feat4.t": "Skills & MCP",
        "feat4.d": "Loads SKILL.md on demand, with custom skills and stdio / HTTP MCP support.",
        "feat5.t": "Offline documents",
        "feat5.d": "Parses PDF / Word / Excel / PPT locally without uploading the originals.",
        "feat6.t": "Native desktop interaction",
        "feat6.d": "Floating Liquid Glass sidebar, custom traffic lights and a thinking-depth slider.",
        "city.kicker": "The name",
        "city.title": "Where crystal grows like a forest",
        "city.body": "<strong>Novokitezhgrad</strong> means “a place where crystal grows like a forest”: crystals rise like trees while bridge lights and auroras sweep through the northern canyon. We put that respect for a fantasy world onto your desktop.",
        "faq.sub": "Common questions about downloads, versions and usage.",
        "faq1.q": "Is C.AI Novokitezhgrad free?",
        "faq1.a": "Yes, it's free. The macOS, Windows and Android clients can connect to models using the site passcode or your own API key.",
        "faq2.q": "Which macOS version should I download?",
        "faq2.a": "We recommend the 2.1.2 stable release for everyday use. Try Canary for the newest features, or Preview for the 2.1 beta channel. Both test builds can coexist with the stable version.",
        "faq3.q": "What's the difference between Preview and Canary?",
        "faq3.a": "Both are Insider test channels and can be downloaded directly: Canary ships the newest features fastest, while Preview is more settled but still beta, not stable. Choose 2.1.2 stable if you want reliability.",
        "faq4.q": "What can the Windows and Android versions do?",
        "faq4.a": "Native 1.0.1 clients with a local sandbox workspace, file read/write and import, controlled command execution (Windows), four thinking depths, preview pane, and site passcode or your own API key.",
        "faq5.q": "How do I check for updates?",
        "faq5.a": "Open “Check for Updates” on the About page in the app to read the channel manifest, or visit the official <a href=\"/novokitezhgrad/changelog/\">standalone changelog</a> to see what changed in every version.",
        "faq6.q": "What are the system requirements?",
        "faq6.a": "macOS 11.0 or later (Universal, arm64 and x86_64); Windows 10/11 x64; Android 7.0 or later.",
        "final.title": "Hand it the task,<br />then go grab a coffee.",
        "final.btn": "Download macOS Stable ${ver}",
        "show.eyebrow": "Designed for local Agent workflows",
        "show.title": "Thinking, tools and results — in one workflow.",
        "show.sub": "Not a chat box wrapper: from understanding the task and editing files to live previews, every step stays visible and interruptible on your desktop.",
        "show1.kicker": "Workspace",
        "show1.t": "Write code, edit files and preview — in one place.",
        "show1.d": "Read and write files in your authorized workspace with diffs and checkpoints you can roll back anytime. A built-in PTY terminal and Monaco editor sit beside live previews for web pages, Markdown, PDF and Office documents.",
        "show1.p1": "Local file editing, diff checkpoints and one-click rollback",
        "show1.p2": "Live HTML / Markdown / PDF / Office previews",
        "show1.p3": "Guarded terminal commands with approval guardrails",
        "show2.kicker": "Agent Loop",
        "show2.t": "See the thinking. Jump in anytime.",
        "show2.d": "Chinese thinking progress steps unfold line by line while live tok/s, cache hit rate and context usage update at the bottom. Think of something mid-run? Steer the Agent and it immediately adapts.",
        "show2.p1": "Chinese thinking steps and a live Working status",
        "show2.p2": "Real-time tok/s, cache hit rate and context usage",
        "show2.p3": "Mid-run steering, native quit confirmation and auto-reconnect",
        "footer.tag": "Put a local Agent on your desktop. Read and write files, run commands, build web pages and organize docs — one sentence is enough.",
        "footer.badge": "Free to use",
        "footer.c1": "Product",
        "footer.c2": "Explore",
        "footer.c3": "Resources",
        "footer.c4": "Follow",
        "footer.dl.mac": "macOS Stable",
        "footer.dl.canary": "macOS Canary",
        "footer.dl.preview": "macOS Preview",
        "footer.dl.win": "Windows",
        "footer.dl.android": "Android",
        "footer.workflow": "Workflow",
        "footer.faq": "FAQ",
        "footer.store": "Che's App Store",
        "footer.books": "Che's Books",
        "footer.about": "About"
    };
    var i18nText = Array.prototype.slice.call(root.querySelectorAll("[data-i18n]"));
    var i18nHtml = Array.prototype.slice.call(root.querySelectorAll("[data-i18n-html]"));
    var i18nPh = Array.prototype.slice.call(root.querySelectorAll("[data-i18n-placeholder]"));
    var i18nData = Array.prototype.slice.call(root.querySelectorAll("[data-en]"));
    var i18nAria = Array.prototype.slice.call(root.querySelectorAll("[data-i18n-aria]"));
    var i18nTitle = Array.prototype.slice.call(root.querySelectorAll("[data-i18n-title]"));
    i18nText.forEach(function (el) { el._zhText = el.textContent; });
    i18nData.forEach(function (el) { el._zhText = el.textContent; });
    i18nHtml.forEach(function (el) { el._zhHtml = el.innerHTML; });
    i18nPh.forEach(function (el) { el._zhPh = el.getAttribute("placeholder") || ""; });
    i18nAria.forEach(function (el) { el._zhAria = el.getAttribute("aria-label") || ""; });
    i18nTitle.forEach(function (el) { el._zhTitle = el.getAttribute("title") || ""; });
    function fillVars(tpl, el) {
        return String(tpl).replace(/\$\{(\w+)\}/g, function (m, k) {
            var v = el.getAttribute("data-" + k);
            return v !== null ? v : m;
        });
    }
    var langBtn = document.getElementById("nkl-lang-btn");
    var langLabel = document.getElementById("nkl-lang-label");
    var metaDesc = document.querySelector('meta[name="description"]');
    var zhTitle = document.title, zhDesc = metaDesc ? metaDesc.getAttribute("content") || "" : "";
    var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    var revealItems = Array.prototype.slice.call(root.querySelectorAll(".nkl-reveal"));

    function revealAll() {
        revealItems.forEach(function (el) { el.classList.add("is-in"); });
    }

    if (reduce || !("IntersectionObserver" in window)) {
        revealAll();
    } else if (revealItems.length) {
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                entry.target.classList.add("is-in");
                io.unobserve(entry.target);
            });
        }, { rootMargin: "0px 0px -10% 0px", threshold: 0.12 });
        revealItems.forEach(function (el) { io.observe(el); });
    }

    var shot = root.querySelector(".nkl-hero-shot");
    var win = root.querySelector(".nkl-window");
    var finePointer = !!(window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches);
    if (shot && win && !reduce && finePointer) {
        var frame = 0;
        var nextRx = 0, nextRy = 0, nextGx = 50, nextGy = 50;
        function paint() {
            frame = 0;
            win.style.setProperty("--nkl-rx", nextRx.toFixed(2) + "deg");
            win.style.setProperty("--nkl-ry", nextRy.toFixed(2) + "deg");
            win.style.setProperty("--nkl-gx", nextGx.toFixed(1) + "%");
            win.style.setProperty("--nkl-gy", nextGy.toFixed(1) + "%");
        }
        function queuePaint() {
            if (!frame) frame = requestAnimationFrame(paint);
        }
        function onMove(e) {
            if (e.pointerType === "touch") return;
            var rect = shot.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            var px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            var py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
            nextGx = px * 100;
            nextGy = py * 100;
            nextRy = (px - 0.5) * 7;
            nextRx = -(py - 0.5) * 5.5;
            queuePaint();
        }
        function resetTilt() {
            shot.classList.remove("is-tilting");
            nextRx = 0; nextRy = 0; nextGx = 50; nextGy = 50;
            queuePaint();
        }
        shot.addEventListener("pointerenter", function (e) {
            if (e.pointerType !== "touch") shot.classList.add("is-tilting");
        });
        shot.addEventListener("pointermove", onMove);
        shot.addEventListener("pointerleave", resetTilt);
        shot.addEventListener("pointercancel", resetTilt);
    }

    function applyLang(next) {
        lang = next === "en" ? "en" : "zh";
        try { localStorage.setItem(LANG_LS, lang); } catch (e) {}
        root.setAttribute("data-lang", lang);
        document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
        i18nText.forEach(function (el) {
            var key = el.getAttribute("data-i18n");
            if (lang === "en" && EN[key]) el.textContent = EN[key];
            else el.textContent = el._zhText;
        });
        i18nData.forEach(function (el) {
            el.textContent = lang === "en" ? (el.getAttribute("data-en") || el._zhText) : el._zhText;
        });
        i18nHtml.forEach(function (el) {
            var key = el.getAttribute("data-i18n-html");
            if (lang === "en" && EN[key]) el.innerHTML = fillVars(EN[key], el);
            else el.innerHTML = el._zhHtml;
        });
        i18nPh.forEach(function (el) {
            var key = el.getAttribute("data-i18n-placeholder");
            el.setAttribute("placeholder", (lang === "en" && EN[key]) ? EN[key] : el._zhPh);
        });
        i18nAria.forEach(function (el) {
            var key = el.getAttribute("data-i18n-aria");
            el.setAttribute("aria-label", (lang === "en" && EN[key]) ? fillVars(EN[key], el) : el._zhAria);
        });
        i18nTitle.forEach(function (el) {
            var key = el.getAttribute("data-i18n-title");
            el.setAttribute("title", (lang === "en" && EN[key]) ? fillVars(EN[key], el) : el._zhTitle);
        });
        if (langBtn) langBtn.setAttribute("aria-label", lang === "en" ? "切换到中文" : "Switch to English");
        if (langLabel) langLabel.textContent = lang === "en" ? "中文" : "EN";
        if (lang === "en") {
            if (root.classList.contains("nkl-in")) {
                document.title = "C.AI Novokitezhgrad — Insider Preview Channel";
                if (metaDesc) metaDesc.setAttribute("content", "Try Canary and Preview Insider builds of C.AI Novokitezhgrad for macOS — synced in real time with Che's App Store Insider and ready to download.");
            } else if (root.classList.contains("nkl-cl")) {
                document.title = "C.AI Novokitezhgrad — Changelog";
                if (metaDesc) metaDesc.setAttribute("content", "Release notes and version history for C.AI Novokitezhgrad on macOS, Windows and Android.");
            } else {
                document.title = "C.AI Novokitezhgrad — Local AI Agent Workspace for macOS";
                if (metaDesc) metaDesc.setAttribute("content", "C.AI Novokitezhgrad (C.AI Novo) is a free native macOS Agent workspace for local coding and file tasks. Read/write files, run commands, preview web pages, and connect to ChengGe AI models. Download for macOS, Windows and Android.");
            }
        } else {
            document.title = zhTitle;
            if (metaDesc) metaDesc.setAttribute("content", zhDesc);
        }
    }
    if (langBtn) {
        langBtn.addEventListener("click", function () {
            applyLang(lang === "en" ? "zh" : "en");
        });
    }
    applyLang(lang);

    Array.prototype.forEach.call(root.querySelectorAll('a[href^="#"]'), function (link) {
        link.addEventListener("click", function (e) {
            var href = link.getAttribute("href");
            if (!href || href.length < 2) return;
            var target = document.querySelector(href);
            if (!target) return;
            e.preventDefault();
            target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
            if (history.replaceState) history.replaceState(null, "", href);
        });
    });
})();
