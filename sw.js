const CACHE_NAME = "che-terminal-pwa-V.26UD27.9";
const PRECACHE_URLS = [
    "/",
    "/archives/",
    "/categories/",
    "/software/",
    "/resources/",
    "/tools/",
    "/arcade/",
    "/shop/",
    "/ai/",
    "/about/",
    "/novokitezhgrad/",
    "/novokitezhgrad/insider/",
    "/novokitezhgrad/changelog/",
    "/css/apple.css?v=V.26UD27.9",
    "/css/appstore.css?v=V.26UD27.9",
    "/css/stories.css?v=V.26UD27.9",
    "/css/resources.css?v=V.26UD27.9",
    "/css/tools.css?v=V.26UD27.9",
    "/css/arcade.css?v=V.26UD27.9",
    "/css/shop.css?v=V.26UD27.9",
    "/css/ai.css?v=V.26UD27.9",
    "/css/novokitezhgrad.css?v=V.26UD27.9",
    "/css/claude-palette.css?v=V.26UD27.9",
    "/css/companions.css?v=V.26UD27.9",
    "/js/glass-engine.js?v=V.26UD27.9",
    "/js/main.js?v=V.26UD27.9",
    "/js/companions.js?v=V.26UD27.9",
    "/js/pjax.js?v=V.26UD27.9",
    "/js/spotlight.js?v=V.26UD27.9",
    "/js/stories.js?v=V.26UD27.9",
    "/js/appstore.js?v=V.26UD27.9",
    "/js/resources.js?v=V.26UD27.9",
    "/js/tools.js?v=V.26UD27.9",
    "/js/arcade.js?v=V.26UD27.9",
    "/js/shop.js?v=V.26UD27.9",
    "/js/ai-docs.js?v=V.26UD27.9",
    "/js/ai.js?v=V.26UD27.9",
    "/js/novokitezhgrad.js?v=V.26UD27.9",
    "/js/nkl-dock.js?v=V.26UD27.9",
    "/fonts/source-serif-4-latin-opsz-normal.woff2",
    "/fonts/source-serif-4-latin-opsz-italic.woff2",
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

    // 页面导航：直连网络并绕过 HTTP 缓存，绝不拦截 301 重定向，也不会把其他路径错兜底成首页
    if (req.mode === "navigate" || req.destination === "document") {
        event.respondWith(
            fetch(req, { cache: "no-store" })
                .then((res) => {
                    if (res && res.status === 200 && !res.redirected && res.type === "basic") {
                        const copy = res.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                    }
                    return res;
                })
                .catch(() => caches.match(req))
        );
        return;
    }

    // 静态资源：缓存优先并后台更新
    event.respondWith(
        caches.match(req).then((cached) => {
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
