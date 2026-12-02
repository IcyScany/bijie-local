<template>
	<view v-if="visible" class="log-mask" @click="$emit('close')">
		<view class="log-card" @click.stop>
			<text class="log-title">更新日志 · v{{ version }}</text>
			<scroll-view class="log-body" scroll-y>
				<view v-for="(item, i) in items" :key="i" class="log-item">
					<text class="log-dot">•</text>
					<text class="log-text">{{ item }}</text>
				</view>
			</scroll-view>
			<button class="log-btn" @click="$emit('close')">我知道了</button>
		</view>
	</view>
</template>

<script setup>
	import { APP_VERSION, UPDATE_LOG } from '@/utils/version.js'

	defineProps({
		visible: {
			type: Boolean,
			default: false
		}
	})
	defineEmits(['close'])

	const version = APP_VERSION
	const items = UPDATE_LOG
</script>

<style lang="scss" scoped>
	.log-mask {
		position: fixed;
		left: 0;
		top: 0;
		right: 0;
		bottom: 0;
		background-color: rgba(32, 33, 36, 0.5);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 1000;
		padding: 0 48rpx;
		box-sizing: border-box;
	}

	.log-card {
		width: 100%;
		max-height: 82vh;
		display: flex;
		flex-direction: column;
		background-color: #FFFFFF;
		border-radius: 24rpx;
		padding: 40rpx 36rpx 32rpx;
		box-sizing: border-box;
		box-shadow: 0 12rpx 40rpx rgba(0, 0, 0, 0.2);
	}

	.log-title {
		flex-shrink: 0;
		font-size: 34rpx;
		font-weight: 700;
		color: #202124;
		text-align: center;
	}

	.log-body {
		flex: 1;
		min-height: 0;
		max-height: 56vh;
		margin-top: 24rpx;
	}

	.log-item {
		display: flex;
		align-items: flex-start;
		margin-bottom: 16rpx;
	}

	.log-dot {
		flex-shrink: 0;
		width: 28rpx;
		font-size: 30rpx;
		line-height: 1.5;
		color: $brand;
	}

	.log-text {
		flex: 1;
		font-size: 26rpx;
		color: #3C4043;
		line-height: 1.55;
	}

	.log-btn {
		flex-shrink: 0;
		margin-top: 28rpx;
		width: 100%;
		height: 84rpx;
		line-height: 84rpx;
		padding: 0;
		font-size: 30rpx;
		color: #FFFFFF;
		background-color: $brand;
		border-radius: $radius-pill;
	}

	.log-btn::after {
		border: none;
	}
</style>
