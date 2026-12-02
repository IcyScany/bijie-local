# 图片处理与 CDN 流量优化

本文档说明项目从**图片上传到展示**的完整链路，以及为降低云存储 CDN 流量所做的优化。

## 一、整体链路

```
选图 → 校验 → 客户端压缩 → 上传云存储(原图) → 库中存 fileID
                                             ↓
展示：fileID → 解析为稳定链接 → 追加 OSS 处理参数(缩放+WebP) → <image> 加载
```

## 二、上传

- **选图**：`uni.chooseImage({ sizeType: ['compressed'], sourceType: ['album', 'camera'] })`
- **校验**：`utils/image.js filterOversizeImages()`，单张超过 `MAX_IMAGE_SIZE`（6MB）直接跳过并提示
- **压缩**：`utils/image.js compressImage(src, 80)`（`uni.compressImage`，**仅降质量、不改尺寸**，失败回退原图）
- **上传**：`uniCloud.uploadFile({ filePath, cloudPath })`，路径 `spots/...`、`avatars/...`，返回 `fileID` 存入数据库
- **涉及页面**：`pages/contribute`、`pages/admin/spots`、`pages/admin/review`、`pages/map`（补图）、`pages/index`·`pages/mine`（头像）

> 上传阶段**不生成缩略图、不转格式**；缩小与 WebP 转换在"下发时"由 OSS 完成。

## 三、存储

- uniCloud 云存储（支付宝云，**底层阿里云 OSS**），文件**公共可读**。
- 数据库仅保存 `fileID`（`cloud://...`）。

## 四、URL 解析与按需缩放

- **云端**（`uniCloud-alipay/cloudfunctions/spots/lib/helpers.js`）
  - `resolveImageUrls()`：内存缓存（TTL 12h）→ 未命中调 `getTempFileURL` → `toStableUrl()` **去掉签名**得到永久稳定公共链接
  - `thumbUrl(url, w, q)`：追加 `?x-oss-process=image/resize,w_<w>/quality,q_<q>/format,webp`
  - `attachImageUrls()`：
    - 列表：`spot.thumb` = **w_400**
    - 详情：`image_urls` = **w_1600**（大图预览/保存，q85）、`thumb_urls` = **w_800**（宫格）
- **客户端兜底**（`utils/cloudFile.js`）：`resolveCloudFiles()` 批量解析 + 去签名 + 缓存（TTL 12h，失败负缓存 5min）；`utils/image.js cloudThumb()` 追加同样参数

## 五、加载

- **列表卡**：`<image lazy-load :src="thumbUrl(spot)">`；分页 **15 条**；全部加载完底部显示「共 N 个地点」
- **详情宫格**：`currentThumbs`（`thumb_urls`）+ `lazy-load`
- **大图预览**：`uni.previewImage(image_urls)`（w_1600）
- **头像**：评论 / 个人 / 管理员按 **120~200px** 下发

## 六、缓存

| 层 | 位置 | 策略 |
| --- | --- | --- |
| 列表数据 | `pages/map/map.vue` `spots_cache` | 30 分钟，进页秒出 |
| 图片 URL（云端） | `spots/lib/helpers.js` `imageUrlCache` | 12h，容量 5000 |
| 图片 URL（客户端） | `utils/cloudFile.js` `urlCache` / `failCache` | 12h / 失败 5min |
| 微信端 | `<image>` 组件 | 按 URL 缓存（URL 已永久稳定） |
| CDN 边缘 | OSS / CDN | 按含参数的 URL 缓存各缩放变体 |

## 七、CDN 流量优化（更新记录）

1. **按需缩放 + WebP**：列表 400 / 详情 800 / 预览 1600，原图不再直接下发。
2. **预览也压缩**：点开大图、长按保存均为 ≤1600px 压缩版，不再加载原图。
3. **永久稳定链接**：去除临时链接签名，URL 固定不变，大幅提升微信端与 CDN 边缘缓存命中（此前约每 10 分钟变化一次，缓存频繁失效）。
4. **懒加载**：列表与详情宫格图片懒加载，屏幕外不下载。
5. **分页收紧**：地图列表每次加载由 50 条调整为 15 条。
6. **头像缩放**：评论、个人、管理员头像按 120~200px 下发。
7. **修复隐患**：原缓存有效期（30/50 分钟）超过临时链接有效期（约 10 分钟），会下发已过期链接导致图片重试，已解决。

**效果**（以 1MB 原图为例）

| 场景 | 优化前 | 优化后 |
| --- | --- | --- |
| 列表缩略图 | ~1MB | ~20KB |
| 详情宫格 | ~1MB | ~60KB |
| 大图预览/保存 | ~1MB | ~200KB |

## 八、部署注意

- 修改 `spots/lib/helpers.js` 后需在 HBuilderX 重新上传 `spots` 云函数后生效。
- 依赖支付宝云/OSS 的 `x-oss-process` 图片处理能力；若迁移到其他环境，需替换为对应的 CDN 图片处理方案。
