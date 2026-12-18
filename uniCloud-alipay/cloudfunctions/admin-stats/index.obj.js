// 后台数据统计：概览、用户/评论分页、新增趋势（仅白名单管理员）
'use strict';

const db = uniCloud.database()
const dbCmd = db.command
const { requireInitialAdmin } = require('cloud-auth')

const usersCol = db.collection('users')
const commentsCol = db.collection('spot-comments')
const spotsCol = db.collection('spots')

// 北京时间（UTC+8）当天 0 点的时间戳
function todayStartTs() {
	const now = Date.now()
	const d = new Date(now + 8 * 3600 * 1000)
	const utcMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
	return utcMidnight - 8 * 3600 * 1000
}

function dayKey(ts) {
	const d = new Date(Number(ts) + 8 * 3600 * 1000)
	const p = (n) => (n < 10 ? '0' + n : '' + n)
	return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate())
}

function safeRegExp(keyword) {
	return new RegExp(String(keyword).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
}

module.exports = {
	_before: function() {},

	// 概览：用户数、评论数、地点数
	async overview(token) {
		await requireInitialAdmin(token, { message: '仅初始管理员可访问数据后台' })
		const [userCount, commentCount, spotCount, approvedCount, pendingCount, rejectedCount] = await Promise.all([
			usersCol.count(),
			commentsCol.count(),
			spotsCol.count(),
			spotsCol.where({ status: 'approved' }).count(),
			spotsCol.where({ status: 'pending' }).count(),
			spotsCol.where({ status: 'rejected' }).count()
		])
		return {
			code: 0,
			data: {
				userCount: userCount.total || 0,
				commentCount: commentCount.total || 0,
				spotCount: spotCount.total || 0,
				approvedCount: approvedCount.total || 0,
				pendingCount: pendingCount.total || 0,
				rejectedCount: rejectedCount.total || 0
			}
		}
	},

	// 用户分页（支持昵称 / openid 搜索）
	async users(token, params = {}) {
		await requireInitialAdmin(token, { message: '仅初始管理员可访问数据后台' })
		const page = Math.max(1, parseInt(params.page, 10) || 1)
		const pageSize = Math.min(50, Math.max(1, parseInt(params.pageSize, 10) || 10))
		const keyword = String(params.keyword || '').trim()
		let query = usersCol
		if (keyword) {
			const reg = safeRegExp(keyword)
			query = usersCol.where(dbCmd.or([{ nickname: reg }, { openid: reg }]))
		}
		const sort = String(params.sort || 'create')
		let orderField = 'create_date'
		if (sort === 'login') orderField = 'last_login_date'
		else if (sort === 'points') orderField = 'contribution_points'
		const countRes = await query.count()
		const listRes = await query
			.orderBy(orderField, 'desc')
			.orderBy('create_date', 'desc')
			.skip((page - 1) * pageSize)
			.limit(pageSize)
			.field({
				openid: true,
				nickname: true,
				avatar: true,
				is_admin: true,
				contribution_count: true,
				contribution_points: true,
				create_date: true,
				last_login_date: true
			})
			.get()
		const list = (listRes.data || []).map((u) => ({
			_id: u._id,
			openid: u.openid || '',
			nickname: u.nickname || '',
			avatar: u.avatar || '',
			is_admin: !!u.is_admin,
			contribution_count: u.contribution_count || 0,
			contribution_points: u.contribution_points || 0,
			create_date: u.create_date || 0,
			last_login_date: u.last_login_date || 0
		}))
		return {
			code: 0,
			data: {
				list,
				total: countRes.total || 0,
				page,
				pageSize
			}
		}
	},

	// 评论分页
	async comments(token, params = {}) {
		await requireInitialAdmin(token, { message: '仅初始管理员可访问数据后台' })
		const page = Math.max(1, parseInt(params.page, 10) || 1)
		const pageSize = Math.min(50, Math.max(1, parseInt(params.pageSize, 10) || 10))
		const countRes = await commentsCol.count()
		const listRes = await commentsCol
			.orderBy('create_date', 'desc')
			.skip((page - 1) * pageSize)
			.limit(pageSize)
			.get()
		const list = listRes.data || []
		const spotIds = []
		list.forEach((c) => {
			if (c.spot_id && spotIds.indexOf(c.spot_id) === -1) spotIds.push(c.spot_id)
		})
		const nameMap = {}
		if (spotIds.length) {
			try {
				const spotRes = await spotsCol
					.where({ _id: dbCmd.in(spotIds) })
					.field({ name: true })
					.limit(spotIds.length)
					.get()
				;(spotRes.data || []).forEach((s) => {
					nameMap[s._id] = s.name || ''
				})
			} catch (e) {}
		}
		const out = list.map((c) => ({
			_id: c._id,
			spot_id: c.spot_id || '',
			spot_name: nameMap[c.spot_id] || '',
			nickname: c.nickname || '',
			avatar: c.avatar || '',
			rating: c.rating || 0,
			content: c.content || '',
			create_date: c.create_date || 0
		}))
		return {
			code: 0,
			data: {
				list: out,
				total: countRes.total || 0,
				page,
				pageSize
			}
		}
	},

	// 新增趋势：按天统计用户/评论新增，days 支持 3 / 7 / 30（默认 7）
	async growth(token, params = {}) {
		await requireInitialAdmin(token, { message: '仅初始管理员可访问数据后台' })
		const days = Math.min(90, Math.max(1, parseInt(params.days, 10) || 7))
		const todayStart = todayStartTs()
		const dayList = []
		for (let i = days - 1; i >= 0; i--) {
			const start = todayStart - i * 86400000
			dayList.push({
				key: dayKey(start),
				start,
				end: start + 86400000
			})
		}
		const userCounts = {}
		const commentCounts = {}
		// 分批并发 count，避免一次并发过多
		for (let i = 0; i < dayList.length; i += 8) {
			const batch = dayList.slice(i, i + 8)
			await Promise.all(
				batch.map(async (d) => {
					const [uRes, cRes] = await Promise.all([
						usersCol
							.where({ create_date: dbCmd.gte(d.start).and(dbCmd.lt(d.end)) })
							.count()
							.catch(() => ({ total: 0 })),
						commentsCol
							.where({ create_date: dbCmd.gte(d.start).and(dbCmd.lt(d.end)) })
							.count()
							.catch(() => ({ total: 0 }))
					])
					userCounts[d.key] = (uRes && uRes.total) || 0
					commentCounts[d.key] = (cRes && cRes.total) || 0
				})
			)
		}
		const userDaily = dayList.map((d) => ({
			date: d.key,
			label: d.key.slice(5),
			count: userCounts[d.key] || 0
		}))
		const commentDaily = dayList.map((d) => ({
			date: d.key,
			label: d.key.slice(5),
			count: commentCounts[d.key] || 0
		}))
		return {
			code: 0,
			data: {
				days,
				userDaily,
				commentDaily
			}
		}
	}
}
