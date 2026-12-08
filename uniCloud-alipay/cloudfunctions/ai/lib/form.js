'use strict'

const { TYPE_VALUES } = require('./constants')
const { callDeepSeek } = require('./deepseek')
const { FORM_SYSTEM_PROMPT } = require('./prompts')
const { stripProvinceCity, searchPoi } = require('./tencent')

// 规整模型输出为可直接使用的表单字段
function normalize(parsed) {
	const obj = parsed && typeof parsed === 'object' ? parsed : {}
	const type = TYPE_VALUES.indexOf(obj.type) > -1 ? obj.type : 'other'
	return {
		name: String(obj.name || '').trim(),
		type,
		address: String(obj.address || '').trim(),
		remark: String(obj.remark || '').trim(),
		longitude: '',
		latitude: ''
	}
}

// 表单字段补全：坐标与地址以腾讯地图搜索结果为准，地址去省市（与原生逻辑一致）
async function enrichForm(parsed) {
	const data = normalize(parsed)
	let poi = null
	const keyword = data.name || data.address
	if (keyword) {
		poi = await searchPoi(keyword)
	}
	if (!poi && data.address && data.address !== keyword) {
		poi = await searchPoi(data.address)
	}

	if (poi) {
		if (!data.name && poi.title) {
			data.name = poi.title
		}
		data.address = stripProvinceCity(poi.address) || stripProvinceCity(data.address)
		data.longitude = poi.longitude
		data.latitude = poi.latitude
	} else {
		data.address = stripProvinceCity(data.address)
	}
	return data
}

// 功能一：从用户描述抽取并补全共创表单字段
async function extractForm(text) {
	const { result } = await callDeepSeek(text, FORM_SYSTEM_PROMPT)
	return enrichForm(result)
}

module.exports = {
	normalize,
	enrichForm,
	extractForm
}
