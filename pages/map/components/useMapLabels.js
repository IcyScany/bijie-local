import { ref, watch, onMounted, onUnmounted } from 'vue'
import { getTypeIcon, getTypeColor } from '@/utils/placeTypes.js'

// 标签模式起始缩放：达到该级别后地图改为「纯圆点 + 常显标签」
export const LABEL_MIN_SCALE = 12

// 标签气泡尺寸与间距（px）
const LABEL_H = 26
// 每个字符的估算宽度（略大于字号 12px，留出字体度量误差，避免文字被省略号截断）
const LABEL_FONT = 12.2
const LABEL_GAP = 8
// 图标模式下 marker 图标（水滴形，锚点 0.5/0.92）的中心偏移与半尺寸（px）
const ICON_OFFSET_Y = 16
const ICON_HALF = 15
// 性能上限：极端密集时只对优先级最高的点布局
const LABEL_MAX_POINTS = 400
// 地图移动/缩放结束后的防抖时间（ms）
const LABEL_DEBOUNCE = 180

function rectsOverlap(a, b) {
	return !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y)
}

/**
 * 地图常显标签层：把全部地点投影到屏幕，做简单避让后输出气泡坐标。
 *
 * @param {Object} opts
 * @param {() => Array} opts.getMarkers        全部 marker（含 id/title/type/longitude/latitude/selected/rating/rating_count）
 * @param {() => number} opts.getScale         当前地图缩放级别
 * @param {() => number} opts.getMapHeightVh   地图可视高度（vh）
 * @param {() => boolean} opts.isSearchActive  是否处于搜索态（隐藏标签）
 * @param {() => boolean} opts.isDetailActive  是否打开了详情（隐藏标签）
 * @param {() => Object|null} opts.getMapContext 返回 MapContext（需支持 getRegion）
 * @returns {{ labelItems: import('vue').Ref<Array>, clearLabels: () => void, scheduleUpdateLabels: () => void }}
 */
