/*
 * LegnaCatch Douyin extractor (pure helpers).
 *
 * The browser page already asks Douyin's own JS to sign API requests, so this
 * module consumes the returned aweme JSON instead of re-implementing DyNet
 * signing. Field names mirror the desktop recovery: play_addr/download_addr,
 * bit_rate, images and gallery video.
 */
(function (root) {
    "use strict";

    function addrUrls(addr) {
        if (!addr || typeof addr !== "object") { return []; }
        const list = addr.url_list || addr.urlList || addr.urls || [];
        return Array.isArray(list) ? list.filter(u => typeof u === "string" && /^https?:\/\//.test(u)) : [];
    }

    function imageList(aweme) {
        if (!aweme || typeof aweme !== "object") { return []; }
        const candidates = [aweme.images, aweme.image_post_info && aweme.image_post_info.images];
        for (const images of candidates) {
            if (Array.isArray(images) && images.length) { return images; }
        }
        return [];
    }

    function videoUrls(video) {
        if (!video || typeof video !== "object") { return []; }
        const result = [];
        const rates = video.bit_rate || video.bitRateList || video.bitRate || [];
        if (Array.isArray(rates)) {
            const ranked = rates
                .map(rate => ({
                    score: Number(rate && (rate.bit_rate || rate.bitRate || rate.quality_type || 0)) || 0,
                    urls: addrUrls(rate && (rate.play_addr || rate.playAddr || rate.download_addr || rate.downloadAddr))
                }))
                .filter(item => item.urls.length)
                .sort((a, b) => b.score - a.score);
            for (const item of ranked) { result.push(...item.urls); }
        }
        result.push(...addrUrls(video.play_addr || video.playAddr));
        result.push(...addrUrls(video.play_addr_h264 || video.playAddrH264));
        result.push(...addrUrls(video.play_addr_265 || video.playAddr265));
        result.push(...addrUrls(video.play_addr_lowbr || video.playAddrLowbr));
        result.push(...addrUrls(video.download_addr || video.downloadAddr));
        result.push(...addrUrls(video));
        return Array.from(new Set(result));
    }

    function imageUrls(aweme) {
        const result = [];
        const images = imageList(aweme);
        for (const image of images) {
            if (image && typeof image === "object") { result.push(...addrUrls(image)); }
        }
        return Array.from(new Set(result));
    }

    function galleryVideos(aweme) {
        const result = [];
        const images = imageList(aweme);
        for (const image of images) {
            if (!image || typeof image !== "object") { continue; }
            result.push(...videoUrls(image.video));
        }
        return Array.from(new Set(result));
    }

    function sanitizeName(value) {
        return String(value == null ? "" : value)
            .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 80);
    }

    function awemeName(aweme) {
        const author = aweme && (aweme.author || aweme.authorInfo || {});
        const nickname = sanitizeName(author && (author.nickname || author.nickName));
        const desc = sanitizeName(aweme && (aweme.desc || aweme.title));
        const id = sanitizeName(aweme && (aweme.aweme_id || aweme.awemeId || aweme.id));
        let name = [nickname, desc].filter(Boolean).join("-");
        if (!name) { name = id ? "douyin-" + id : "douyin"; }
        return name;
    }

    function mediaOf(aweme) {
        if (!aweme || typeof aweme !== "object") { return []; }
        const id = aweme.aweme_id || aweme.awemeId || aweme.id;
        if (!id) { return []; }
        const base = awemeName(aweme);
        const media = [];
        const videos = videoUrls(aweme.video);
        if (videos.length) {
            media.push({ url: videos[0], ext: "mp4", mime: "video/mp4", name: base, kind: "video" });
        }
        const images = imageUrls(aweme);
        images.forEach((url, index) => {
            const extMatch = /\.(jpe?g|png|webp|gif)(?:[?#]|$)/i.exec(url);
            const ext = extMatch ? extMatch[1].toLowerCase().replace("jpeg", "jpg") : "jpg";
            media.push({
                url,
                ext,
                mime: "image/" + (ext === "jpg" ? "jpeg" : ext),
                name: base + "-" + String(index + 1).padStart(2, "0"),
                kind: "image"
            });
        });
        galleryVideos(aweme).forEach((url, index) => {
            media.push({
                url,
                ext: "mp4",
                mime: "video/mp4",
                name: base + "-live-" + String(index + 1).padStart(2, "0"),
                kind: "live"
            });
        });
        return media;
    }

    function isAweme(value) {
        return !!(value && typeof value === "object" &&
            (value.aweme_id || value.awemeId) &&
            (value.video || value.images || value.desc));
    }

    function collectAwemes(rootValue, options) {
        const maxNodes = (options && options.maxNodes) || 8000;
        const maxDepth = (options && options.maxDepth) || 14;
        const found = [];
        const seen = new Set();
        let nodes = 0;

        function visit(value, depth) {
            if (nodes++ > maxNodes || depth > maxDepth || !value || typeof value !== "object") { return; }
            if (Array.isArray(value)) {
                for (const item of value) { visit(item, depth + 1); }
                return;
            }
            if (isAweme(value)) {
                const id = String(value.aweme_id || value.awemeId);
                if (!seen.has(id)) { seen.add(id); found.push(value); }
            }
            for (const key of Object.keys(value)) {
                if (key === "author" || key === "music" || key === "statistics") { continue; }
                const child = value[key];
                if (child && typeof child === "object") { visit(child, depth + 1); }
            }
        }

        visit(rootValue, 0);
        return found;
    }

    const api = { addrUrls, videoUrls, imageUrls, galleryVideos, sanitizeName, awemeName, mediaOf, collectAwemes, isAweme };
    root.LegnaDouyinExtract = api;
    if (typeof module !== "undefined" && module.exports) { module.exports = api; }
})(typeof globalThis !== "undefined" ? globalThis : window);
