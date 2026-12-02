'use strict'

// 配置示例：复制本文件为 config.js 并填入真实值（config.js 已被 .gitignore 忽略）
// 也可以直接在云函数环境变量里配置同名变量（优先读取环境变量）
module.exports = {
	// 小程序后台「消息推送」里填写的 Token（用于签名校验）
	WX_MSG_TOKEN: process.env.WX_MSG_TOKEN || '请填写消息推送 Token',
	// PushPlus 一对一推送 token（用于把消息推送到个人微信）
	PUSHPLUS_TOKEN: process.env.PUSHPLUS_TOKEN || '请填写 PushPlus token',
	// 消息加密密钥（明文模式不参与解密，仅留档）
	WX_ENCODING_AES_KEY: process.env.WX_ENCODING_AES_KEY || '请填写 EncodingAESKey'
}
