import { GifEncoder } from './gif-encoder.js';

const state = {
  mode: 'video',
  videoFile: null,
  videoInfo: null,
  imageFile: null,
  resultUrl: null,
  resultBlob: null,
  resultFileName: '',
  ffmpeg: null
};

const elements = {
  tabs: document.querySelectorAll('.mode-tab'),
  panels: document.querySelectorAll('.mode-panel'),
  videoInput: document.querySelector('#videoInput'),
  imageInput: document.querySelector('#imageInput'),
  videoName: document.querySelector('#videoName'),
  imageName: document.querySelector('#imageName'),
  startSec: document.querySelector('#startSec'),
  endSec: document.querySelector('#endSec'),
  fpsSelect: document.querySelector('#fpsSelect'),
  sizeSelect: document.querySelector('#sizeSelect'),
  loopInput: document.querySelector('#loopInput'),
  compatConvert: document.querySelector('#compatConvert'),
  imageFormat: document.querySelector('#imageFormat'),
  stickerSize: document.querySelector('#stickerSize'),
  makeGif: document.querySelector('#makeGif'),
  makeSticker: document.querySelector('#makeSticker'),
  statusText: document.querySelector('#statusText'),
  progressBar: document.querySelector('#progressBar'),
  videoPreview: document.querySelector('#videoPreview'),
  imagePreview: document.querySelector('#imagePreview'),
  emptyPreview: document.querySelector('#emptyPreview'),
  resultMeta: document.querySelector('#resultMeta'),
  downloadLink: document.querySelector('#downloadLink'),
  shareButton: document.querySelector('#shareButton'),
  workCanvas: document.querySelector('#workCanvas')
};

for (const tab of elements.tabs) {
  tab.addEventListener('click', () => setMode(tab.dataset.mode));
}

elements.videoInput.addEventListener('change', onVideoSelected);
elements.imageInput.addEventListener('change', onImageSelected);
elements.makeGif.addEventListener('click', makeGif);
elements.compatConvert.addEventListener('click', makeGifWithCompatMode);
elements.makeSticker.addEventListener('click', makeSticker);
elements.shareButton.addEventListener('click', shareResult);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
} else if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations?.().then((registrations) => {
    for (const registration of registrations) registration.unregister();
  }).catch(() => {});
}

function setMode(mode) {
  state.mode = mode;
  for (const tab of elements.tabs) {
    const active = tab.dataset.mode === mode;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  }
  for (const panel of elements.panels) {
    panel.classList.toggle('active', panel.dataset.panel === mode);
  }
}

async function onVideoSelected(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  clearResult();
  state.videoFile = file;
  state.videoInfo = null;
  elements.videoName.textContent = `${file.name} · ${formatBytes(file.size)}`;
  elements.makeGif.disabled = true;
  elements.compatConvert.disabled = file.size > 220 * 1024 * 1024;

  const info = await sniffVideoFile(file);
  state.videoInfo = info;
  setStatus(buildVideoSelectedMessage(info), 0);

  const url = URL.createObjectURL(file);
  elements.videoPreview.src = url;
  elements.videoPreview.hidden = false;
  elements.imagePreview.hidden = true;
  elements.emptyPreview.hidden = true;
  elements.videoPreview.onloadedmetadata = () => {
    const duration = Number.isFinite(elements.videoPreview.duration) ? elements.videoPreview.duration : 3;
    elements.startSec.value = '0';
    elements.endSec.value = String(Math.min(3, duration).toFixed(1));
    elements.makeGif.disabled = false;
    setStatus(`已读取视频，时长 ${duration.toFixed(1)} 秒。${info.codec ? ` 检测到 ${info.codec}。` : ''}`, 0);
  };
  elements.videoPreview.onerror = () => {
    elements.makeGif.disabled = true;
    elements.compatConvert.disabled = file.size > 220 * 1024 * 1024;
    setStatus(buildVideoErrorMessage(info), 0);
  };
}

function onImageSelected(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  clearResult();
  state.imageFile = file;
  elements.imageName.textContent = `${file.name} · ${formatBytes(file.size)}`;
  elements.makeSticker.disabled = false;

  const url = URL.createObjectURL(file);
  elements.imagePreview.src = url;
  elements.imagePreview.hidden = false;
  elements.videoPreview.hidden = true;
  elements.emptyPreview.hidden = true;
  setStatus('已读取图片，可以生成表情包。', 0);
}

