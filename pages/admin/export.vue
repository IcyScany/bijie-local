<template>
	<view class="page">
		<view class="hero">
			<text class="hero-title">地点全览导出</text>
			<text class="hero-sub">选择分类、排序与创建人，导出长图或文字名单</text>
		</view>

		<view class="card">
			<view class="card-head">
				<text class="card-title">分类</text>
				<text class="card-action" @click="selectAll">{{ allSelected ? '已全选' : '全选' }}</text>
			</view>
			<view class="chips">
				<view
					v-for="c in categories"
					:key="c.value"
					class="chip"
					:class="{ active: selectedTypes.indexOf(c.value) !== -1 }"
					@click="toggleType(c.value)"
				>{{ c.label }}</view>
			</view>
			<view class="meta-row">
				<text class="meta">共 {{ allSpots.length }} 个地点</text>
				<text class="meta-strong">已选 {{ filteredSpots.length }} 个</text>
			</view>
		</view>

		<view class="card">
			<view class="card-head">
				<text class="card-title">排序与创建人</text>
			</view>
			<view class="chips">
				<view
					v-for="s in sortOptions"
					:key="s.value"
					class="chip"
					:class="{ active: sortMode === s.value }"
					@click="setSort(s.value)"
				>{{ s.label }}</view>
			</view>
			<picker class="picker" :range="contributorPicker" :value="contributorIndex" @change="onContributorChange">
				<view class="picker-row">
					<text class="picker-label">创建人</text>
					<view class="picker-value">
						<text class="picker-text">{{ contributorPicker[contributorIndex] || '全部创建人' }}</text>
						<text class="picker-arrow">▾</text>
					</view>
				</view>
			</picker>
		</view>

		<view class="card">
			<view class="card-head">
				<text class="card-title">展示内容</text>
			</view>
			<view class="chips">
				<view class="chip" :class="{ active: showRating }" @click="toggleShow('rating')">评分</view>
				<view class="chip" :class="{ active: showAddress }" @click="toggleShow('address')">地址</view>
				<view class="chip" :class="{ active: showLabel }" @click="toggleShow('label')">标签</view>
			</view>
		</view>

		<view class="actions">
			<view class="btn primary" :class="{ disabled: exporting || loading }" @click="exportImage">
				<text>{{ exporting ? '生成中...' : '导出为图片' }}</text>
			</view>
			<view class="btn ghost" :class="{ disabled: loading }" @click="exportText">
				<text>导出文字名单</text>
			</view>
		</view>

		<view v-if="loading" class="tip">正在加载地点...</view>
		<view v-else-if="!allSpots.length" class="tip">暂无已通过审核的地点</view>
		<view v-else class="tip">图片生成后可长按保存或转发，文字名单支持一键复制</view>

		<canvas canvas-id="exportCanvas" class="export-canvas" :style="canvasStyle"></canvas>

		<view v-if="showText" class="mask" @click="closeText">
			<view class="sheet" @click.stop>
				<view class="sheet-head">
					<text class="sheet-title">地点名单</text>
					<text class="sheet-close" @click="closeText">×</text>
				</view>
				<scroll-view class="sheet-body" scroll-y>
					<text class="sheet-text" selectable user-select>{{ textContent }}</text>
				</scroll-view>
				<view class="sheet-actions">
					<view class="btn primary" @click="copyText">复制名单</view>
				</view>
			</view>
		</view>
	</view>
</template>

