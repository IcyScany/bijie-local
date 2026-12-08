// AI 云对象入口（按功能拆分到 lib/）
// 文档：https://uniapp.dcloud.net.cn/uniCloud/cloud-obj
'use strict'

const { parseToken, isWhitelisted } = require('cloud-auth')
const { AI_DAILY_TOKEN_LIMIT } = require('app-config')
const { extractForm } = require('./lib/form')
const { handleChat } = require('./lib/conversation')
const { saveTurn, getTodayTokens } = require('./lib/store')

// 登录校验（避免接口被匿名刷用），返回 openid
function requireLogin(token) {
	const payload = parseToken(token)
	if (!payload) {
		throw new Error('登录状态失效，请重新登录')
	}
	return payload.openid
}

// 输入校验：去空白、非空、长度限制
function requireInput(text, emptyMessage, longMessage) {
	const input = String(text || '').trim()
	if (!input) {
		throw new Error(emptyMessage)
	}
	if (input.length > 500) {
		throw new Error(longMessage)
	}
	return input
}

// 规整多轮历史：仅保留 user/assistant，限制条数与长度，防滥用
function normalizeHistory(history) {
	if (!Array.isArray(history)) return []
	return history
		.filter(item => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string')
		.map(item => ({ role: item.role, content: item.content.trim().slice(0, 500) }))
		.filter(item => item.content)
		.slice(-10)
}

// 生成要落库的 AI 回合文本（对推荐/填表补充要点）
function turnText(data) {
	if (!data) return ''
	if (data.intent === 'recommend') {
		const names = (data.spots || []).map(s => s.name).filter(Boolean).join('、')
		return (data.reply || '') + (names ? '（推荐：' + names + '）' : '')
	}
	if (data.intent === 'fill_form' && data.form && data.form.name) {
		return (data.reply || '') + '（生成表单：' + data.form.name + '）'
	}
	return data.reply || ''
}

// 每日 token 限额校验：超过上限则拒绝（AI_DAILY_TOKEN_LIMIT <= 0 表示不限制）
async function assertTokenQuota(openid) {
	const limit = Number(AI_DAILY_TOKEN_LIMIT) || 0
	if (limit <= 0) return
	const used = await getTodayTokens(openid)
	if (used >= limit) {
		throw new Error('今天的 AI 额度用完啦，明天再来找我玩～')
	}
}

module.exports = {
	// 通用预处理器
	_before: function() {},

	// 功能一：解析地点描述，返回共创表单字段
	// 返回：{ code: 0, data: { name, type, address, remark, longitude, latitude } }
	async parseSpot(text, token) {
		const openid = requireLogin(token)
		if (!(await isWhitelisted(openid))) {
			throw new Error('新增地点是管理员共创功能，请联系管理员添加～')
		}
		const input = requireInput(text, '请输入地点描述', '描述过长，请精简到 500 字以内')
		const data = await extractForm(input)
		return {
			code: 0,
			data
		}
	},

	// 功能二：智能对话，AI 自行判断意图并分派（fill_form | recommend | about | chat）
	// history：多轮上下文 [{ role:'user'|'assistant', content }]
	async chat(text, token, history) {
		const openid = requireLogin(token)
		const input = requireInput(text, '请输入内容', '内容过长，请精简到 500 字以内')
		await assertTokenQuota(openid)
		const data = await handleChat(input, normalizeHistory(history), openid)
		const tokens = Number(data.usage && data.usage.total_tokens) || 0
		if (data.usage) {
			delete data.usage
		}
		// 落库：今天存详细记录并累计 token，历史按日期总结（失败不影响本次回复）
		try {
			await saveTurn(openid, input, turnText(data), tokens)
		} catch (e) {}
		return {
			code: 0,
			data
		}
	}
}