async function makeGif() {
  if (!state.videoFile) return;
  elements.makeGif.disabled = true;
  elements.compatConvert.disabled = true;
  clearResult();

  try {
    await generateGifFromFile(state.videoFile, readGifOptions());
  } catch (error) {
    console.error(error);
    setStatus(error.message || '生成失败，请换一个较短的视频再试。', 0);
  } finally {
    elements.makeGif.disabled = false;
    elements.compatConvert.disabled = !state.videoFile || state.videoFile.size > 220 * 1024 * 1024;
  }
}

async function makeGifWithCompatMode() {
  if (!state.videoFile) return;
  elements.makeGif.disabled = true;
  elements.compatConvert.disabled = true;
  clearResult();

  try {
    const options = readGifOptions();
    const transcoded = await transcodeForBrowser(state.videoFile, options);
    await generateGifFromFile(transcoded, { ...options, start: 0, duration: options.duration, sourceInfo: null });
  } catch (error) {
    console.error(error);
    setStatus(error.message || '兼容模式转码失败。这个视频可能太大，建议先截短或使用安卓 App 版。', 0);
  } finally {
    elements.makeGif.disabled = false;
    elements.compatConvert.disabled = !state.videoFile || state.videoFile.size > 220 * 1024 * 1024;
  }
}

async function generateGifFromFile(file, options) {
  const totalFrames = Math.max(1, Math.ceil(options.duration * options.fps));
  const video = await loadVideo(file, options.sourceInfo);
  const target = fit(video.videoWidth, video.videoHeight, options.maxSize);
  const canvas = elements.workCanvas;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  canvas.width = target.width;
  canvas.height = target.height;
  const encoder = new GifEncoder(target.width, target.height, elements.loopInput.checked ? 0 : -1);

  for (let i = 0; i < totalFrames; i += 1) {
    const time = options.start + Math.min(options.duration - 0.001, i / options.fps);
    await seekVideo(video, time);
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    encoder.addFrame(context.getImageData(0, 0, canvas.width, canvas.height), Math.round(100 / options.fps));
    setStatus(`正在生成 GIF：${i + 1}/${totalFrames}`, 8 + (i + 1) / totalFrames * 88);
    await nextFrame();
  }

  const blob = encoder.finish();
  if (blob.size > 2.5 * 1024 * 1024) {
    setStatus(`GIF 已生成，但体积 ${formatBytes(blob.size)} 偏大。建议改成 240px、6 FPS，或缩短片段。`, 100);
  } else {
    setStatus('GIF 生成完成。', 100);
  }
  setResult(blob, `gifcraft-${Date.now()}.gif`, 'image/gif', target.width, target.height);
}

function readGifOptions() {
  const start = Math.max(0, Number(elements.startSec.value || 0));
  const end = Math.max(start + 0.25, Number(elements.endSec.value || start + 3));
  return {
    start,
    duration: Math.min(6, end - start),
    fps: Number(elements.fpsSelect.value),
    maxSize: Number(elements.sizeSelect.value),
    sourceInfo: state.videoInfo
  };
}

async function transcodeForBrowser(file, options) {
  if (file.size > 220 * 1024 * 1024) {
    throw new Error('兼容模式目前限制 220MB 以内的视频。请先截短视频再试。');
  }

  const ffmpeg = await getFFmpeg();
  const inputName = `input.${safeExtension(file.name)}`;
  const outputName = 'compat-output.mp4';
  setStatus('正在加载兼容模式引擎，首次会比较慢…', 4);

  try { await ffmpeg.deleteFile(inputName); } catch {}
  try { await ffmpeg.deleteFile(outputName); } catch {}

  await ffmpeg.writeFile(inputName, new Uint8Array(await file.arrayBuffer()));
  const scaleFilter = `scale='if(gt(iw,ih),min(${options.maxSize},iw),-2)':'if(gt(iw,ih),-2,min(${options.maxSize},ih))'`;
  setStatus('正在兼容转码为 H.264 MP4，手机上可能需要几十秒…', 10);
  let code = await runCompatTranscode(ffmpeg, inputName, outputName, scaleFilter, options, 'libx264');
  if (code !== 0) {
    try { await ffmpeg.deleteFile(outputName); } catch {}
    setStatus('H.264 转码失败，正在尝试备用 MPEG-4 编码…', 18);
    code = await runCompatTranscode(ffmpeg, inputName, outputName, scaleFilter, options, 'mpeg4');
  }

  if (code !== 0) throw new Error('兼容模式转码失败。可能是视频太大、浏览器内存不足，或当前 FFmpeg WASM 不支持该编码。');

  const data = await ffmpeg.readFile(outputName);
  setStatus('兼容转码完成，正在生成 GIF…', 30);
  return new File([data], outputName, { type: 'video/mp4' });
}

