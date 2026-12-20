(function () {
    "use strict";
    var root = document.querySelector(".nkl");
    if (!root) return;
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
