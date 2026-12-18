<template>
	<view class="gm-map-topbar-host">
		<!-- 搜索框 -->
		<view class="gm-search-wrap">
			<view class="gm-search" @click="enterSearch">
				<app-icon class="gm-search-leading" icon="exploreNearby" color="inherit" width="50rpx" height="50rpx" :custom-style="{ display: 'block', alignSelf: 'center', marginLeft: '-4rpx', filter: 'brightness(0.4)' }" />
				<input
					class="gm-search-input"
					placeholder="在此处搜索"
					:value="keyword"
					:focus="mainFocus"
					@input="onInput"
					@focus="enterSearch"
					@confirm="onConfirm"
				/>
				<view v-if="trimmedKeyword" class="gm-search-trailing" @click.stop="clearKeyword">
					<app-icon icon="cancel" color="inherit" width="44rpx" height="44rpx" :custom-style="{ display: 'block', alignSelf: 'center', filter: 'brightness(0.4)' }" />
				</view>
				<app-icon v-else class="gm-search-trailing" icon="search" color="inherit" width="44rpx" height="44rpx" :custom-style="{ display: 'block', alignSelf: 'center', filter: 'brightness(0.4)' }" />
			</view>
		</view>

		<!-- 分类过滤（横向滚动、区域 100% 宽、仅左侧留一点 padding） -->
		<scroll-view scroll-x :show-scrollbar="false" style="white-space: nowrap;">
			<view class="gm-flex" style="gap: 12rpx; padding: 6rpx 0 12rpx 16rpx;">
				<view
					v-for="item in categories"
					:key="item.value"
					class="gm-chip gm-chip-map"
					:class="{ 'gm-chip-selected': category === item.value }"
					@click="emit('update:category', item.value)"
				>
					<view v-if="item.icon" class="gm-chip-icon">
						<app-icon
							:icon="item.icon"
							width="32rpx"
							height="32rpx"
							:color="category === item.value ? 'inherit' : 'primary'"
							:custom-style="category === item.value ? { opacity: 1, filter: 'brightness(2)' } : { opacity: 1, filter: 'brightness(0.12) hue-rotate(210deg) saturate(2)' }"
						/>
					</view>
					{{ item.label }}
				</view>
			</view>
		</scroll-view>

		<!-- 搜索状态（全屏） -->
		<view v-if="searching" class="gm-search-page">
			<view class="gm-search-page-bar">
				<view class="gm-search gm-search-page-box">
					<app-icon class="gm-search-leading" icon="arrowBack" color="inherit" width="44rpx" height="44rpx" :custom-style="{ display: 'block', alignSelf: 'center', filter: 'brightness(0.4)' }" clickable @click="exitSearch" />
					<input
						class="gm-search-input"
						:value="keyword"
						:focus="searchFocus"
						placeholder="在此处搜索"
						confirm-type="search"
						@input="onInput"
						@confirm="onSearchConfirm"
					/>
					<app-icon v-if="trimmedKeyword" class="gm-search-trailing" icon="cancel" color="inherit" width="44rpx" height="44rpx" :custom-style="{ display: 'block', alignSelf: 'center', filter: 'brightness(0.4)' }" clickable @click="clearKeyword" />
				</view>
			</view>

			<scroll-view class="gm-search-page-list" scroll-y>
				<!-- 最近（搜索历史） -->
				<view v-if="!trimmedKeyword && searchHistory.length" class="gm-search-recent">
					<view class="gm-search-recent-head">
						<text class="gm-search-recent-title">最近</text>
						<text class="gm-search-recent-clear" @click="clearHistory">清空</text>
					</view>
					<view
						v-for="kw in searchHistory"
						:key="'his-' + kw"
						class="gm-search-row gm-search-row-plain"
						@click="fillKeyword(kw)"
					>
						<view class="gm-search-icon gm-search-icon-gray gm-search-recent-icon">
							<app-icon icon="schedule" size="xl" color="inherit" :custom-style="{ display: 'block', filter: 'brightness(0.35)' }" />
						</view>
						<view class="gm-search-row-main">
							<text class="gm-search-row-title">{{ kw }}</text>
						</view>
					</view>
				</view>

				<!-- 匹配的地点 -->
				<view
					v-for="item in matchedSpots"
					:key="item._id"
					class="gm-search-row"
					@click="pickSpot(item)"
				>
					<view class="gm-search-pin">
						<view class="gm-search-pin-circle">
							<app-icon icon="locationOn" size="xl" color="inherit" :custom-style="{ display: 'block', filter: 'brightness(0)' }" />
						</view>
						<text v-if="item.distanceText" class="gm-search-pin-dist">{{ item.distanceText }}</text>
					</view>
					<view class="gm-search-row-main">
						<text class="gm-search-row-title">{{ item.name }}</text>
						<text v-if="item.address" class="gm-search-row-sub">{{ item.address }}</text>
					</view>
					<app-icon class="gm-search-row-fill" icon="arrowInsert" size="lg" color="inherit" :custom-style="{ opacity: 1, filter: 'brightness(0.35)' }" clickable @click.stop="fillKeyword(item.name)" />
				</view>

				<!-- 地图上的地点（未收录，仅管理员可添加） -->
				<view v-if="uncollectedResults.length" class="gm-search-section-title">地图上的地点（未收录）</view>
				<view
					v-for="poi in uncollectedResults"
					:key="poi.key"
					class="gm-search-row"
					@click="previewPoi(poi)"
				>
					<view class="gm-search-pin">
						<view class="gm-search-pin-circle">
							<app-icon icon="locationOn" size="xl" color="inherit" :custom-style="{ display: 'block', filter: 'brightness(0.35)' }" />
						</view>
					</view>
					<view class="gm-search-row-main">
						<text class="gm-search-row-title">{{ poi.title }}</text>
						<text v-if="poi.address" class="gm-search-row-sub">{{ poi.address }}</text>
					</view>
					<view class="gm-search-add" @click.stop="addUncollected(poi)">+ 添加</view>
				</view>

				<!-- 无结果 -->
				<view v-if="trimmedKeyword && !searchLoading && !matchedSpots.length && !uncollectedResults.length" class="gm-search-empty">暂无结果</view>
			</scroll-view>
		</view>
	</view>