function runCompatTranscode(ffmpeg, inputName, outputName, scaleFilter, options, codec) {
  const args = [
    '-ss', String(options.start),
    '-t', String(options.duration),
    '-i', inputName,
    '-an',
    '-vf', scaleFilter,
    '-c:v', codec,
    '-pix_fmt', 'yuv420p',
    '-movflags', 'faststart'
  ];
  if (codec === 'libx264') args.push('-preset', 'ultrafast', '-crf', '30');
  else args.push('-q:v', '5');
  args.push(outputName);
  return ffmpeg.exec(args, 120000);
}

async function getFFmpeg() {
  if (state.ffmpeg) return state.ffmpeg;
  const { FFmpeg } = await import('/public/vendor/ffmpeg/ffmpeg/index.js');
  const ffmpeg = new FFmpeg();
  ffmpeg.on('progress', ({ progress }) => {
    if (Number.isFinite(progress)) setStatus(`正在兼容转码… ${Math.round(progress * 100)}%`, 10 + progress * 20);
  });
  ffmpeg.on('log', ({ message }) => {
    if (message?.includes('Error') || message?.includes('Invalid')) console.warn(message);
  });
  await ffmpeg.load({
    classWorkerURL: '/public/vendor/ffmpeg/ffmpeg/worker.js',
    coreURL: '/public/vendor/ffmpeg/core/ffmpeg-core.js',
    wasmURL: '/public/vendor/ffmpeg/core/ffmpeg-core.wasm'
  });
  state.ffmpeg = ffmpeg;
  return ffmpeg;
}

function safeExtension(name) {
  const extension = name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
  return extension.length > 8 ? 'mp4' : extension;
}

async function makeSticker() {
  if (!state.imageFile) return;
  elements.makeSticker.disabled = true;
  clearResult();

  try {
    const size = Number(elements.stickerSize.value);
    const format = elements.imageFormat.value;
    const image = await loadImage(state.imageFile);
    const canvas = elements.workCanvas;
    const context = canvas.getContext('2d');
    canvas.width = size;
    canvas.height = size;
    context.clearRect(0, 0, size, size);

    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const sx = Math.floor((image.naturalWidth - side) / 2);
    const sy = Math.floor((image.naturalHeight - side) / 2);
    context.drawImage(image, sx, sy, side, side, 0, 0, size, size);

    const mime = format === 'webp' ? 'image/webp' : 'image/png';
    const blob = await canvasToBlob(canvas, mime, format === 'webp' ? 0.9 : 1);
    setStatus('表情包生成完成。', 100);
    setResult(blob, `gifcraft-sticker-${Date.now()}.${format}`, mime, size, size);
  } catch (error) {
    console.error(error);
    setStatus(error.message || '图片处理失败，请换一张图片再试。', 0);
  } finally {
    elements.makeSticker.disabled = false;
  }
}

async function shareResult() {
  if (!state.resultBlob) return;
  const file = new File([state.resultBlob], state.resultFileName, { type: state.resultBlob.type });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: 'GifCraft' });
    return;
  }
  setStatus('当前浏览器不支持直接分享文件，请先下载后发送。', 100);
}

function setResult(blob, fileName, mime, width, height) {
  if (state.resultUrl) URL.revokeObjectURL(state.resultUrl);
  state.resultBlob = blob;
  state.resultFileName = fileName;
  state.resultUrl = URL.createObjectURL(blob);

  elements.downloadLink.href = state.resultUrl;
  elements.downloadLink.download = fileName;
  elements.downloadLink.classList.remove('disabled');
  elements.shareButton.disabled = false;
  elements.resultMeta.textContent = `${mime} · ${width} x ${height} · ${formatBytes(blob.size)}`;

  elements.imagePreview.src = state.resultUrl;
  elements.imagePreview.hidden = false;
  elements.videoPreview.hidden = true;
  elements.emptyPreview.hidden = true;
}

function clearResult() {
  if (state.resultUrl) URL.revokeObjectURL(state.resultUrl);
  state.resultUrl = null;
  state.resultBlob = null;
  state.resultFileName = '';
  elements.downloadLink.href = '#';
  elements.downloadLink.classList.add('disabled');
  elements.shareButton.disabled = true;
  elements.resultMeta.textContent = '暂无文件';
}

function setStatus(message, progress) {
  elements.statusText.textContent = message;
  elements.progressBar.style.width = `${Math.max(0, Math.min(100, progress))}%`;
}

function loadVideo(file, info) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = URL.createObjectURL(file);
    video.onloadedmetadata = () => resolve(video);
    video.onerror = () => reject(new Error(buildVideoErrorMessage(info)));
  });
}

