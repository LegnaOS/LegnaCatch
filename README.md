# LegnaCatch

网页媒体嗅探与下载增强的浏览器扩展，支持 Chrome / Edge。

## 功能

- **媒体嗅探**：自动捕获网页中的视频、音频、图片与 m3u8 / mpd 流媒体
- **抖音网页采集**：读取页面自身已签名的接口数据，支持视频、图集、实况，优先最高码率
- **下载增强**：内置下载器、批量下载、Referer / 请求头规则、m3u8 / mpd 解析
- **YouTube UMP 解码**：页面内解码 UMP 媒体流
- **视频浮窗**：视频旁显示下载列表浮窗
- **图形化媒体控制**：进度条、音量、倍速、截图、画中画、全屏、循环、静音
- **设置页**：选项卡分组 + 全文搜索

## 安装

1. Chrome 打开 `chrome://extensions`，Edge 打开 `edge://extensions`
2. 开启「开发者模式」
3. 点击「加载已解压的扩展程序」，选择本目录
4. 刷新需要抓取的网页

## 构建与测试

```bash
# 抖音解析单测
node --test tests/douyin-extract.test.js

# 回归测试
node tests/run.js

# 抖音桥接 e2e（需 Chrome / python3 / node >= 22 / openssl）
bash tests/e2e/run.sh
```

## 打包

发布包见 Releases 页面的 `LegnaCatch-vX.Y.Z.zip`。

## 参考

部分实现参考开源项目 **猫抓（cat-catch）**，许可证见 [LICENSE](LICENSE)。
