<template>
	<view v-if="visible" class="pfs-mask" @click="onSkip">
		<view class="pfs-card" @click.stop>
			<text class="pfs-title">完善你的资料</text>
			<text class="pfs-sub">直接使用微信头像和昵称，让共创记录更清晰</text>

			<button class="pfs-avatar-btn" open-type="chooseAvatar" @chooseavatar="onChooseAvatar">
				<image v-if="avatarUrl" class="pfs-avatar-img" :src="avatarUrl" mode="aspectFill" />
				<view v-else class="pfs-avatar-placeholder">{{ avatarText }}</view>
			</button>
			<text class="pfs-avatar-tip">点击使用微信头像</text>

			<input
				id="profileSetupNickname"
				class="pfs-nickname"
				type="nickname"
				v-model="nickname"
				:focus="nicknameFocus"
				placeholder="使用微信昵称"
				@blur="onNicknameChange"
				@change="onNicknameChange"
			/>

			<button class="pfs-save" :disabled="saving" @click="saveProfile">{{ saving ? '保存中...' : '保存' }}</button>
			<text class="pfs-skip" @click="onSkip">暂不设置</text>
		</view>
	</view>
</template>

<script setup>
	import { ref, computed, watch, nextTick, getCurrentInstance } from 'vue'
	import { ensureLogin, getUserInfo, getToken } from '@/utils/auth.js'
	import { compressImage, getFileSize, MAX_IMAGE_SIZE } from '@/utils/image.js'
	import { resolveCloudFile } from '@/utils/cloudFile.js'

	const props = defineProps({
		visible: {
			type: Boolean,
			default: false
		}
	})
	const emit = defineEmits(['close', 'saved'])

	const instance = getCurrentInstance()
	const nickname = ref('')
	const avatarUrl = ref('')
	const avatarChanged = ref(false)
	const saving = ref(false)
	// 自动聚焦昵称输入框：打开弹窗即唤起微信昵称建议，省去用户再点一次输入框
	const nicknameFocus = ref(false)

	const avatarText = computed(() => (nickname.value ? nickname.value.charAt(0) : '头'))

	watch(() => props.visible, (v) => {
		if (v) {
			initFromUser()
			nicknameFocus.value = false
			nextTick(() => {
				nicknameFocus.value = true
			})
		} else {
			nicknameFocus.value = false
		}
	})

	// 打开时回填已有资料（默认昵称「用户xxxx」视为未设置，留空让用户点选微信昵称）
	async function initFromUser() {
		avatarChanged.value = false
		saving.value = false
		const info = getUserInfo()
		const name = String(info.nickname || '')
		nickname.value = /^用户/.test(name) ? '' : name
		avatarUrl.value = ''
		const avatar = info.avatar || ''
		if (avatar) {
			if (avatar.indexOf('cloud://') === 0) {
				try {
					avatarUrl.value = (await resolveCloudFile(avatar)) || ''
				} catch (e) {
					avatarUrl.value = ''
				}
			} else {
				avatarUrl.value = avatar
			}
		}
	}

	function onChooseAvatar(e) {
		const url = e.detail && e.detail.avatarUrl
		if (url) {
			avatarUrl.value = url
			avatarChanged.value = true
		}
	}

	// 微信「使用微信昵称」通过 blur/change 回填，手动同步到输入值
	function onNicknameChange(e) {
		if (e && e.detail && e.detail.value !== undefined) {
			nickname.value = e.detail.value
		}
	}

	// 兜底：直接读取输入框当前真实值，应对回填事件未同步
	function readNicknameFromInput() {
		return new Promise((resolve) => {
			uni.createSelectorQuery()
				.in(instance.proxy)
				.select('#profileSetupNickname')
				.fields({ properties: ['value'] }, (res) => {
					resolve(res && res.value ? String(res.value) : '')
				})
				.exec()
		})
	}

	async function saveProfile() {
		const inputValue = await readNicknameFromInput()
		const name = String(inputValue || nickname.value || '').trim()
		if (!name) {
			uni.showToast({
				title: '请输入昵称',
				icon: 'none'
			})
			return
		}

		try {
			await ensureLogin()
		} catch (e) {
			uni.showToast({
				title: (e && e.message) || '登录失败，请稍后重试',
				icon: 'none'
			})
			return
		}

		saving.value = true
		let avatar = ''
		let size = 0
		let filePath = ''
		let ext = ''
		let cloudPath = ''
		let uploadRes = null
		let payload = null
		let res = null
		let result = null
		let prev = null
		try {
			if (avatarChanged.value && avatarUrl.value) {
				size = await getFileSize(avatarUrl.value)
				if (size > MAX_IMAGE_SIZE) {
					uni.showToast({
						title: '头像图片不能超过 6MB',
						icon: 'none'
					})
					return
				}
				filePath = await compressImage(avatarUrl.value)
				ext = (filePath.split('.').pop() || 'png').split('?')[0]
				cloudPath = 'avatars/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext
				uploadRes = await uniCloud.uploadFile({
					filePath,
					cloudPath
				})
				avatar = uploadRes.fileID
			}

			payload = {
				action: 'updateProfile',
				token: getToken(),
				nickname: name
			}
			if (avatar) {
				payload.avatar = avatar
			}

			res = await uniCloud.callFunction({
				name: 'user-auth',
				data: payload
			})
			result = res.result || {}
			if (result.code !== 0) {
				throw new Error(result.message || '保存失败')
			}

			// 未更换头像时保留原头像，避免把临时链接写回本地缓存
			prev = getUserInfo()
			uni.setStorageSync('user_info', {
				nickname: name,
				avatar: avatar || prev.avatar || ''
			})
			emit('saved')
			emit('close')
			uni.showToast({
				title: '已保存',
				icon: 'success'
			})
		} catch (err) {
			uni.showToast({
				title: (err && err.message) || '保存失败',
				icon: 'none'
			})
		} finally {
			saving.value = false
		}
	}

	function onSkip() {
		if (saving.value) return
		emit('close')
	}
