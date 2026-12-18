<template>
	<view class="gm-explorer">
		<map
			id="localMap"
			class="map"
			:style="{ width: '100%', height: mapHeightVh + 'vh', zIndex: 1, pointerEvents: 'auto', transition: sheetTouching ? 'none' : 'height 150ms cubic-bezier(0.4, 0, 0.2, 1)' }"
			:longitude="center.longitude"
			:latitude="center.latitude"
			:scale="scale"
			:markers="displayMarkers"
			:include-points="fitPoints"
			:enable-scroll="interactive"
			:enable-zoom="interactive"
			:enable-rotate="false"
			:enable-overlooking="false"
			show-location
			@markertap="onMarkerTap"
			@callouttap="onMarkerTap"
			@tap="onMapTap"
			@regionchange="onRegionChange"
		></map>

		<!-- 常显标签层：十六番风格「图标 + 名称 + 箭头」气泡，带指向圆点的尾巴，点击进入详情 -->
		<view
			v-if="labelItems.length"
			class="gm-label-layer"
			:style="{ height: mapHeightVh + 'vh' }"
		>
			<view
				v-for="lb in labelItems"
				:key="'lb-' + lb.id"
				class="gm-label-bubble"
				:class="{ 'gm-label-bubble-selected': lb.selected }"
				:style="{ left: lb.lx + 'px', top: lb.ly + 'px', width: lb.lw + 'px', height: lb.lh + 'px' }"
				@click.stop="onLabelTap(lb.id)"
			>
				<view
					class="gm-label-tail"
					:class="'gm-label-tail-' + lb.tail"
					:style="lb.tailStyle"
				></view>
				<view class="gm-label-badge" :style="{ backgroundColor: lb.selected ? 'rgba(255,255,255,0.28)' : lb.color }">
					<app-icon
						:icon="lb.icon"
						:width="24"
						:height="24"
						color="inherit"
						:custom-style="{ display: 'block', filter: 'brightness(0) invert(1)' }"
					/>
				</view>
				<text class="gm-label-name">{{ lb.text }}</text>
				<view class="gm-label-chevron"></view>
			</view>
		</view>

		<!-- 底部列表面板 -->
		<DragSheet
			:visible="!hideSheet"
			v-model:height="bottomSheetHeight"
			v-model:expanded="sheetExpanded"
			:min-height="sheetRange.min"
			:max-height="sheetRange.max"
			:content-at-top="listAtTop"
			@sheet-touchstart="onSheetTouchStart"
			@sheet-touchend="onSheetTouchEnd"
		>
			<template #header>
				<!-- 列表标题 + 排序 -->
				<view class="gm-list-header" :class="{ 'gm-list-header-bordered': !listAtTop }">
					<text class="gm-list-title">{{ categoryLabel }}</text>
					<view class="gm-list-sort">
						<view class="gm-sort-creator-wrap" @click.stop>
							<picker :range="creatorPickerOptions" range-key="name" @change="onCreatorChange">
								<text class="gm-sort-item gm-sort-creator" :class="{ 'gm-sort-active': !!contributorName }">{{ creatorLabel }}</text>
							</picker>
						</view>
						<text class="gm-sort-item" :class="{ 'gm-sort-active': sortBy === 'rating' }" @click.stop="toggleSort('rating')">评分</text>
						<text class="gm-sort-item" :class="{ 'gm-sort-active': sortBy === 'distance' }" @click.stop="toggleSort('distance')">距离</text>
					</view>
				</view>
			</template>

			<view v-if="networkError" class="gm-net-error" @click="emit('retry')">
				<text class="gm-net-error-text">网络异常，显示的是上次数据</text>
				<text class="gm-net-error-retry">点击重试</text>
			</view>

			<view v-if="loading" class="gm-skeleton">
				<view v-for="n in 3" :key="n" class="gm-place-item-card">
					<view class="gm-place-card-main">
						<view class="gm-place-card-content">
							<view class="gm-sk-line" style="width: 55%; height: 32rpx;"></view>
							<view class="gm-sk-line" style="width: 45%; height: 22rpx; margin-top: 16rpx;"></view>
							<view class="gm-sk-line" style="width: 85%; height: 24rpx; margin-top: 12rpx;"></view>
						</view>
						<view class="gm-place-card-image gm-sk-thumb"></view>
					</view>
				</view>
			</view>
			<view v-else-if="!list.length" class="gm-empty" style="padding-bottom: 60rpx;">
				<text style="font-size: 56rpx; opacity: 0.3; margin-bottom: 24rpx;">📭</text>
				<text class="gm-empty-title">暂无地点</text>
			</view>
			<scroll-view v-else style="flex: 1; height: 0; min-height: 0;" :scroll-y="sheetExpanded" :scroll-into-view="listScrollIntoView" scroll-with-animation :lower-threshold="80" @scrolltolower="emit('loadmore')" @scroll="onSheetScroll" @touchstart="onSheetTouchStart" @touchend="onSheetTouchEnd" @touchcancel="onSheetTouchEnd">
				<view id="mapListTop"></view>
				<view class="gm-place-list">
					<view
						v-for="(spot, index) in list"
						:key="spot._id"
						class="gm-place-item-card"
						@click="emit('select', index, 'list')"
					>
						<!-- 主体：信息 + 图片 -->
						<view class="gm-place-card-main">
							<!-- 左侧：信息区 -->
							<view class="gm-place-card-content">
								<!-- 地点名称 -->
								<text class="gm-place-name">{{ spot.name }}</text>

								<!-- 地点信息：评分 · 分类 · 距离 -->
								<view class="gm-place-info-row" style="margin-bottom: 8rpx;">
									<template v-if="ratingOf(spot).count">
										<text class="gm-place-rating-num">{{ ratingOf(spot).avg }}</text>
										<view class="gm-place-rating-stars">
											<view class="gm-place-rating-stars-bg">★★★★★</view>
											<view class="gm-place-rating-stars-fill" :style="{ width: starPercent(ratingOf(spot).avg) }">★★★★★</view>
										</view>
										<text class="gm-place-rating-count">({{ formatCount(ratingOf(spot).count) }})</text>
									</template>
								<text v-else class="gm-place-dim">无评价</text>
								<text class="gm-place-dim" style="margin: 0 4rpx;">·</text>
								<text class="gm-place-dim">{{ typeText(spot.type) }}</text>
								<template v-if="distanceText(spot)">
									<text class="gm-place-dim" style="margin: 0 4rpx;">·</text>
									<text class="gm-place-dim">{{ distanceText(spot) }}</text>
								</template>
								</view>

								<!-- 地址 -->
								<text class="gm-place-address" v-if="spot.address">{{ spot.address }}</text>
							</view>

							<!-- 右侧：图片区 -->
							<view class="gm-place-card-image">
								<image
									:src="thumbUrl(spot) || '/static/img/default_spot.png'"
									mode="aspectFill"
									lazy-load
									style="width: 120rpx; height: 120rpx; border-radius: 12rpx;"
								></image>
							</view>
						</view>

						<!-- 最新一条评价（占满卡片宽度） -->
						<view v-if="spot.latest_comment && spot.latest_comment.content" class="gm-place-comment">
							<view class="gm-place-comment-avatar">
								<image src="/static/img/default_user.png" mode="aspectFill" style="width: 100%; height: 100%; border-radius: 50%;" />
							</view>
							<text class="gm-place-comment-text">"{{ spot.latest_comment.content }}"</text>
						</view>
					</view>

					<view class="gm-text-center gm-py-sm">
						<AppLoading v-if="loadingMore" compact text="加载中..." />
						<view v-else-if="!hasMore" class="gm-list-end">
							<view class="gm-list-end-line"></view>
							<text class="gm-list-end-text">共 {{ list.length }} 个地点</text>
							<view class="gm-list-end-line"></view>
						</view>
					</view>
				</view>
			</scroll-view>

			<view v-if="listScrolled && sheetExpanded" class="gm-back-top" @click.stop="scrollListToTop">
				<app-icon icon="top" :width="32" :height="32" color="inherit" :custom-style="{ display: 'block', filter: 'brightness(0) opacity(0.65)' }" />
			</view>
		</DragSheet>

		<!-- 地点全览：位于导出按钮上方 -->
		<view
			v-if="showSideButtons"
			class="gm-overview-btn"
			:class="{ 'gm-overview-btn-hidden': !showOverviewBtn }"
			:style="{ bottom: overviewBottom, zIndex: 100 }"
			@click="emit('overview')"
		>
			<app-icon icon="/static/icons/fullscreen.svg" :width="38" :height="38" color="inherit" :custom-style="{ display: 'block' }" />
		</view>

		<!-- 地点全览导出：位于回到我的位置上方 -->
		<view
			v-if="showSideButtons"
			class="gm-export-btn"
			:style="{ bottom: exportBottom, zIndex: 100 }"
			@click="emit('export')"
		>
			<app-icon icon="/static/icons/globe.svg" :width="38" :height="38" color="inherit" :custom-style="{ display: 'block' }" />
		</view>

		<!-- 回到我的位置：跟随面板上移，最高停在 80vh，之后被面板遮住 -->
		<view
			v-if="showLocate"
			class="gm-locate-btn"
			:style="{ bottom: locateBottom, zIndex: 100 }"
			@click="emit('locate')"
		>
			<app-icon icon="myLocation" :width="38" :height="38" color="inherit" :custom-style="{ display: 'block' }" />
		</view>
	</view>
