<template>
	<view class="page">
		<scroll-view
			class="chat-scroll"
			scroll-y
			:scroll-into-view="scrollInto"
			scroll-with-animation
		>
			<view class="chat-body">
				<view v-if="!messages.length" class="welcome">
					<image class="welcome-avatar" src="/static/img/chat-robot.png" mode="aspectFill" @click="previewAvatar" />
					<text class="welcome-title">你好呀，我是小摊边 AI 助手</text>
					<text class="welcome-desc">我可以帮你新增地点，或告诉我你想找啥，我来推荐～</text>
					<view class="examples">
						<view
							v-for="(item, i) in examples"
							:key="i"
							class="example"
							@click="sendText(item)"
						>
							{{ item }}
						</view>
					</view>
				</view>

				<view
					v-for="msg in messages"
					:key="msg.id"
					:id="'msg-' + msg.id"
					class="row"
					:class="msg.role"
				>
					<image v-if="msg.role === 'ai'" class="avatar" src="/static/img/chat-robot.png" mode="aspectFill" @click="previewAvatar" />
					<view class="bubble" :class="msg.role">
						<text v-if="msg.role === 'user'" class="bubble-text" selectable>{{ msg.text }}</text>

						<view v-else-if="msg.loading" class="typing">
							<text class="dot"></text>
							<text class="dot"></text>
							<text class="dot"></text>
						</view>

						<text v-else-if="msg.error" class="bubble-text error">{{ msg.error }}</text>

						<template v-else-if="msg.reply || msg.form || msg.spots">
							<text v-if="msg.reply" class="bubble-text" selectable>{{ msg.display !== undefined ? msg.display : msg.reply }}<text v-if="msg.typing" class="caret">▍</text></text>

							<template v-if="msg.form">
								<text class="lead">已识别到地点信息：</text>
								<view class="info">
									<view class="info-row">
										<text class="info-key">名称</text>
										<text class="info-val" selectable>{{ msg.form.name || '—' }}</text>
									</view>
									<view class="info-row">
										<text class="info-key">类型</text>
										<text class="info-val" selectable>{{ typeLabelOf(msg.form.type) }}</text>
									</view>
									<view class="info-row">
										<text class="info-key">地址</text>
										<text class="info-val" selectable>{{ msg.form.address || '—' }}</text>
									</view>
									<view v-if="msg.form.remark" class="info-row">
										<text class="info-key">描述</text>
										<text class="info-val" selectable>{{ msg.form.remark }}</text>
									</view>
								</view>
								<text v-if="msg.form.address && !msg.form.longitude" class="coord-tip">未定位到坐标，可在共创表单里用「地图选点」补全</text>
								<button class="fill-btn" @click="fillForm(msg.form)">填入共创表单</button>
							</template>

							<view v-else-if="msg.spots && msg.spots.length" class="rec-list">
								<view v-for="spot in msg.spots" :key="spot._id" class="rec-item" @click="openSpot(spot)">
									<view class="rec-head">
										<text class="rec-name" selectable>{{ spot.name }}</text>
										<text class="rec-type" :style="{ color: getTypeColor(spot.type), backgroundColor: getTypeBg(spot.type) }">{{ typeLabelOf(spot.type) }}</text>
									</view>
									<text v-if="spot.address" class="rec-addr" selectable>{{ spot.address }}</text>
									<text v-if="spot.remark" class="rec-remark" selectable>{{ spot.remark }}</text>
								</view>
							</view>
						</template>
					</view>
				</view>
			</view>
		</scroll-view>

		<view class="input-bar">
			<view class="input-wrap">
				<textarea
					class="chat-input"
					v-model="draft"
					auto-height
					:maxlength="500"
					:cursor-spacing="16"
					:show-confirm-bar="false"
					confirm-type="send"
					placeholder="先别嗦粉了，我问你个事…"
					@confirm="send"
				/>
				<view class="send-icon" :class="{ disabled: !typing && (sending || !draft.trim()) }" @click="onAction">
					<image class="send-icon-img" src="/static/icons/arrow_up.svg" mode="aspectFit" />
				</view>
			</view>
		</view>

		<view v-if="avatarPreview" class="avatar-mask" @click="avatarPreview = false">
			<image class="avatar-preview-img" src="/static/img/chat-robot.png" mode="aspectFit" @click.stop />
		</view>
	</view>
</template>

