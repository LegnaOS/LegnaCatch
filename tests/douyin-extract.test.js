"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const extractor = require(path.join(root, "catch-script/douyin-extract.js"));

function aweme(extra) {
    return Object.assign({
        aweme_id: "7123456789012345678",
        desc: "测试 视频",
        author: { nickname: "作者" },
        video: {
            play_addr: { url_list: ["https://v3-web.douyinvod.com/low.mp4"] },
            bit_rate: [
                { bit_rate: 500, play_addr: { url_list: ["https://v3-web.douyinvod.com/low.mp4"] } },
                { bit_rate: 2000, play_addr: { url_list: ["https://v3-web.douyinvod.com/high.mp4"] } }
            ]
        }
    }, extra || {});
}

test("collects nested aweme payloads once", () => {
    const payload = {
        aweme_detail: aweme(),
        aweme_list: [aweme(), aweme({ aweme_id: "7123456789012345679", desc: "second" })]
    };
    const list = extractor.collectAwemes(payload);
    assert.deepEqual(list.map(item => item.aweme_id), ["7123456789012345678", "7123456789012345679"]);
});

test("chooses the highest bitrate play URL and a readable name", () => {
    const media = extractor.mediaOf(aweme());
    assert.equal(media.length, 1);
    assert.equal(media[0].url, "https://v3-web.douyinvod.com/high.mp4");
    assert.equal(media[0].ext, "mp4");
    assert.equal(media[0].name, "作者-测试 视频");
});

test("maps gallery images and live photos", () => {
    const gallery = aweme({
        aweme_id: "7123456789012345680",
        video: null,
        images: [
            { url_list: ["https://p3.douyinpic.com/a.jpeg"] },
            { url_list: ["https://p3.douyinpic.com/b.png"], video: { play_addr: { url_list: ["https://v3-web.douyinvod.com/live.mp4"] } } }
        ]
    });
    const media = extractor.mediaOf(gallery);
    assert.deepEqual(media.map(item => item.kind), ["image", "image", "live"]);
    assert.equal(media[0].ext, "jpg");
    assert.equal(media[1].ext, "png");
    assert.equal(media[2].name, "作者-测试 视频-live-01");
});

test("falls back to aweme id when desc and author are empty", () => {
    const media = extractor.mediaOf(aweme({ desc: "", author: {}, aweme_id: "9" }));
    assert.equal(media[0].name, "douyin-9");
});

test("main-world bridge posts state and fetch payloads", async () => {
    const messages = [];
    const payload = aweme();
    const window = {
        postMessage: message => messages.push(message),
        _ROUTER_DATA: { loaderData: { page: { videoInfoRes: { item_list: [payload] } } } },
        fetch: async () => ({
            clone: () => ({ text: async () => JSON.stringify({ aweme_detail: aweme({ aweme_id: "7123456789012345699" }) }) })
        }),
        addEventListener: () => {}
    };
    const document = { readyState: "complete", querySelector: () => null, addEventListener: () => {} };
    const context = vm.createContext({
        window, document, history: {}, location: { href: "https://www.douyin.com/video/1", origin: "https://www.douyin.com" },
        XMLHttpRequest: function () {}, setTimeout: () => {}, console
    });
    context.globalThis = context;
    vm.runInContext(fs.readFileSync(path.join(root, "catch-script/douyin-extract.js"), "utf8"), context);
    vm.runInContext(fs.readFileSync(path.join(root, "catch-script/douyin.js"), "utf8"), context);
    assert.ok(messages.some(message => message.action === "catCatchAddMedia" && message.url.endsWith("/high.mp4")));

    await window.fetch("https://www.douyin.com/aweme/v1/web/aweme/detail/?aweme_id=7123456789012345699");
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(messages.some(message => message.url.includes("high.mp4") && message.href.includes("/video/1")));
});

test("manifest injects the bridge in the page main world", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
    const entry = manifest.content_scripts.find(item => item.js.includes("catch-script/douyin.js"));
    assert.ok(entry);
    assert.equal(entry.world, "MAIN");
    assert.ok(entry.matches.includes("*://*.douyin.com/*"));
});

test("a later richer payload still emits media for the same aweme", async () => {
    const messages = [];
    const partial = { aweme_id: "7123456789012345701", desc: "partial" };
    const full = aweme({ aweme_id: "7123456789012345701" });
    const window = {
        postMessage: message => messages.push(message),
        _ROUTER_DATA: { loaderData: { page: { videoInfoRes: { item_list: [partial] } } } },
        fetch: async () => ({ clone: () => ({ text: async () => JSON.stringify({ aweme_detail: full }) }) }),
        addEventListener: () => {}
    };
    const document = { readyState: "complete", querySelector: () => null, addEventListener: () => {} };
    const context = vm.createContext({
        window, document, history: {}, location: { href: "https://www.douyin.com/video/2", origin: "https://www.douyin.com" },
        XMLHttpRequest: function () {}, setTimeout: () => {}, console
    });
    context.globalThis = context;
    vm.runInContext(fs.readFileSync(path.join(root, "catch-script/douyin-extract.js"), "utf8"), context);
    vm.runInContext(fs.readFileSync(path.join(root, "catch-script/douyin.js"), "utf8"), context);
    await window.fetch("https://www.douyin.com/aweme/v1/web/aweme/detail/?aweme_id=7123456789012345701");
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(messages.some(message => message.url.endsWith("/high.mp4")));
});

test("detail pages only publish the requested aweme", () => {
    const messages = [];
    const make = (id, desc, file) => ({
        aweme_id: id, desc, author: { nickname: "作者" },
        video: { play_addr: { url_list: [`https://v3-web.douyinvod.com/${file}`] } }
    });
    const target = make("7649332969471831930", "目标视频", "target.mp4");
    const other = make("1111111111111111111", "推荐视频", "other.mp4");
    const window = {
        postMessage: message => messages.push(message),
        _ROUTER_DATA: { loaderData: { page: { videoInfoRes: { item_list: [target, other] } } } },
        fetch: async () => ({ clone: () => ({ text: async () => "{}" }) }),
        addEventListener: () => {}
    };
    const document = { readyState: "complete", querySelector: () => null, addEventListener: () => {} };
    const context = vm.createContext({
        window, document, history: {}, location: { href: "https://www.douyin.com/video/7649332969471831930", pathname: "/video/7649332969471831930", search: "", origin: "https://www.douyin.com" },
        XMLHttpRequest: function () {}, setTimeout: () => {}, console
    });
    context.globalThis = context;
    vm.runInContext(fs.readFileSync(path.join(root, "catch-script/douyin-extract.js"), "utf8"), context);
    vm.runInContext(fs.readFileSync(path.join(root, "catch-script/douyin.js"), "utf8"), context);
    assert.ok(messages.some(message => message.url.endsWith("/target.mp4")));
    assert.ok(!messages.some(message => String(message.url).endsWith("/other.mp4")));
});
