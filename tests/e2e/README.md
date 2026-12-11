# 抖音桥接端到端测试

用本地 HTTPS/代理模拟 `https://www.douyin.com/`，在真实 Chrome 中加载已解压的 LegnaCatch，验证：

1. `catch-script/douyin.js` 在页面主世界读取 `_ROUTER_DATA` 和 `/aweme/v1/web/` 接口响应；
2. 媒体通过现有 `catCatchAddMedia` 通道进入 popup 列表（视频、图集、实况各一条）；
3. 视频选择最高码率 `play_addr`；
4. 点击下载后内置下载器按精确 URL 设置 `Referer: https://www.douyin.com/`；
5. 落盘文件字节与所请求的码率资源一致。

## 运行

```bash
tests/e2e/run.sh
```

依赖：`python3`、Node 22+（全局 `WebSocket`）、`openssl`、可用的 Chrome。默认按顺序查找
Playwright 缓存的 Chrome for Testing、`/Applications/Google Chrome for Testing.app`、
`/Applications/Google Chrome.app`；也可指定：

```bash
LC_CHROME="/path/to/Chrome" tests/e2e/run.sh
```

结果写入临时目录（或 `LC_WORK` 指定目录）的 `result.json`，失败时退出码非 0。

## 边界

- 这是协议/接线测试，不是抖音线上验收：真实页面是否返回 `aweme` JSON、登录/风控、CDN 地址有效期
  仍需在真实抖音页面复测。
- 若真实页面的数据结构变化，需同步调整 `catch-script/douyin-extract.js`。
