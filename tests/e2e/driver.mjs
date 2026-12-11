// Loads the unpacked extension in Chrome, opens a fake Douyin page through a
// local TLS fixture, then verifies capture, the referer rule and the saved file.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const EXT = process.env.LC_EXT || path.resolve(import.meta.dirname, '../..');
const CHROME = process.env.LC_CHROME;
const WORK = process.env.LC_WORK;
const PROXY_PORT = process.env.LC_PROXY_PORT;
const CDP_PORT = process.env.LC_CDP_PORT;
if (!CHROME || !WORK || !PROXY_PORT || !CDP_PORT) {
    console.error('missing LC_CHROME / LC_WORK / LC_PROXY_PORT / LC_CDP_PORT');
    process.exit(2);
}
const PROFILE = path.join(WORK, 'profile');
const DL = path.join(WORK, 'downloads');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const evidence = { steps: [] };
const step = (name, data) => { evidence.steps.push({ name, data }); console.log(name, JSON.stringify(data)); };

fs.rmSync(PROFILE, { recursive: true, force: true });
fs.rmSync(DL, { recursive: true, force: true });
fs.mkdirSync(DL, { recursive: true });
fs.writeFileSync(path.join(WORK, 'requests.log'), '');

const chrome = spawn(CHROME, [
    '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-sync', '--disable-gpu',
    `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${PROFILE}`,
    `--load-extension=${EXT}`, `--disable-extensions-except=${EXT}`,
    `--proxy-server=127.0.0.1:${PROXY_PORT}`,
    '--ignore-certificate-errors', '--allow-insecure-localhost',
    'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });
let chromeErr = '';
chrome.stderr.on('data', (data) => { chromeErr += data.toString(); });

async function version() {
    for (let i = 0; i < 100; i++) {
        try { return await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).json(); }
        catch { await sleep(200); }
    }
    throw new Error('chrome cdp not ready: ' + chromeErr.slice(-1000));
}

class CDP {
    constructor(ws) {
        this.ws = ws; this.id = 0; this.pending = new Map();
        ws.onmessage = (event) => {
            const message = JSON.parse(event.data);
            if (message.id && this.pending.has(message.id)) {
                const { resolve, reject } = this.pending.get(message.id);
                this.pending.delete(message.id);
                message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result);
            }
        };
    }
    send(method, params = {}, sessionId) {
        const id = ++this.id;
        const payload = { id, method, params };
        if (sessionId) payload.sessionId = sessionId;
        this.ws.send(JSON.stringify(payload));
        return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
    }
    async evaluate(sessionId, expression) {
        const result = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
        if (result.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(result.exceptionDetails).slice(0, 400));
        return result.result.value;
    }
}

try {
    const ws = new WebSocket((await version()).webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const cdp = new CDP(ws);
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL }).catch(() => {});
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DL }).catch(() => {});

    const pageTarget = await cdp.send('Target.createTarget', { url: 'https://www.douyin.com/' });
    const pageSess = (await cdp.send('Target.attachToTarget', { targetId: pageTarget.targetId, flatten: true })).sessionId;
    await cdp.send('Page.enable', {}, pageSess);
    await cdp.send('Runtime.enable', {}, pageSess);
    await sleep(6000);
    step('page', JSON.parse(await cdp.evaluate(pageSess, `JSON.stringify({href: location.href, title: document.title, hooked: !!window.__legnaDouyinHooked, extractor: typeof window.LegnaDouyinExtract, router: !!window._ROUTER_DATA, fetchOk: !!window.__legnaFetchJson})`)));

    let extId = null;
    for (let i = 0; i < 40 && !extId; i++) {
        const targets = await cdp.send('Target.getTargets');
        const worker = targets.targetInfos.find(item => item.type === 'service_worker' && item.url.includes('/js/background.js'));
        if (worker) extId = new URL(worker.url).host; else await sleep(250);
    }
    step('extension', { id: extId });
    if (!extId) throw new Error('extension service worker not found');

    const popupTarget = await cdp.send('Target.createTarget', { url: `chrome-extension://${extId}/popup.html` });
    const popupSess = (await cdp.send('Target.attachToTarget', { targetId: popupTarget.targetId, flatten: true })).sessionId;
    await cdp.send('Runtime.enable', {}, popupSess);
    await sleep(1500);
    const tabs = await cdp.evaluate(popupSess, `new Promise(r => chrome.tabs.query({}, list => r(list.map(t => ({ id: t.id, url: t.url })))))`);
    const douyinTab = tabs.find(tab => tab.url && tab.url.startsWith('https://www.douyin.com/'));
    if (!douyinTab) throw new Error('no douyin tab');
    step('tabs', tabs);

    await cdp.send('Page.navigate', { url: `chrome-extension://${extId}/popup.html?tabId=${douyinTab.id}&type=tab` }, popupSess);
    await sleep(2500);
    const captured = JSON.parse(await cdp.evaluate(popupSess, `JSON.stringify({count: document.querySelectorAll('.panel').length, items: [...document.querySelectorAll('.panel')].map(p => ({name: p.querySelector('.name')?.textContent, url: p.querySelector('a')?.href}))})`));
    step('captured', captured);

    const clicked = await cdp.evaluate(popupSess, `(() => {
        const panel = [...document.querySelectorAll('.panel')].find(item => (item.querySelector('.name')?.textContent || '').includes('测试视频'));
        if (!panel) return 'no-panel';
        panel.querySelector('#download').click();
        return 'clicked';
    })()`);
    step('click', clicked);

    for (let i = 0; i < 60; i++) {
        await sleep(500);
        if (fs.readdirSync(DL).some(file => !file.endsWith('.crdownload'))) break;
    }
    const files = fs.readdirSync(DL).map(file => ({ file, size: fs.statSync(path.join(DL, file)).size }));
    const head = files.length ? fs.readFileSync(path.join(DL, files[0].file)).subarray(0, 15).toString() : null;
    step('download', { files, head });

    const requests = fs.readFileSync(path.join(WORK, 'requests.log'), 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
    const mediaRequest = requests.find(item => item.path.startsWith('/media/high.mp4'));
    step('mediaRequest', mediaRequest || null);

    const pass = captured.count === 4 &&
        captured.items.some(item => item.url.endsWith('/high.mp4')) &&
        captured.items.some(item => item.url.endsWith('/p1.jpg')) &&
        captured.items.some(item => item.url.endsWith('/p2.png')) &&
        captured.items.some(item => item.url.endsWith('/live.mp4')) &&
        files.length === 1 && files[0].size === 960 && head === 'LEGNA-HIGH-MP4-' &&
        mediaRequest && mediaRequest.referer === 'https://www.douyin.com/';
    evidence.pass = !!pass;
    fs.writeFileSync(path.join(WORK, 'result.json'), JSON.stringify(evidence, null, 2));
    console.log('RESULT', pass ? 'PASS' : 'FAIL');
    process.exitCode = pass ? 0 : 1;
} finally {
    chrome.kill('SIGKILL');
}