<script setup>
	import { ref, computed, nextTick, getCurrentInstance } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import { getMapCategories, getTypeLabel, getTypeColor, getTypeBg } from '@/utils/placeTypes.js'

	const instance = getCurrentInstance()

	const spotsObj = uniCloud.importObject('spots', {
		customUI: true
	})

	const categories = getMapCategories()
	const allTypeValues = categories.map(c => c.value)
	const selectedTypes = ref(allTypeValues.indexOf('food') !== -1 ? ['food'] : allTypeValues.slice())
	const allSpots = ref([])
	const loading = ref(false)
	const exporting = ref(false)
	// 展示内容开关
	const showRating = ref(true)
	const showAddress = ref(true)
	const showLabel = ref(true)
	// 排序方式
	const sortOptions = [
		{ label: '默认排序', value: 'default' },
		{ label: '评分最高', value: 'rating' },
		{ label: '名称 A-Z', value: 'name' }
	]
	const sortMode = ref('default')
	// 创建人筛选
	const contributors = ref([])
	const filterContributor = ref('')
	const contributorPicker = computed(() => ['全部创建人'].concat(contributors.value))
	const contributorIndex = computed(() => {
		if (!filterContributor.value) return 0
		const i = contributors.value.indexOf(filterContributor.value)
		return i === -1 ? 0 : i + 1
	})

	const allSelected = computed(() => selectedTypes.value.length === allTypeValues.length)

	function setSort(value) {
		sortMode.value = value
	}

	function onContributorChange(e) {
		const idx = Number(e && e.detail && e.detail.value)
		if (!idx) {
			filterContributor.value = ''
			return
		}
		filterContributor.value = contributors.value[idx - 1] || ''
	}

	async function loadContributors() {
		try {
			const res = await spotsObj.listContributorNames()
			const list = (res && res.list) || []
			contributors.value = list.map(i => (i && i.name) || '').filter(Boolean)
		} catch (e) {
			contributors.value = []
		}
	}

	function toggleShow(key) {
		if (key === 'rating') showRating.value = !showRating.value
		else if (key === 'address') showAddress.value = !showAddress.value
		else if (key === 'label') showLabel.value = !showLabel.value
	}

	function ratingText(spot) {
		const r = spot && spot.rating
		if (r === undefined || r === null || r === '') return ''
		const n = Number(r)
		if (!Number.isFinite(n) || n <= 0) return ''
		return '★ ' + (Math.round(n * 10) / 10)
	}

	function spotType(spot) {
		const t = spot && spot.type ? spot.type : 'other'
		return allTypeValues.indexOf(t) !== -1 ? t : 'other'
	}

	const filteredSpots = computed(() => {
		let list = allSpots.value
		if (!allSelected.value) {
			list = list.filter(s => selectedTypes.value.indexOf(spotType(s)) !== -1)
		}
		if (filterContributor.value) {
			list = list.filter(s => String((s && s.contributor_name) || '') === filterContributor.value)
		}
		const arr = list.slice()
		if (sortMode.value === 'rating') {
			arr.sort((a, b) => (Number(b && b.rating) || 0) - (Number(a && a.rating) || 0))
		} else if (sortMode.value === 'name') {
			arr.sort((a, b) => String((a && a.name) || '').localeCompare(String((b && b.name) || ''), 'zh'))
		}
		return arr
	})

	const canvasW = ref(100)
	const canvasH = ref(100)
	const canvasStyle = computed(() => 'width:' + canvasW.value + 'px;height:' + canvasH.value + 'px;')

	const showText = ref(false)
	const textContent = ref('')

	function toast(title) {
		uni.showToast({
			title,
			icon: 'none'
		})
	}

	onLoad(() => {
		loadSpots()
		loadContributors()
	})

	async function loadSpots() {
		if (loading.value) return
		loading.value = true
		try {
			let list = []
			let page = 1
			const pageSize = 100
			const MAX = 1000
			while (list.length < MAX) {
				const res = await spotsObj.getList({
					status: 'approved',
					withRating: true,
					page,
					pageSize
				})
				const batch = (res && res.list) || []
				const total = (res && res.total) || 0
				list = list.concat(batch)
				if (!batch.length || list.length >= total) break
				page += 1
			}
			allSpots.value = list.slice(0, MAX)
		} catch (e) {
			allSpots.value = []
			toast((e && (e.errMsg || e.message)) || '地点加载失败')
		} finally {
			loading.value = false
		}
	}

	function selectAll() {
		selectedTypes.value = allTypeValues.slice()
	}

	function toggleType(value) {
		const idx = selectedTypes.value.indexOf(value)
		if (idx === -1) {
			selectedTypes.value = selectedTypes.value.concat([value])
			return
		}
		if (selectedTypes.value.length <= 1) {
			toast('至少保留一个分类')
			return
		}
		const next = selectedTypes.value.slice()
		next.splice(idx, 1)
		selectedTypes.value = next
	}

	function categoryText() {
		if (allSelected.value) return '全部分类'
		return allTypeValues
			.filter(v => selectedTypes.value.indexOf(v) !== -1)
			.map(v => getTypeLabel(v))
			.join('、')
	}

	function scopeText() {
		const parts = [categoryText()]
		if (filterContributor.value) parts.push('创建人：' + filterContributor.value)
		return parts.join(' · ')
	}

	function sortLabel() {
		const found = sortOptions.find(s => s.value === sortMode.value)
		return found ? found.label : ''
	}

	function nowText() {
		const d = new Date()
		const p = (n) => (n < 10 ? '0' + n : '' + n)
		return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
	}

	function sleep(ms) {
		return new Promise((r) => setTimeout(r, ms))
	}

	// ===== 图片导出 =====
	const PAD = 48
	const GAP = 16
	const ITEM_W = 320
	const CARD_PAD = 14
	const HEADER_H = 210
	const FOOTER_H = 72
	const MAX_H = 3800
	const MAX_W = 4000
	const TOP_H = 30
	const NAME_LINE_H = 32
	const ADDR_H = 28
	const INNER_GAP = 8

	// 预计算每张卡片内容与高度（按展示开关自适应，避免多余空白）
	function buildCards(list) {
		const hasTop = showLabel.value || showRating.value
		const hasAddr = showAddress.value
		const nameMax = ITEM_W - CARD_PAD * 2
		return list.map((spot) => {
			const type = spotType(spot)
			const nameText = fitText((spot && spot.name) || '未命名', nameMax, 24)
			const ratingStr = showRating.value ? ratingText(spot) : ''
			let h = CARD_PAD * 2
			if (hasTop) h += TOP_H + INNER_GAP
			h += NAME_LINE_H
			if (hasAddr) h += INNER_GAP + ADDR_H
			return {
				spot,
				type,
				label: getTypeLabel(type),
				nameText,
				ratingStr,
				addrText: hasAddr ? fitText((spot && spot.address) || '暂无地址', nameMax, 20) : '',
				h
			}
		})
	}

	// 逐行排列：同一行卡片等高对齐；列数随总高度自适应
	function computeLayout(cards) {
		const count = cards.length
		const maxCols = Math.max(3, Math.floor((MAX_W - PAD * 2 + GAP) / (ITEM_W + GAP)))
		const tryCols = (cols) => {
			const rows = []
			for (let i = 0; i < count; i += cols) {
				const items = cards.slice(i, i + cols)
				let rowH = 0
				items.forEach(c => {
					if (c.h > rowH) rowH = c.h
				})
				rows.push({ items, h: rowH })
			}
			const bodyH = rows.reduce((sum, r) => sum + r.h, 0) + Math.max(0, rows.length - 1) * GAP
			const H = HEADER_H + bodyH + PAD + FOOTER_H
			const W = PAD * 2 + cols * ITEM_W + (cols - 1) * GAP
			return { cols, rows, W, H }
		}
		let layout = tryCols(3)
		for (let c = 4; c <= maxCols && layout.H > MAX_H; c++) {
			layout = tryCols(c)
		}
		return layout
	}

	function drawRoundRect(ctx, x, y, w, h, r) {
		ctx.beginPath()
		ctx.moveTo(x + r, y)
		ctx.lineTo(x + w - r, y)
		ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0)
		ctx.lineTo(x + w, y + h - r)
		ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2)
		ctx.lineTo(x + r, y + h)
		ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI)
		ctx.lineTo(x, y + r)
		ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5)
		ctx.closePath()
	}

	function fitText(text, maxWidth, fontSize) {
		const s = String(text || '')
		if (!s) return ''
		const widthOf = (str) => {
			let w = 0
			for (let i = 0; i < str.length; i++) {
				w += str.charCodeAt(i) > 255 ? fontSize : fontSize * 0.56
			}
			return w
		}
		if (widthOf(s) <= maxWidth) return s
		let out = ''
		for (let i = 0; i < s.length; i++) {
			const ch = s.charAt(i)
			if (widthOf(out + ch) + fontSize > maxWidth) break
			out += ch
		}
		return out + '…'
	}

	function drawCanvas(cards, layout) {
		return new Promise((resolve) => {
			const ctx = uni.createCanvasContext('exportCanvas', instance && instance.proxy)
			const W = layout.W
			const H = layout.H
			const hasTop = showLabel.value || showRating.value
			const hasAddr = showAddress.value
			ctx.setFillStyle('#FFFFFF')
			ctx.fillRect(0, 0, W, H)

			ctx.setTextBaseline('middle')
			ctx.setTextAlign('left')

			// 标题
			ctx.setFillStyle('#007B8B')
			ctx.setFontSize(46)
			ctx.fillText('毕节小摊边 · 地点全览', PAD, 62)

			// 副标题
			ctx.setFillStyle('#5F6368')
			ctx.setFontSize(24)
			ctx.fillText(fitText(scopeText() + ' · 共 ' + cards.length + ' 个地点', W - PAD * 2, 24), PAD, 112)

			// 记录时间
			ctx.setFillStyle('#9AA0A6')
			ctx.setFontSize(22)
			ctx.fillText('记录时间：' + nowText(), PAD, 150)

			// 分隔线
			ctx.setStrokeStyle('#E3E6EA')
			ctx.setLineWidth(2)
			ctx.beginPath()
			ctx.moveTo(PAD, 180)
			ctx.lineTo(W - PAD, 180)
			ctx.stroke()

			// 地点卡片（逐行排列，同行等高对齐）
			let rowY = HEADER_H
			layout.rows.forEach((row) => {
				row.items.forEach((card, colIdx) => {
					const x = PAD + colIdx * (ITEM_W + GAP)
					const y = rowY

					// 卡片底
					ctx.setFillStyle('#F5F8F9')
					drawRoundRect(ctx, x, y, ITEM_W, row.h, 12)
					ctx.fill()

					let curY = y + CARD_PAD
					if (hasTop) {
						if (showLabel.value) {
							const labelFont = 20
							const labelW = Math.min(ITEM_W - CARD_PAD * 2, card.label.length * labelFont + 22)
							ctx.setFillStyle(getTypeBg(card.type))
							drawRoundRect(ctx, x + CARD_PAD, curY, labelW, TOP_H, 15)
							ctx.fill()
							ctx.setFillStyle(getTypeColor(card.type))
							ctx.setFontSize(labelFont)
							ctx.setTextAlign('left')
							ctx.fillText(card.label, x + CARD_PAD + 11, curY + TOP_H / 2)
						}
						if (card.ratingStr) {
							ctx.setFillStyle('#E8710A')
							ctx.setFontSize(20)
							ctx.setTextAlign('right')
							ctx.fillText(card.ratingStr, x + ITEM_W - CARD_PAD, curY + TOP_H / 2)
							ctx.setTextAlign('left')
						}
						curY += TOP_H + INNER_GAP
					}

					// 名称（过长省略）
					ctx.setFillStyle('#202124')
					ctx.setFontSize(24)
					ctx.setTextAlign('left')
					ctx.fillText(card.nameText, x + CARD_PAD, curY + NAME_LINE_H / 2)
					curY += NAME_LINE_H

					// 地址
					if (hasAddr) {
						curY += INNER_GAP
						ctx.setFillStyle('#80868B')
						ctx.setFontSize(20)
						ctx.setTextAlign('left')
						ctx.fillText(card.addrText, x + CARD_PAD, curY + ADDR_H / 2)
					}
				})
				rowY += row.h + GAP
			})

			// 右下角水印
			ctx.setFillStyle('#BDC1C6')
			ctx.setFontSize(22)
			ctx.setTextAlign('right')
			ctx.fillText('毕节小摊边·转黔指南', W - PAD, H - 34)

			ctx.draw(false, () => resolve())
		})
	}

	function canvasToFile(W, H) {
		return new Promise((resolve, reject) => {
			uni.canvasToTempFilePath({
				canvasId: 'exportCanvas',
				x: 0,
				y: 0,
				width: W,
				height: H,
				destWidth: W,
				destHeight: H,
				fileType: 'png',
				success: (res) => resolve(res.tempFilePath),
				fail: (err) => reject(new Error((err && err.errMsg) || '导出失败'))
			}, instance && instance.proxy)
		})
	}

	async function exportImage() {
		if (exporting.value || loading.value) return
		const list = filteredSpots.value
		if (!list.length) {
			toast('所选分类暂无地点')
			return
		}
		exporting.value = true
		uni.showLoading({
			title: '生成中...',
			mask: true
		})
		try {
			const cards = buildCards(list)
			const layout = computeLayout(cards)
			canvasW.value = layout.W
			canvasH.value = layout.H
			await nextTick()
			await sleep(80)
			await drawCanvas(cards, layout)
			const filePath = await canvasToFile(layout.W, layout.H)
			uni.hideLoading()
			uni.previewImage({
				urls: [filePath]
			})
		} catch (e) {
			uni.hideLoading()
			toast((e && (e.errMsg || e.message)) || '导出失败')
		} finally {
			exporting.value = false
		}
	}

	// ===== 文字名单导出 =====
	function buildText(list) {
		const lines = []
		lines.push('毕节小摊边 · 地点名单')
		lines.push('分类：' + categoryText())
		if (filterContributor.value) lines.push('创建人：' + filterContributor.value)
		if (sortMode.value !== 'default') lines.push('排序：' + sortLabel())
		lines.push('共 ' + list.length + ' 个地点')
		lines.push('生成时间：' + nowText())
		lines.push('')
		const lineOf = (s, idx) => {
			const name = (s && s.name) || '未命名'
			const addr = showAddress.value ? ((s && s.address) || '') : ''
			const rating = showRating.value ? ratingText(s) : ''
			return (idx + 1) + '. ' + name + (rating ? ' ' + rating : '') + (addr ? ' — ' + addr : '')
		}
		if (!showLabel.value) {
			list.forEach((s, idx) => lines.push(lineOf(s, idx)))
			return lines.join('\n').trim()
		}
		allTypeValues.forEach((type) => {
			const group = list.filter(s => spotType(s) === type)
			if (!group.length) return
			lines.push('【' + getTypeLabel(type) + '】' + group.length + ' 个')
			group.forEach((s, idx) => lines.push(lineOf(s, idx)))
			lines.push('')
		})
		return lines.join('\n').trim()
	}

	function exportText() {
		if (loading.value) return
		const list = filteredSpots.value
		if (!list.length) {
			toast('所选分类暂无地点')
			return
		}
		textContent.value = buildText(list)
		showText.value = true
	}

	function closeText() {
		showText.value = false
	}

	function copyText() {
		uni.setClipboardData({
			data: textContent.value,
			success: () => {
				uni.showToast({
					title: '已复制',
					icon: 'success'
				})
			}
		})
	}
