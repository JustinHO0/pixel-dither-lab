/*!
 * pixel-dither.js — 「限色板 + 4×4 Bayer 有序抖动」像素画滤镜
 * 无依赖 · 浏览器 Canvas 2D · 可直接引入任意网页
 *
 * 与本地 Python 版流程一致：
 *   1) 高质量重采样到低分辨率「逻辑像素网格」
 *   2) 逐像素做伽马 → 叠加 4×4 Bayer 阈值偏移 → 取色板中最近的颜色
 *   3) 用小画布最近邻放大（硬边像素块）
 *
 * 用法：
 *   PixelDither.render('photo.jpg', {
 *     gridWidth: 166,      // 逻辑像素宽度，高度按原图比例自动计算
 *     scale: 8,            // 最近邻放大倍数（整数）
 *     spread: 42,          // 抖动强度 0~100；0 = 不抖动，纯色块
 *     gamma: 1.0,          // 抖动前伽马：<1 提亮暗部，>1 压暗
 *     palette: ['#0c0d0c', '#232623', '#4b5048', '#868a7c', '#e2ddc4', '#2f7aa6', '#8adcf2'],
 *     blueProtect: null    // 可选：{ threshold: 14, mid: '#2f7aa6', hi: '#8adcf2' }
 *   }).then(function (canvas) {
 *     document.body.appendChild(canvas);
 *   });
 */
(function (root) {
  'use strict';

  /* 经典 4×4 Bayer 矩阵，值是 0~15 的排序序号 */
  var BAYER4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5]
  ];

  var DEFAULT_PALETTE = ['#0c0d0c', '#232623', '#4b5048', '#868a7c', '#e2ddc4', '#2f7aa6', '#8adcf2'];

  var DEFAULTS = {
    gridWidth: 166,
    scale: 8,
    spread: 42,
    gamma: 1.0,
    palette: DEFAULT_PALETTE,
    blueProtect: null
  };

  function hexToRgb(hex) {
    var h = String(hex).replace('#', '').trim();
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function normalize(options) {
    var o = {
      gridWidth: DEFAULTS.gridWidth,
      scale: DEFAULTS.scale,
      spread: DEFAULTS.spread,
      gamma: DEFAULTS.gamma,
      palette: DEFAULTS.palette,
      blueProtect: DEFAULTS.blueProtect
    };
    if (options) {
      if (options.gridWidth != null) o.gridWidth = options.gridWidth;
      if (options.scale != null) o.scale = options.scale;
      if (options.spread != null) o.spread = options.spread;
      if (options.gamma != null) o.gamma = options.gamma;
      if (options.blueProtect != null) o.blueProtect = options.blueProtect;
      if (Array.isArray(options.palette) && options.palette.length >= 2) o.palette = options.palette;
    }
    return o;
  }

  /* 把 ImageData 就地量化为「限色板 + Bayer 抖动」结果 */
  function ditherImageData(imgData, options) {
    var o = normalize(options);
    var data = imgData.data, w = imgData.width, h = imgData.height;
    var pal = o.palette.map(hexToRgb);
    var spread = o.spread, gamma = o.gamma;

    var bp = o.blueProtect;
    var bpMid = bp ? hexToRgb(bp.mid || '#2f7aa6') : null;
    var bpHi = bp ? hexToRgb(bp.hi || '#8adcf2') : null;
    var bpThr = bp && bp.threshold != null ? bp.threshold : 14;

    /* 伽马查找表，避免逐像素 pow */
    var lut = new Uint8ClampedArray(256);
    for (var i = 0; i < 256; i++) lut[i] = Math.round(255 * Math.pow(i / 255, gamma));

    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var p = (y * w + x) * 4;
        var r = lut[data[p]], g = lut[data[p + 1]], b = lut[data[p + 2]];

        /* Bayer 阈值：-0.5 ~ +0.5，乘以 spread 后加到三个通道 */
        var bayer = (BAYER4[y & 3][x & 3] + 0.5) / 16 - 0.5;
        var off = bayer * spread;

        /* 可选：蓝光保护——蓝色主导的像素直接落到两级蓝，避免被抖动冲淡 */
        if (bp) {
          var blueness = b - Math.max(r, g);
          if (blueness > bpThr + (bayer + 0.5) * 10) {
            var lum = 0.299 * r + 0.587 * g + 0.114 * b;
            var c = lum > 165 + bayer * 40 ? bpHi : bpMid;
            data[p] = c[0]; data[p + 1] = c[1]; data[p + 2] = c[2]; data[p + 3] = 255;
            continue;
          }
        }

        var nr = clamp(r + off, 0, 255);
        var ng = clamp(g + off, 0, 255);
        var nb = clamp(b + off, 0, 255);

        /* 在色板里找欧氏距离最近的颜色 */
        var best = 0, bestD = Infinity;
        for (var k = 0; k < pal.length; k++) {
          var dr = nr - pal[k][0], dg = ng - pal[k][1], db = nb - pal[k][2];
          var d = dr * dr + dg * dg + db * db;
          if (d < bestD) { bestD = d; best = k; }
        }
        data[p] = pal[best][0];
        data[p + 1] = pal[best][1];
        data[p + 2] = pal[best][2];
        data[p + 3] = 255;
      }
    }
    return imgData;
  }

  /* 同步版本：source 为已加载完成的 img / canvas / ImageBitmap */
  function renderSync(source, options) {
    var o = normalize(options);
    var sw = source.naturalWidth || source.videoWidth || source.width;
    var sh = source.naturalHeight || source.videoHeight || source.height;
    if (!sw || !sh) throw new Error('PixelDither: 无效的图片源');

    var gw = Math.max(8, Math.round(o.gridWidth));
    var gh = Math.max(8, Math.round(gw * sh / sw));
    var scale = Math.max(1, Math.round(o.scale));

    /* 1) 高质量缩到逻辑像素网格 */
    var low = document.createElement('canvas');
    low.width = gw; low.height = gh;
    var lctx = low.getContext('2d', { willReadFrequently: true });
    lctx.imageSmoothingEnabled = true;
    lctx.imageSmoothingQuality = 'high';
    lctx.drawImage(source, 0, 0, gw, gh);

    /* 2) 伽马 + Bayer 抖动 + 限色板量化 */
    var imgData = lctx.getImageData(0, 0, gw, gh);
    ditherImageData(imgData, o);
    lctx.putImageData(imgData, 0, 0);

    /* 3) 最近邻整数倍放大，得到硬边像素块 */
    var out = document.createElement('canvas');
    out.width = gw * scale;
    out.height = gh * scale;
    var octx = out.getContext('2d');
    octx.imageSmoothingEnabled = false;
    octx.drawImage(low, 0, 0, out.width, out.height);
    return out;
  }

  function loadSource(source) {
    if (typeof source !== 'string') return Promise.resolve(source);
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.crossOrigin = 'anonymous'; /* 跨域图片需服务端允许 CORS，否则 getImageData 会被拦截 */
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('PixelDither: 图片加载失败，或该图片不允许跨域读取（缺少 CORS 头）')); };
      img.src = source;
    });
  }

  /* 异步版本：source 可以是 URL / 已加载图片 / 画布 */
  function render(source, options) {
    return loadSource(source).then(function (img) { return renderSync(img, options); });
  }

  var api = {
    render: render,
    renderSync: renderSync,
    ditherImageData: ditherImageData,
    hexToRgb: hexToRgb,
    BAYER4: BAYER4,
    DEFAULT_PALETTE: DEFAULT_PALETTE
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PixelDither = api;
})(typeof window !== 'undefined' ? window : this);