</template>

<script setup>
	import { ref, computed, watch, onMounted } from 'vue'
	import { formatDistance, distanceMeters } from '@/utils/geo.js'
	import { isAdmin } from '@/utils/auth.js'
	import AppIcon from '@/components/AppIcon.vue'

	const props = defineProps({
		categories: {
			type: Array,
			default: () => []
		},
		category: {
			type: String,
			default: 'all'
		},
		keyword: {
			type: String,
			default: ''
		},
		// 当前地图地点列表（用于搜索建议与匹配）
		spots: {
			type: Array,
			default: () => []
		},
		// 用户当前位置（用于计算距离）
		userLocation: {
			type: Object,
			default: null
		}
	})

	const emit = defineEmits(['update:category', 'update:keyword', 'select-spot', 'search-state', 'add-uncollected', 'preview-poi'])

	// 搜索历史（本地存储）
	const SEARCH_HISTORY_KEY = 'map_search_history'
	const SEARCH_HISTORY_MAX = 20
	const searchHistory = ref([])

	// 搜索状态
	const searching = ref(false)
	const mainFocus = ref(false)
	const searchFocus = ref(false)

	const trimmedKeyword = computed(() => String(props.keyword || '').trim())

	const spotsObj = uniCloud.importObject('spots', {
		customUI: true
	})

	// 搜索结果（后端返回）
	const searchResults = ref([])
	// 未收录地点（腾讯地图 POI，仅管理员可添加时展示）
	const uncollectedResults = ref([])
	const searchLoading = ref(false)
	let searchTimer = null

	// 关键词变化时防抖请求后端
	watch(trimmedKeyword, () => {
		if (searchTimer) clearTimeout(searchTimer)
		searchTimer = setTimeout(fetchSearch, 300)
	})

	// 请求后端按关键词搜索已通过审核的地点（有定位时按距离排序）
	// 管理员额外并发搜索腾讯地图 POI，展示未收录地点（可一键添加）
	async function fetchSearch() {
		const kw = trimmedKeyword.value
		if (!kw) {
			searchResults.value = []
			uncollectedResults.value = []
			return
		}
		searchLoading.value = true
		const loc = props.userLocation
		const localPromise = spotsObj.getList({
			status: 'approved',
			keyword: kw,
			withRating: true,
			page: 1,
			pageSize: 20,
			sort: loc ? 'distance' : undefined,
			latitude: loc ? loc.latitude : undefined,
			longitude: loc ? loc.longitude : undefined
		}).catch(() => ({ list: [] }))

		// 未收录地点仅对管理员查询（普通用户无新增权限）
		const wantPoi = isAdmin()
		let poiPromise = Promise.resolve(null)
		if (wantPoi) {
			poiPromise = uniCloud.callFunction({
				name: 'place-search',
				data: { keyword: kw }
			}).catch(() => null)
		}

		try {
			const [localRes, poiRes] = await Promise.all([localPromise, poiPromise])
			const localList = (localRes && localRes.list) || []
			searchResults.value = localList.map(s => ({
				_id: s._id,
				name: s.name || '',
				address: s.address || '',
				distanceText: formatDistance(s._distance, { meterUnit: 'm', kmUnit: 'km', unitSpace: ' ' }),
				spot: s
			}))
			if (wantPoi) {
				const pois = (poiRes && poiRes.result && poiRes.result.list) || []
				uncollectedResults.value = pois
					.filter(poi => !isDuplicatePoi(poi, localList))
					.map((poi, i) => ({
						key: (poi.longitude + ',' + poi.latitude + ',' + (poi.title || '')) || ('poi-' + i),
						title: poi.title || '',
						address: poi.address || '',
						longitude: poi.longitude,
						latitude: poi.latitude
					}))
			} else {
				uncollectedResults.value = []
			}
		} catch (e) {
			searchResults.value = []
			uncollectedResults.value = []
		} finally {
			searchLoading.value = false
		}
	}

	// 名称归一化（去空格、括号、标点）用于判重
	function normalizeName(s) {
		return String(s || '').replace(/[\s（）()【】\[\]·.,，、\-_\/]/g, '').toLowerCase()
	}

	// 腾讯 POI 是否与已收录地点重复（同名或 50m 内）
	function isDuplicatePoi(poi, localList) {
		const name = normalizeName(poi.title)
		const lng = Number(poi.longitude)
		const lat = Number(poi.latitude)
		return localList.some(s => {
			if (name && normalizeName(s.name) === name) return true
			const slng = Number(s.longitude)
			const slat = Number(s.latitude)
			if (Number.isFinite(lng) && Number.isFinite(lat) && Number.isFinite(slng) && Number.isFinite(slat)) {
				return distanceMeters(lat, lng, slat, slng) < 50
			}
			return false
		})
	}

	// 供父页面在离开时收起搜索状态
	defineExpose({
		closeSearch: () => closeSearch()
	})

	onMounted(loadHistory)

	function loadHistory() {
		try {
			const list = uni.getStorageSync(SEARCH_HISTORY_KEY)
			if (Array.isArray(list)) {
				searchHistory.value = list.filter(item => !!item)
			}
		} catch (e) {}
	}

	function persistHistory() {
		try {
			uni.setStorageSync(SEARCH_HISTORY_KEY, searchHistory.value)
		} catch (e) {}
	}

	function saveHistory(keyword) {
		const kw = String(keyword || '').trim()
		if (!kw) return
		const list = searchHistory.value.filter(item => item !== kw)
		list.unshift(kw)
		searchHistory.value = list.slice(0, SEARCH_HISTORY_MAX)
		persistHistory()
	}

	function clearHistory() {
		if (!searchHistory.value.length) return
		uni.showModal({
			title: '清空搜索记录',
			content: '确定清空全部搜索记录吗？',
			success: (res) => {
				if (!res.confirm) return
				searchHistory.value = []
				persistHistory()
			}
		})
	}

	// 进入搜索状态：原输入框失焦、搜索页输入框聚焦，并通知父级隐藏地点列表
	function enterSearch() {
		searching.value = true
		mainFocus.value = false
		searchFocus.value = true
		emit('search-state', true)
		if (trimmedKeyword.value) {
			fetchSearch()
		}
	}

	// 关闭搜索状态
	function closeSearch() {
		searching.value = false
		searchFocus.value = false
		emit('search-state', false)
	}

	function exitSearch() {
		closeSearch()
	}

	function onInput(e) {
		emit('update:keyword', e.detail.value)
	}

	function clearKeyword() {
		emit('update:keyword', '')
	}

	function onConfirm() {
		const kw = trimmedKeyword.value
		if (!kw) return
		saveHistory(kw)
	}

	// 确认搜索：保存历史、关闭搜索状态并触发地图列表筛选
	function onSearchConfirm() {
		const kw = trimmedKeyword.value
		if (!kw) return
		saveHistory(kw)
		closeSearch()
		emit('update:keyword', kw)
	}

	// 把建议文本回填到输入框
	function fillKeyword(text) {
		emit('update:keyword', text)
	}

	// 选中某个地点：关闭搜索并通知地图定位到该地点
	function pickSpot(item) {
		if (!item) return
		saveHistory(item.name)
		closeSearch()
		emit('select-spot', item.spot)
	}

	// 点击未收录地点：仅在地图上预览该地点（不跳转新增页）
	function previewPoi(poi) {
		if (!poi) return
		saveHistory(trimmedKeyword.value || poi.title || '')
		closeSearch()
		emit('preview-poi', poi)
	}

	// 选择未收录地点：带去新增页（仅管理员）
	function addUncollected(poi) {
		if (!poi || !isAdmin()) return
		saveHistory(trimmedKeyword.value || poi.title || '')
		closeSearch()
		emit('add-uncollected', poi)
	}

	// 匹配的地点（后端搜索结果；名称/地址包含关键词）
	const matchedSpots = computed(() => {
		return searchResults.value
	})

	// 关键词建议：搜索历史 + 地点名称片段
