// 应用版本号：随代码发布更新，同时也可作为开发/体验版下的版本来源
export const APP_VERSION = '1.1.0'

// 是否在发版后自动展示「版本更新」弹窗：本次发版不展示，设为 false 即可；
// 长按「关于毕节小摊边」查看完整日志不受影响。
export const SHOW_UPDATE_LOG = false

// 当前版本的更新内容（管理员在发布后首次进入时展示一次）
export const UPDATE_LOG = [
	'新增探索功能：瀑布流展示地点',
	'新增地点：首页可直接搜索未收录地点，一键添加',
	'地点列表：支持按创建者筛选',
	'审核：新增审核结果通知；被驳回的地点可修改后重新提交',
	'新增地点转发（可分享给好友 / 朋友圈）',
	'优化联系客服（联系开发者）功能',
	'优化添加地点体验',
	'修复已知问题'
]

// 比较版本号大小：a > b 返回 1，a < b 返回 -1，相等返回 0
export function compareVersion(a, b) {
	const pa = String(a || '').split(/[.\-+]/).map(n => parseInt(n, 10) || 0)
	const pb = String(b || '').split(/[.\-+]/).map(n => parseInt(n, 10) || 0)
	const len = Math.max(pa.length, pb.length)
	for (let i = 0; i < len; i++) {
		const x = pa[i] || 0
		const y = pb[i] || 0
		if (x > y) return 1
		if (x < y) return -1
	}
	return 0
}

// 获取实际运行的小程序版本：正式版返回发布版本号；开发/体验版返回空（无法获取）
export function getRuntimeVersion() {
	try {
		const info = uni.getAccountInfoSync ? uni.getAccountInfoSync() : null
		const v = info && info.miniProgram && info.miniProgram.version
		if (v && v !== 'develop' && v !== 'trial') {
			return String(v)
		}
	} catch (e) {}
	return ''
}
