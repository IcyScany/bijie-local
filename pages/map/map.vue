<template>
	<view class="gm-page" :style="pageStyle">
		<!-- 地图 + 列表 -->
		<MapExplorer
			ref="explorerRef"
			:center="center"
			:scale="scale"
			:markers="mapMarkers"
			:list="spots"
			:loading="loading"
			:loading-more="loadingMore"
			:has-more="hasMore"
			:image-map="imageMap"
			:category-label="categoryLabel"
			:user-location="userLocation"
			:hide-sheet="detailVisible || searchActive"
			:detail-active="detailVisible"
			:detail-height="detailCoverVh"
			:search-active="searchActive"
			v-model:sort-by="sortBy"
			:creator-options="creatorOptions"
			:contributor-name="filterContributorName"
			@update:contributor="onContributorChange"
			:default-collapsed="true"
			:show-locate="!searchActive"
			:fit-points="overviewPoints"
			:external-touching="mapTouching"
			:network-error="loadError"
			@select="focusSpot"
			@loadmore="loadMore"
			@retry="reloadSpots"
			@map-tap="closeDetail"
			@locate="locateMe"
			@overview="onOverview"
			@export="goExport"
		/>

		<!-- 搜索 + 分类 -->
		<MapSearchBar
			ref="searchBarRef"
			:categories="categories"
			v-model:category="category"
			v-model:keyword="searchKeyword"
			:spots="spots"
			:user-location="userLocation"
			@select-spot="onSelectSpotFromSearch"
			@add-uncollected="onAddUncollected"
			@preview-poi="onPreviewPoi"
			@search-state="onSearchState"
		/>

		<!-- 地点详情（含写评价、反馈） -->
		<SpotDetailSheet
			:visible="detailVisible"
			:spot="currentSpot"
			:rating="currentRating"
			:images="currentThumbs"
			:comments="comments"
			:comments-loading="commentsLoading"
			:has-coord="hasCoord"
			:avatar-map="commentAvatarMap"
			:favorite="isFavorite"
			:full="detailFull"
			@close="closeDetail"
			@preview="previewImage"
			@route="goHere"
			@comment-added="onCommentAdded"
			@comment-removed="onCommentRemoved"
			@favorite="toggleFavorite"
			@add-image="chooseSpotImages"
			@sheet-touching="mapTouching = $event"
			@cover-height="detailCoverVh = $event"
		/>

		<place-guide-dialog :visible="showFirstGuide" @close="closeFirstGuide" />
		<update-log-dialog :visible="showUpdateLog" @close="closeUpdateLog" />
		<profile-setup-dialog :visible="showProfileSetup" @close="closeProfileSetup" />
	</view>
</template>

