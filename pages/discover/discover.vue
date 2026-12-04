<template>
	<view class="page">
		<view class="top-bar">
			<view class="filter-btn" @click="openFilter">
				<app-icon icon="tune" :width="30" :height="30" color="inherit" :custom-style="{ display: 'block' }" />
				<text class="filter-btn-text">{{ currentCategoryLabel }}</text>
			</view>
			<view class="eat-btn" @click="rollFood">
				<app-icon icon="casino" :width="30" :height="30" color="inherit" :custom-style="{ display: 'block', filter: 'brightness(0) invert(1)' }" />
				<text class="eat-btn-text">吃啥儿</text>
			</view>
		</view>

		<scroll-view class="scroll" scroll-y :lower-threshold="120" :scroll-into-view="scrollIntoView" scroll-with-animation @scroll="onPageScroll" @scrolltolower="loadMore">
			<view id="discoverTop"></view>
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
								<view class="card-meta-right">
									<text v-if="distanceText(spot)" class="card-distance">{{ distanceText(spot) }}</text>
									<text v-if="ratingOf(spot)" class="card-rating">★ {{ ratingOf(spot) }}</text>
								</view>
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

		<view v-if="showBackTop" class="back-top" @click.stop="scrollToTop">
			<app-icon icon="top" :width="32" :height="32" color="inherit" :custom-style="{ display: 'block' }" />
		</view>

		<!-- 吃啥儿：随机一个美食 -->
		<view v-if="foodResult" class="food-mask" @click="closeFood">
			<view class="food-card" @click.stop>
				<image class="food-img" :src="imgOf(foodResult)" mode="aspectFill" />
				<view class="food-body">
					<text class="food-name">{{ foodResult.name }}</text>
					<text v-if="foodResult.address" class="food-addr">{{ foodResult.address }}</text>
					<view class="food-meta">
						<text v-if="distanceText(foodResult)" class="food-distance">{{ distanceText(foodResult) }}</text>
						<text v-if="ratingOf(foodResult)" class="food-rating">★ {{ ratingOf(foodResult) }}</text>
					</view>
				</view>
				<view class="food-actions">
					<view class="food-btn food-btn-ghost" @click="rollFood">换一个</view>
					<view class="food-btn food-btn-primary" @click="goFood">去看看</view>
				</view>
			</view>
		</view>

		<!-- 类别筛选 -->
		<view v-if="showFilter" class="filter-mask" @click="closeFilter">
			<view class="filter-sheet" @click.stop>
				<text class="filter-head">筛选类别</text>
				<view class="filter-options">
					<view
						v-for="c in categories"
						:key="c.value"
						class="filter-option"
						:class="{ 'filter-option-active': category === c.value }"
						@click="chooseCategory(c.value)"
					>
						<text class="filter-option-text">{{ c.label }}</text>
						<text v-if="category === c.value" class="filter-option-check">✓</text>
					</view>
				</view>
			</view>
		</view>
	</view>
</template>

