# GifCraft Web

一个纯前端网页版本：视频转 GIF、图片转表情包，素材只在浏览器本地处理，不上传到服务器。

当前仍采用前端本地处理方案：默认不上传服务器，浏览器能播放的视频会直接抽帧生成 GIF。遇到浏览器不能读取的手机 MP4 时，可以手动点“兼容模式转码后生成”，由内置 ffmpeg.wasm 在浏览器里慢速转成 H.264 MP4 后再生成 GIF。

兼容模式不会上传素材，但首次需要加载约 32MB 的 WASM 核心，手机上会比较慢，也可能因为内存不足失败。它是兜底方案，不是默认路径。

页面也提供安卓正式版 APK 下载入口，文件位于：

```text
public/downloads/gifcraft-android-v1.0.0.apk
```

当前 APK 信息：

```text
Version: 1.0.0
Package: com.jiudi.gifcraft
Size: 1.47 MB
SHA256: 47E42C5EF806B54CAE6AC9E77011E5506B3A891D627A2EEF3424B770F8D15F6C
```

## 本地运行

```powershell
cd "C:\Users\17223\Documents\Codex\2026-08-20\xi\outputs\GifCraftWeb"
npm run serve
```

电脑浏览器打开：

```text
http://localhost:5174
```

手机同 Wi-Fi 测试时，先在电脑运行：

```powershell
ipconfig
```

找到电脑的 IPv4 地址，然后手机打开：

```text
http://电脑IPv4地址:5174
```

如果手机提示“网址暂时无法打开”，按这个顺序排查：

1. 保持 `npm run serve` 或 `start-lan.bat` 的窗口不要关。
2. 确认手机连接的是同一个 Wi-Fi，不是流量、访客 Wi-Fi 或不同路由器。
3. 在本目录右键以管理员身份运行 `allow-firewall-5174.bat`，放行 Windows 防火墙的 `5174` 端口。
4. 再用手机打开 `http://电脑IPv4地址:5174`。

本机也可以直接双击：

```text
start-lan.bat
```

它会启动服务并打印可尝试的局域网地址。

## 公网部署

这个项目是静态网站，不需要后端。部署到 Cloudflare Pages、Vercel、Netlify 或 GitHub Pages 后，不同局域网的人都能访问同一个 HTTPS 网址。

最简单部署方式：

1. 把 `GifCraftWeb` 目录上传到 GitHub 仓库。
2. 在 Cloudflare Pages 或 Vercel 新建项目，连接这个仓库。
3. 构建命令填 `npm run build`，输出目录填 `dist`。
4. 部署完成后平台会给一个公网 HTTPS 网址。

不要上传 `node_modules`。本项目运行不依赖它，`.gitignore` 已经排除该目录。

如果平台要求构建配置：

```text
Build command: npm run build
Output directory: dist
```

## 使用建议

视频转 GIF 默认参数适合微信优先：3 秒以内、8 FPS、320 px。若文件太大，优先缩短片段，再考虑降到 240 px 或 6 FPS。

网页端能力取决于浏览器。Chrome/Edge/Android 浏览器通常表现最好；iPhone Safari 对视频格式、文件分享和下载行为可能更挑。

如果提示“浏览器无法读取这个视频格式”，多数是视频本身用了浏览器不支持的编码。手机相机常见的“高效视频/HEVC/H.265/HDR 视频”在网页里尤其容易失败。可以先试“兼容模式转码后生成”；如果兼容模式也失败，建议在手机相机设置里关闭“高效视频/HEVC/H.265”，改成“兼容性优先/H.264/MP4”后重新录制，或使用安卓 App 版处理。

## 文件结构

```text
index.html          页面结构
src/app.js          交互、视频抽帧、图片裁剪
src/gif-encoder.js  浏览器端 GIF89a 编码器
src/styles.css      样式
public/vendor/ffmpeg 兼容模式的 ffmpeg.wasm 运行文件
public/downloads 安卓正式版 APK 下载文件
sw.js               PWA 离线缓存
server.mjs          本地静态服务器
```