<script setup>
	import { ref, computed, watch, nextTick } from 'vue'
	import { onLoad, onShow, onHide, onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app'
	import { ensureLogin, getToken, isAuthError, relogin, isAdmin, getUserInfo } from '@/utils/auth.js'
	import { getMapCategories } from '@/utils/placeTypes.js'
	import { distanceMeters } from '@/utils/geo.js'
	import { useSpotExplorer } from '@/utils/useSpotExplorer.js'
	import { compressImage, filterOversizeImages } from '@/utils/image.js'
	import { requestResultSubscribe } from '@/utils/subscribe.js'
	import { formatAddress } from '@/utils/address.js'
	import MapExplorer from './components/MapExplorer.vue'
	import MapSearchBar from './components/MapSearchBar.vue'
	import SpotDetailSheet from './components/SpotDetailSheet.vue'
	import PlaceGuideDialog from '@/components/PlaceGuideDialog.vue'
	import UpdateLogDialog from '@/components/UpdateLogDialog.vue'
	import ProfileSetupDialog from '@/components/ProfileSetupDialog.vue'
	import { APP_VERSION, compareVersion, getRuntimeVersion, SHOW_UPDATE_LOG } from '@/utils/version.js'

	// 首次使用小程序时展示一次说明（之后不再展示）
	const FIRST_GUIDE_KEY = 'guide_first_use_shown'
	const showFirstGuide = ref(false)
	let firstGuideChecked = false

	// 首次使用小程序时直接请求微信头像与昵称（仅弹一次）
	const PROFILE_SETUP_KEY = 'profile_setup_prompted'
	const showProfileSetup = ref(false)
	let profileSetupChecked = false

	const spotsObj = uniCloud.importObject('spots', {
		customUI: true
	})

	const spotFavObj = uniCloud.importObject('spot-favorites', {
		customUI: true
	})

	// 顶部筛选：全部 + 由 place-types.json 控制的类型（map !== false 才会显示）
	const categories = [{
		label: '全部',
		value: 'all'
	}, ...getMapCategories()]

	const category = ref('food')
	const searchKeyword = ref('')
	// 创建者筛选（按共创者名称，所有用户可用）
	const filterContributorName = ref('')
	const creatorOptions = ref([])
	let creatorsLoaded = false
	// 通过分享打开时，待定位并展开的地点 id
	const pendingShareSpotId = ref('')
	// 管理员更新日志（新版本首次进入展示一次）
	const UPDATE_SEEN_KEY = 'admin_update_seen_version'
	const showUpdateLog = ref(false)

	// 容器高度取窗口可视高度，避免 100vh 偏差在底部露出地图
	const pageHeight = ref(0)
	const pageStyle = computed(() => pageHeight.value ? { height: pageHeight.value + 'px' } : {})

	// 当前分类标题：全部时展示「本地生活」
	const categoryLabel = computed(() => {
		if (category.value === 'all') return '本地生活'
		const found = categories.find(c => c.value === category.value)
		return found ? found.label : '本地生活'
	})

	// 列表排序：default | rating | distance（默认按距离）
	const sortBy = ref('distance')
	// 用户当前位置（用于距离排序/展示）
	const userLocation = ref(null)
	// 首次进入是否已把地图中心定位到用户位置（仅首次，避免从其他页返回时打断浏览）
	const centeredToUser = ref(false)
	// 详情面板拖动中：临时禁用地图手势，避免触摸穿透
	const mapTouching = ref(false)
	// 地图容器引用：用于强制重新居中（回到当前位置）
	const explorerRef = ref(null)
	// 详情面板高度（vh）：详情打开时地图据此收缩，避免重叠、保证地图仍可拖动
	const detailCoverVh = ref(0)

	const loading = ref(false)
	const loadingMore = ref(false)
	// 云端加载失败标记（用于展示重试提示）
	const loadError = ref(false)

	// 收藏（云端存储）
	const favoriteIds = ref([])

	const spots = ref([])
	const pageSize = 15
	const page = ref(1)
	const hasMore = ref(true)
	const SPOTS_CACHE_KEY = 'spots_cache'
	// 缓存有效期：超过则不再作为“秒出”数据展示，避免过旧数据掩盖故障
	const CACHE_TTL = 30 * 60 * 1000

	const uploadingImage = ref(false)
	// 加载序号：丢弃过期的异步结果（避免分类全览与普通加载互相覆盖）
	let loadSeq = 0
	// 是否处于地点全览状态（全览时忽略定位回调触发的普通分页加载）
	let overviewMode = false
	// 首次进入是否已完成默认美食全览
	let initialOverviewLoaded = false
	// 首次进入的全览是否等待定位完成后加载（保证按距离排序）
	let pendingInitialOverview = false
	// 地点全览的点集合（传给地图 include-points）
	const overviewPoints = ref([])
	// 未收录地点预览（仅地图上临时展示，不进入列表）
	const previewPoi = ref(null)

	// 地图浏览通用逻辑：选中/详情/评价/图片/收藏状态/标记
	const {
		imageMap,
		center,
		scale,
		detailVisible,
		detailFull,
		currentSpot,
		comments,
		commentsLoading,
		commentAvatarMap,
		currentImages,
		currentThumbs,
		hasCoord,
		currentRating,
		isFavorite,
		markers,
		resolveSpotImages,
		loadComments,
		onCommentAdded,
		onCommentRemoved,
		previewImage,
		closeDetail,
		focusSpot,
		goHere
	} = useSpotExplorer({
		list: spots,
		favoriteIds
	})

	// 地图标记：地点标记 + 未收录地点预览的临时标记
	const mapMarkers = computed(() => {
		const base = markers.value || []
		const p = previewPoi.value
		if (!p) return base
		return base.concat([{
			id: 999999,
			longitude: p.longitude,
			latitude: p.latitude,
			title: p.title || '未收录地点',
			type: 'other',
			selected: true,
			rating: 0,
			rating_count: 0,
			iconPath: '/static/img/round-pushpin.png',
			width: 40,
			height: 40,
			anchor: { x: 0.5, y: 0.92 }
		}])
	})

	// 毕节（七星关区）中心与判定半径：定位超出该半径视为非毕节地区（可调整）
	const BIJIE_CENTER = { longitude: 105.2844, latitude: 27.2987 }
	const BIJIE_RADIUS_M = 80000
	let offBijiePrompted = false

	function inBijie(lat, lng) {
		const d = distanceMeters(BIJIE_CENTER.latitude, BIJIE_CENTER.longitude, lat, lng)
		return d == null ? true : d <= BIJIE_RADIUS_M
	}

	// 一键回到毕节
	function goToBijie() {
		center.value = {
			longitude: BIJIE_CENTER.longitude,
			latitude: BIJIE_CENTER.latitude
		}
		scale.value = 16
	}

	// 告知用户定位不在毕节，并提供一键跳转
	function promptOffBijie() {
		uni.showModal({
			title: '当前不在毕节',
			content: '没有定位到毕节地区，已为你展示毕节的地点。是否切换到毕节？',
			confirmText: '去毕节',
			cancelText: '取消',
			success: (res) => {
				if (res.confirm) goToBijie()
			}
		})
	}

	// 搜索结果中选中地点：仅在地图上定位展示该地点（不打开详情）
	function onSelectSpotFromSearch(spot) {
		if (!spot || !spot._id) return
		previewPoi.value = null
		let index = spots.value.findIndex(s => s._id === spot._id)
		if (index === -1) {
			spots.value = spots.value.concat([spot])
			index = spots.value.length - 1
		}
		const lng = Number(spot.longitude)
		const lat = Number(spot.latitude)
		if (Number.isFinite(lng) && Number.isFinite(lat)) {
			center.value = {
				longitude: lng,
				latitude: lat
			}
			scale.value = 16
		}
	}

	// 搜索中选中未收录地点：仅在地图上预览该地点（不跳转新增页）
	function onPreviewPoi(poi) {
		if (!poi) return
		const lng = Number(poi.longitude)
		const lat = Number(poi.latitude)
		if (!Number.isFinite(lng) || !Number.isFinite(lat)) return
		previewPoi.value = {
			title: poi.title || '未收录地点',
			longitude: lng,
			latitude: lat
		}
		center.value = {
			longitude: lng,
			latitude: lat
		}
		scale.value = 16
	}

	// 搜索中选中未收录地点：预填新增表单后跳转（仅管理员）
	function onAddUncollected(poi) {
		if (!poi || !isAdmin()) return
		previewPoi.value = null
		uni.setStorageSync('contribute_prefill', {
			mode: 'new',
			name: poi.title || '',
			address: formatAddress(poi.address || ''),
			longitude: poi.longitude,
			latitude: poi.latitude
		})
		uni.navigateTo({
			url: '/pages/contribute/contribute'
		})
	}

	// 搜索栏引用：离开页面时收起搜索
	const searchBarRef = ref(null)
	// 是否处于搜索状态（搜索时隐藏地点列表面板）
	const searchActive = ref(false)

	// 搜索状态变化：进入搜索时先收起已打开的地点详情
	function onSearchState(active) {
		searchActive.value = active
		if (active) {
			closeDetail()
		}
	}

	// 地点全览：调整地图视野刚好展示当前分类所有地点
	function onOverview() {
		overviewMode = true
		closeDetail()
		page.value = 1
		hasMore.value = true
		loadOverview()
	}

	// 地点全览导出
	function goExport() {
		uni.navigateTo({
			url: '/pages/admin/export'
		})
	}

	// 回到我的位置：定位并平移到当前位置
	const locateMe = () => {		uni.getLocation({
			type: 'gcj02',
			success: (res) => {
				userLocation.value = {
					latitude: res.latitude,
					longitude: res.longitude
				}
				// 定位不在毕节：自动切换到毕节
				if (!inBijie(res.latitude, res.longitude)) {
					goToBijie()
					uni.showToast({
						title: '已为你切换到毕节',
						icon: 'none'
					})
					return
				}
				center.value = {
					longitude: res.longitude,
					latitude: res.latitude
				}
				scale.value = 16
				// 强制重新居中：用户拖动过地图后仅改 center 可能不生效，会导致「点了没反应」
				nextTick(() => {
					if (explorerRef.value && explorerRef.value.moveToLocation) {
						explorerRef.value.moveToLocation(res.longitude, res.latitude)
					}
				})
			},
			fail: () => {
				uni.showToast({
					title: '定位失败，请检查定位权限',
					icon: 'none'
				})
			}
		})
	}

	// 获取用户当前位置：定位结束后统一拉取一次数据（距离排序依赖定位）
	function fetchUserLocation() {
		let settled = false
		const finish = () => {
			if (settled) return
			settled = true
			// 处于地点全览状态时，不再用普通分页加载覆盖全览结果
			if (overviewMode) {
				// 首次进入：定位完成后再加载美食全览，保证按距离排序
				if (pendingInitialOverview) {
					pendingInitialOverview = false
					page.value = 1
					hasMore.value = true
					loadOverview()
				}
				return
			}
			loadSpots()
		}
		// 兜底：定位长期无回调时仍能加载一次
		const timer = setTimeout(finish, 8000)
		uni.getLocation({
			type: 'gcj02',
			success: (res) => {
				userLocation.value = {
					latitude: res.latitude,
					longitude: res.longitude
				}
				// 全览状态下不覆盖地图中心/缩放，仅更新定位用于距离排序
				if (!overviewMode) {
					if (!inBijie(res.latitude, res.longitude)) {
						// 定位不在毕节：自动切换到毕节
						if (!centeredToUser.value) {
							centeredToUser.value = true
							goToBijie()
							uni.showToast({
								title: '已为你切换到毕节',
								icon: 'none'
							})
						}
					} else if (!centeredToUser.value) {
						// 首次进入时把地图中心定位到用户当前位置（初始缩小视野）
						centeredToUser.value = true
						center.value = {
							longitude: res.longitude,
							latitude: res.latitude
						}
						scale.value = 14
					}
				}
				clearTimeout(timer)
				finish()
			},
			fail: () => {
				userLocation.value = null
				clearTimeout(timer)
				finish()
			}
		})
	}

	// 通过分享卡片打开：记录目标地点
	onLoad((query) => {
		if (query && query.spot) {
			pendingShareSpotId.value = String(query.spot)
		}
	})

	// 分享当前地点（详情打开时）；否则分享小程序
	onShareAppMessage(() => {
		const spot = currentSpot.value
		if (spot && spot._id) {
			return {
				title: shareTitle(spot),
				path: '/pages/map/map?spot=' + spot._id,
				imageUrl: shareImageFor(spot)
			}
		}
		return {
			title: '毕节小摊边 · 本地生活地图',
			path: '/pages/map/map',
			imageUrl: '/static/img/default_spot.png'
		}
	})

	onShareTimeline(() => {
		const spot = currentSpot.value
		if (spot && spot._id) {
			return {
				title: shareTitle(spot),
				query: 'spot=' + spot._id,
				imageUrl: shareImageFor(spot)
			}
		}
		return {
			title: '毕节小摊边 · 本地生活地图'
		}
	})

	// 分享标题：地点名 + 地址
	function shareTitle(spot) {
		const name = (spot && spot.name) || '毕节小摊边'
		const address = spot && spot.address ? ' · ' + spot.address : ''
		return (name + address).slice(0, 60)
	}

	// 分享图：优先缩略图，转 jpg（微信分享图不支持 webp）
	function shareImageFor(spot) {
		let url = (spot && (spot.thumb || (Array.isArray(spot.image_urls) && spot.image_urls[0]))) || ''
		if (!url) return '/static/img/default_spot.png'
		if (url.indexOf('x-oss-process') !== -1) {
			url = url.replace(/format,webp/g, 'format,jpg')
			url = url.replace(/w_1600/g, 'w_600')
		}
		return url
	}

	// 打开分享带来的地点：定位并展开详情（不在当前列表则单独拉取）
	async function focusSharedSpot() {
		const id = pendingShareSpotId.value
		if (!id) return
		pendingShareSpotId.value = ''
		let index = spots.value.findIndex(s => s._id === id)
		if (index === -1) {
			try {
				const res = await spotsObj.getDetail(id)
				const spot = res && res.data
				if (spot && spot._id && (!spot.status || spot.status === 'approved')) {
					spots.value = spots.value.concat([spot])
					index = spots.value.length - 1
				}
			} catch (e) {}
		}
		if (index > -1) {
			focusSpot(index, 'list')
		} else {
			uni.showToast({
				title: '地点不存在或未通过审核',
				icon: 'none'
			})
		}
	}

	// 直接按 id 打开地点详情：带 loading，不等待定位/列表加载
	async function openSpotById(id) {
		if (!id) return
		uni.showLoading({
			title: '加载中...',
			mask: true
		})
		try {
			let index = spots.value.findIndex(s => s._id === id)
			if (index === -1) {
				const res = await spotsObj.getDetail(id)
				const spot = res && res.data
				if (spot && spot._id && (!spot.status || spot.status === 'approved')) {
					index = spots.value.findIndex(s => s._id === id)
					if (index === -1) {
						spots.value = spots.value.concat([spot])
						index = spots.value.length - 1
					}
				}
			}
			if (index > -1) {
				focusSpot(index, 'list')
			} else {
				uni.showToast({
					title: '地点不存在或未通过审核',
					icon: 'none'
				})
			}
		} catch (e) {
			uni.showToast({
				title: '打开失败',
				icon: 'none'
			})
		} finally {
			uni.hideLoading()
		}
	}

	onShow(() => {
		// 从「去哪儿」跳转：直接打开指定地点详情（不等待定位/列表）
		try {
			const pendingSpotId = uni.getStorageSync('open_spot_id')
			if (pendingSpotId) {
				uni.removeStorageSync('open_spot_id')
				openSpotById(String(pendingSpotId))
			}
		} catch (e) {}
		try {
			const info = uni.getWindowInfo ? uni.getWindowInfo() : uni.getSystemInfoSync()
			pageHeight.value = info.windowHeight || 0
		} catch (e) {}
		loadFavorites()
		// 首次进入：默认美食全览（等待定位完成后再加载，确保按距离排序；期间显示加载态）
		if (!initialOverviewLoaded) {
			initialOverviewLoaded = true
			overviewMode = true
			pendingInitialOverview = true
			loading.value = true
		}
		fetchUserLocation()
		// 加载创建者筛选选项（每次进入仅加载一次）
		if (!creatorsLoaded) {
			creatorsLoaded = true
			loadCreators()
		}
		// 返回页面时若详情仍打开，重新拉取该地点评价，保证数据最新
		if (detailVisible.value) {
			loadComments()
		}
		// 首次使用：直接请求微信头像与昵称（优先于其他弹窗）
		maybeShowProfileSetup()
		// 首次使用说明：若资料弹窗本次要显示则跳过，下次进入再展示
		if (!firstGuideChecked) {
			firstGuideChecked = true
			if (!showProfileSetup.value) {
				try {
					if (!uni.getStorageSync(FIRST_GUIDE_KEY)) {
						uni.setStorageSync(FIRST_GUIDE_KEY, 1)
						showFirstGuide.value = true
					}
				} catch (e) {}
			}
		}
		// 管理员：新版本首次进入展示更新日志
		maybeShowUpdateLog()
	})

	function closeFirstGuide() {
		showFirstGuide.value = false
	}

	// 首次使用：若资料仍为默认（未设置头像昵称），直接请求微信头像与昵称
	function maybeShowProfileSetup() {
		if (profileSetupChecked) return
		profileSetupChecked = true
		try {
			// 本方案已弹过则不重复（跨新旧版本：老用户没有该标记，未完善时仍会弹一次）
			if (uni.getStorageSync(PROFILE_SETUP_KEY)) return
		} catch (e) {}
		const info = getUserInfo()
		const name = String(info.nickname || '')
		if (name && !/^用户.{4}$/.test(name)) return
		showProfileSetup.value = true
	}

	function closeProfileSetup() {
		showProfileSetup.value = false
		try {
			uni.setStorageSync(PROFILE_SETUP_KEY, 1)
		} catch (e) {}
	}

	// 管理员：版本发布后首次进入展示一次更新日志
	function maybeShowUpdateLog() {
		// 本次发版不展示自动更新弹窗（长按「关于」仍可查看完整日志）
		if (!SHOW_UPDATE_LOG) return
		if (!isAdmin()) return
		// 避免与首次使用说明/资料弹窗同时弹出
		if (showFirstGuide.value || showProfileSetup.value) return
		// 正式版：要求 version.js 的版本与实际应用版本一致，才展示（避免新版本弹旧清单）
		const runtime = getRuntimeVersion()
		if (runtime && compareVersion(runtime, APP_VERSION) !== 0) return
		// 该版本已弹过则不再弹
		let seen = ''
		try {
			seen = uni.getStorageSync(UPDATE_SEEN_KEY) || ''
		} catch (e) {}
		if (seen && compareVersion(seen, APP_VERSION) === 0) return
		showUpdateLog.value = true
	}

	function closeUpdateLog() {
		showUpdateLog.value = false
		try {
			uni.setStorageSync(UPDATE_SEEN_KEY, APP_VERSION)
		} catch (e) {}
	}

	// 离开页面时收起搜索状态，恢复 tabbar
	onHide(() => {
		if (searchBarRef.value && searchBarRef.value.closeSearch) {
			searchBarRef.value.closeSearch()
		}
	})

	// 排序变化时按新排序重新拉取（显示骨架屏）
	watch(sortBy, () => {
		reloadSpots()
	})

	// 分类切换：先关闭详情，再全览该分类所有地点（地图刚好展示全部）
	watch(category, () => {
		overviewMode = true
		closeDetail()
		page.value = 1
		hasMore.value = true
		loadOverview()
	})

	// 关键词搜索防抖后重新拉取
	let searchTimer = null
	watch(searchKeyword, () => {
		closeDetail()
		if (searchTimer) clearTimeout(searchTimer)
		searchTimer = setTimeout(() => {
			searchTimer = null
			reloadSpots()
		}, 300)
	})

	// 重置到首屏并按当前筛选重新拉取（强制显示加载动效）
	function reloadSpots() {
		overviewMode = false
		previewPoi.value = null
		page.value = 1
		hasMore.value = true
		loadSpots(true)
	}

	// 是否处于默认筛选（全部 + 无关键词），仅此时使用缓存
	function isDefaultFilter() {
		return category.value === 'all' && !searchKeyword.value.trim() && !filterContributorName.value
	}

	// 加载创建者筛选选项（公开，仅名称）
	async function loadCreators() {
		try {
			const res = await spotsObj.listContributorNames()
			creatorOptions.value = (res && res.list) || []
		} catch (e) {
			creatorOptions.value = []
		}
	}

	function onContributorChange(value) {
		filterContributorName.value = value || ''
		closeDetail()
		reloadSpots()
	}

	async function loadFavorites() {
		try {
			await ensureLogin()
			const res = await spotFavObj.ids(getToken())
			favoriteIds.value = (res && res.data) || []
		} catch (e) {
			favoriteIds.value = []
		}
	}

	async function toggleFavorite() {
		const spot = currentSpot.value
		if (!spot || !spot._id) return
		const id = spot._id
		try {
			await ensureLogin()
		} catch (e) {
			uni.showToast({
				title: (e && e.message) || '登录失败',
				icon: 'none'
			})
			return
		}
		try {
			let res
			try {
				res = await spotFavObj.toggle(id, getToken())
			} catch (err) {
				if (!isAuthError(err)) throw err
				await relogin()
				res = await spotFavObj.toggle(id, getToken())
			}
			const filled = !!(res && res.data && res.data.filled)
			const list = favoriteIds.value.slice()
			const idx = list.indexOf(id)
			if (filled) {
				if (idx === -1) list.unshift(id)
				uni.showToast({
					title: '已收藏',
					icon: 'success'
				})
			} else {
				if (idx !== -1) list.splice(idx, 1)
				uni.showToast({
					title: '已取消收藏',
					icon: 'none'
				})
			}
			favoriteIds.value = list
		} catch (err) {
			uni.showToast({
				title: (err && (err.errMsg || err.message)) || '操作失败',
				icon: 'none'
			})
		}
	}

	function readCache() {
		try {
			const cache = uni.getStorageSync(SPOTS_CACHE_KEY)
			if (cache && Array.isArray(cache.list)) {
				const ts = Number(cache.ts) || 0
				const fresh = !!ts && (Date.now() - ts) <= CACHE_TTL
				return {
					list: cache.list,
					fresh
				}
			}
		} catch (e) {}
		return {
			list: [],
			fresh: false
		}
	}

	function writeCache(list) {
		try {
			uni.setStorageSync(SPOTS_CACHE_KEY, {
				ts: Date.now(),
				list
			})
		} catch (e) {}
	}

	function fetchSpots(pageNo, size) {
		const loc = userLocation.value
		const keyword = searchKeyword.value.trim()
		return spotsObj.getList({
			status: 'approved',
			withRating: true,
			page: pageNo,
			pageSize: size || pageSize,
			sort: sortBy.value,
			type: category.value !== 'all' ? category.value : undefined,
			keyword: keyword || undefined,
			contributorName: filterContributorName.value || undefined,
			latitude: loc ? loc.latitude : undefined,
			longitude: loc ? loc.longitude : undefined
		})
	}

	// 拉取已通过审核的地点：先用缓存秒出，再拉首屏
	async function loadSpots(forceLoading) {
		const seq = ++loadSeq
		let usedCache = false
		if (!spots.value.length) {
			const cached = isDefaultFilter() ? readCache() : { list: [], fresh: false }
			// 仅用未过期的缓存秒出；过旧缓存不再展示，避免掩盖真实故障
			if (cached.list.length && cached.fresh) {
				spots.value = cached.list
				usedCache = true
				resolveSpotImages(cached.list)
			}
		}
		loading.value = forceLoading ? true : !spots.value.length
		try {
			const res = await fetchSpots(1)
			if (seq !== loadSeq) return
			const list = res.list || []
			spots.value = list
			// 若详情正打开且该地点不在新列表中，补充进去，避免详情/标记错位
			const openedSpot = currentSpot.value
			if (openedSpot && openedSpot._id && detailVisible.value && !list.some(s => s._id === openedSpot._id)) {
				spots.value = list.concat([openedSpot])
			}
			page.value = 1
			hasMore.value = list.length < (res.total || 0)
			resolveSpotImages(list)
			if (pendingShareSpotId.value) {
				focusSharedSpot()
			}
			loadError.value = false
			if (isDefaultFilter()) writeCache(list)
		} catch (err) {
			if (seq !== loadSeq) return
			loadError.value = true
			const msg = (err && (err.errMsg || err.message)) || '地点加载失败'
			uni.showToast({
				title: (usedCache || spots.value.length) ? '网络异常，显示的是上次数据' : msg,
				icon: 'none'
			})
		} finally {
			if (seq === loadSeq) loading.value = false
		}
	}

	// 拉取当前筛选下所有地点（用于地点全览，最多 500 条）
	async function fetchAllSpots() {
		const size = 100
		const MAX = 500
		let list = []
		let pageNo = 1
		while (list.length < MAX) {
			const res = await fetchSpots(pageNo, size)
			const batch = (res && res.list) || []
			const total = (res && res.total) || 0
			list = list.concat(batch)
			if (!batch.length || list.length >= total) break
			pageNo += 1
		}
		return list.slice(0, MAX)
	}

	// 让地图视野刚好包含给定地点
	function fitMapToSpots(list) {
		const points = (list || [])
			.map(s => ({
				latitude: Number(s && s.latitude),
				longitude: Number(s && s.longitude)
			}))
			.filter(p => Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180)
		if (!points.length) return
		let minLat = points[0].latitude
		let maxLat = points[0].latitude
		let minLng = points[0].longitude
		let maxLng = points[0].longitude
		points.forEach(p => {
			if (p.latitude < minLat) minLat = p.latitude
			if (p.latitude > maxLat) maxLat = p.latitude
			if (p.longitude < minLng) minLng = p.longitude
			if (p.longitude > maxLng) maxLng = p.longitude
		})
		const centerLat = (minLat + maxLat) / 2
		const centerLng = (minLng + maxLng) / 2
		let mapScale = 16
		let spanLatM = 0
		let spanLngM = 0
		let winW = 375
		let winH = 667
		let info = null
		let viewW = 0
		let viewH = 0
		let needMPP = 0
		let base = 0
		let raw = 0
		if (points.length > 1) {
			spanLatM = (maxLat - minLat) * 111000
			spanLngM = (maxLng - minLng) * 111000 * Math.cos(centerLat * Math.PI / 180)
			try {
				info = uni.getSystemInfoSync()
				winW = info.windowWidth || winW
				winH = info.windowHeight || winH
			} catch (e) {}
			viewW = Math.max(120, winW - 80)
			viewH = Math.max(120, winH - 220)
			needMPP = Math.max(spanLngM / viewW, spanLatM / viewH)
			if (needMPP > 0 && Number.isFinite(needMPP)) {
				base = 156543.03392 * Math.cos(centerLat * Math.PI / 180)
				raw = Math.log(base / needMPP) / Math.LN2
				mapScale = Math.floor(raw)
			}
			if (!Number.isFinite(mapScale)) mapScale = 14
			mapScale = Math.max(3, Math.min(18, mapScale))
		}
		// 同步更新地图中心与缩放（props 驱动地图移动与缩放）
		center.value = {
			longitude: centerLng,
			latitude: centerLat
		}
		scale.value = mapScale
		// 全览后不再让首次定位回调覆盖地图中心
		centeredToUser.value = true
		// 通过地图 include-points 让视野刚好包含所有地点（先清空再设置以触发更新）
		overviewPoints.value = []
		nextTick(() => {
			overviewPoints.value = points
		})
	}

	// 地点全览：加载当前筛选下全部地点，并调整地图刚好展示所有地点
	async function loadOverview() {
		const seq = ++loadSeq
		previewPoi.value = null
		loading.value = true
		try {
			const list = await fetchAllSpots()
			if (seq !== loadSeq) return
			spots.value = list
			page.value = 1
			hasMore.value = false
			resolveSpotImages(list)
			loadError.value = false
			await nextTick()
			if (seq !== loadSeq) return
			fitMapToSpots(list)
		} catch (err) {
			if (seq !== loadSeq) return
			loadError.value = true
			uni.showToast({
				title: (err && (err.errMsg || err.message)) || '地点加载失败',
				icon: 'none'
			})
		} finally {
			if (seq === loadSeq) loading.value = false
		}
	}

	// 列表滚动到底部加载下一页
	async function loadMore() {
		if (loading.value || loadingMore.value || !hasMore.value) return
		loadingMore.value = true
		try {
			const next = page.value + 1
			const res = await fetchSpots(next)
			const list = res.list || []
			if (list.length) {
				spots.value = spots.value.concat(list)
				page.value = next
				resolveSpotImages(list)
			}
			hasMore.value = spots.value.length < (res.total || 0)
		} catch (e) {
		} finally {
			loadingMore.value = false
		}
	}

	// 在当前页为地点补充图片（仅管理员，一次最多 5 张，需审核）
	async function chooseSpotImages() {
		const spot = currentSpot.value
		if (!spot || !spot._id) return
		if (!isAdmin()) {
			uni.showToast({
				title: '仅管理员可补充图片',
				icon: 'none'
			})
			return
		}
		const count = Math.max(1, Math.min(5, 9 - ((spot.images && spot.images.length) || 0)))
		// 选图前请求「审核结果通知」订阅（需在点击上下文触发），再打开相册
		await requestResultSubscribe()
		uni.chooseImage({
			count,
			sizeType: ['compressed'],
			sourceType: ['album', 'camera'],
			success: (res) => {
				uploadSpotImages(res.tempFilePaths)
			}
		})
	}

	async function uploadSpotImages(filePaths) {
		if (uploadingImage.value) return
		const spot = currentSpot.value
		if (!spot || !spot._id) return
		try {
			await ensureLogin()
		} catch (e) {
			uni.showToast({
				title: (e && e.message) || '登录失败',
				icon: 'none'
			})
			return
		}
		const spotId = spot._id
		uploadingImage.value = true
		uni.showLoading({
			title: '上传中...'
		})
		let ok = []
		let oversize = 0
		let ids = []
		let filePath = ''
		let ext = ''
		let cloudPath = ''
		let up = null
		let res = null
		let pending = true
		let detail = null
		let filterRes = null
		let loopIndex = 0
		try {
			filterRes = await filterOversizeImages(filePaths)
			ok = filterRes.ok || []
			oversize = filterRes.oversize || 0
			if (oversize) {
				uni.showToast({
					title: '有 ' + oversize + ' 张图片超过 6MB，已跳过',
					icon: 'none'
				})
			}
			if (!ok.length) return
			for (loopIndex = 0; loopIndex < ok.length; loopIndex++) {
				filePath = await compressImage(ok[loopIndex])
				ext = (filePath.split('.').pop() || 'jpg').toLowerCase()
				cloudPath = 'spots/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext
				up = await uniCloud.uploadFile({
					filePath,
					cloudPath
				})
				ids.push(up.fileID)
			}
			try {
				res = await spotsObj.addImages(spotId, ids, getToken())
			} catch (err) {
				if (!isAuthError(err)) throw err
				await relogin()
				res = await spotsObj.addImages(spotId, ids, getToken())
			}
			// 普通管理员：提交后进入待审核；超级管理员：直接生效
			pending = !(res && res.pending === false)
			if (!pending) {
				try {
					detail = await spotsObj.getDetail(spotId)
					if (detail && detail.data && currentSpot.value) {
						currentSpot.value = Object.assign({}, currentSpot.value, detail.data)
					}
				} catch (e) {}
			}
			uni.showToast({
				title: pending ? '已提交，等待审核' : '已添加图片',
				icon: 'none'
			})
		} catch (err) {
			uni.showToast({
				title: (err && (err.errMsg || err.message)) || '上传失败',
				icon: 'none'
			})
		} finally {
			uploadingImage.value = false
			uni.hideLoading()
		}
	}
</script>
