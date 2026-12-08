'use strict'

const { callDeepSeekMessages } = require('./deepseek')
const { CHAT_SYSTEM_PROMPT } = require('./prompts')
const { enrichForm } = require('./form')
const { recommendSpots } = require('./recommend')
const { answerAbout } = require('./about')
const { isWhitelisted } = require('cloud-auth')

// 合并两次调用的 token 用量
function addTokens(a, b) {
	const total = ((a && a.total_tokens) || 0) + ((b && b.total_tokens) || 0)
	return { total_tokens: total }
}

// 意图分派：fill_form → 表单；recommend → 推荐；about → 介绍；其它 → 闲聊
// history：[{ role: 'user'|'assistant', content }]，用于多轮上下文
// 返回结果附带 usage（total_tokens），供限额累计
async function handleChat(input, history, openid) {
	const messages = (Array.isArray(history) ? history.slice() : [])
		.concat([{ role: 'user', content: input }])

	let raw = null
	let usage = null
	try {
		const out = await callDeepSeekMessages(messages, CHAT_SYSTEM_PROMPT)
		raw = out.result
		usage = out.usage
	} catch (e) {
		return {
			intent: 'chat',
			reply: '稍等，我这边网络有点飘，再说一次试试～',
			usage: null
		}
	}
	const obj = raw && typeof raw === 'object' ? raw : {}
	const reply = String(obj.answer || '').trim()

	let res
	let finalUsage = usage

	if (obj.intent === 'about') {
		const about = await answerAbout(messages)
		finalUsage = addTokens(usage, about.usage)
		res = {
			intent: 'about',
			reply: about.answer
		}
	} else if (obj.intent === 'fill_form') {
		// 新增地点为管理员共创功能：普通用户仅提示联系管理员
		const admin = openid ? await isWhitelisted(openid) : false
		if (!admin) {
			res = {
				intent: 'chat',
				reply: '新增地点为管理员的共创功能～如果你有想推荐的地方，欢迎联系管理员添加：「我的-联系开发者」'
			}
		} else {
			const form = await enrichForm(obj.form || obj)
			res = {
				intent: 'fill_form',
				reply,
				form
			}
		}
	} else if (obj.intent === 'recommend') {
		const spots = await recommendSpots(obj.recommend || {})
		let finalReply
		if (!spots.length) {
			// 没找到：明确告知，并引导联系管理员添加
			finalReply = '哎，这边暂时没找到相关的地点～如果有好地方，可以联系管理员一起共创：「我的-联系开发者」'
		} else {
			finalReply = reply || '给你扒拉出这几个，瞅瞅合不合胃口～'
		}
		res = {
			intent: 'recommend',
			reply: finalReply,
			spots
		}
	} else {
		res = {
			intent: 'chat',
			reply: reply || '嘿，跟我说说你想找啥，或者描述个地点，我帮你把表填得明明白白～'
		}
	}

	res.usage = finalUsage
	return res
}

module.exports = {
	handleChat
}
