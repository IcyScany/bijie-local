'use strict'

const db = uniCloud.database()
const dbCmd = db.command
const collection = db.collection('ai-chats')
const { callDeepSeek } = require('./deepseek')

const SUMMARY_PROMPT = '你是对话摘要助手。请把下面某一天的用户与助手的聊天记录，压缩成 1-3 句简洁的中文摘要，' +
	'概括用户关注的内容、问过什么、被推荐或填写过什么，便于日后回忆。不要编造。\n' +
	'只输出一个 JSON 对象：{"summary": "摘要"}'

// 东八区日期 YYYY-MM-DD
function todayStr() {
	const d = new Date(Date.now() + 8 * 60 * 60 * 1000)
	return d.toISOString().slice(0, 10)
}

// 追加一轮对话到当天详细记录，并累计 token
async function appendTurn(openid, userContent, aiContent, tokens) {
	if (!openid) return
	const date = todayStr()
	const now = Date.now()
	const tk = Number(tokens) || 0
	const turn = [
		{ role: 'user', content: String(userContent || '').slice(0, 500), ts: now },
		{ role: 'assistant', content: String(aiContent || '').slice(0, 1000), ts: now, tokens: tk }
	]
	const res = await collection.where({ openid, date }).limit(1).get()
	if (res.data && res.data.length) {
		const doc = res.data[0]
		const detail = Array.isArray(doc.detail) ? doc.detail.slice() : []
		turn.forEach(t => detail.push(t))
		await collection.doc(doc._id).update({
			detail,
			tokens: (Number(doc.tokens) || 0) + tk,
			update_date: now
		})
	} else {
		await collection.add({
			openid,
			date,
			detail: turn,
			tokens: tk,
			summary: '',
			create_date: now,
			update_date: now
		})
	}
}

// 归档：把今天之前、仍有详细记录的日子用 AI 总结为摘要，并清空详细记录
async function archiveOld(openid, today) {
	const res = await collection.where({ openid, date: dbCmd.lt(today) }).limit(100).get()
	for (const doc of (res.data || [])) {
		const detail = Array.isArray(doc.detail) ? doc.detail : []
		if (!detail.length) continue
		let summary = doc.summary || ''
		try {
			const text = detail.map(m => (m.role === 'user' ? '用户：' : 'AI：') + m.content).join('\n')
			const { result } = await callDeepSeek(text, SUMMARY_PROMPT)
			if (result && result.summary) {
				summary = String(result.summary).trim()
			}
		} catch (e) {}
		await collection.doc(doc._id).update({
			detail: [],
			summary,
			update_date: Date.now()
		})
	}
}

// 今日已用 token 数
async function getTodayTokens(openid) {
	if (!openid) return 0
	const res = await collection.where({ openid, date: todayStr() }).limit(1).get()
	if (!res.data || !res.data.length) return 0
	return Number(res.data[0].tokens) || 0
}

// 保存一轮对话：今天保留详细记录，历史按日期总结；tokens 为本次用量
async function saveTurn(openid, userContent, aiContent, tokens) {
	if (!openid) return
	await appendTurn(openid, userContent, aiContent, tokens)
	try {
		await archiveOld(openid, todayStr())
	} catch (e) {}
}

module.exports = {
	saveTurn,
	getTodayTokens,
	todayStr
}