</script>

<style lang="scss" scoped>
	.gm-map-topbar-host {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		z-index: 10;
		/* 左右内边距交给搜索框自己（margin），分类滚动区才能占满 100% 宽 */
		padding: 16rpx 0;
	}

	.gm-search-wrap {
		position: relative;
		z-index: 12;
		margin: 0 18rpx 12rpx;
	}

	/* 搜索状态页（全屏，层级最高，覆盖地图/列表/tabbar 之上） */
	.gm-search-page {
		position: fixed;
		left: 0;
		right: 0;
		top: 0;
		bottom: 0;
		z-index: 9999;
		display: flex;
		flex-direction: column;
		background-color: #FFFFFF;
	}

	.gm-search-page-bar {
		padding: 18rpx;
	}

	.gm-search-page-box {
		width: 100%;
		box-sizing: border-box;
		background-color: #F1F3F4;
		box-shadow: none;
	}

	.gm-search-leading {
		flex-shrink: 0;
		margin-right: 14rpx;
	}

	.gm-search-trailing {
		flex-shrink: 0;
		margin-left: 14rpx;
	}

	.gm-search-clear {
		font-size: 40rpx;
		line-height: 1;
		color: #5F6368;
		padding: 0 8rpx;
	}

	.gm-search-page-list {
		flex: 1;
		height: 0;
		min-height: 0;
	}

	.gm-search-row {
		display: flex;
		align-items: center;
		padding: 22rpx 30rpx;
		border-bottom: 1rpx solid #E8EAED;
	}

	.gm-search-row:active {
		background-color: #F8F9FA;
	}

	/* 最近（搜索历史） */
	.gm-search-recent-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 18rpx 30rpx 8rpx;
	}

	.gm-search-recent-title {
		font-size: 28rpx;
		color: #5F6368;
	}

	.gm-search-recent-clear {
		font-size: 28rpx;
		color: #007B8B;
	}

	.gm-search-row-plain {
		border-bottom: none;
		padding: 20rpx 30rpx;
	}

	.gm-search-recent-icon {
		flex-shrink: 0;
		margin-right: 26rpx;
	}

	/* 分区标题 */
	.gm-search-section-title {
		padding: 20rpx 30rpx 8rpx;
		font-size: 28rpx;
		color: #5F6368;
	}

	/* 未收录行右侧「+ 添加」 */
	.gm-search-add {
		flex-shrink: 0;
		margin-left: 14rpx;
		padding: 8rpx 22rpx;
		font-size: 28rpx;
		color: #007B8B;
		border: 2rpx solid #007B8B;
		border-radius: 999rpx;
	}

	/* 无结果 */
	.gm-search-empty {
		padding: 120rpx 0;
		text-align: center;
		font-size: 30rpx;
		color: #80868B;
	}

	.gm-search-icon {
		width: 54rpx;
		height: 54rpx;
		border-radius: 50%;
		flex-shrink: 0;
		margin-right: 26rpx;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.gm-search-icon-accent {
		background-color: #FCE8E6;
	}

	.gm-search-icon-gray {
		background-color: #F1F3F4;
	}

	/* 地点行：图钉 + 下方距离 */
	.gm-search-pin {
		width: 82rpx;
		flex-shrink: 0;
		margin-right: 14rpx;
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.gm-search-pin-circle {
		width: 54rpx;
		height: 54rpx;
		border-radius: 50%;
		background-color: #F1F3F4;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.gm-search-pin-dist {
		margin-top: 5rpx;
		font-size: 22rpx;
		color: #5F6368;
		white-space: nowrap;
	}

	.gm-search-row-main {
		flex: 1;
		min-width: 0;
	}

	.gm-search-row-title {
		display: block;
		font-size: 34rpx;
		color: #202124;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.gm-search-row-sub {
		display: block;
		margin-top: 7rpx;
		font-size: 28rpx;
		color: #5F6368;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.gm-search-row-fill {
		flex-shrink: 0;
		margin-left: 14rpx;
		padding: 7rpx;
	}
</style>
