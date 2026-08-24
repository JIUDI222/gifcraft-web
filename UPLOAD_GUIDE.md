# GifCraftWeb 上传说明

这个文件夹就是要上传到 GitHub / Vercel 的干净版本。

## 上传目录

```text
D:\httl_project\GifCraftWeb_upload
```

## 必须保留

```text
index.html
src\
public\
manifest.webmanifest
sw.js
package.json
vercel.json
_headers
README.md
server.mjs
.gitignore
```

## 不要上传

```text
node_modules\
*.log
localtunnel*.log
ssh-tunnel*.log
open-phone-usb.bat
usb-reverse-5174.bat
allow-firewall-5174.bat
check-lan.bat
start-lan.bat
start-public-preview.bat
```

## Vercel 设置

```text
Framework Preset: Other
Build Command: 留空
Output Directory: 留空或 .
Install Command: 留空或默认
```

部署后先测试：

```text
/
/src/app.js
/public/vendor/ffmpeg/core/ffmpeg-core.wasm
```

其中 wasm 文件应该能正常下载，响应类型最好是 `application/wasm`。