function seekVideo(video, time) {
  return new Promise((resolve, reject) => {
    const done = () => {
      video.removeEventListener('seeked', done);
      resolve();
    };
    video.addEventListener('seeked', done, { once: true });
    video.onerror = () => reject(new Error('视频抽帧失败。'));
    video.currentTime = Math.min(Math.max(0, time), Math.max(0, video.duration - 0.001));
  });
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('浏览器无法读取这张图片。'));
    image.src = URL.createObjectURL(file);
  });
}

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('浏览器不支持这个导出格式。'));
    }, mime, quality);
  });
}

function fit(width, height, max) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  };
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

async function sniffVideoFile(file) {
  const sample = await readFileSample(file);
  const support = browserVideoSupport();
  const info = {
    fileType: file.type || 'unknown',
    container: detectContainer(sample, file),
    codec: detectCodec(sample),
    support
  };
  info.likelyUnsupported = ['HEVC/H.265', 'Dolby Vision/HEVC', 'MPEG-4 Part 2'].includes(info.codec);
  return info;
}

async function readFileSample(file) {
  const maxEdgeBytes = 2 * 1024 * 1024;
  if (file.size <= maxEdgeBytes * 2) return new Uint8Array(await file.arrayBuffer());

  const first = new Uint8Array(await file.slice(0, maxEdgeBytes).arrayBuffer());
  const last = new Uint8Array(await file.slice(file.size - maxEdgeBytes).arrayBuffer());
  const merged = new Uint8Array(first.length + last.length);
  merged.set(first, 0);
  merged.set(last, first.length);
  return merged;
}

function detectContainer(data, file) {
  if (data[0] === 0x1a && data[1] === 0x45 && data[2] === 0xdf && data[3] === 0xa3) return 'WebM/Matroska';
  if (containsToken(data, 'qt  ')) return 'MOV/QuickTime';
  if (containsToken(data, 'ftyp')) return 'MP4/MOV';
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension) return extension.toUpperCase();
  return 'unknown';
}

function detectCodec(data) {
  if (containsAnyToken(data, ['dvhe', 'dvh1'])) return 'Dolby Vision/HEVC';
  if (containsAnyToken(data, ['hvc1', 'hev1'])) return 'HEVC/H.265';
  if (containsAnyToken(data, ['avc1', 'avc3'])) return 'H.264/AVC';
  if (containsToken(data, 'av01')) return 'AV1';
  if (containsToken(data, 'vp09')) return 'VP9';
  if (containsToken(data, 'vp08')) return 'VP8';
  if (containsToken(data, 'mp4v')) return 'MPEG-4 Part 2';
  return '';
}

function containsAnyToken(data, tokens) {
  return tokens.some((token) => containsToken(data, token));
}

function containsToken(data, token) {
  const codes = Array.from(token, (char) => char.charCodeAt(0));
  outer: for (let i = 0; i <= data.length - codes.length; i += 1) {
    for (let j = 0; j < codes.length; j += 1) {
      if (data[i + j] !== codes[j]) continue outer;
    }
    return true;
  }
  return false;
}

function browserVideoSupport() {
  const video = document.createElement('video');
  return {
    h264: video.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'),
    hevc: video.canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"'),
    webm: video.canPlayType('video/webm; codecs="vp8, vorbis"')
  };
}

function buildVideoSelectedMessage(info) {
  if (info.likelyUnsupported) return buildVideoErrorMessage(info);
  const codecText = info.codec ? `检测到 ${info.codec}` : '未能识别具体编码';
  return `已选择视频，${codecText}，容器 ${info.container}。浏览器读取成功后即可生成 GIF。`;
}

function buildVideoErrorMessage(info) {
  if (info?.codec === 'HEVC/H.265' || info?.codec === 'Dolby Vision/HEVC') {
    return '检测到 HEVC/H.265 高效视频。很多手机浏览器不能读取这种视频。请在相机设置里关闭“高效视频/HEVC/H.265”，改用 H.264/MP4 重新录制，或先用安卓 App 版转换。';
  }
  if (info?.codec === 'MPEG-4 Part 2') {
    return '检测到较老的 MPEG-4 视频编码，当前浏览器可能不支持。建议换成 H.264/MP4 后再上传。';
  }
  if (info?.codec) {
    return `检测到 ${info.codec}，但当前浏览器无法读取。网页版只能处理浏览器原生能播放的视频；建议换 H.264/MP4。`;
  }
  return '浏览器无法读取这个视频格式。常见原因是 HEVC/H.265、高效视频、HDR 视频、MOV 封装或浏览器不支持该编码。建议换 H.264/MP4，或用安卓 App 版处理。';
}