</template>

<script setup>
	import { ref, computed, onMounted, onUnmounted, watch, nextTick, getCurrentInstance } from 'vue'
	import { getTypeLabel } from '@/utils/placeTypes.js'
	import { distanceMeters, formatDistance } from '@/utils/geo.js'
	import AppLoading from '@/components/AppLoading.vue'
	import AppIcon from '@/components/AppIcon.vue'
	import { useMapLabels, LABEL_MIN_SCALE } from './useMapLabels.js'
	import DragSheet from '@/components/DragSheet.vue'

	const props = defineProps({
		center: {
			type: Object,
			default: () => ({})
		},
		scale: {
			type: Number,
			default: 13
		},
		markers: {
			type: Array,
			default: () => []
		},
		// 视野包含的点集合（地点全览）
		fitPoints: {
			type: Array,
			default: () => []
		},
		list: {
			type: Array,
			default: () => []
		},
		loading: {
			type: Boolean,
			default: false
		},
		loadingMore: {
			type: Boolean,
			default: false
		},
		hasMore: {
			type: Boolean,
			default: true
		},
		imageMap: {
			type: Object,
			default: () => ({})
		},
		categoryLabel: {
			type: String,
			default: '全部'
		},
		hideSheet: {
			type: Boolean,
			default: false
		},
		// 详情面板是否打开（打开时地图按其高度收缩，且地图仍可拖动）
		detailActive: {
			type: Boolean,
			default: false
		},
		// 详情面板高度（vh）
		detailHeight: {
			type: Number,
			default: 0
		},
		// 是否处于搜索状态（搜索时地图铺满并锁死）
		searchActive: {
			type: Boolean,
			default: false
		},
		// 是否显示「回到我的位置」按钮
		showLocate: {
			type: Boolean,
			default: false
		},
		// 初始是否仅展示头部（收起状态）
		defaultCollapsed: {
			type: Boolean,
			default: false
		},
		sortBy: {
			type: String,
			default: 'default'
		},
		// 创建者筛选项（{ name, count }），首项由组件补「全部创建者」
		creatorOptions: {
			type: Array,
			default: () => []
		},
		// 当前选中的创建者名称（空表示全部）
		contributorName: {
			type: String,
			default: ''
		},
		userLocation: {
			type: Object,
			default: null
		},
		// 外部（详情面板）拖动中：临时禁用地图手势，避免触摸穿透到底层地图
		externalTouching: {
			type: Boolean,
			default: false
		},
		// 云端加载失败：展示重试提示条
		networkError: {
			type: Boolean,
			default: false
		}
	})

	const emit = defineEmits(['select', 'loadmore', 'update:sortBy', 'update:contributor', 'mapTap', 'locate', 'overview', 'export', 'retry'])

	// 创建者筛选：选项（首项「全部创建者」）与当前标签
	const creatorPickerOptions = computed(() => {
		return [{ name: '全部创建者' }].concat(props.creatorOptions || [])
	})
	const creatorLabel = computed(() => {
		return props.contributorName || '创建者'
	})

	function onCreatorChange(e) {
		const idx = Number(e.detail.value)
		const opt = creatorPickerOptions.value[idx]
		emit('update:contributor', opt && opt.name !== '全部创建者' ? opt.name : '')
	}

	const instance = getCurrentInstance()

	const bottomSheetHeight = ref(50)
	const sheetExpanded = ref(false)

	// 面板高度范围（vh）：最低≈一条数据，最高到筛选栏下方
	const sheetRange = ref({ min: 24, max: 88 })

	// 定位按钮位置：跟随面板顶部，最多停在 80vh
	const locateBottom = computed(() => Math.min(bottomSheetHeight.value + 2, 70) + 'vh')
	// 导出按钮位于「回到我的位置」按钮上方
	const exportBottom = computed(() => 'calc(' + locateBottom.value + ' + 88rpx)')
	// 全览按钮位于导出按钮上方
	const overviewBottom = computed(() => 'calc(' + locateBottom.value + ' + 176rpx)')
	// 面板升到较高位置时与「回到我的位置」按钮一致，不再展示导出/全览按钮
	const showSideButtons = computed(() => props.showLocate && bottomSheetHeight.value < 70)
	// 全览按钮：地图操作时显示，停止操作超过 3 秒隐藏
	const showOverviewBtn = ref(true)
	let overviewHideTimer = null
	function touchOverview() {
		showOverviewBtn.value = true
		if (overviewHideTimer) clearTimeout(overviewHideTimer)
		overviewHideTimer = setTimeout(() => {
			overviewHideTimer = null
			showOverviewBtn.value = false
		}, 3000)
	}

	onMounted(() => {
		measureSheetRange()
		// 初始化展示头部；若需保持面板处于最小折叠范围
		bottomSheetHeight.value = props.defaultCollapsed ?
			sheetRange.value.min :
			Math.min(sheetRange.value.max, Math.max(sheetRange.value.min, bottomSheetHeight.value))
		touchOverview()
	})

	onUnmounted(() => {
		if (overviewHideTimer) clearTimeout(overviewHideTimer)
	})

	// 计算可拖范围：最高不超过「筛选栏下方」
	function measureSheetRange() {
		let info = {}
		try {
			info = uni.getWindowInfo ? uni.getWindowInfo() : uni.getSystemInfoSync()
		} catch (e) {
			info = {}
		}
		const winH = info.windowHeight || 667
		const winW = info.windowWidth || 375
		const rpxToPx = winW / 750
		// 顶部搜索框 + 分类筛选（含内边距）估算高度
		const topbarPx = 210 * rpxToPx
		const topbarMaxVh = Math.max(30, ((winH - topbarPx) / winH) * 100)
		// 只露出「把手 + 分类标题」的高度
		const headerPx = 110 * rpxToPx
		const minVh = Math.max(8, (headerPx / winH) * 100)
		sheetRange.value.max = Math.round(topbarMaxVh * 10) / 10
		sheetRange.value.min = Math.min(Math.round(minVh * 10) / 10, sheetRange.value.max - 5)
	}

	// 展开到半屏（列表不足半屏时也按半屏展示）
	function expandToHalf() {
		bottomSheetHeight.value = Math.min(sheetRange.value.max, Math.max(sheetRange.value.min, 50))
	}

	// 分类切换（标题变化）时展开到半屏
	watch(() => props.categoryLabel, () => {
		expandToHalf()
	})

	// 列表数据变化后重新测量内容高度
	watch(() => props.list.length, () => {
		nextTick(() => measureSheetRange())
	})

	// App 端 map 是原生组件，层级最高，覆盖其上的列表滑动时手势会穿透到地图
	// 手指落在面板内时关闭地图手势，避免带动地图
	const sheetTouching = ref(false)
	function onSheetTouchStart() {
		sheetTouching.value = true
		// 拖动面板会改变地图高度，先隐藏标签，避免拖动过程中标签与圆点错位
		clearLabels()
	}
	function onSheetTouchEnd() {
		sheetTouching.value = false
		// 高度稳定后重算（多试几次，等地图尺寸更新后 getRegion 才是新值）
		scheduleWithRetry()
	}

	// 卡片是否正在滚动：scroll-view 的 @scroll 是自身触发的，比触摸事件更可靠。
	// 滚动期间连同触摸标志一起关闭地图手势，避免卡片滚动带偏地图。
	const sheetScrolling = ref(false)
	// 列表内容是否已滚到顶部（决定向下拖动是滚动列表还是收起面板）
	const listAtTop = ref(true)
	// 列表回到顶部
	const listScrolled = ref(false)
	const listScrollIntoView = ref('')
	let scrollTimer = null
	function onSheetScroll(e) {
		const top = (e && e.detail && Number(e.detail.scrollTop)) || 0
		listAtTop.value = top <= 1
		listScrolled.value = top > 300
		if (!sheetScrolling.value) clearLabels()
		sheetScrolling.value = true
		if (scrollTimer) clearTimeout(scrollTimer)
		scrollTimer = setTimeout(() => {
			sheetScrolling.value = false
			scheduleWithRetry()
		}, 200)
	}

	function scrollListToTop() {
		listScrollIntoView.value = ''
		nextTick(() => {
			listScrollIntoView.value = 'mapListTop'
		})
	}

	// 地图高度（vh）：保证地图底部 = 当前底层面板的顶部（两者不重叠）。
	// - 详情打开：按详情高度收缩（地图在详情上方，仍可拖动）
	// - 搜索打开：铺满（地图锁死）
	// - 否则：按列表高度收缩
	const mapHeightVh = computed(() => {
		if (props.detailActive) {
			// 详情打开时地图只做轻度收缩，并延伸到固定详情面板下方（面板会盖住地图下部）。
			// 这样选中标记落在可见区域靠下（面板正上方），避免地图整体上移过多。
			const visible = 100 - Number(props.detailHeight || 0)
			return Math.min(100, Math.max(20, visible * 1.7))
		}
		if (props.searchActive) return 100
		return 100 - bottomSheetHeight.value
	})

	// 地图手势是否可用：搜索时锁死；触摸/拖动底部面板（含详情面板）时也临时关闭，
	// 避免详情面板覆盖在地图上时，拖动其顶部把手带动地图平移。
	const interactive = computed(() =>
		!props.searchActive &&
		!props.externalTouching &&
		!sheetTouching.value &&
		!sheetScrolling.value
	)

	// 点击标记时会连带触发地图 tap，记录时间避免刚选中就被关闭
	let markerTappedAt = 0
	// 地图手势（拖动/缩放）状态：手势期间及结束后短时间内忽略点击，避免误打开地点详情
	let mapGesturing = false
	let gestureSuppressUntil = 0
	function isGestureSuppressed() {
		return mapGesturing || Date.now() < gestureSuppressUntil
	}

	function onMarkerTap(e) {
		if (isGestureSuppressed()) return
		markerTappedAt = Date.now()
		emit('select', e.detail.markerId, 'map')
	}

	// 点击名称标签：→ 打开该地点详情
	function onLabelTap(id) {
		if (id == null) return
		if (isGestureSuppressed()) return
		markerTappedAt = Date.now()
		emit('select', id, 'map')
	}

	// 点击地图空白处
	// - 列表展开时：先把手面板收起（地图与列表面板互斥，收起后地图才可操作）
	// - 面板已收起时：作为关闭详情弹窗
	function onMapTap() {
		if (isGestureSuppressed()) return
		if (Date.now() - markerTappedAt < 350) return
		if (!props.hideSheet && bottomSheetHeight.value > sheetRange.value.min + 0.5) {
			bottomSheetHeight.value = sheetRange.value.min
			return
		}
		emit('mapTap')
	}

	const currentScale = ref(props.scale || 13)

	// 按当前缩放级别计算去重网格步长（度）：缩小时网格大、更多点合并
	function gridStep(scale) {
		const s = Number.isFinite(scale) && scale > 0 ? scale : 13
		return (40 * 360) / (256 * Math.pow(2, s))
	}


	// marker 到用户位置的距离（米）
	function markerDistance(m) {
		const loc = props.userLocation
		if (!loc || !m) return null
		const d = distanceMeters(loc.latitude, loc.longitude, m.latitude, m.longitude)
		return Number.isFinite(d) ? d : null
	}

	// a 是否比 b 更适合当网格的「代表」，固定优先级：
	// 评分高 > 距离近 > 评论数多 > 名称首字母（保证同一区域内结果稳定、不随缩放跳变）
	function isBetterMarker(a, b) {
		if (!b) return true
		// 1. 评分高优先
		const ar = Number(a && a.rating) || 0
		const br = Number(b && b.rating) || 0
		if (ar !== br) return ar > br
		// 2. 距离近优先（无定位时该项跳过）
		const ad = markerDistance(a)
		const bd = markerDistance(b)
		if (ad == null && bd != null) return false
		if (ad != null && bd == null) return true
		if (ad != null && bd != null && ad !== bd) return ad < bd
		// 3. 评论数多优先
		const ac = Number(a && a.rating_count) || 0
		const bc = Number(b && b.rating_count) || 0
		if (ac !== bc) return ac > bc
		// 4. 名称排序
		return String((a && a.title) || '') < String((b && b.title) || '')
	}

	// 按网格抽稀：每个网格单元只保留一个代表点（完整图标/名称），其余为圆点。
	// 用 floor 生成「嵌套网格」：缩放时单元只细分、不平移，代表点保持稳定
	// （只会随放大越来越多，不会先显示后消失）。
	// candidates：可选的候选下标数组（用于在"已是完整图标"的点里再抽一层）
	function pickGridRepresentatives(list, step, candidates) {
		const groups = {}
		const indexes = candidates || list.map((_, i) => i)
		indexes.forEach(i => {
			const m = list[i]
			if (!m) return
			const key = Math.floor(m.longitude / step) + ',' + Math.floor(m.latitude / step)
			if (!groups[key]) groups[key] = []
			groups[key].push(i)
		})
		const result = {}
		Object.keys(groups).forEach(key => {
			const arr = groups[key]
			let best = -1
			arr.forEach(i => {
				if (best === -1) {
					best = i
					return
				}
				if (isBetterMarker(list[i], list[best])) best = i
			})
			if (best !== -1) result[best] = true
		})
		return result
	}

	// 常显名称气泡对象
	function nameCallout(title) {
		return {
			content: title,
			color: '#202124',
			fontSize: 13,
			borderRadius: 8,
			bgColor: '#FFFFFF',
			padding: 4,
			textAlign: 'center',
			display: 'ALWAYS'
		}
	}

	// 生成圆点 marker
	function dotMarker(m, size, zIndex) {
		return {
			id: m.id,
			longitude: m.longitude,
			latitude: m.latitude,
			type: m.type,
			iconPath: `/static/markers/dot_${m.type || 'other'}.png`,
			width: size,
			height: size,
			zIndex,
			anchor: {
				x: 0.5,
				y: 0.5
			}
		}
	}

	const displayMarkers = computed(() => {
		const list = props.markers || []
		const scale = currentScale.value
		// 达到标签阈值后进入「纯圆点」模式：不再显示大头针，全部使用小圆点，
		// 名称由地图上方的「常显标签层」绘制，形成「圆点 + 引线 + 名称」的样式。
		if (scale >= LABEL_MIN_SCALE) {
			return list.map((m) => {
				if (!m) return m
				// 选中地点：从圆点切换为完整图标（大头针），并用原生 callout 显示名称
				//（覆盖层不再为它画气泡），这样打开详情后即使覆盖层隐藏也能看到名称标签。
				if (m.selected) {
					const copy = Object.assign({}, m, {
						zIndex: 1000
					})
					delete copy.label
					if (m.title) {
						copy.callout = nameCallout(m.title)
					}
					return copy
				}
				return dotMarker(m, 14, 0)
			})
		}
		// 图标：按网格分组，每格只保留一个「代表点」为完整图标，其余为圆点。
		// 放大 → 网格变细 → 完整图标逐渐增多，直到最大级别。
		const step = gridStep(scale)
		const repIndexes = pickGridRepresentatives(list, step)
		// 名称标签改由地图上方的「常显标签层」绘制（见 useMapLabels），此处不再生成原生 callout
		return list.map((m, i) => {
			if (!m) return m
			// 选中地点：未进入标签模式时，显示完整图标 + 名称
			if (m.selected) {
				const copy = Object.assign({}, m, {
					zIndex: 1000
				})
				delete copy.label
				if (m.title) {
					copy.callout = nameCallout(m.title)
				}
				return copy
			}
			if (repIndexes[i]) {
				// 代表点：完整图标
				const copy = Object.assign({}, m, {
					zIndex: 999
				})
				delete copy.callout
				delete copy.label
				return copy
			}
			// 非代表点：圆点
			return dotMarker(m, 12, 0)
		})
	})

	// 初始 scale 变化（如定位到地点）时同步
	watch(() => props.scale, (v) => {
		if (Number.isFinite(v)) currentScale.value = v
	})

	// 常显标签层（投影 + 避让）逻辑见 useMapLabels
	const { labelItems, clearLabels, scheduleUpdateLabels, scheduleWithRetry } = useMapLabels({
		getMarkers: () => props.markers,
		getScale: () => currentScale.value,
		getMapHeightVh: () => mapHeightVh.value,
		isSearchActive: () => props.searchActive,
		isDetailActive: () => props.detailActive,
		isSheetTouching: () => sheetTouching.value,
		isSheetScrolling: () => sheetScrolling.value,
		getMapContext: () => {
			if (!instance) return null
			return uni.createMapContext('localMap', instance.proxy)
		}
	})

	// 全览（include-points）后地图视野变化，等地图稳定后重新计算标签
	watch(() => props.fitPoints, () => {
		scheduleWithRetry()
	})

	function onRegionChange(e) {
		// 地图操作时显示全览按钮，停止操作 3 秒后隐藏
		touchOverview()
		const detail = e && e.detail
		const type = detail && detail.type
		// 开始拖动/缩放地图 → 自动收起面板
		// （手指落在卡片上时会关闭地图手势，这里的 begin 只可能来自真正的地图操作）
		if (type === 'begin') {
			mapGesturing = true
			clearLabels()
			const interacting = sheetTouching.value || props.externalTouching || sheetScrolling.value
			if (!interacting && bottomSheetHeight.value > sheetRange.value.min + 0.5) {
				bottomSheetHeight.value = sheetRange.value.min
			}
			return
		}
		// 仅在地图移动/缩放结束时读取（begin 时 scale 尚未更新）
		if (type && type !== 'end') return
		// 手势结束：短时间内忽略点击，避免缩放/拖动结束时误触打开详情
		mapGesturing = false
		gestureSuppressUntil = Date.now() + 350
		const s = detail && Number(detail.scale)
		if (Number.isFinite(s) && s > 0) {
			currentScale.value = s
			scheduleUpdateLabels()
			return
		}
		// 兜底：从 MapContext 读取当前缩放级别
		if (!instance) return
		uni.createMapContext('localMap', instance.proxy).getScale({
			success: (res) => {
				const v = res && Number(res.scale)
				if (Number.isFinite(v) && v > 0) currentScale.value = v
				scheduleUpdateLabels()
			}
		})
	}

	// 强制把地图移动/居中到指定坐标。
	// 仅改 center 属性并不可靠：用户手动拖动地图后，center 的绑定值可能未变，
	// 属性不变化原生地图就不会重新居中，表现为「点了回到当前位置没反应」。
	// 用 MapContext.moveToLocation 可无视当前状态强制移动。
	function moveToLocation(longitude, latitude) {
		if (!instance) return
		const ctx = uni.createMapContext('localMap', instance.proxy)
		if (!ctx || typeof ctx.moveToLocation !== 'function') return
		ctx.moveToLocation({
			longitude: Number(longitude),
			latitude: Number(latitude),
			success: () => {},
			fail: () => {}
		})
	}

	defineExpose({
		moveToLocation
	})

	function typeText(type) {
		return getTypeLabel(type)
	}

	// 评分占比（用于半星裁剪）
	function starPercent(avg) {
		const v = Number(avg) || 0
		return Math.max(0, Math.min(100, (v / 5) * 100)) + '%'
	}

	// 数量千分位
	function formatCount(n) {
		return String(Number(n) || 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
	}

	// 距离文案（米/公里）
	function distanceText(spot) {
		const loc = props.userLocation
		if (!loc || !spot) return ''
		const dist = distanceMeters(loc.latitude, loc.longitude, spot.latitude, spot.longitude)
		return formatDistance(dist)
	}

	// 排序切换（再次点击取消排序）
	function toggleSort(key) {
		emit('update:sortBy', props.sortBy === key ? 'default' : key)
	}

	function thumbUrl(spot) {
		// 优先使用云端下发的缩略图（OSS 缩放，体积小、缓存稳定）
		if (spot && spot.thumb) {
			return spot.thumb
		}
		if (spot && Array.isArray(spot.image_urls) && spot.image_urls.length) {
			return spot.image_urls[0]
		}
		const first = spot && Array.isArray(spot.images) ? spot.images[0] : ''
		return first ? (props.imageMap[first] || '') : ''
	}

	function ratingOf(spot) {
		return {
			avg: spot && spot.rating ? spot.rating : 0,
			count: spot && spot.rating_count ? spot.rating_count : 0
		}
	}
</script>

<style lang="scss" scoped>
	.gm-explorer {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		bottom: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}

	/* 常显标签层：不拦截地图手势 */
	.gm-label-layer {
		position: absolute;
		left: 0;
		top: 0;
		width: 100%;
		z-index: 2;
		pointer-events: none;
		overflow: hidden;
	}

	.gm-label-bubble {
		position: absolute;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0 5px;
		background-color: #FFFFFF;
		color: #202124;
		border-radius: 9px;
		box-shadow: 0 2px 6px rgba(0, 0, 0, 0.22);
		pointer-events: auto;
	}

	.gm-label-bubble-selected {
		background-color: #007B8B;
		color: #FFFFFF;
		box-shadow: 0 3px 8px rgba(0, 123, 139, 0.45);
	}

	.gm-label-badge {
		width: 16px;
		height: 16px;
		border-radius: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		margin-right: 3px;
	}

	.gm-label-name {
		display: block;
		flex: 0 1 auto;
		min-width: 0;
		font-size: 12px;
		line-height: 1;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.gm-label-chevron {
		box-sizing: border-box;
		width: 6px;
		height: 6px;
		border-top: 1.5px solid #9AA0A6;
		border-right: 1.5px solid #9AA0A6;
		transform: rotate(45deg);
		flex-shrink: 0;
		margin-left: 1px;
	}

	.gm-label-bubble-selected .gm-label-chevron {
		border-color: #FFFFFF;
	}

	.gm-label-tail {
		position: absolute;
		width: 0;
		height: 0;
		border-style: solid;
	}

	.gm-label-tail-left,
	.gm-label-tail-right {
		transform: translateY(-50%);
	}

	.gm-label-tail-top,
	.gm-label-tail-bottom {
		transform: translateX(-50%);
	}

	.gm-label-tail-left {
		left: -8px;
		border-width: 6px 8px 6px 0;
		border-color: transparent #FFFFFF transparent transparent;
	}

	.gm-label-tail-right {
		right: -8px;
		border-width: 6px 0 6px 8px;
		border-color: transparent transparent transparent #FFFFFF;
	}

	.gm-label-tail-top {
		top: -8px;
		border-width: 0 6px 8px 6px;
		border-color: transparent transparent #FFFFFF transparent;
	}

	.gm-label-tail-bottom {
		bottom: -8px;
		border-width: 8px 6px 0 6px;
		border-color: #FFFFFF transparent transparent transparent;
	}

	.gm-label-bubble-selected .gm-label-tail-left {
		border-right-color: #007B8B;
	}

	.gm-label-bubble-selected .gm-label-tail-right {
		border-left-color: #007B8B;
	}

	.gm-label-bubble-selected .gm-label-tail-top {
		border-bottom-color: #007B8B;
	}

	.gm-label-bubble-selected .gm-label-tail-bottom {
		border-top-color: #007B8B;
	}

	/* 回到我的位置 / 地点全览 / 地点全览导出：白色圆角方块按钮（层级低于面板，便于被面板遮住） */
	.gm-locate-btn,
	.gm-overview-btn,
	.gm-export-btn {
		position: fixed;
		right: 24rpx;
		z-index: 100;
		width: 72rpx;
		height: 72rpx;
		display: flex;
		align-items: center;
		justify-content: center;
		background-color: #FFFFFF;
		border-radius: 20rpx;
		box-shadow: 0 4rpx 16rpx rgba(0, 0, 0, 0.18);
	}

	/* 全览按钮显隐动画 */
	.gm-overview-btn {
		opacity: 1;
		transform: scale(1);
		transition: opacity $duration-normal ease, transform $duration-normal ease;
	}

	.gm-overview-btn.gm-overview-btn-hidden {
		opacity: 0;
		transform: scale(0.8);
		pointer-events: none;
	}

	/* 列表骨架屏：与真实卡片结构一致 */
	.gm-sk-line,
	.gm-sk-thumb {
		background: linear-gradient(90deg, #F1F3F4 25%, #E8EAED 37%, #F1F3F4 63%);
		background-size: 400% 100%;
		animation: gm-sk-shimmer 1.4s ease infinite;
	}

	.gm-sk-line {
		border-radius: 8rpx;
	}

	@keyframes gm-sk-shimmer {
		0% {
			background-position: 100% 0;
		}

		100% {
			background-position: 0 0;
		}
	}

	/* 网络异常重试提示 */
	.gm-net-error {
		display: flex;
		align-items: center;
		justify-content: center;
		margin: 0 24rpx 12rpx;
		padding: 14rpx 20rpx;
		background-color: #FEF1E6;
		border-radius: 12rpx;
	}

	.gm-net-error-text {
		font-size: 24rpx;
		color: #B26A00;
	}

	.gm-net-error-retry {
		margin-left: 12rpx;
		font-size: 24rpx;
		font-weight: 600;
		color: #007B8B;
	}

	/* 列表标题 + 排序 */
	.gm-list-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 4rpx 24rpx 16rpx;
		/* 预留 1rpx 边框，滚动时显示，避免出现时跳动 */
		border-bottom: 1rpx solid transparent;
		transition: border-color 150ms ease;
	}

	.gm-list-header-bordered {
		border-bottom-color: #E8EAED;
	}

	.gm-list-title {
		font-size: 38rpx;
		font-weight: 700;
		color: #202124;
	}

	.gm-list-sort {
		display: flex;
		align-items: center;
		gap: 8rpx;
	}

	.gm-sort-item {
		font-size: 24rpx;
		color: #5F6368;
		padding: 6rpx 20rpx;
		border-radius: 100rpx;
		border: 1.5rpx solid #E8EAED;
		background-color: #FFFFFF;
	}

	.gm-sort-creator-wrap {
		display: inline-flex;
	}

	.gm-sort-creator {
		max-width: 180rpx;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.gm-sort-active {
		color: #FFFFFF;
		background-color: #007B8B;
		border-color: #007B8B;
	}

	/* 地图列表卡片样式 */
	.gm-place-item-card {
		display: flex;
		flex-direction: column;
		padding: 16rpx 16rpx;
		margin-bottom: 12rpx;
		border-radius: 0;
		background-color: #FFFFFF;
		box-shadow: 0 1rpx 4rpx rgba(0, 0, 0, 0.08);
		cursor: pointer;
	}

	/* 卡片主体：信息 + 图片 横排 */
	.gm-place-card-main {
		display: flex;
		align-items: stretch;
	}

	.gm-place-item-card:active {
		background-color: #F8F9FA;
	}

	/* 卡片左侧内容区 */
	.gm-place-card-content {
		flex: 1;
		display: flex;
		flex-direction: column;
		justify-content: flex-start;
		overflow: hidden;
		padding-right: 16rpx;
	}

	/* 卡片右侧图片区 */
	.gm-place-card-image {
		width: 120rpx;
		height: 120rpx;
		flex-shrink: 0;
		border-radius: 12rpx;
		overflow: hidden;
		background-color: #F1F3F4;
	}

	/* 列表评分：数字 + 五星（支持半星）+ 数量 */
	.gm-place-info-row {
		font-size: 22rpx;
	}

	.gm-place-info-row .gm-place-dim {
		font-size: 22rpx;
	}

	/* 列表回到顶部 */
	.gm-back-top {
		position: absolute;
		right: 24rpx;
		bottom: 32rpx;
		z-index: 20;
		width: 72rpx;
		height: 72rpx;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.96);
		box-shadow: 0 2rpx 10rpx rgba(0, 0, 0, 0.18);
	}

	.gm-place-rating-num {
		flex-shrink: 0;
		font-size: 22rpx;
		font-weight: 600;
		color: #202124;
		margin-right: 6rpx;
	}

	.gm-place-rating-stars {
		position: relative;
		display: inline-block;
		flex-shrink: 0;
		font-size: 20rpx;
		line-height: 1;
		letter-spacing: 2rpx;
		margin-right: 6rpx;
	}

	.gm-place-rating-stars-bg {
		color: #DADCE0;
	}

	.gm-place-rating-stars-fill {
		position: absolute;
		top: 0;
		left: 0;
		white-space: nowrap;
		overflow: hidden;
		color: #FBBC04;
	}

	.gm-place-rating-count {
		flex-shrink: 0;
		font-size: 22rpx;
		color: #5F6368;
	}

	/* 卡片底部最新评价 */
	.gm-place-comment {
		display: flex;
		align-items: center;
		margin-top: 0rpx;
	}

	.gm-place-comment-avatar {
		width: 42rpx;
		height: 42rpx;
		border-radius: 50%;
		background-color: #007B8B;
		display: flex;
		align-items: center;
		justify-content: center;
		line-height: 1;
		font-size: 0;
		flex-shrink: 0;
		margin-right: 8rpx;
	}

	.gm-place-comment-text {
		flex: 1;
		font-size: 26rpx;
		color: #5F6368;
		line-height: 1.5;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		overflow: hidden;
	}

	/* 列表到底提示 */
	.gm-list-end {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 20rpx 0;
	}

	.gm-list-end-line {
		width: 48rpx;
		height: 1rpx;
		background-color: #E8EAED;
	}

	.gm-list-end-text {
		margin: 0 16rpx;
		font-size: 24rpx;
		color: #9AA0A6;
	}
</style>
