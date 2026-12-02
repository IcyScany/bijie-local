'use strict'

const db = uniCloud.database()
const dbCmd = db.command
const { TYPE_LIST } = require('./constants')

// 转为合法数字，非法值返回 null
function toNumber(value) {
	const num = Number(value)
	return Number.isFinite(num) ? num : null
}

// 规范化图片列表：过滤空值，最多保留 9 张
function normalizeImages(images) {
	if (!Array.isArray(images)) {
		return null
	}
	return images
		.filter(item => typeof item === 'string' && item)
		.slice(0, 9)
}

// 按传入字段构造可更新的地点数据，未传的字段不覆盖
function buildUpdateData(data = {}) {
	const updateData = {}

	if (data.name !== undefined) {
		const name = String(data.name).trim()
		if (!name) {
			throw new Error('地点名称不能为空')
		}
		updateData.name = name
	}

	if (data.type !== undefined) {
		updateData.type = TYPE_LIST.includes(data.type) ? data.type : 'other'
	}

	if (data.address !== undefined) {
		updateData.address = String(data.address).trim()
	}

	if (data.remark !== undefined) {
		updateData.remark = String(data.remark).trim()
	}

	if (data.contact !== undefined) {
		updateData.contact = String(data.contact).trim()
	}

	if (data.longitude !== undefined) {
		const longitude = toNumber(data.longitude)
		if (longitude !== null) {
			updateData.longitude = longitude
		}
	}

	if (data.latitude !== undefined) {
		const latitude = toNumber(data.latitude)
		if (latitude !== null) {
			updateData.latitude = latitude
		}
	}

	if (data.images !== undefined) {
		const images = normalizeImages(data.images)
		if (images !== null) {
			updateData.images = images
		}
	}

	return updateData
}

// 批量附加评分汇总与最新评论
async function attachRating(list) {
	if (!list || !list.length) return
	const $ = dbCmd.aggregate
	const ids = list.map(item => item._id)
	const agg = await db.collection('spot-comments')
		.aggregate()
		.match({ spot_id: dbCmd.in(ids) })
		.group({ _id: '$spot_id', avg: $.avg('$rating'), count: $.sum(1) })
		.end()
	const ratingMap = {}
	;(agg.data || []).forEach(row => {
		ratingMap[row._id] = {
			rating: row.avg ? Math.round(row.avg * 10) / 10 : 0,
			rating_count: row.count || 0
		}
	})
	const latestAgg = await db.collection('spot-comments')
		.aggregate()
		.match({ spot_id: dbCmd.in(ids) })
		.sort({ create_date: -1 })
		.group({
			_id: '$spot_id',
			content: $.first('$content'),
			nickname: $.first('$nickname'),
			rating: $.first('$rating')
		})
		.end()
	const latestMap = {}
	;(latestAgg.data || []).forEach(row => {
		latestMap[row._id] = {
			content: row.content || '',
			nickname: row.nickname || '',
			rating: row.rating || 0
		}
	})
	list.forEach(item => {
		const r = ratingMap[item._id]
		item.rating = r ? r.rating : 0
		item.rating_count = r ? r.rating_count : 0
		item.latest_comment = latestMap[item._id] || null
	})
}

// 云存储链接去掉签名，得到永久稳定的公共地址（支付宝云文件为公共可读）
// 稳定地址可最大化 CDN 边缘缓存与微信端图片缓存命中率，且不随时间过期
function toStableUrl(url) {
	if (!url || typeof url !== 'string') return url
	if (/[?&](expire_at|er_sign)=/i.test(url)) {
		return url.split('?')[0]
	}
	return url
}

// 拼接阿里云 OSS 图片处理参数（缩放 + 质量 + webp），按需下发小图以大幅降低流量
// 支付宝云云存储底层为阿里云 OSS，支持 x-oss-process；非 http 链接原样返回
function thumbUrl(url, width, quality) {
	if (!url || typeof url !== 'string' || url.indexOf('http') !== 0) return url
	if (url.indexOf('x-oss-process=') !== -1) return url
	const sep = url.indexOf('?') === -1 ? '?' : '&'
	return url + sep + 'x-oss-process=image/resize,w_' + width +
		'/quality,q_' + (quality || 80) + '/format,webp'
}

