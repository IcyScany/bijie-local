'use strict'

const db = uniCloud.database()
const dbCmd = db.command
const collection = db.collection('spots')
const { parseToken, requireAdmin } = require('cloud-auth')
const { TYPE_LIST, TYPE_LABELS, STATUS_LIST, SOURCE_LIST } = require('./constants')
const { attachRating, attachImageUrls, distanceMeters } = require('./helpers')

// 分页查询地点列表，支持关键词、类型、审核状态、来源筛选与排序（rating/distance）
async function getList(params = {}) {
	const keyword = String(params.keyword || '').trim()
	const type = params.type
	const status = params.status
	const source = params.source
	const contributor = String(params.contributor || '').trim()
	const contributorName = String(params.contributorName || '').trim()
	const sort = params.sort
	const lat = Number(params.latitude)
	const lng = Number(params.longitude)
	const page = Math.max(1, parseInt(params.page, 10) || 1)
	const pageSize = Math.min(100, Math.max(1, parseInt(params.pageSize, 10) || 20))

	// 逐条收集条件后用 and 组合，避免或条件（$or）与字段级条件互相覆盖
	const conditions = []
	if (type && TYPE_LIST.includes(type)) {
		conditions.push({ type })
	}
	if (status && STATUS_LIST.includes(status)) {
		if (status === 'approved') {
			conditions.push(dbCmd.or({ status: dbCmd.exists(false) }, { status: 'approved' }))
		} else {
			conditions.push({ status })
		}
	}
	if (source && SOURCE_LIST.includes(source)) {
		conditions.push({ source })
	}
	if (contributor) {
		conditions.push({ contributor_openid: contributor })
	}
	if (contributorName) {
		conditions.push({ contributor_name: contributorName })
	}
	if (keyword) {
		const reg = db.RegExp({
			regexp: keyword,
			options: 'i'
		})
		const lower = keyword.toLowerCase()
		// 关键词匹配：名称、地址、备注，以及类别（中文名称或英文 key）
		const or = [{ name: reg }, { address: reg }, { remark: reg }]
		const matchedTypes = TYPE_LIST.filter(t => {
			const label = TYPE_LABELS[t] || ''
			return t.toLowerCase().indexOf(lower) !== -1 || label.indexOf(keyword) !== -1
		})
		if (matchedTypes.length) {
			or.push({ type: dbCmd.in(matchedTypes) })
		}
		conditions.push(dbCmd.or(...or))
	}
	const where = conditions.length ? dbCmd.and(...conditions) : {}

	const countRes = await collection.where(where).count()

	const needSort = sort === 'rating' || (sort === 'distance' && Number.isFinite(lat) && Number.isFinite(lng))

	// 不需要排序：直接按创建时间分页
	if (!needSort) {
		const listRes = await collection
			.where(where)
			.orderBy('create_date', 'desc')
			.skip((page - 1) * pageSize)
			.limit(pageSize)
			.get()
		const list = listRes.data || []
		if (params.withRating && list.length) {
			await attachRating(list)
		}
		// 默认只解析首图（列表用）；withImages 为真时解析全部图片
		await attachImageUrls(list, !params.withImages)
		return {
			list,
			total: countRes.total,
			page,
			pageSize
		}
	}

	// 需要排序：取全量后排序再分页
	const MAX = 1000
	const allRes = await collection
		.where(where)
		.orderBy('create_date', 'desc')
		.limit(MAX)
		.get()
	const list = allRes.data || []
	if (params.withRating && list.length) {
		await attachRating(list)
	}
	if (sort === 'rating') {
		list.sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0))
	} else {
		list.forEach(item => {
			item._distance = distanceMeters(lat, lng, Number(item.latitude), Number(item.longitude))
		})
		list.sort((a, b) => {
			const da = a._distance
			const db2 = b._distance
			if (da == null && db2 == null) return 0
			if (da == null) return 1
			if (db2 == null) return -1
			return da - db2
		})
	}
	const start = (page - 1) * pageSize
	const pageList = list.slice(start, start + pageSize)
	await attachImageUrls(pageList, !params.withImages)
	return {
		list: pageList,
		total: countRes.total,
		page,
		pageSize
	}
}

// 查询单个地点详情
async function getDetail(id) {
	if (!id) {
		throw new Error('缺少地点ID')
	}
	const res = await collection.doc(id).get()
	const spot = res.data && res.data[0] ? res.data[0] : null
	if (spot) {
		await attachImageUrls([spot], false)
	}
	return {
		data: spot
	}
}

// 当前用户自己的贡献记录（无论是否通过）；options.type: all|new|update
async function listMyContributions(token, options = {}) {
	const payload = parseToken(token)
	if (!payload) {
		throw new Error('登录状态失效，请重新登录')
	}
	const type = options && options.type
	const status = options && options.status
	const p = Math.max(1, parseInt(options && options.page, 10) || 1)
	const size = Math.min(50, Math.max(1, parseInt(options && options.pageSize, 10) || 50))
	const where = {
		openid: payload.openid
	}
	if (type === 'new') {
		where.report_type = 'new'
	} else if (type === 'update') {
		where.report_type = 'update'
	} else if (type === 'image') {
		where.report_type = 'image'
	}
	// 按状态筛选（如统计被驳回的数量）
	if (status) {
		where.status = status
	}
	// 默认按创建时间倒序；sort=update 时按更新时间倒序（用于取最近一次状态变更）
	const orderField = (options && options.sort === 'update') ? 'update_date' : 'create_date'
	const countRes = await db.collection('contributions').where(where).count()
	const listRes = await db.collection('contributions')
		.where(where)
		.orderBy(orderField, 'desc')
		.skip((p - 1) * size)
		.limit(size)
		.get()
	return {
		list: listRes.data || [],
		total: countRes.total || 0
	}
}

// 地点创建者列表（用于按创建者筛选），需管理员权限
async function listContributors(token) {
	await requireAdmin(token, {
		message: '仅管理员可查看'
	})
	const $ = db.command.aggregate
	const res = await db.collection('spots').aggregate()
		.group({
			_id: '$contributor_openid',
			name: $.first('$contributor_name'),
			count: $.sum(1)
		})
		.sort({
			count: -1
		})
		.limit(300)
		.end()
	const list = (res.data || [])
		.filter(item => item._id)
		.map(item => ({
			openid: item._id,
			name: item.name || ('用户' + String(item._id).slice(-4)),
			count: item.count || 0
		}))
	return {
		list
	}
}

// 创建者名称列表（公开，用于地图列表按创建者筛选；只返回名称，不暴露 openid）
async function listContributorNames() {
	const res = await collection
		.where(dbCmd.or({ status: dbCmd.exists(false) }, { status: 'approved' }))
		.field({ contributor_name: true })
		.limit(1000)
		.get()
	const counter = {}
	;(res.data || []).forEach(item => {
		const name = String(item.contributor_name || '').trim()
		if (!name) return
		counter[name] = (counter[name] || 0) + 1
	})
	const list = Object.keys(counter)
		.map(name => ({ name, count: counter[name] }))
		.sort((a, b) => b.count - a.count)
	return {
		list
	}
}

module.exports = {
	getList,
	getDetail,
	listMyContributions,
	listContributors,
	listContributorNames
}
