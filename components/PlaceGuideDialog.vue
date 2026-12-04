<template>
	<view v-if="visible" class="guide-mask" @click="$emit('close')">
		<view class="guide-card" @click.stop>
			<view class="guide-head">
				<text class="guide-title">关于「毕节小摊边」</text>
				<view v-if="showHistory" class="guide-history" @click.stop="$emit('history')">
					<app-icon icon="history" :width="36" :height="36" color="inherit" :custom-style="{ display: 'block', filter: 'brightness(0) opacity(0.55)' }" />
				</view>
			</view>
			<scroll-view class="guide-body" scroll-y>
				<text class="guide-p">毕节小摊边专注收集「毕节本地、有特色、主流地图未收录」的地点，为大家发现身边的好去处。</text>
				<text class="guide-p">欢迎添加：</text>
				<view class="guide-item">
					<text class="guide-num">1</text>
					<text class="guide-text">主流地图未收录的地点：如路边小摊、未被标注的便民设施等。</text>
				</view>
				<view class="guide-item">
					<text class="guide-num">2</text>
					<text class="guide-text">具有本地特色的餐馆、景点等，或是非常推荐的好去处。</text>
				</view>
				<view class="guide-item">
					<text class="guide-num">3</text>
					<text class="guide-text">全国连锁门店（连锁快餐、便利店等）通常无需添加。</text>
				</view>
				<text class="guide-p">感谢每一位共创毕节生活地图的用户！</text>
			</scroll-view>
			<view v-if="showHideOption" class="guide-hide" @click="$emit('toggle-hide')">
				<view class="guide-check" :class="{ 'guide-check-on': hideChecked }"></view>
				<text class="guide-hide-text">7天内不再展示</text>
			</view>
			<button class="guide-btn" @click="$emit('close')">我知道了</button>
		</view>
	</view>
</template>

<script setup>
import AppIcon from '@/components/AppIcon.vue'

defineProps({
	visible: { type: Boolean, default: false },
	showHideOption: { type: Boolean, default: false },
	hideChecked: { type: Boolean, default: false },
	// 标题右侧是否显示「查看更新日志」入口
	showHistory: { type: Boolean, default: false }
})
defineEmits(['close', 'toggle-hide', 'history'])
</script>

<style lang="scss" scoped>
	.guide-mask {
		position: fixed;
		left: 0;
		top: 0;
		right: 0;
		bottom: 0;
		background-color: rgba(32, 33, 36, 0.5);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 999;
		padding: 0 48rpx;
		box-sizing: border-box;
	}

	.guide-card {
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

	.guide-head {
		position: relative;
		flex-shrink: 0;
	}

	.guide-title {
		display: block;
		font-size: 34rpx;
		font-weight: 700;
		color: #202124;
		text-align: center;
	}

	.guide-history {
		position: absolute;
		right: -6rpx;
		top: 50%;
		transform: translateY(-50%);
		padding: 4rpx;
	}

	.guide-body {
		flex: 1;
		min-height: 0;
		max-height: 56vh;
		margin-top: 24rpx;
	}

	.guide-p {
		display: block;
		font-size: 26rpx;
		color: #3C4043;
		line-height: 1.6;
		margin-bottom: 12rpx;
	}

	.guide-item {
		display: flex;
		align-items: flex-start;
		margin-bottom: 12rpx;
	}

	.guide-num {
		width: 34rpx;
		height: 34rpx;
		line-height: 34rpx;
		flex-shrink: 0;
		margin-top: 4rpx;
		margin-right: 12rpx;
		text-align: center;
		font-size: 22rpx;
		color: #FFFFFF;
		background-color: $brand;
		border-radius: 50%;
	}

	.guide-text {
		flex: 1;
		font-size: 26rpx;
		color: #3C4043;
		line-height: 1.6;
	}

	.guide-hide {
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		margin-top: 24rpx;
	}

	.guide-check {
		width: 30rpx;
		height: 30rpx;
		margin-right: 12rpx;
		border: 2rpx solid #C0C4CC;
		border-radius: 6rpx;
		box-sizing: border-box;
		position: relative;
	}

	.guide-check-on {
		background-color: $brand;
		border-color: $brand;

		&::after {
			content: '';
			position: absolute;
			left: 8rpx;
			top: 3rpx;
			width: 8rpx;
			height: 14rpx;
			border: solid #FFFFFF;
			border-width: 0 3rpx 3rpx 0;
			transform: rotate(45deg);
		}
	}

	.guide-hide-text {
		font-size: 24rpx;
		color: #5F6368;
	}

	.guide-btn {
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

	.guide-btn::after {
		border: none;
	}
</style>
