const CACHE_NAME = "che-terminal-pwa-V.26VDE29.11";
const PRECACHE_URLS = [
    "/",
    "/css/apple.css?v=V.26VDE29.11",
    "/css/claude-palette.css?v=V.26VDE29.11",
    "/css/companions.css?v=V.26VDE29.11",
    "/js/glass-engine.js?v=V.26VDE29.11",
    "/js/main.js?v=V.26VDE29.11",
    "/js/companions.js?v=V.26VDE29.11",
    "/js/pjax.js?v=V.26VDE29.11",
    "/fonts/source-serif-4-latin-opsz-normal.woff2",
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches
            .open(CACHE_NAME)
            .then((cache) => cache.addAll(PRECACHE_URLS))
            .catch(() => {})
    );
    self.skipWaiting();
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(
                keys
                    .filter((key) => key !== CACHE_NAME)
                    .map((key) => caches.delete(key))
            )
        )
    );
    self.clients.claim();
});

self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (req.method !== "GET") return;

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    if (url.pathname.startsWith("/api/") || req.headers.has("range")) return;
    const isBgmAudio = url.pathname === "/media/novokitezhgrad-city-bgm.m4a" || url.pathname.startsWith("/media/bgm/");
    if (url.pathname.startsWith("/downloads/") || (url.pathname.startsWith("/media/") && !isBgmAudio)) return;

    // 背景音乐：缓存优先，保证切换页面时从本地缓存瞬时开始播放
    if (isBgmAudio) {
        event.respondWith(
            caches.match(req).then((cached) => {
                if (cached) return cached;
                return fetch(req).then((res) => {
                    if (res && res.status === 200 && res.type === "basic") {
                        const copy = res.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                    }
                    return res;
                }).catch(() => cached);
            })
        );
        return;
    }

    // 页面导航与 PJAX HTML 请求：网络优先（支持 304 协商缓存），若网络超过 2.2s 未响应且有缓存则立即先用缓存出屏并后台更新
    const accept = req.headers.get("accept") || "";
    if (req.mode === "navigate" || req.destination === "document" || accept.includes("text/html") || url.pathname.endsWith("/") || /\.html?$/i.test(url.pathname)) {
        event.respondWith(
            caches.match(req).then((cached) => {
                const netPromise = fetch(req, { cache: "no-cache" }).then((res) => {
                    if (res && res.status === 200 && !res.redirected && res.type === "basic") {
                        const copy = res.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                    }
                    return res;
                });
                if (!cached) return netPromise;
                event.waitUntil(netPromise.catch(() => {}));
                return new Promise((resolve) => {
                    let settled = false;
                    const timer = setTimeout(() => {
                        if (!settled) { settled = true; resolve(cached); }
                    }, 2200);
                    netPromise.then(
                        (res) => { if (!settled) { settled = true; clearTimeout(timer); resolve(res); } },
                        () => { if (!settled) { settled = true; clearTimeout(timer); resolve(cached); } }
                    );
                });
            })
        );
        return;
    }

    // 静态资源：带 ?v= 版本戳的资源命中即直接返回零回源，其余缓存优先并后台更新
    event.respondWith(
        caches.match(req).then((cached) => {
            if (cached && url.searchParams.has("v")) return cached;
            const networkFetch = fetch(req)
                .then((res) => {
                    if (res && res.status === 200 && !res.redirected && res.type === "basic") {
                        const copy = res.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                    }
                    return res;
                })
                .catch(() => cached);
            return cached || networkFetch;
        })
    );
});
