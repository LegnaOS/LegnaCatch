/*
 * LegnaCatch Douyin bridge (MAIN world).
 *
 * Douyin's own page code signs API requests; this script only observes the
 * resulting JSON and posts no-watermark play URLs / gallery media to the
 * existing catCatchAddMedia channel. It does not read cookies or forge a
 * signed request.
 */
(function () {
    "use strict";
    const extractor = globalThis.LegnaDouyinExtract;
    if (!extractor) { return; }
    if (window.__legnaDouyinHooked) { return; }
    window.__legnaDouyinHooked = true;
    const emitted = new Set();

    function mediaKey(url) {
        try { return new URL(url).pathname; } catch (error) { return url; }
    }

    function post(media) {
        if (!media || !media.url) { return; }
        // Signed CDN URLs change per response; the path identifies the file.
        const key = mediaKey(media.url);
        if (emitted.has(key)) { return; }
        if (emitted.size > 4000) { emitted.clear(); }
        emitted.add(key);
        window.postMessage({
            action: "catCatchAddMedia",
            url: media.url,
            href: location.href,
            ext: media.ext,
            mime: media.mime,
            name: media.name,
            referer: location.origin + "/"
        }, "*");
    }

    function targetAwemeId() {
        try {
            const match = /\/(?:video|note)\/(\d{6,})/.exec(location.pathname) ||
                /[?&]modal_id=(\d{6,})/.exec(location.search);
            return match ? match[1] : null;
        } catch (error) {
            return null;
        }
    }

    function emitAwemes(list) {
        if (!Array.isArray(list)) { return; }
        // Detail pages also receive recommendation feed payloads. Only publish
        // the requested aweme there; feed pages (no id in the URL) keep all.
        const target = targetAwemeId();
        let items = list;
        if (target) {
            items = list.filter(aweme => String(aweme && (aweme.aweme_id || aweme.awemeId) || "") === target);
            if (!items.length) { return; }
        }
        // URL-level de-duplication in post() also lets a richer payload for the
        // same aweme fill in media that an earlier partial payload lacked.
        for (const aweme of items) {
            for (const media of extractor.mediaOf(aweme)) { post(media); }
        }
    }

    function consume(value) {
        try {
            emitAwemes(extractor.collectAwemes(value));
        } catch (error) {
            /* Page payload shapes change; never break the page player. */
        }
    }

    function consumeJsonText(text) {
        if (typeof text !== "string" || text.length < 16) { return; }
        if (text.indexOf("aweme") < 0 && text.indexOf("video") < 0) { return; }
        try { consume(JSON.parse(text)); } catch (error) { /* Not JSON. */ }
    }

    function isDouyinApi(url) {
        // 关注页接口不一定在 /aweme/v1/web/ 前缀下；统一观察
        // /aweme/v1/ 下的 JSON，仍只消费页面自己已经签好名的响应。
        return typeof url === "string" && /\/aweme\/v1\//.test(url);
    }

    const originalFetch = window.fetch;
    if (typeof originalFetch === "function") {
        window.fetch = function () {
            const input = arguments[0];
            const url = typeof input === "string" ? input : (input && input.url);
            const promise = originalFetch.apply(this, arguments);
            if (isDouyinApi(url)) {
                promise.then(response => {
                    try {
                        response.clone().text().then(consumeJsonText).catch(() => {});
                    } catch (error) { /* Body already consumed. */ }
                }).catch(() => {});
            }
            return promise;
        };
    }

    const originalOpen = XMLHttpRequest.prototype.open;
    const originalSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url) {
        this.__legnaUrl = url;
        return originalOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function () {
        if (isDouyinApi(this.__legnaUrl)) {
            this.addEventListener("load", function () {
                try {
                    if (this.responseType === "" || this.responseType === "text") {
                        consumeJsonText(this.responseText);
                    } else if (this.responseType === "json") {
                        consume(this.response);
                    }
                } catch (error) { /* Ignore opaque or aborted responses. */ }
            });
        }
        return originalSend.apply(this, arguments);
    };

    function readRenderData() {
        try {
            const node = document.querySelector("#RENDER_DATA");
            if (node && node.textContent) { consume(JSON.parse(decodeURIComponent(node.textContent))); }
        } catch (error) { /* Older page shape. */ }
        try { if (window._ROUTER_DATA) { consume(window._ROUTER_DATA); } } catch (error) {}
        try { if (window.__INITIAL_STATE__) { consume(window.__INITIAL_STATE__); } } catch (error) {}
    }

    function scheduleStateRead() {
        readRenderData();
        setTimeout(readRenderData, 800);
        setTimeout(readRenderData, 2500);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", scheduleStateRead, { once: true });
    } else {
        scheduleStateRead();
    }

    for (const method of ["pushState", "replaceState"]) {
        const original = history[method];
        if (typeof original === "function") {
            history[method] = function () {
                const result = original.apply(this, arguments);
                setTimeout(readRenderData, 300);
                setTimeout(readRenderData, 1500);
                return result;
            };
        }
    }
    window.addEventListener("popstate", scheduleStateRead);
})();
