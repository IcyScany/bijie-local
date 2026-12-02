// 待审核提醒：微信小程序订阅消息
// 模板「待审核提醒」ID
export const REVIEW_TEMPLATE_ID = 'jm5GWcsLgwpUsmFHwm0klUh6QpXLoFwbyuYltCB4eLM'

// 审核结果通知：投稿人接收审核通过/驳回
// 模板「审核结果通知」ID
export const RESULT_TEMPLATE_ID = 'V2gWdnJrWMYJ55oTny2PmObTPj3swDRUXCIQtJchrlw'

// 请求订阅待审核提醒（必须在用户点击事件里调用）
// done：可选回调，订阅流程结束后执行（用于点击后跳转等）
export function requestReviewSubscribe(done) {
	const finish = () => {
		if (typeof done === 'function') done()
	}
	if (typeof uni.requestSubscribeMessage !== 'function') {
		finish()
		return
	}
	uni.requestSubscribeMessage({
		tmplIds: [REVIEW_TEMPLATE_ID],
		success: () => {},
		fail: () => {},
		complete: finish
	})
}

// 请求订阅「审核结果通知」（必须在用户点击事件里调用）
// 返回 Promise<boolean>：是否选择允许；不支持/失败均返回 false，不阻断提交
export function requestResultSubscribe() {
	return new Promise((resolve) => {
		if (typeof uni.requestSubscribeMessage !== 'function') {
			resolve(false)
			return
		}
		let settled = false
		const done = (value) => {
			if (settled) return
			settled = true
			resolve(value)
		}
		uni.requestSubscribeMessage({
			tmplIds: [RESULT_TEMPLATE_ID],
			success: (res) => done(!!(res && res[RESULT_TEMPLATE_ID] === 'accept')),
			fail: () => done(false),
			complete: () => done(false)
		})
	})
}
