'use strict'

const db = uniCloud.database()
const dbCmd = db.command

// 共创者排行：按已通过审核的共创明细聚合积分（新增 5 / 更新、补充图片 2）
async function getContributors() {
	const $ = db.command.aggregate
	const res = await db.collection('contributions').aggregate()
		.match({
			status: 'approved'
		})
		.group({
			_id: '$openid',
			name: $.first('$name'),
			points: $.sum('$points'),
			count: $.sum(1),
			lastDate: $.max('$create_date')
		})
		.sort({
			points: -1
		})
		.limit(50)
		.end()

	const rows = res.data || []
	// 关联 users 表，取当前昵称与头像（avatar 可能是云存储 fileID 或 http 链接）
	const openids = rows.map(item => item._id).filter(Boolean)
	const userMap = {}
	if (openids.length) {
		const usersRes = await db.collection('users').where({
			openid: dbCmd.in(openids)
		}).get()
		;(usersRes.data || []).forEach(u => {
			userMap[u.openid] = u
		})
	}

	const list = rows.map(item => {
		const u = userMap[item._id]
		return {
			openid: item._id,
			name: (u && u.nickname) || item.name || ('用户' + String(item._id).slice(-4)),
			avatar: (u && u.avatar) || '',
			points: item.points || 0,
			count: item.count || 0,
			lastDate: item.lastDate || 0
		}
	})

	return {
		code: 0,
		data: {
			list
		}
	}
}

module.exports = {
	getContributors
}