</script>

<style lang="scss">
	.page {
		min-height: 100vh;
		padding: 24rpx;
		box-sizing: border-box;
		background-color: $bg-page;
	}

	.hero {
		padding: 8rpx 8rpx 20rpx;
	}

	.hero-title {
		font-size: 36rpx;
		font-weight: 600;
		color: $text-main;
		letter-spacing: 1rpx;
	}

	.hero-sub {
		display: block;
		margin-top: 8rpx;
		font-size: 22rpx;
		color: $text-secondary;
	}

	.card {
		margin-bottom: 20rpx;
		padding: 20rpx;
		background-color: $bg-card;
		border-radius: $radius-md;
		box-shadow: 0 2rpx 8rpx rgba(60, 64, 67, 0.08);
	}

	.card-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 14rpx;
	}

	.card-title {
		font-size: 26rpx;
		font-weight: 600;
		color: $text-main;
	}

	.card-action {
		padding: 4rpx 8rpx;
		font-size: 22rpx;
		color: $brand;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
	}

	.chip {
		margin: 0 12rpx 12rpx 0;
		padding: 0 22rpx;
		height: 52rpx;
		line-height: 52rpx;
		font-size: 22rpx;
		color: $text-secondary;
		background-color: $bg-fill;
		border: 2rpx solid transparent;
		border-radius: $radius-pill;
		transition: all $duration-fast ease;
	}

	.chip.active {
		color: $brand;
		background-color: $brand-soft;
		border-color: $brand;
		font-weight: 500;
	}

	.meta-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 2rpx;
		padding-top: 12rpx;
		border-top: 2rpx solid $border-color;
	}

	.meta {
		font-size: 22rpx;
		color: $text-secondary;
	}

	.meta-strong {
		font-size: 22rpx;
		color: $brand;
		font-weight: 600;
	}

	.picker {
		display: block;
		margin-top: 4rpx;
	}

	.picker-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 68rpx;
		padding: 0 4rpx;
		border-top: 2rpx solid $border-color;
	}

	.picker-label {
		font-size: 24rpx;
		color: $text-secondary;
	}

	.picker-value {
		display: flex;
		align-items: center;
	}

	.picker-text {
		font-size: 24rpx;
		color: $text-main;
		font-weight: 500;
	}

	.picker-arrow {
		margin-left: 8rpx;
		font-size: 20rpx;
		color: $text-placeholder;
	}

	.actions {
		display: flex;
		margin-top: 8rpx;
	}

	.btn {
		flex: 1;
		height: 80rpx;
		line-height: 80rpx;
		text-align: center;
		font-size: 26rpx;
		font-weight: 500;
		border-radius: $radius-pill;
		transition: all $duration-fast ease;
	}

	.btn.primary {
		color: $text-inverse;
		background-image: $brand-gradient;
	}

	.btn.ghost {
		margin-left: 16rpx;
		color: $brand;
		background-color: $bg-card;
		border: 2rpx solid $brand;
	}

	.btn.disabled {
		opacity: 0.5;
	}

	.tip {
		margin-top: 20rpx;
		text-align: center;
		font-size: 22rpx;
		color: $text-placeholder;
	}

	.export-canvas {
		position: fixed;
		left: -9999px;
		top: 0;
	}

	.mask {
		position: fixed;
		left: 0;
		right: 0;
		top: 0;
		bottom: 0;
		z-index: 100;
		display: flex;
		align-items: center;
		justify-content: center;
		background-color: rgba(0, 0, 0, 0.5);
	}

	.sheet {
		width: 640rpx;
		max-height: 80vh;
		display: flex;
		flex-direction: column;
		background-color: $bg-card;
		border-radius: $radius-md;
		overflow: hidden;
	}

	.sheet-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 20rpx 24rpx;
		border-bottom: 2rpx solid $border-color;
	}

	.sheet-title {
		font-size: 28rpx;
		font-weight: 600;
		color: $text-main;
	}

	.sheet-close {
		padding: 0 8rpx;
		font-size: 36rpx;
		color: $text-secondary;
	}

	.sheet-body {
		flex: 1;
		min-height: 0;
		max-height: 56vh;
		padding: 16rpx 24rpx;
		box-sizing: border-box;
	}

	.sheet-text {
		font-size: 24rpx;
		line-height: 1.7;
		color: $text-main;
		white-space: pre-wrap;
		word-break: break-all;
	}

	.sheet-actions {
		padding: 16rpx 24rpx 24rpx;
	}

	.sheet-actions .btn {
		flex: none;
		width: 100%;
	}
</style>