</script>

<style lang="scss" scoped>
	.pfs-mask {
		position: fixed;
		left: 0;
		top: 0;
		right: 0;
		bottom: 0;
		background-color: rgba(17, 24, 39, 0.6);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 200;
		animation: fadeIn 0.2s ease;
	}

	.pfs-card {
		width: 620rpx;
		background-color: $bg-card;
		border-radius: $radius-xl;
		padding: 52rpx 44rpx 44rpx;
		display: flex;
		flex-direction: column;
		align-items: center;
		box-sizing: border-box;
		box-shadow: $shadow-float;
		animation: fadeIn 0.3s ease;
	}

	.pfs-title {
		font-size: 36rpx;
		font-weight: 700;
		color: $text-main;
	}

	.pfs-sub {
		margin-top: 12rpx;
		font-size: $fs-sm;
		color: $text-secondary;
		text-align: center;
		line-height: 1.5;
	}

	.pfs-avatar-btn {
		width: 144rpx;
		height: 144rpx;
		margin: $space-lg 0 0;
		padding: 0;
		border-radius: 50%;
		background-color: $bg-fill;
		overflow: hidden;
		line-height: normal;
		transition: all $duration-fast ease;

		&::after {
			border: none;
		}

		&:active {
			transform: scale(0.95);
		}
	}

	.pfs-avatar-img {
		width: 144rpx;
		height: 144rpx;
	}

	.pfs-avatar-placeholder {
		width: 144rpx;
		height: 144rpx;
		line-height: 144rpx;
		text-align: center;
		font-size: 52rpx;
		color: $text-inverse;
		background-image: $brand-gradient;
	}

	.pfs-avatar-tip {
		margin-top: 12rpx;
		font-size: $fs-xs;
		color: $text-secondary;
	}

	.pfs-nickname {
		width: 100%;
		height: 88rpx;
		box-sizing: border-box;
		margin-top: $space-md;
		padding: 0 $space-md;
		font-size: $fs-lg;
		text-align: center;
		background-color: $bg-fill;
		border-radius: $radius-md;
		transition: all $duration-fast ease;

		&:focus {
			background-color: $bg-fill-hover;
		}
	}

	.pfs-save {
		width: 100%;
		margin-top: $space-lg;
		padding: 0;
		font-size: $fs-lg;
		font-weight: 600;
		color: $text-inverse;
		background-image: $brand-gradient;
		box-shadow: $brand-shadow;
		border-radius: $radius-pill;

		&::after {
			border: none;
		}
	}

	.pfs-skip {
		margin-top: $space-md;
		font-size: $fs-sm;
		color: $text-secondary;
	}
</style>