export function useMapLabels(opts) {
	const {
		getMarkers,
		getScale,
		getMapHeightVh,
		isSearchActive,
		isDetailActive,
		isSheetTouching,
		isSheetScrolling,
		getMapContext
	} = opts || {}

	const labelItems = ref([])
	let labelTimer = null
	const retryTimers = []

	function clearLabels() {
		if (labelItems.value.length) labelItems.value = []
	}

	function scheduleUpdateLabels() {
		if (labelTimer) clearTimeout(labelTimer)
		labelTimer = setTimeout(() => {
			labelTimer = null
			updateLabels()
		}, LABEL_DEBOUNCE)
	}

	// 地图高度/可见区域在退出详情或搜索时会有过渡动画，单次防抖可能取到过渡中的旧
	// getRegion 结果导致漏算。退出后在过渡结束后再补算几次，保证标签最终出现。
	function scheduleWithRetry() {
		// 取消上一轮未执行的补算，避免多次交互后定时器越积越多
		retryTimers.forEach((t) => clearTimeout(t))
		retryTimers.length = 0
		scheduleUpdateLabels()
		retryTimers.push(setTimeout(scheduleUpdateLabels, 260))
		retryTimers.push(setTimeout(scheduleUpdateLabels, 560))
	}

	// 地图可视区域像素尺寸（宽固定 100%，高按 mapHeightVh）
	function getViewportSize() {
		let w = 375
		let h = 667
		try {
			const info = uni.getWindowInfo ? uni.getWindowInfo() : uni.getSystemInfoSync()
			w = info.windowWidth || w
			h = info.windowHeight || h
		} catch (e) {}
		const vh = getMapHeightVh ? Number(getMapHeightVh()) : 100
		const mapH = Math.max(0, ((Number.isFinite(vh) ? vh : 100) / 100) * h)
		return { w, h: mapH }
	}

	function updateLabels() {
		if (
			(isSearchActive && isSearchActive()) ||
			(isDetailActive && isDetailActive()) ||
			// 列表拖动/滚动会改变地图高度，期间不画标签，避免与圆点错位
			(isSheetTouching && isSheetTouching()) ||
			(isSheetScrolling && isSheetScrolling())
		) {
			clearLabels()
			return
		}
		const scale = Number(getScale ? getScale() : 0)
		// scale < LABEL_MIN_SCALE 为图标模式（水滴图标），否则为圆点模式
		const iconMode = !(scale >= LABEL_MIN_SCALE)
		const ctx = getMapContext ? getMapContext() : null
		if (!ctx || typeof ctx.getRegion !== 'function') {
			clearLabels()
			return
		}
		const list = (getMarkers && getMarkers()) || []
		if (!list.length) {
			clearLabels()
			return
		}
		ctx.getRegion({
			success: (res) => {
				const ne = res && res.northeast
				const sw = res && res.southwest
				if (!ne || !sw) {
					clearLabels()
					return
				}
				const minLng = Number(sw.longitude)
				const maxLng = Number(ne.longitude)
				const minLat = Number(sw.latitude)
				const maxLat = Number(ne.latitude)
				if (!(maxLng > minLng) || !(maxLat > minLat)) {
					clearLabels()
					return
				}
				const size = getViewportSize()
				const w = size.w
				const h = size.h
				const dots = []
				list.forEach((m) => {
					if (!m || !m.title) return
					// 选中地点由地图原生 callout 展示（旧样式），覆盖层跳过，避免重复
					if (m.selected) return
					const lng = Number(m.longitude)
					const lat = Number(m.latitude)
					if (!Number.isFinite(lng) || !Number.isFinite(lat)) return
					const x = ((lng - minLng) / (maxLng - minLng)) * w
					const y = ((maxLat - lat) / (maxLat - minLat)) * h
					if (x < -20 || x > w + 20 || y < -20 || y > h + 20) return
					dots.push({
						id: m.id,
						text: String(m.title),
						type: m.type,
						x,
						y,
						selected: !!m.selected,
						rating: Number(m.rating) || 0,
						count: Number(m.rating_count) || 0
					})
				})
				// 优先级：选中 > 评分 > 评论数 > 名称更短
				dots.sort((a, b) => {
					if (a.selected !== b.selected) return a.selected ? -1 : 1
					if (a.rating !== b.rating) return b.rating - a.rating
					if (a.count !== b.count) return b.count - a.count
					return a.text.length - b.text.length
				})
				if (dots.length > LABEL_MAX_POINTS) dots.length = LABEL_MAX_POINTS
				const placed = []
				const result = []
				dots.forEach((d) => {
					// 宽度 = 左内边距 + 图标徽标 + 间距 + 文本 + 间距 + 箭头 + 右内边距（间距已收紧）
					// 固定部分 38px，文本按 12.5px/字向上取整，确保不会误触发省略号
					const lw = Math.min(200, 38 + Math.ceil(d.text.length * LABEL_FONT))
					const lh = LABEL_H
					// 图标模式：标记为水滴图标（锚点 0.5/0.92），图标主体位于坐标点上方，
					// 气泡以图标中心为中心围绕图标展示，而不是以坐标点为中心
					const offY = iconMode ? ICON_OFFSET_Y : 0
					const half = iconMode ? ICON_HALF : 0
					const cx = d.x
					const cy = d.y - offY
					// 只保留 4 个「正对」方向（上/下/右/左），上方优先；
					// 尾巴始终与图标/圆点同轴，避免斜向放置时箭头指偏、气泡与圆点脱节。
					const cands = [
						{ lx: cx - lw / 2, ly: cy - half - LABEL_GAP - lh, tail: 'bottom' },
						{ lx: cx - lw / 2, ly: cy + half + LABEL_GAP, tail: 'top' },
						{ lx: cx + half + LABEL_GAP, ly: cy - lh / 2, tail: 'left' },
						{ lx: cx - half - LABEL_GAP - lw, ly: cy - lh / 2, tail: 'right' }
					]
					let chosen = null
					for (let k = 0; k < cands.length; k++) {
						const c = cands[k]
						if (c.lx < 4 || c.ly < 4 || c.lx + lw > w - 4 || c.ly + lh > h - 4) continue
						const rect = { x: c.lx - 3, y: c.ly - 3, w: lw + 6, h: lh + 6 }
						if (placed.some(p => rectsOverlap(p, rect))) continue
						chosen = { c, rect }
						break
					}
					// 选中地点：四向都被占时，退而选择第一个在屏幕内的方向，保证可见
					if (!chosen && d.selected) {
						const ok = cands.find(k => k.lx >= 4 && k.ly >= 4 && k.lx + lw <= w - 4 && k.ly + lh <= h - 4) || cands[0]
						chosen = { c: ok, rect: { x: ok.lx - 3, y: ok.ly - 3, w: lw + 6, h: lh + 6 } }
					}
					if (!chosen) return
					placed.push(chosen.rect)
					const tail = chosen.c.tail
					let tailOffset
					if (tail === 'left' || tail === 'right') {
						tailOffset = Math.max(8, Math.min(lh - 8, Math.round(cy - chosen.c.ly)))
					} else {
						tailOffset = Math.max(8, Math.min(lw - 8, Math.round(cx - chosen.c.lx)))
					}
					// 尾巴定位：横向尾巴用 top，纵向尾巴用 left
					const tailStyle = (tail === 'left' || tail === 'right')
						? { top: tailOffset + 'px' }
						: { left: tailOffset + 'px' }
					result.push({
						id: d.id,
						text: d.text,
						lx: chosen.c.lx,
						ly: chosen.c.ly,
						lw,
						lh,
						selected: d.selected,
						icon: getTypeIcon(d.type),
						color: getTypeColor(d.type),
						tail,
						tailStyle
					})
				})
				labelItems.value = result
			},
			fail: () => {
				clearLabels()
			}
		})
	}

	// 缩放、地图高度、数据源变化时重算
	if (getScale) watch(getScale, () => scheduleUpdateLabels())
	if (getMapHeightVh) watch(getMapHeightVh, () => scheduleUpdateLabels())
	if (getMarkers) watch(getMarkers, () => scheduleUpdateLabels())
	// 进入搜索/详情时立即清空标签；退出后地图尺寸有过渡，补算几次避免漏显示
	if (isSearchActive) watch(isSearchActive, (v) => {
		if (v) clearLabels()
		else scheduleWithRetry()
	})
	if (isDetailActive) watch(isDetailActive, (v) => {
		if (v) clearLabels()
		else scheduleWithRetry()
	})

	onMounted(() => {
		setTimeout(() => scheduleUpdateLabels(), 500)
	})

	onUnmounted(() => {
		if (labelTimer) clearTimeout(labelTimer)
		retryTimers.forEach((t) => clearTimeout(t))
	})

	return { labelItems, clearLabels, scheduleUpdateLabels, scheduleWithRetry }
}
