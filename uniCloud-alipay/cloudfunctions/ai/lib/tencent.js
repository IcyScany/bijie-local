'use strict'

const crypto = require('crypto')
const {
	TENCENT_MAP_KEY,
	TENCENT_MAP_SK
} = require('app-config')

// 腾讯地图签名：参数按 key 排序后拼接并 md5
function buildSig(path, params, sk) {
	const keys = Object.keys(params).sort()
	const query = keys.map(key => key + '=' + params[key]).join('&')
	return crypto.createHash('md5').update(path + '?' + query + sk, 'utf8').digest('hex')
}

// 地址格式化：去省；毕节市去市级，非毕节保留市级展示
// 「贵州省毕节市七星关区公园路」→「七星关区公园路」
function stripProvinceCity(addr) {
	const raw = String(addr || '').trim()
	if (!raw) return ''
	let s = raw.replace(/^[^省市区县路街号]{1,10}?(省|自治区|特别行政区)/, '').trim()
	if (/^毕节(市|地区)/.test(s)) {
		s = s.replace(/^毕节(市|地区)/, '').trim()
	}
	return s || raw
}

// 用关键词在腾讯地图检索第一个地点：七星关区 → 毕节 → 贵州 逐级扩大
async function searchPoi(keyword) {
	if (!TENCENT_MAP_KEY || !keyword) return null
	const path = '/ws/place/v1/search'
	// 优先七星关区，未命中再扩大到毕节，最后扩大到贵州
	const boundaries = ['region(七星关区,0)', 'region(毕节,0)', 'region(贵州,0)']

	for (const boundary of boundaries) {
		const params = {
			keyword,
			boundary,
			page_index: 1,
			page_size: 1,
			key: TENCENT_MAP_KEY
		}
		if (TENCENT_MAP_SK) {
			params.sig = buildSig(path, params, TENCENT_MAP_SK)
		}
		try {
			const res = await uniCloud.httpclient.request('https://apis.map.qq.com' + path, {
				method: 'GET',
				data: params,
				dataType: 'json',
				timeout: 10000
			})
			const data = res.data || {}
			if (data.status !== 0) continue
			const first = (data.data || [])[0]
			if (!first || !first.location) continue
			const lng = Number(first.location.lng)
			const lat = Number(first.location.lat)
			if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue
			return {
				title: String(first.title || '').trim(),
				address: String(first.address || '').trim(),
				longitude: lng,
				latitude: lat
			}
		} catch (e) {}
	}
	return null
}

module.exports = {
	stripProvinceCity,
	searchPoi
}
