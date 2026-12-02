<template>
	<view class="page">
		<scroll-view class="scroll" scroll-y :lower-threshold="120" @scrolltolower="loadMore">
			<view v-if="loading && !items.length" class="state">
				<AppLoading text="加载中..." />
			</view>
			<view v-else-if="!items.length" class="state">
				<text class="state-emoji">📭</text>
				<text class="state-text">还没有地点</text>
			</view>
			<view v-else class="waterfall">
				<view v-for="(col, ci) in columns" :key="ci" class="column">
					<view v-for="spot in col" :key="spot._id" class="card" @click="openSpot(spot)">
						<image class="card-img" :src="imgOf(spot)" mode="widthFix" lazy-load />
						<view class="card-body">
							<text class="card-title">{{ spot.name }}</text>
							<text v-if="spot.address" class="card-addr">{{ spot.address }}</text>
							<view class="card-meta">
								<text class="card-type" :style="{ color: getTypeColor(spot.type), backgroundColor: getTypeBg(spot.type) }">{{ typeText(spot.type) }}</text>
								<text v-if="ratingOf(spot)" class="card-rating">★ {{ ratingOf(spot) }}</text>
							</view>
						</view>
					</view>
				</view>
			</view>
			<view v-if="items.length" class="foot">
				<AppLoading v-if="loadingMore" compact text="加载中..." />
				<text v-else-if="!hasMore" class="foot-text">已经到底啦</text>
			</view>
		</scroll-view>
	</view>
</template>

<script setup>
	import { ref, computed } from 'vue'
	import { onShow } from '@dcloudio/uni-app'
	import { getTypeLabel, getTypeColor, getTypeBg } from '@/utils/placeTypes.js'
	import AppLoading from '@/components/AppLoading.vue'

	const spotsObj = uniCloud.importObject('spots', {
		customUI: true
	})

	const CHUNK = 30
	const MAX = 300
	const items = ref([])      // 当前展示的卡片
	const allItems = ref([])   // 全部地点（已打乱）
	const hasMore = ref(true)
	const loading = ref(false)
	const loadingMore = ref(false)
	let loadedOnce = false

	// 两列瀑布流（交替分配，配合 widthFix 图片形成高低错落）
	const columns = computed(() => {
		const left = []
		const right = []
		items.value.forEach((spot, i) => {
			if (i % 2 === 0) left.push(spot)
			else right.push(spot)
		})
		return [left, right]
	})

	function typeText(type) {
		return getTypeLabel(type)
	}

	function imgOf(spot) {
		if (!spot) return '/static/img/default_spot.png'
		if (spot.thumb) return spot.thumb
		if (Array.isArray(spot.image_urls) && spot.image_urls.length) return spot.image_urls[0]
		return '/static/img/default_spot.png'
	}

	function ratingOf(spot) {
		return spot && spot.rating ? spot.rating : ''
	}

	// Fisher-Yates 洗牌（随机顺序）
	function shuffle(list) {
		for (let i = list.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1))
			const t = list[i]
			list[i] = list[j]
			list[j] = t
		}
		return list
	}

	// 拉取全部已通过审核的地点（最多 MAX 条）
	async function fetchAll() {
		const first = await spotsObj.getList({
			status: 'approved',
			withRating: true,
			page: 1,
			pageSize: 100
		})
		let list = (first && first.list) || []
		const total = (first && first.total) || list.length
		let p = 1
		while (list.length < total && list.length < MAX) {
			p += 1
			const res = await spotsObj.getList({
				status: 'approved',
				withRating: true,
				page: p,
				pageSize: 100
			})
			const batch = (res && res.list) || []
			if (!batch.length) break
			list = list.concat(batch)
		}
		return list.slice(0, MAX)
	}

	async function loadFirst() {
		if (loading.value) return
		loading.value = true
		try {
			const list = await fetchAll()
			shuffle(list)
			allItems.value = list
			items.value = list.slice(0, CHUNK)
			hasMore.value = items.value.length < list.length
		} catch (e) {
			allItems.value = []
			items.value = []
			hasMore.value = false
		} finally {
			loading.value = false
		}
	}

	// 本地分块继续展示（不再请求网络）
	function loadMore() {
		if (loading.value || loadingMore.value || !hasMore.value) return
		loadingMore.value = true
		const start = items.value.length
		const next = allItems.value.slice(start, start + CHUNK)
		if (next.length) {
			items.value = items.value.concat(next)
		}
		hasMore.value = items.value.length < allItems.value.length
		loadingMore.value = false
	}

	// 点击卡片：切到地图 tab 并打开该地点详情（复用地图页的 open_spot_id 逻辑）
	function openSpot(spot) {
		if (!spot || !spot._id) return
		try {
			uni.setStorageSync('open_spot_id', spot._id)
		} catch (e) {}
		uni.showLoading({
			title: '加载中...',
			mask: true
		})
		uni.switchTab({
			url: '/pages/map/map'
		})
	}

	onShow(() => {
		if (!loadedOnce) {
			loadedOnce = true
			loadFirst()
		}
	})
</script>

<style lang="scss" scoped>
	.page {
		height: 100vh;
		display: flex;
		flex-direction: column;
		background-color: $bg-page;
	}

	.scroll {
		flex: 1;
		height: 0;
		min-height: 0;
	}

	.state {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		padding: 200rpx 0;
	}

	.state-emoji {
		font-size: 72rpx;
		opacity: 0.4;
		margin-bottom: 24rpx;
	}

	.state-text {
		font-size: 28rpx;
		color: $text-secondary;
	}

	.waterfall {
		display: flex;
		align-items: flex-start;
		gap: 12rpx;
		padding: 16rpx;
	}

	.column {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 12rpx;
	}

	.card {
		background-color: $bg-card;
		border-radius: 20rpx;
		overflow: hidden;
		box-shadow: $shadow-card;
		transition: transform $duration-fast ease;

		&:active {
			transform: scale(0.98);
		}
	}

	.card-img {
		display: block;
		width: 100%;
		background-color: $bg-fill;
	}

	.card-body {
		padding: 14rpx 16rpx 18rpx;
	}

	.card-title {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		overflow: hidden;
		font-size: 28rpx;
		font-weight: 600;
		color: $text-main;
		line-height: 1.4;
	}

	.card-addr {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 1;
		overflow: hidden;
		margin-top: 8rpx;
		font-size: 22rpx;
		color: $text-secondary;
	}

	.card-meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 12rpx;
	}

	.card-type {
		font-size: 22rpx;
		padding: 4rpx 14rpx;
		border-radius: 100rpx;
	}

	.card-rating {
		font-size: 22rpx;
		color: #FBBC04;
	}

	.foot {
		padding: 24rpx 0 40rpx;
		text-align: center;
	}

	.foot-text {
		font-size: 24rpx;
		color: $text-disabled;
	}
</style>