<script setup>
	import { ref, computed, nextTick } from 'vue'
	import { onShow } from '@dcloudio/uni-app'
	import { getTypeLabel, getTypeColor, getTypeBg, getMapCategories } from '@/utils/placeTypes.js'
	import { distanceMeters, formatDistance } from '@/utils/geo.js'
	import AppLoading from '@/components/AppLoading.vue'
	import AppIcon from '@/components/AppIcon.vue'

	const spotsObj = uniCloud.importObject('spots', {
		customUI: true
	})

	const CHUNK = 30
	const MAX = 300
	const items = ref([])        // 当前展示的卡片
	const allItems = ref([])     // 全部地点
	const currentList = ref([])  // 当前类别过滤并打乱后的完整列表（用于分块）
	const hasMore = ref(true)
	const loading = ref(false)
	const loadingMore = ref(false)
	let loadedOnce = false

	// 类别筛选
	const categories = [{ label: '全部', value: 'all' }, ...getMapCategories()]
	const category = ref('all')
	const showFilter = ref(false)
	const currentCategoryLabel = computed(() => {
		const found = categories.find(c => c.value === category.value)
		return found ? found.label : '筛选'
	})
	function openFilter() {
		showFilter.value = true
	}
	function closeFilter() {
		showFilter.value = false
	}
	function chooseCategory(value) {
		showFilter.value = false
		switchCategory(value)
	}

	// 用户位置（用于距离展示）
	const userLocation = ref(null)
	let located = false

	// 回到顶部
	const scrollIntoView = ref('')
	const showBackTop = ref(false)
	function onPageScroll(e) {
		const top = (e && e.detail && Number(e.detail.scrollTop)) || 0
		showBackTop.value = top > 300
	}
	function scrollToTop() {
		scrollIntoView.value = ''
		nextTick(() => {
			scrollIntoView.value = 'discoverTop'
		})
	}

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

	// 按当前类别过滤 + 打乱 + 取首块展示
	function buildList() {
		let list = allItems.value || []
		if (category.value !== 'all') {
			list = list.filter(s => (s && (s.type || 'other')) === category.value)
		}
		const filtered = shuffle(list.slice())
		currentList.value = filtered
		items.value = filtered.slice(0, CHUNK)
		hasMore.value = items.value.length < filtered.length
	}

	function switchCategory(value) {
		if (category.value === value) return
		category.value = value
		buildList()
		scrollToTop()
	}

	async function loadFirst() {
		if (loading.value) return
		loading.value = true
		try {
			const list = await fetchAll()
			allItems.value = list
			buildList()
		} catch (e) {
			allItems.value = []
			currentList.value = []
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
		const next = currentList.value.slice(start, start + CHUNK)
		if (next.length) {
			items.value = items.value.concat(next)
		}
		hasMore.value = items.value.length < currentList.value.length
		loadingMore.value = false
	}

	// 距离文案（无定位或不合法坐标则不显示）
	function distanceText(spot) {
		const loc = userLocation.value
		if (!loc || !spot) return ''
		const lat = Number(spot.latitude)
		const lng = Number(spot.longitude)
		if (!Number.isFinite(lat) || !Number.isFinite(lng)) return ''
		const d = distanceMeters(loc.latitude, loc.longitude, lat, lng)
		return Number.isFinite(d) ? formatDistance(d) : ''
	}

	// 获取用户位置用于距离展示（失败静默）
	function fetchLocation() {
		if (located) return
		uni.getLocation({
			type: 'gcj02',
			success: (res) => {
				const lat = Number(res.latitude)
				const lng = Number(res.longitude)
				if (Number.isFinite(lat) && Number.isFinite(lng)) {
					userLocation.value = { latitude: lat, longitude: lng }
				}
				located = true
			},
			fail: () => {
				// 无权限或失败则本次会话不再尝试，距离不展示
				located = true
			}
		})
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

	// 吃啥儿：随机选择一个美食并弹出结果
	const foodResult = ref(null)
	function rollFood() {
		const foods = (allItems.value || []).filter(s => s && s.type === 'food')
		if (!foods.length) {
			uni.showToast({
				title: '暂无美食地点',
				icon: 'none'
			})
			return
		}
		let pick = foods[Math.floor(Math.random() * foods.length)]
		// 有多个时避免和上一轮重复
		if (foodResult.value && foods.length > 1 && pick._id === foodResult.value._id) {
			pick = foods[(foods.indexOf(pick) + 1) % foods.length]
		}
		foodResult.value = pick
	}
	function closeFood() {
		foodResult.value = null
	}
	function goFood() {
		const pick = foodResult.value
		foodResult.value = null
		openSpot(pick)
	}

	onShow(() => {
		fetchLocation()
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

	/* 顶部：吃啥儿 + 筛选 */
	.top-bar {
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 100rpx;
		padding: 0 20rpx;
		background-color: $bg-card;
		border-bottom: 1rpx solid $border-color;
	}

	.eat-btn {
		display: flex;
		align-items: center;
		gap: 8rpx;
		height: 64rpx;
		padding: 0 24rpx;
		border-radius: 999rpx;
		background-color: $brand;
	}

	.eat-btn-text {
		font-size: 26rpx;
		font-weight: 600;
		color: #FFFFFF;
	}

	.filter-btn {
		display: flex;
		align-items: center;
		gap: 8rpx;
		height: 64rpx;
		padding: 0 24rpx;
		border-radius: 999rpx;
		background-color: $brand-soft;
	}

	.filter-btn-text {
		font-size: 26rpx;
		color: $brand;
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

	.card-meta-right {
		display: flex;
		align-items: center;
		gap: 12rpx;
	}

	.card-distance {
		font-size: 22rpx;
		color: $text-secondary;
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

	.back-top {
		position: fixed;
		right: 24rpx;
		bottom: 48rpx;
		z-index: 50;
		width: 72rpx;
		height: 72rpx;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.96);
		box-shadow: 0 2rpx 10rpx rgba(0, 0, 0, 0.18);
	}

	/* 吃啥儿结果弹窗 */
	.food-mask {
		position: fixed;
		left: 0;
		top: 0;
		right: 0;
		bottom: 0;
		z-index: 80;
		display: flex;
		align-items: center;
		justify-content: center;
		background-color: rgba(17, 24, 39, 0.55);
	}

	.food-card {
		width: 560rpx;
		background-color: $bg-card;
		border-radius: 24rpx;
		overflow: hidden;
		box-shadow: $shadow-float;
	}

	.food-img {
		display: block;
		width: 100%;
		height: 320rpx;
		background-color: $bg-fill;
	}

	.food-body {
		padding: 24rpx 28rpx 8rpx;
	}

	.food-name {
		display: block;
		font-size: 34rpx;
		font-weight: 700;
		color: $text-main;
		line-height: 1.3;
	}

	.food-addr {
		display: block;
		margin-top: 8rpx;
		font-size: 24rpx;
		color: $text-secondary;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.food-meta {
		display: flex;
		align-items: center;
		gap: 16rpx;
		margin-top: 10rpx;
	}

	.food-distance {
		font-size: 24rpx;
		color: $text-secondary;
	}

	.food-rating {
		font-size: 24rpx;
		color: #FBBC04;
	}

	.food-actions {
		display: flex;
		gap: 16rpx;
		padding: 20rpx 28rpx 28rpx;
	}

	.food-btn {
		flex: 1;
		height: 76rpx;
		line-height: 76rpx;
		text-align: center;
		border-radius: 999rpx;
		font-size: 28rpx;
		font-weight: 600;
	}

	.food-btn-ghost {
		color: $text-secondary;
		background-color: $bg-fill;
	}

	.food-btn-primary {
		color: #FFFFFF;
		background-color: $brand;
	}

	/* 类别筛选面板 */
	.filter-mask {
		position: fixed;
		left: 0;
		top: 0;
		right: 0;
		bottom: 0;
		z-index: 80;
		display: flex;
		align-items: flex-start;
		background-color: transparent;
	}

	.filter-sheet {
		width: 100%;
		margin-top: 100rpx;
		background-color: $bg-card;
		border-radius: 0 0 28rpx 28rpx;
		padding: 24rpx 28rpx 28rpx;
		box-sizing: border-box;
		box-shadow: 0 8rpx 20rpx rgba(0, 0, 0, 0.12);
	}

	.filter-head {
		display: block;
		font-size: 30rpx;
		font-weight: 700;
		color: $text-main;
		margin-bottom: 16rpx;
	}

	.filter-options {
		display: flex;
		flex-wrap: wrap;
		gap: 16rpx;
	}

	.filter-option {
		display: flex;
		align-items: center;
		gap: 8rpx;
		padding: 12rpx 20rpx;
		border-radius: 999rpx;
		background-color: $bg-fill;
	}

	.filter-option-active {
		background-color: $brand;
	}

	.filter-option-text {
		font-size: 26rpx;
		color: $text-secondary;
	}

	.filter-option-active .filter-option-text {
		color: #FFFFFF;
	}

	.filter-option-check {
		font-size: 24rpx;
		color: #FFFFFF;
	}

	.filter-reset {
		margin-top: 24rpx;
		text-align: center;
		font-size: 26rpx;
		color: $brand;
	}
</style>
