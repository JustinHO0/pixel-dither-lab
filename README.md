# 像素抖动滤镜 · Pixel Dither Lab

「限色板 + 4×4 Bayer 有序抖动」像素画滤镜，纯前端 Canvas 2D、零依赖，图片全部在浏览器本机处理，不会上传。

## 文件

- `index.html` — 完整工具页（单文件自包含，内联同一份滤镜库）
- `pixel-dither.js` — 独立滤镜库（UMD，可直接引入任意网页）

## 直接打开

用浏览器打开 `index.html` 即可使用，或部署到 GitHub Pages。

## 嵌入自己的网页

```html
<script src="pixel-dither.js"></script>
<canvas id="out"></canvas>
<script>
PixelDither.render('你的图片.jpg', {
  gridWidth: 166,        // 逻辑像素宽度，高度按比例自动算
  scale: 8,              // 最近邻放大倍数（整数）
  spread: 42,            // 抖动强度：0 = 纯色块，越大网点越明显
  gamma: 1.0,            // 抖动前伽马：<1 提亮暗部，>1 压暗
  palette: ['#0c0d0c', '#232623', '#4b5048', '#868a7c', '#e2ddc4', '#2f7aa6', '#8adcf2']
}).then(function (canvas) {
  document.getElementById('out').replaceWith(canvas);
});
</script>
```

## 参数

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| `gridWidth` | `166` | 逻辑像素宽度；高度 = gridWidth × 原图高 ÷ 原图宽（横幅作品用 221） |
| `scale` | `8` | 最近邻放大倍数（整数），166 × 221 的网格 ×8 即 1328 × 1768 |
| `spread` | `42` | Bayer 阈值偏移幅度（0–100）。0 为纯色块，越大网点越明显 |
| `gamma` | `1.0` | 抖动前的伽马：<1 提亮暗部，>1 压暗 |
| `palette` | 7 色数组 | 十六进制颜色，建议 5–8 色；颜色越少，色块与网点越强 |
| `blueProtect` | `null` | 可选：`{ threshold: 14, mid: '#2f7aa6', hi: '#8adcf2' }`，把蓝色主导的像素锁进两级蓝，防止蓝光被抖动冲淡 |
