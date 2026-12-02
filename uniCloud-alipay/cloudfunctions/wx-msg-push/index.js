'use strict'

// 微信小程序「消息推送」接收（HTTP 云函数 / URL 化）
// 用途：接收小程序客服消息，转发到 PushPlus，推送到个人微信提醒。
// 需在小程序后台「开发管理 → 消息推送」配置本函数的 URL、Token，并选择「明文 + JSON」。

const crypto = require('crypto')
const { WX_MSG_TOKEN, PUSHPLUS_TOKEN } = require('./config')

function sha1(str) {
	return crypto.createHash('sha1').update(str).digest('hex')
}

// 校验微信消息推送签名（signature = sha1(sort(token, timestamp, nonce)))
function checkSignature(query) {
	const signature = query && query.signature ? String(query.signature) : ''
	const timestamp = query && query.timestamp ? String(query.timestamp) : ''
	const nonce = query && query.nonce ? String(query.nonce) : ''
	if (!signature || !timestamp || !nonce) return false
	const expected = sha1([WX_MSG_TOKEN, timestamp, nonce].sort().join(''))
	return expected === signature
}

// 解析 POST body（可能是 base64）
function parseBody(event) {
	let body = event.body || ''
	if (event.isBase64Encoded) {
		body = Buffer.from(body, 'base64').toString('utf8')
	}
	if (!body) return null
	try {
		return JSON.parse(body)
	} catch (e) {
		return null
	}
}

// 把用户消息转成可读文案
function buildContent(msg) {
	if (!msg) return ''
	const type = msg.MsgType
	if (type === 'text') return msg.Content || ''
	if (type === 'image') return '[图片]'
	if (type === 'voice') return '[语音]'
	if (type === 'video') return '[视频]'
	if (type === 'shortvideo') return '[小视频]'
	if (type === 'location') return '[位置] ' + (msg.Label || '')
	if (type === 'link') return '[链接] ' + (msg.Title || '')
	if (type === 'miniprogrampage') return '[小程序卡片] ' + (msg.Title || '')
	return '[' + (type || '消息') + ']'
}

function pad(n) {
	return n < 10 ? '0' + n : '' + n
}

function formatTime(ts) {
	const d = new Date(Number(ts) || Date.now())
	return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
		' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
}

// 转发到 PushPlus（个人微信会收到一条公众号提醒）
async function pushToWechat(msg, content) {
	if (!PUSHPLUS_TOKEN) return
	const from = String(msg.FromUserName || '')
	const fromTail = from ? '（用户 ' + from.slice(-6) + '）' : ''
	const text = content + '\n\n' + formatTime(msg.CreateTime) + fromTail
	try {
		const res = await uniCloud.httpclient.request('https://www.pushplus.plus/send', {
			method: 'POST',
			contentType: 'json',
			dataType: 'json',
			timeout: 8000,
			data: {
				token: PUSHPLUS_TOKEN,
				title: '小程序客服消息',
				content: text,
				template: 'txt'
			}
		})
		const body = (res && res.data) || {}
		if (body.code && body.code !== 200) {
			console.error('[wx-msg-push] PushPlus 失败', body.code, body.msg)
		}
	} catch (e) {
		console.error('[wx-msg-push] PushPlus 异常', (e && (e.message || e)) || e)
	}
}

exports.main = async (event) => {
	const query = (event && event.queryStringParameters) || {}
	const method = ((event && event.httpMethod) || 'GET').toUpperCase()

	// 1) 小程序后台配置消息推送 URL 时的校验（GET）
	if (method === 'GET') {
		if (!checkSignature(query)) {
			return 'invalid signature'
		}
		return query.echostr || ''
	}

	// 2) 接收消息推送（POST）
	if (!checkSignature(query)) {
		return 'invalid signature'
	}
	const msg = parseBody(event)
	if (!msg) {
		return 'success'
	}
	// 仅转发用户实际发送的消息；进入会话等事件忽略
	if (msg.MsgType && msg.MsgType !== 'event') {
		await pushToWechat(msg, buildContent(msg))
	}
	return 'success'
}