// 列表 / 详情缩略图目标宽度（px）
const LIST_THUMB_WIDTH = 400
const DETAIL_THUMB_WIDTH = 800
// 大图预览目标宽度（px）与质量：限制预览/保存的体积，避免拉取原图
const PREVIEW_WIDTH = 1600
const PREVIEW_QUALITY = 85

// fileID -> { url, expire } 的实例级缓存，减少 getTempFileURL 调用并保持链接稳定
// 链接已去除签名（永久稳定），TTL 可较长，仅用于减少重复解析
const imageUrlCache = new Map()
const IMAGE_URL_TTL = 12 * 60 * 60 * 1000
const IMAGE_URL_CACHE_MAX = 5000

// 批量解析 fileID -> 临时链接：命中缓存直接用，只请求未命中的部分
async function resolveImageUrls(ids) {
	const now = Date.now()
	const result = {}
	const pending = []
	ids.forEach(id => {
		const hit = imageUrlCache.get(id)
		if (hit && hit.expire > now) {
			result[id] = hit.url
			return
		}
		pending.push(id)
	})
	if (pending.length) {
		try {
			const res = await uniCloud.getTempFileURL({
				fileList: pending
			})
			;(res.fileList || []).forEach(f => {
				if (f && f.fileID && f.tempFileURL) {
					const stable = toStableUrl(f.tempFileURL)
					result[f.fileID] = stable
					imageUrlCache.set(f.fileID, {
						url: stable,
						expire: now + IMAGE_URL_TTL
					})
				}
			})
		} catch (e) {}
		// 超出上限时淘汰最旧的一批，避免实例内存无界增长
		if (imageUrlCache.size > IMAGE_URL_CACHE_MAX) {
			const overflow = imageUrlCache.size - IMAGE_URL_CACHE_MAX
			let i = 0
			for (const key of imageUrlCache.keys()) {
				imageUrlCache.delete(key)
				if (++i >= overflow) break
			}
		}
	}
	return result
}

// 批量把地点图片 fileID 解析为可访问链接（带缓存）
// onlyFirst 为 true 时只下发每处地点的首图缩略图（写入 spot.thumb），用于列表
// onlyFirst 为 false 时下发全部：image_urls 为大图预览图（OSS 限长边）、thumb_urls 为缩略图（供宫格），并给出首图 thumb
// 全部走 OSS 图片处理（resize + webp），体积远小于原图
// 客户端 uniCloud.getTempFileURL 在部分真机上不可靠，统一改由云端解析后下发给前端
async function attachImageUrls(list, onlyFirst) {
	if (!list || !list.length) return
	const ids = []
	list.forEach(spot => {
		const images = Array.isArray(spot.images) ? spot.images : []
		const picked = onlyFirst ? images.slice(0, 1) : images
		picked.forEach(id => {
			if (id && ids.indexOf(id) === -1) ids.push(id)
		})
	})
	const map = ids.length ? await resolveImageUrls(ids) : {}
	list.forEach(spot => {
		const images = Array.isArray(spot.images) ? spot.images : []
		const first = images[0]
		// 列表：仅下发首图缩略图
		spot.thumb = first ? thumbUrl(map[first], LIST_THUMB_WIDTH) : ''
		if (onlyFirst) {
			delete spot.image_urls
			delete spot.thumb_urls
		} else {
			// 预览图也走 OSS 缩放（限长边 PREVIEW_WIDTH），避免预览/保存拉取原图
			spot.image_urls = images.map(id => thumbUrl(map[id], PREVIEW_WIDTH, PREVIEW_QUALITY)).filter(u => !!u)
			spot.thumb_urls = images.map(id => thumbUrl(map[id], DETAIL_THUMB_WIDTH)).filter(u => !!u)
		}
	})
}

// 两点球面距离（米）
function distanceMeters(lat1, lng1, lat2, lng2) {
	if (![lat1, lng1, lat2, lng2].every(n => Number.isFinite(n))) return null
	const R = 6371000
	const toRad = d => (d * Math.PI) / 180
	const dLat = toRad(lat2 - lat1)
	const dLng = toRad(lng2 - lng1)
	const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
	return 2 * R * Math.asin(Math.sqrt(a))
}

module.exports = {
	toNumber,
	normalizeImages,
	buildUpdateData,
	attachRating,
	attachImageUrls,
	distanceMeters
}
