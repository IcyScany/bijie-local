'use strict'

const db = uniCloud.database()
const dbCmd = db.command
const spotsCollection = db.collection('spots')

const { TYPE_VALUES, TYPE_LABELS } = require('./constants')

// 拆分检索关键词
function splitKeywords(text) {
	return String(text || '')
		.split(/[\s,，、;；/]+/)
		.map(s => s.trim())
		.filter(Boolean)
}

// 关键词命中打分：名称权重大于类型/地址，备注最小
function scoreSpot(item, keywords) {
	const name = String(item.name || '')
	const address = String(item.address || '')
	const remark = String(item.remark || '')
	const typeLabel = TYPE_LABELS[item.type] || ''
	let score = 0
	keywords.forEach(kw => {
		if (!kw) return
		if (name.indexOf(kw) > -1) score += 5
		if (typeLabel.indexOf(kw) > -1) score += 3
		if (address.indexOf(kw) > -1) score += 2
		if (remark.indexOf(kw) > -1) score += 1
	})
	return score
}

// 精简推荐结果字段
function toBriefSpot(item) {
	return {
		_id: item._id,
		name: item.name || '',
		type: item.type || 'other',
		address: item.address || '',
		remark: item.remark || '',
		longitude: item.longitude,
		latitude: item.latitude
	}
}

// 功能二：按推荐意图检索已收录地点：类型过滤 + 关键词打分排序，最多返回 5 条
async function recommendSpots(query) {
	const q = query && typeof query === 'object' ? query : {}
	const keywords = splitKeywords(q.keyword)
	const type = TYPE_VALUES.indexOf(q.type) > -1 ? q.type : ''

	const approvedCond = dbCmd.or({ status: dbCmd.exists(false) }, { status: 'approved' })
	const where = type ? dbCmd.and(approvedCond, { type }) : dbCmd.and(approvedCond)

	let list = []
	try {
		const res = await spotsCollection
			.where(where)
			.orderBy('create_date', 'desc')
			.limit(200)
			.get()
		list = res.data || []
	} catch (e) {
		list = []
	}

	if (keywords.length) {
		const scored = list
			.map(item => ({ item, score: scoreSpot(item, keywords) }))
			.filter(x => x.score > 0)
			.sort((a, b) => b.score - a.score)
			.map(x => x.item)
		// 有关键词命中则用命中结果；未命中时：限定了类型则回退类型结果，否则为空
		list = scored.length ? scored : (type ? list : [])
	}

	return list.slice(0, 5).map(toBriefSpot)
}

module.exports = {
	recommendSpots
}
