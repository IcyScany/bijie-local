'use strict'

const {
	DEEPSEEK_API_KEY,
	DEEPSEEK_BASE_URL,
	DEEPSEEK_MODEL
} = require('app-config')
const { FORM_SYSTEM_PROMPT } = require('./prompts')

// 从模型返回内容中提取 JSON（兼容 ```json 包裹、前后多余文本）
function extractJson(content) {
	let text = String(content || '').trim()
	const fence = text.match(/```[a-zA-Z]*\s*([\s\S]*?)```/)
	if (fence && fence[1]) {
		text = fence[1].trim()
	}
	const start = text.indexOf('{')
	const end = text.lastIndexOf('}')
	if (start > -1 && end > start) {
		text = text.slice(start, end + 1)
	}
	return JSON.parse(text)
}

// 从非 JSON 文本里尽量抠出 answer 字段，失败则整段作为 answer
function fallbackAnswerText(content) {
	const raw = String(content || '').trim()
	const m = raw.match(/"answer"\s*:\s*"([\s\S]*?)"\s*[,}]/)
	return (m && m[1]) ? m[1] : raw
}

// 底层请求：jsonMode=true 走 JSON 模式；false 返回纯文本 { text, usage }
// JSON 模式若失败会自动去掉 response_format 重试一次（兼容不支持 JSON 模式的模型）
async function requestChat(messages, systemPrompt, jsonMode) {
	const isJson = jsonMode !== false
	if (!DEEPSEEK_API_KEY) {
		throw new Error('未配置 DeepSeek API Key，请在云函数环境变量中配置 DEEPSEEK_API_KEY')
	}
	const base = String(DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '')

	const buildBody = (withJson) => {
		const body = {
			model: DEEPSEEK_MODEL || 'deepseek-chat',
			messages: [{
				role: 'system',
				content: systemPrompt || FORM_SYSTEM_PROMPT
			}].concat(messages || []),
			temperature: 0.2,
			max_tokens: 2000,
			stream: false
		}
		if (withJson) {
			body.response_format = {
				type: 'json_object'
			}
		}
		return body
	}

	const send = async (reqBody) => {
		try {
			return await uniCloud.httpclient.request(base + '/chat/completions', {
				method: 'POST',
				contentType: 'json',
				dataType: 'json',
				timeout: 30000,
				headers: {
					'Authorization': 'Bearer ' + DEEPSEEK_API_KEY
				},
				data: reqBody
			})
		} catch (e) {
			throw new Error('AI 请求失败，请稍后重试')
		}
	}

	let res = await send(buildBody(isJson))
	let data = res.data || {}

	// JSON 模式失败（如模型不支持 response_format）：去掉后重试一次
	if (isJson && (data.error || (res.status && res.status !== 200))) {
		try {
			res = await send(buildBody(false))
			data = res.data || {}
		} catch (e) {}
	}

	if (data.error) {
		throw new Error(data.error.message || 'DeepSeek 返回错误')
	}
	if (res.status && res.status !== 200) {
		throw new Error('DeepSeek 请求失败(' + res.status + ')')
	}

	const choice = (data.choices || [])[0]
	const message = (choice && choice.message) || {}
	let content = String(message.content || '')
	const reasoning = String(message.reasoning_content || '')
	console.log('DeepSeek 返回 content:', content, ' reasoning:', reasoning)

	// 纯文本模式：content 为空时回退 reasoning
	if (!isJson) {
		let text = content.trim()
		if (!text) {
			text = reasoning.trim()
		}
		return {
			text,
			usage: data.usage || null
		}
	}

	// JSON 模式：content 为空时回退 reasoning 再尝试解析
	if (!content.trim()) {
		content = reasoning
	}
	const rawText = content.trim()
	if (!rawText) {
		throw new Error('AI 未返回有效内容')
	}

	let result
	try {
		result = extractJson(rawText)
	} catch (e) {
		// 非合法 JSON：降级为纯文本 answer，避免整条对话失败
		return {
			result: { answer: fallbackAnswerText(rawText) },
			usage: data.usage || null
		}
	}
	return {
		result,
		usage: data.usage || null
	}
}

// 单轮 JSON 调用
function callDeepSeek(text, systemPrompt) {
	return requestChat([{ role: 'user', content: text }], systemPrompt, true)
}

// 多轮 JSON 调用：messages 为 [{ role: 'user'|'assistant', content }]，不含 system
function callDeepSeekMessages(messages, systemPrompt) {
	return requestChat(messages, systemPrompt, true)
}

// 多轮纯文本调用（不要求 JSON），返回 { text, usage }
function callDeepSeekText(messages, systemPrompt) {
	return requestChat(messages, systemPrompt, false)
}

module.exports = {
	extractJson,
	callDeepSeek,
	callDeepSeekMessages,
	callDeepSeekText
}
