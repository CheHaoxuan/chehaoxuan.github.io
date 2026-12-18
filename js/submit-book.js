(function () {
    var form = document.getElementById("bb-form");
    if (!form) return;
    var API = (window.CHE_STATS_API || "https://stats.chechehx.cn").replace(/\/+$/, "");
    try {
        var qs = new URLSearchParams(location.search);
        if (qs.get("api") && /^https?:\/\//i.test(qs.get("api"))) API = qs.get("api").replace(/\/+$/, "");
    } catch (e) {}
    var $ = function (id) { return document.getElementById(id); };
    var MAX_PDF = 100 * 1024 * 1024;
    var MAX_COVER = 2 * 1024 * 1024;
    var state = { pdf: null, cover: null, submitting: false, coverUrl: "" };

    function fmtSize(n) {
        n = Number(n) || 0;
        if (n >= 1073741824) return (n / 1073741824).toFixed(1) + " GB";
        if (n >= 1048576) return (n / 1048576).toFixed(n >= 10485760 ? 1 : 2) + " MB";
        if (n >= 1024) return Math.round(n / 1024) + " KB";
        return n + " B";
    }
    function showError(msg) {
        var el = $("bb-error");
        if (!el) return;
        el.textContent = msg || "";
        el.hidden = !msg;
        if (msg) { try { el.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) { el.scrollIntoView(); } }
    }
    function setProgress(pct, label) {
        var wrap = $("bb-progress-wrap");
        if (wrap) wrap.hidden = false;
        if ($("bb-progress-bar")) $("bb-progress-bar").style.width = Math.max(0, Math.min(100, pct)) + "%";
        if ($("bb-progress-val")) $("bb-progress-val").textContent = Math.round(pct) + "%";
        if ($("bb-progress-label") && label) $("bb-progress-label").textContent = label;
    }
    function bindDrop(dropId, inputId, onFile) {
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
            if (files.length) onFile(files[0]);
        });
        input.addEventListener("change", function () {
            var files = input.files ? Array.prototype.slice.call(input.files) : [];
            if (files.length) onFile(files[0]);
            input.value = "";
        });
    }
    function renderPdf() {
        var box = $("bb-file-info");
        if (!box) return;
        if (!state.pdf) { box.hidden = true; box.innerHTML = ""; return; }
        box.hidden = false;
        box.innerHTML = '<span><strong>' + state.pdf.name.replace(/[<>&]/g, "") + '</strong> · ' + fmtSize(state.pdf.size) + '</span><button type="button" data-clear="pdf" aria-label="移除">×</button>';
    }
    function renderCover() {
        var box = $("bb-cover-info"), img = $("bb-cover-preview"), hint = $("bb-cover-hint");
        if (!box) return;
        if (!state.cover) {
            box.hidden = true; box.innerHTML = "";
            if (img) { img.hidden = true; img.removeAttribute("src"); }
            if (hint) { hint.hidden = false; hint.textContent = "选择封面图片"; }
            return;
        }
        box.hidden = false;
        box.innerHTML = '<span><strong>' + state.cover.name.replace(/[<>&]/g, "") + '</strong> · ' + fmtSize(state.cover.size) + '</span><button type="button" data-clear="cover" aria-label="移除">×</button>';
        if (img && window.URL && URL.createObjectURL) {
            if (state.coverUrl) { try { URL.revokeObjectURL(state.coverUrl); } catch (e) {} }
            state.coverUrl = URL.createObjectURL(state.cover);
            img.src = state.coverUrl; img.hidden = false;
            if (hint) hint.hidden = true;
        }
    }
    bindDrop("bb-file-drop", "bb-file", function (file) {
        if (!file) return;
        if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") { showError("请选择 PDF 文件。"); return; }
        if (file.size > MAX_PDF) { showError("PDF 文件不能超过 100 MB。"); return; }
        showError(""); state.pdf = file; renderPdf();
    });
    bindDrop("bb-cover-drop", "bb-cover", function (file) {
        if (!file) return;
        if (!/^image\/(jpeg|png|webp)$/i.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) { showError("封面仅支持 JPG / PNG / WebP 图片。"); return; }
        if (file.size > MAX_COVER) { showError("封面图片不能超过 2 MB。"); return; }
        showError(""); state.cover = file; renderCover();
    });
    form.addEventListener("click", function (e) {
        var btn = e.target.closest ? e.target.closest("[data-clear]") : null;
        if (!btn) return;
        var which = btn.getAttribute("data-clear");
        if (which === "pdf") { state.pdf = null; renderPdf(); }
        if (which === "cover") { state.cover = null; renderCover(); }
    });

    function postJson(path, payload, headers) {
        var h = { "Content-Type": "application/json" };
        if (headers) Object.keys(headers).forEach(function (k) { h[k] = headers[k]; });
        return fetch(API + path, { method: "POST", headers: h, body: JSON.stringify(payload || {}) }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) {
                if (!r.ok || !d.ok) throw new Error(d.error || "请求失败，请稍后重试");
                return d;
            });
        });
    }
    function uploadChunkWithRetry(subId, idx, blob, token) {
        var attempts = 0;
        function attempt() {
            attempts++;
            return fetch(API + "/api/book-submissions/" + encodeURIComponent(subId) + "/chunks/" + idx, {
                method: "POST", headers: { "Content-Type": "application/octet-stream", "X-Book-Token": token }, body: blob
            }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || !d.ok) throw new Error(d.error || "分片上传失败"); }); })
            .catch(function (err) { if (attempts < 3) return new Promise(function (res) { setTimeout(res, 500 * attempts); }).then(attempt); throw err; });
        }
        return attempt();
    }

    form.addEventListener("submit", function (e) {
        e.preventDefault();
        if (state.submitting) return;
        showError("");
        var title = $("bb-title").value.trim();
        var submitter = $("bb-submitter").value.trim();
        var contact = $("bb-contact").value.trim();
        if (!title) { showError("请填写书名。"); $("bb-title").focus(); return; }
        if (!submitter) { showError("请填写投稿人昵称。"); $("bb-submitter").focus(); return; }
        if (!contact) { showError("请填写联系方式（QQ / 微信 / 邮箱），方便审核沟通。"); $("bb-contact").focus(); return; }
        if (!state.pdf) { showError("请上传 PDF 文件。"); return; }
        if (state.pdf.size > MAX_PDF) { showError("PDF 文件不能超过 100 MB。"); return; }
        if (state.cover && state.cover.size > MAX_COVER) { showError("封面图片不能超过 2 MB。"); return; }
        state.submitting = true;
        var btn = $("bb-submit");
        if (btn) btn.disabled = true;
        var tags = ($("bb-tags").value || "").split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 8);
        var payload = {
            title: title, author: $("bb-author").value.trim(), category: $("bb-category").value,
            description: $("bb-description").value.trim(), tags: tags, submitter: submitter, contact: contact,
            fileName: state.pdf.name, fileSize: state.pdf.size
        };
        var subId = "", token = "", chunkSize = 8 * 1024 * 1024, chunks = 1;
        setProgress(1, "正在创建投稿…");
        postJson("/api/book-submissions", payload).then(function (d) {
            subId = d.id; token = d.token; chunkSize = d.chunkSize || chunkSize; chunks = d.totalChunks || 1;
            var idx = 0;
            function next() {
                if (idx >= chunks) return Promise.resolve();
                var blob = state.pdf.slice(idx * chunkSize, Math.min(state.pdf.size, (idx + 1) * chunkSize));
                setProgress(2 + (idx / chunks) * 86, "正在上传 PDF（" + (idx + 1) + " / " + chunks + " 分片）…");
                return uploadChunkWithRetry(subId, idx, blob, token).then(function () { idx++; setProgress(2 + (idx / chunks) * 86, "正在上传 PDF（" + idx + " / " + chunks + " 分片）…"); return next(); });
            }
            return next();
        }).then(function () {
            if (!state.cover) return;
            setProgress(92, "正在上传封面…");
            return fetch(API + "/api/book-submissions/" + encodeURIComponent(subId) + "/cover", {
                method: "POST", headers: { "Content-Type": state.cover.type || "image/jpeg", "X-Book-Token": token }, body: state.cover
            }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || !d.ok) throw new Error(d.error || "封面上传失败"); }); });
        }).then(function () {
            setProgress(97, "正在校验文件…");
            return postJson("/api/book-submissions/" + encodeURIComponent(subId) + "/finish", {}, { "X-Book-Token": token });
        }).then(function () {
            setProgress(100, "投稿完成");
            state.submitting = false;
            if (btn) btn.disabled = false;
            form.hidden = true;
            var ok = $("bb-success");
            if (ok) {
                ok.hidden = false;
                $("bb-success-text").textContent = "投稿编号：" + subId + " · 书籍「" + title + "」已成功上传。";
                try { ok.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) {}
            }
        }).catch(function (err) {
            state.submitting = false;
            if (btn) btn.disabled = false;
            if ($("bb-progress-wrap")) $("bb-progress-wrap").hidden = true;
            showError((err && err.message) ? err.message : "上传失败，请检查网络后重试。");
        });
    });

    var again = $("bb-again");
    if (again) again.addEventListener("click", function () {
        state.pdf = null; state.cover = null; state.submitting = false;
        form.reset();
        renderPdf(); renderCover();
        if ($("bb-progress-wrap")) $("bb-progress-wrap").hidden = true;
        showError("");
        var ok = $("bb-success");
        if (ok) ok.hidden = true;
        form.hidden = false;
        try { form.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) {}
    });
})();