<script setup>
	import { ref, nextTick } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import { getTypeLabel, getTypeColor, getTypeBg } from '@/utils/placeTypes.js'
	import { ensureLogin, getToken, isAdmin, refreshAuthFlags } from '@/utils/auth.js'

	const aiObj = uniCloud.importObject('ai', {
		customUI: true
	})

	const examples = [
		'介绍一下「毕节小摊边」',
		'毕节有什么好吃的推荐？',
		'附近哪里可以看花、逛公园？',
		'民族中学门口有家烤豆干很好吃'
	]

	const messages = ref([])
	const draft = ref('')
	const avatarPreview = ref(false)

	function previewAvatar() {
		avatarPreview.value = true
	}
	const sending = ref(false)
	const scrollInto = ref('')
	let seq = 0

	function nextId() {
		seq += 1
		return seq
	}

	function typeLabelOf(type) {
		return getTypeLabel(type)
	}

	function scrollToBottom() {
		scrollInto.value = ''
		nextTick(() => {
			if (messages.value.length) {
				scrollInto.value = 'msg-' + messages.value[messages.value.length - 1].id
			}
		})
	}

	function updateMsg(id, patch) {
		const idx = messages.value.findIndex(m => m.id === id)
		if (idx > -1) {
			messages.value[idx] = Object.assign({}, messages.value[idx], patch)
		}
	}

	// 构造多轮上下文：仅取有文本的 user 提问与 ai 回复，保留最近 8 条
	function buildHistory() {
		const list = []
		messages.value.forEach(m => {
			if (m.loading || m.error) return
			if (m.role === 'user' && m.text) {
				list.push({ role: 'user', content: m.text })
			} else if (m.role === 'ai' && m.reply) {
				list.push({ role: 'assistant', content: m.reply })
			}
		})
		return list.slice(-8)
	}

	// 打字机：非填表 / 推荐的纯聊天回复逐字输出，可中断
	const typing = ref(null) // 正在打字的 ai 消息 id
	let typeTimer = null
	let typeScrollTimer = null
	const TYPE_INTERVAL = 25
	const TYPE_STEP = 3

	function clearTypeTimer() {
		if (typeTimer) {
			clearInterval(typeTimer)
			typeTimer = null
		}
	}

	function scrollTyping() {
		if (typeScrollTimer) return
		typeScrollTimer = setTimeout(() => {
			typeScrollTimer = null
			scrollToBottom()
		}, 120)
	}

	function startTyping(msgId, fullText) {
		stopTyping()
		const idx = messages.value.findIndex(m => m.id === msgId)
		if (idx < 0) return
		messages.value[idx] = Object.assign({}, messages.value[idx], {
			reply: fullText,
			display: '',
			typing: true
		})
		typing.value = msgId
		let count = 0
		typeTimer = setInterval(() => {
			const j = messages.value.findIndex(m => m.id === msgId)
			if (j < 0) {
				stopTyping()
				return
			}
			count += TYPE_STEP
			messages.value[j] = Object.assign({}, messages.value[j], {
				display: fullText.slice(0, count)
			})
			scrollTyping()
			if (count >= fullText.length) {
				finishTyping(msgId)
			}
		}, TYPE_INTERVAL)
	}

	function finishTyping(msgId) {
		clearTypeTimer()
		const j = messages.value.findIndex(m => m.id === msgId)
		if (j > -1) {
			messages.value[j] = Object.assign({}, messages.value[j], {
				display: messages.value[j].reply,
				typing: false
			})
		}
		typing.value = null
		scrollToBottom()
	}

	// 中断：保留已输出内容，停止后续
	function stopTyping() {
		clearTypeTimer()
		if (typing.value != null) {
			const j = messages.value.findIndex(m => m.id === typing.value)
			if (j > -1) {
				messages.value[j] = Object.assign({}, messages.value[j], { typing: false })
			}
		}
		typing.value = null
	}

	function onAction() {
		if (typing.value != null) {
			stopTyping()
			return
		}
		if (sending.value) return
		send()
	}

	function sendText(text) {
		draft.value = text
		send()
	}

	async function send() {
		const text = draft.value.trim()
		if (!text || sending.value || typing.value != null) return
		const history = buildHistory()
		draft.value = ''
		sending.value = true

		messages.value.push({ id: nextId(), role: 'user', text })
		const aiId = nextId()
		messages.value.push({ id: aiId, role: 'ai', loading: true })
		scrollToBottom()

		try {
			await ensureLogin()
			const res = await aiObj.chat(text, getToken(), history)
			if (!res || res.code !== 0 || !res.data) {
				throw new Error((res && res.message) || '识别失败，请换个说法再试')
			}
			const data = res.data
			const patch = {
				loading: false,
				intent: data.intent,
				reply: data.reply || ''
			}
			if (data.intent === 'fill_form') {
				patch.form = Object.assign({}, data.form || {})
			} else if (data.intent === 'recommend') {
				patch.spots = Array.isArray(data.spots) ? data.spots : []
			}
			updateMsg(aiId, patch)
			// 非填表 / 推荐的纯聊天回复：打字机逐字输出
			if ((data.intent === 'chat' || data.intent === 'about') && patch.reply) {
				startTyping(aiId, patch.reply)
			}
		} catch (err) {
			updateMsg(aiId, { loading: false, error: (err && err.message) || 'AI 识别失败，请稍后重试' })
		} finally {
			sending.value = false
			scrollToBottom()
		}
	}

	function fillForm(result) {
		if (!result) return
		const name = (result.name || '').trim()
		const address = (result.address || '').trim()
		if (!name) {
			uni.showToast({ title: '缺少地点名称', icon: 'none' })
			return
		}
		if (!address) {
			uni.showToast({ title: '缺少地址', icon: 'none' })
			return
		}
		if (!isAdmin()) {
			uni.showToast({ title: '共创提交仅管理员可操作', icon: 'none' })
			return
		}
		uni.setStorageSync('contribute_prefill', {
			mode: 'new',
			name,
			type: result.type,
			address,
			longitude: result.longitude || '',
			latitude: result.latitude || '',
			remark: (result.remark || '').trim()
		})
		uni.navigateTo({
			url: '/pages/contribute/contribute'
		})
	}

	// 推荐地点点击：跳转到地图并打开该地点详情（复用 map 的 open_spot_id 机制）
	function openSpot(spot) {
		if (!spot || !spot._id) return
		uni.setStorageSync('open_spot_id', spot._id)
		uni.switchTab({
			url: '/pages/map/map'
		})
	}

	// 仅管理员可进入 AI 助手：非管理员直接无提示返回首页
	onLoad(async () => {
		if (!isAdmin()) {
			uni.switchTab({
				url: '/pages/map/map'
			})
			return
		}
		// 本地看似管理员，再向服务端复核，防止缓存误判
		try {
			await ensureLogin()
			await refreshAuthFlags().catch(() => {})
		} catch (e) {}
		if (!isAdmin()) {
			uni.switchTab({
				url: '/pages/map/map'
			})
		}
	})
