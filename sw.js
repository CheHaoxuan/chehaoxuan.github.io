const CACHE_NAME = "che-terminal-pwa-v21";
const PRECACHE_URLS = [
    "/",
    "/archives/",
    "/categories/",
    "/software/",
    "/tools/",
    "/ai/",
    "/about/",
    "/css/apple.css?v=20261214m",
    "/css/appstore.css?v=20261214r",
    "/css/tools.css?v=20261214r",
    "/css/ai.css?v=20261214s",
    "/js/main.js?v=20261214r",
    "/js/appstore.js?v=20261214p",
    "/js/tools.js?v=20261214j",
    "/js/ai.js?v=20261214s",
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
    if (url.pathname.startsWith("/downloads/") || url.pathname.startsWith("/media/")) return;

    // 页面导航：直连网络，绝不拦截 301 重定向，也不会把其他路径错兜底成首页
    if (req.mode === "navigate" || req.destination === "document") {
        event.respondWith(
            fetch(req)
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
