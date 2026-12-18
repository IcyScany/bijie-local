'use strict'

const { isWhitelisted } = require('cloud-auth')

// 仅依据白名单判定管理员；不再自动授予（初始管理员需手动写入 admin-whitelist 表）
async function ensureAdmin(openid) {
	return await isWhitelisted(openid)
}

module.exports = {
	ensureAdmin
}