</script>

<style lang="scss">
	.page {
		display: flex;
		flex-direction: column;
		height: 100vh;
		overflow: hidden;
		background-color: $bg-page;
	}

	.chat-scroll {
		flex: 1;
		height: 0;
		min-height: 0;
	}

	.chat-body {
		display: flex;
		flex-direction: column;
		padding: $space-md;
	}

	/* 空状态欢迎 */
	.welcome {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 60rpx 24rpx;
	}

	.welcome-avatar {
		width: 168rpx;
		height: 168rpx;
		border-radius: 38rpx;
		background-color: $bg-fill;
		box-shadow: 0 8rpx 24rpx rgba(0, 123, 139, 0.18);
	}

	.welcome-title {
		margin-top: 28rpx;
		font-size: $fs-lg;
		font-weight: 600;
		color: $text-main;
	}

	.welcome-desc {
		margin-top: 12rpx;
		font-size: $fs-sm;
		color: $text-secondary;
		text-align: center;
		line-height: 1.6;
	}

	.examples {
		width: 100%;
		margin-top: $space-lg;
	}

	.example {
		padding: 20rpx 24rpx;
		margin-bottom: $space-sm;
		font-size: $fs-sm;
		color: $text-regular;
		line-height: 1.5;
		background-color: $bg-card;
		border: 1rpx solid $border-color;
		border-radius: $radius-md;
		transition: background-color $duration-fast ease;

		&:active {
			background-color: $bg-fill-hover;
		}
	}

	/* 气泡 */
	.row {
		display: flex;
		align-items: flex-start;
		margin-bottom: $space-md;
	}

	.row.user {
		justify-content: flex-end;
	}

	.avatar {
		width: 72rpx;
		height: 72rpx;
		border-radius: 24rpx;
		flex-shrink: 0;
		margin-right: $space-sm;
		background-color: $bg-fill;
	}

	.avatar-mask {
		position: fixed;
		left: 0;
		top: 0;
		right: 0;
		bottom: 0;
		z-index: 2000;
		display: flex;
		align-items: center;
		justify-content: center;
		background-color: rgba(0, 0, 0, 0.7);
	}

	.avatar-preview-img {
		width: 560rpx;
		height: 560rpx;
		border-radius: 22%;
	}

	.bubble {
		max-width: 76%;
		padding: 20rpx 24rpx;
		font-size: $fs-md;
		line-height: 1.6;
		border-radius: $radius-md;
		word-break: break-all;
	}

	.bubble.user {
		color: #FFFFFF;
		background-color: $brand;
		border-top-right-radius: 6rpx;
	}

	.bubble.ai {
		max-width: 82%;
		color: $text-main;
		background-color: $bg-card;
		border: 1rpx solid $border-color;
		border-top-left-radius: 6rpx;
		box-shadow: $shadow-sm;
	}

	.bubble-text {
		display: block;
		font-size: $fs-md;
		line-height: 1.6;
	}

	.bubble-text .caret {
		color: $brand;
		animation: blink 1s infinite;
	}

	.bubble-text.error {
		color: $danger;
	}

	/* 思考中动画 */
	.typing {
		display: flex;
		align-items: center;
		height: 32rpx;
	}

	.dot {
		width: 12rpx;
		height: 12rpx;
		margin-right: 12rpx;
		border-radius: 50%;
		background-color: $text-placeholder;
		animation: blink 1.2s infinite ease-in-out;

		&:nth-child(2) {
			animation-delay: 0.2s;
		}

		&:nth-child(3) {
			margin-right: 0;
			animation-delay: 0.4s;
		}
	}

	@keyframes blink {
		0%, 100% {
			opacity: 0.3;
		}
		50% {
			opacity: 1;
		}
	}

	/* 识别结果卡片 */
	.lead {
		display: block;
		margin-top: 12rpx;
		font-size: $fs-sm;
		color: $text-secondary;
	}

	.info {
		margin-top: 12rpx;
	}

	.info-row {
		display: flex;
		padding: 8rpx 0;
		font-size: $fs-md;
		line-height: 1.5;
	}

	.info-key {
		width: 88rpx;
		flex-shrink: 0;
		color: $text-placeholder;
	}

	.info-val {
		flex: 1;
		color: $text-main;
	}

	.coord-tip {
		display: block;
		margin-top: 8rpx;
		font-size: $fs-xs;
		color: $warning;
		line-height: 1.5;
	}

	/* 推荐列表 */
	.rec-list {
		margin-top: 12rpx;
	}

	.rec-item {
		margin: 0 -8rpx;
		padding: 16rpx 8rpx;
		border-top: 1rpx solid $border-color;
		border-radius: $radius-sm;
		transition: background-color $duration-fast ease;

		&:first-child {
			padding-top: 4rpx;
			border-top: 0;
		}

		&:active {
			background-color: $bg-fill-hover;
		}
	}

	.rec-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.rec-name {
		flex: 1;
		font-size: $fs-md;
		font-weight: 600;
		color: $text-main;
	}

	.rec-type {
		flex-shrink: 0;
		margin-left: 12rpx;
		padding: 2rpx 14rpx;
		font-size: $fs-xs;
		border-radius: $radius-pill;
	}

	.rec-addr {
		display: block;
		margin-top: 6rpx;
		font-size: $fs-sm;
		color: $text-secondary;
	}

	.rec-remark {
		display: block;
		margin-top: 4rpx;
		font-size: $fs-xs;
		color: $text-placeholder;
		line-height: 1.5;
	}

	.fill-btn {
		height: 72rpx;
		line-height: 72rpx;
		margin-top: $space-md;
		font-size: $fs-sm;
		font-weight: 600;
		color: #FFFFFF;
		background-color: $brand;
		border-radius: $radius-pill;
		transition: opacity $duration-fast ease;

		&:active {
			opacity: 0.9;
		}
	}

	/* 底部输入 */
	.input-bar {
		padding: 16rpx $space-md;
		padding-bottom: calc(16rpx + constant(safe-area-inset-bottom));
		padding-bottom: calc(16rpx + env(safe-area-inset-bottom));
		background-color: $bg-card;
		border-top: 1rpx solid $border-color;
		flex-shrink: 0;
	}

	.input-wrap {
		display: flex;
		align-items: center;
		width: 100%;
		box-sizing: border-box;
		padding: 6rpx 16rpx 6rpx 24rpx;
		background-color: $bg-fill;
		border-radius: 999rpx;
	}

	.chat-input {
		flex: 1;
		min-height: 36rpx;
		max-height: 200rpx;
		padding: 4rpx 0;
		font-size: $fs-md;
		line-height: 1.5;
		color: $text-main;
		background-color: transparent;
	}

	.send-icon {
		flex-shrink: 0;
		width: 56rpx;
		height: 56rpx;
		margin-left: 12rpx;
		display: flex;
		align-items: center;
		justify-content: center;
		background-color: $brand;
		border-radius: 50%;
		transition: opacity $duration-fast ease;

		&:active {
			opacity: 0.9;
		}
	}

	.send-icon.disabled {
		opacity: 0.4;
	}

	.send-icon-img {
		width: 32rpx;
		height: 32rpx;
		filter: brightness(0) invert(1);
	}
</style>
