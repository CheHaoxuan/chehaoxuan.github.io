(function () {
    var form = document.getElementById("sb-form");
    if (!form) return;
    var API_DEFAULT = "https://stats.chechehx.cn";
    var API_FALLBACK = "https://blog-stats.2562676434.workers.dev";
    var API = (window.CHE_STATS_API || API_DEFAULT).replace(/\/+$/, "");
    var API_EXPLICIT = !!window.CHE_STATS_API;
    // Big binary uploads stall on the custom domain; use the direct workers.dev endpoint first and keep the custom domain as fallback.
    var API_BASES = API_EXPLICIT ? [API] : (API === API_DEFAULT ? [API_FALLBACK, API] : [API]);
    var $ = function (id) { return document.getElementById(id); };
    var MAX_PKG = 150 * 1024 * 1024;
    var MAX_ICON = 4 * 1024 * 1024;
    var MAX_PREV = 10 * 1024 * 1024;
    var state = { pkg: null, icon: null, previews: [], submitting: false };

    function fmtSize(n) {
        n = Number(n) || 0;
        if (n >= 1048576) return (n / 1048576).toFixed(n >= 10485760 ? 1 : 2) + " MB";
        if (n >= 1024) return Math.round(n / 1024) + " KB";
        return n + " B";
    }
    function showError(msg) {
        var el = $("sb-error");
        if (!el) return;
        el.textContent = msg || "";
        el.hidden = !msg;
        if (msg) { try { el.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) { el.scrollIntoView(); } }
    }
    function setProgress(pct, label) {
        var wrap = $("sb-progress-wrap");
        if (wrap) wrap.hidden = false;
        if ($("sb-progress-bar")) $("sb-progress-bar").style.width = Math.max(0, Math.min(100, pct)) + "%";
        if ($("sb-progress-val")) $("sb-progress-val").textContent = Math.round(pct) + "%";
        if ($("sb-progress-label") && label) $("sb-progress-label").textContent = label;
    }
    function bindDrop(dropId, inputId, onFiles, multiple) {
        var drop = $(dropId), input = $(inputId);
        if (!drop || !input) return;
        ["dragenter", "dragover"].forEach(function (ev) {
            drop.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); drop.classList.add("dragover"); });
        });
        ["dragleave", "drop"].forEach(function (ev) {
            drop.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); drop.classList.remove("dragover"); });
        });
        drop.addEventListener("drop", function (e) {
            var files = e.dataTransfer && e.dataTransfer.files ? Array.prototype.slice.call(e.dataTransfer.files) : [];
            if (!files.length) return;
            onFiles(multiple ? files : [files[0]]);
        });
        input.addEventListener("change", function () {
            var files = input.files ? Array.prototype.slice.call(input.files) : [];
            if (files.length) onFiles(multiple ? files : [files[0]]);
            input.value = "";
        });
    }

    function renderPkg() {
        var box = $("sb-pkg-file");
        if (!box) return;
        if (!state.pkg) { box.hidden = true; box.innerHTML = ""; return; }
        box.hidden = false;
        box.innerHTML = '<span><strong>' + state.pkg.name.replace(/[<>&]/g, "") + '</strong> · ' + fmtSize(state.pkg.size) + '</span><button type="button" data-clear="pkg" aria-label="移除">×</button>';
    }
    function renderIcon() {
        var box = $("sb-icon-file"), img = $("sb-icon-preview"), hint = $("sb-icon-hint");
        if (!box) return;
        if (!state.icon) {
            box.hidden = true; box.innerHTML = "";
            if (img) { img.hidden = true; img.removeAttribute("src"); }
            if (hint) { hint.hidden = false; hint.textContent = "选择应用图标"; }
            return;
        }
        box.hidden = false;
        box.innerHTML = '<span><strong>' + state.icon.name.replace(/[<>&]/g, "") + '</strong> · ' + fmtSize(state.icon.size) + '</span><button type="button" data-clear="icon" aria-label="移除">×</button>';
        if (img && window.URL && URL.createObjectURL) {
            try { img.src = URL.createObjectURL(state.icon); img.hidden = false; if (hint) hint.hidden = true; } catch (e) {}
        }
    }
    function renderPreviews() {
        var box = $("sb-prev-list");
        if (!box) return;
        if (!state.previews.length) { box.hidden = true; box.innerHTML = ""; return; }
        box.hidden = false;
        box.innerHTML = state.previews.map(function (f, i) {
            var src = "";
            try { src = URL.createObjectURL(f); } catch (e) {}
            return '<div class="sb-prev-item"><img src="' + src + '" alt="预览图 ' + (i + 1) + '"><button type="button" data-clear-prev="' + i + '" aria-label="移除预览图">×</button></div>';
        }).join("");
    }

    bindDrop("sb-pkg-drop", "sb-package", function (files) {
        var f = files[0];
        showError("");
        if (!f) return;
        if (f.size > MAX_PKG) { showError("安装包超过 150 MB 上限，请压缩或精简后再上传。"); return; }
        state.pkg = f; renderPkg();
    }, false);
    bindDrop("sb-icon-drop", "sb-icon", function (files) {
        var f = files[0];
        showError("");
        if (!f) return;
        if (!/^image\//i.test(f.type || "")) { showError("应用图标需要是图片文件（PNG / JPG / WebP / SVG）。"); return; }
        if (f.size > MAX_ICON) { showError("应用图标不能超过 4 MB。"); return; }
        state.icon = f; renderIcon();
    }, false);
    bindDrop("sb-prev-drop", "sb-previews", function (files) {
        showError("");
        var next = state.previews.slice();
        for (var i = 0; i < files.length; i++) {
            var f = files[i];
            if (!/^image\//i.test(f.type || "")) { showError("预览图需要是图片文件。"); return; }
            if (f.size > MAX_PREV) { showError("单张预览图不能超过 10 MB。"); return; }
            if (next.length >= 4) { showError("最多上传 4 张预览图。"); break; }
            next.push(f);
        }
        state.previews = next; renderPreviews();
    }, true);

    form.addEventListener("click", function (e) {
        var c = e.target.closest ? e.target.closest("[data-clear]") : null;
        if (c) {
            var kind = c.getAttribute("data-clear");
            if (kind === "pkg") { state.pkg = null; renderPkg(); }
            else if (kind === "icon") { state.icon = null; renderIcon(); }
            return;
        }
        var cp = e.target.closest ? e.target.closest("[data-clear-prev]") : null;
        if (cp) {
            state.previews.splice(Number(cp.getAttribute("data-clear-prev")), 1);
            renderPreviews();
        }
    });

    function bufToHex(buf) {
        return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    }
    function sha256File(file) {
        return new Promise(function (resolve) {
            if (!file || file.size > 64 * 1024 * 1024 || !window.crypto || !crypto.subtle) return resolve("");
            var fr = new FileReader();
            fr.onload = function () {
                crypto.subtle.digest("SHA-256", fr.result).then(function (buf) { resolve(bufToHex(buf)); }).catch(function () { resolve(""); });
            };
            fr.onerror = function () { resolve(""); };
            fr.readAsArrayBuffer(file);
        });
    }
    function requestJson(base, path, body, headers) {
        return fetch(base + path, {
            method: "POST",
            headers: Object.assign({ "Content-Type": "application/json" }, headers || {}),
            body: JSON.stringify(body)
        }).then(function (r) {
            return r.json().catch(function () { return { ok: false, error: "服务器返回异常（HTTP " + r.status + "）" }; }).then(function (d) {
                if (!r.ok || !d.ok) {
                    var err = new Error(d.error || ("请求失败（HTTP " + r.status + "）"));
                    err.status = r.status;
                    throw err;
                }
                return d;
            });
        });
    }
    function postJson(path, body, headers) {
        var i = 0;
        function attempt() {
            var base = API_BASES[i % API_BASES.length];
            return requestJson(base, path, body, headers).catch(function (err) {
                i++;
                if (i < API_BASES.length && (!err.status || err.status >= 500)) return attempt();
                throw err;
            });
        }
        return attempt();
    }
    function uploadBlobWithRetry(path, blob, contentType, headerName, token, onProgress) {
        var attempt = 0;
        function run() {
            attempt++;
            var base = API_BASES[(attempt - 1) % API_BASES.length];
            return new Promise(function (resolve, reject) {
                var xhr = new XMLHttpRequest();
                xhr.open("POST", base + path, true);
                xhr.setRequestHeader("Content-Type", contentType || "application/octet-stream");
                if (headerName) xhr.setRequestHeader(headerName, token || "");
                xhr.timeout = 180000;
                if (onProgress && xhr.upload) {
                    xhr.upload.onprogress = function (ev) {
                        if (ev && ev.lengthComputable) onProgress(ev.loaded, ev.total);
                    };
                }
                xhr.onload = function () {
                    var d = {};
                    try { d = JSON.parse(xhr.responseText || "{}"); } catch (e) {}
                    if (xhr.status >= 200 && xhr.status < 300 && d.ok) { resolve(d); return; }
                    var err = new Error(d.error || ("上传失败（HTTP " + xhr.status + "）"));
                    err.status = xhr.status;
                    reject(err);
                };
                xhr.onerror = function () { reject(new Error("网络异常，上传中断")); };
                xhr.ontimeout = function () { reject(new Error("上传超时，请检查网络后重试")); };
                xhr.onabort = function () { reject(new Error("上传已取消")); };
                xhr.send(blob);
            }).catch(function (err) {
                if (attempt < 4 && (!err.status || err.status >= 500)) {
                    return new Promise(function (res) { setTimeout(res, 500 * attempt); }).then(run);
                }
                throw err;
            });
        }
        return run();
    }
    function uploadAsset(subId, token, asset, file, label, baseDone, baseTotal) {
        var chunkSize = asset.chunkSize || (6 * 1024 * 1024);
        var chunks = asset.totalChunks || Math.max(1, Math.ceil(file.size / chunkSize));
        var idx = 0;
        function next() {
            if (idx >= chunks) {
                return postJson("/api/submissions/" + subId + "/assets/" + asset.assetId + "/finish", {}, { "X-Submit-Token": token });
            }
            var start = idx * chunkSize, end = Math.min(file.size, start + chunkSize);
            var blob = file.slice(start, end);
            setProgress(baseTotal ? ((baseDone + start) / baseTotal) * 100 : 0, label);
            return uploadBlobWithRetry("/api/submissions/" + subId + "/assets/" + asset.assetId + "/chunks/" + idx, blob, "application/octet-stream", "X-Submit-Token", token, function (loaded, total) {
                var frac = total > 0 ? Math.min(1, loaded / total) : 0;
                if (baseTotal) setProgress(((baseDone + start + blob.size * frac) / baseTotal) * 100, label);
            }).then(function () {
                idx++;
                return next();
            });
        }
        return next();
    }

    form.addEventListener("submit", function (e) {
        e.preventDefault();
        if (state.submitting) return;
        showError("");
        var name = $("sb-name").value.trim();
        var version = $("sb-version").value.trim() || "1.0.0";
        var developer = $("sb-developer").value.trim();
        var contact = $("sb-contact").value.trim();
        var description = $("sb-description").value.trim();
        if (!name) { showError("请填写软件名称。"); $("sb-name").focus(); return; }
        if (!developer) { showError("请填写开发者或团队名称。"); $("sb-developer").focus(); return; }
        if (!contact) { showError("请填写联系方式（邮箱或 QQ），方便审核沟通。"); $("sb-contact").focus(); return; }
        if (!description) { showError("请填写软件简介与描述。"); $("sb-description").focus(); return; }
        if (!state.pkg) { showError("请上传软件安装包。"); return; }
        if (!state.icon) { showError("请上传应用图标。"); return; }
        if (state.pkg.size > MAX_PKG) { showError("安装包超过 150 MB 上限。"); return; }
        if (state.icon.size > MAX_ICON) { showError("应用图标不能超过 4 MB。"); return; }

        state.submitting = true;
        var submitBtn = $("sb-submit");
        if (submitBtn) submitBtn.disabled = true;
        var features = $("sb-features").value.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 12);
        var payload = {
            name: name, subtitle: $("sb-subtitle").value.trim(), developer: developer, contact: contact,
            version: version, platform: $("sb-platform").value, arch: $("sb-arch").value.trim(),
            category: $("sb-category").value, price: $("sb-price").value.trim() || "免费",
            description: description, features: features, whatsNew: $("sb-whatsnew").value.trim(),
            package: { filename: state.pkg.name, size: state.pkg.size, contentType: state.pkg.type || "application/octet-stream" },
            icon: { filename: state.icon.name, size: state.icon.size, contentType: state.icon.type || "image/png" },
            previews: state.previews.map(function (f) { return { filename: f.name, size: f.size, contentType: f.type || "image/png" }; })
        };
        var subId = "", token = "", assets = null, totalBytes = state.pkg.size + state.icon.size;
        state.previews.forEach(function (f) { totalBytes += f.size; });
        setProgress(1, "校验安装包并创建投稿…");
        sha256File(state.pkg).then(function (sha) {
            payload.sha256 = sha;
            return postJson("/api/submissions", payload);
        }).then(function (d) {
            subId = d.id; token = d.token; assets = d.assets;
            var done = 0;
            var list = [{ asset: assets.package, file: state.pkg, label: "正在上传安装包…" }, { asset: assets.icon, file: state.icon, label: "正在上传应用图标…" }];
            state.previews.forEach(function (f, i) { list.push({ asset: assets.previews[i], file: f, label: "正在上传预览图 " + (i + 1) + "/" + state.previews.length + "…" }); });
            return list.reduce(function (p, item) {
                return p.then(function () {
                    setProgress((done / totalBytes) * 100, item.label);
                    return uploadAsset(subId, token, item.asset, item.file, item.label, done, totalBytes).then(function () {
                        done += item.file.size;
                        setProgress((done / totalBytes) * 100, item.label);
                    });
                });
            }, Promise.resolve());
        }).then(function () {
            setProgress(100, "正在完成投稿…");
            return postJson("/api/submissions/" + subId + "/complete", {}, { "X-Submit-Token": token });
        }).then(function () {
            state.submitting = false;
            if (submitBtn) submitBtn.disabled = false;
            form.hidden = true;
            var ok = $("sb-success");
            if (ok) {
                ok.hidden = false;
                $("sb-success-text").textContent = "投稿编号：" + subId + " · 软件「" + name + "」v" + version + " 已成功上传。";
                try { ok.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) {}
            }
        }).catch(function (err) {
            state.submitting = false;
            if (submitBtn) submitBtn.disabled = false;
            $("sb-progress-wrap").hidden = true;
            showError((err && err.message) ? err.message : "上传失败，请检查网络后重试。");
        });
    });

    var again = $("sb-again");
    if (again) again.addEventListener("click", function () {
        state.pkg = null; state.icon = null; state.previews = []; state.submitting = false;
        form.reset();
        $("sb-version").value = "1.0.0"; $("sb-price").value = "免费";
        renderPkg(); renderIcon(); renderPreviews();
        if ($("sb-progress-wrap")) $("sb-progress-wrap").hidden = true;
        showError("");
        var ok = $("sb-success");
        if (ok) ok.hidden = true;
        form.hidden = false;
        try { form.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) {}
    });

    // respect ?api= override for local testing
    try {
        var qs = new URLSearchParams(location.search);
        if (qs.get("api") && /^https?:\/\//i.test(qs.get("api"))) {
            API = qs.get("api").replace(/\/+$/, "");
            API_BASES = [API];
        }
    } catch (e) {}
})();
