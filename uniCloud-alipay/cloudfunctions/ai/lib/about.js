'use strict'

const { callDeepSeekText } = require('./deepseek')
const { KNOWLEDGE } = require('./knowledge')
const { TONE } = require('./prompts')

// 基于知识库回答「介绍小程序」类问题
function buildAboutPrompt() {
	return TONE + '\n' +
		'你是「毕节小摊边」小程序的官方助手。请只依据下方知识库回答用户关于本小程序的问题，' +
		'不要编造知识库里没有的信息。用俏皮、口语化的中文回答，控制在 2-6 句话；' +
		'涉及联系方式、更新日志时按知识库如实说明。\n\n' +
		'【知识库】\n' + KNOWLEDGE + '\n\n' +
		'请直接用中文回复用户：纯文本，不要 JSON、不要代码块、不要多余格式。'
}

// 基于知识库回答「介绍小程序」类问题；messages 可包含多轮上下文，返回 { answer, usage }
async function answerAbout(messages) {
	try {
		const { text, usage } = await callDeepSeekText(messages, buildAboutPrompt())
		const answer = String(text || '').trim()
		if (answer) {
			return {
				answer,
				usage
			}
		}
	} catch (e) {}
	return {
		answer: '毕节小摊边是一款本地生活地图小程序，专注收集毕节本地、有特色、主流地图未收录的地点。底部有「探索」逛地图、「去哪儿」看瀑布流和随机美食、「AI」找我帮忙、「我的」看收藏和共创。想参与共创或反馈问题，在「我的」点「联系开发者」就行～',
		usage: null
	}
}

module.exports = {
	answerAbout
}
