<template>
	<view class="page">
		<view class="hero">
			<text class="hero-title">数据后台</text>
			<text class="hero-sub">用户、评论与地点数据概览</text>
		</view>

		<view class="stat-grid">
			<view class="stat-card">
				<text class="stat-num">{{ stats.userCount }}</text>
				<text class="stat-label">用户数</text>
			</view>
			<view class="stat-card">
				<text class="stat-num">{{ stats.commentCount }}</text>
				<text class="stat-label">评论数</text>
			</view>
			<view class="stat-card">
				<text class="stat-num">{{ stats.spotCount }}</text>
				<text class="stat-label">地点总数</text>
			</view>
			<view class="stat-card">
				<text class="stat-num">{{ stats.approvedCount }}</text>
				<text class="stat-label">已通过</text>
			</view>
			<view class="stat-card">
				<text class="stat-num">{{ stats.pendingCount }}</text>
				<text class="stat-label">待审核</text>
			</view>
			<view class="stat-card">
				<text class="stat-num">{{ stats.rejectedCount }}</text>
				<text class="stat-label">已驳回</text>
			</view>
		</view>

		<view class="card">
			<view class="card-head">
				<text class="card-title">新增趋势</text>
				<view class="range">
					<view
						v-for="r in rangeOptions"
						:key="r.value"
						class="range-item"
						:class="{ active: days === r.value }"
						@click="switchDays(r.value)"
					>{{ r.label }}</view>
				</view>
			</view>

			<view class="chart-block">
				<view class="chart-title-row">
					<text class="chart-name">用户新增</text>
					<text class="chart-total">共 {{ sumOf(growth.userDaily) }} 人</text>
				</view>
				<scroll-view class="chart-scroll" scroll-x :show-scrollbar="false">
					<view class="chart">
						<view v-for="(d, i) in growth.userDaily" :key="'u' + i" class="bar-col">
							<text class="bar-num">{{ d.count || '' }}</text>
							<view class="bar-track">
								<view class="bar bar-user" :style="{ height: barHeight(d.count, maxUser) }"></view>
							</view>
							<text class="bar-label">{{ d.label }}</text>
						</view>
					</view>
				</scroll-view>
			</view>

			<view class="chart-block">
				<view class="chart-title-row">
					<text class="chart-name">评论新增</text>
					<text class="chart-total">共 {{ sumOf(growth.commentDaily) }} 条</text>
				</view>
				<scroll-view class="chart-scroll" scroll-x :show-scrollbar="false">
					<view class="chart">
						<view v-for="(d, i) in growth.commentDaily" :key="'c' + i" class="bar-col">
							<text class="bar-num">{{ d.count || '' }}</text>
							<view class="bar-track">
								<view class="bar bar-comment" :style="{ height: barHeight(d.count, maxComment) }"></view>
							</view>
							<text class="bar-label">{{ d.label }}</text>
						</view>
					</view>
				</scroll-view>
			</view>
		</view>

		<view class="card">
			<view class="tabs">
				<view class="tab" :class="{ active: tab === 'users' }" @click="switchTab('users')">用户</view>
				<view class="tab" :class="{ active: tab === 'comments' }" @click="switchTab('comments')">评论</view>
			</view>

			<template v-if="tab === 'users'">
				<view class="search-row">
					<input class="search-input" v-model="userKeyword" placeholder="搜索昵称 / openid" confirm-type="search" @confirm="searchUsers" />
					<view class="search-btn" @click="searchUsers">搜索</view>
				</view>
				<view class="sort-row">
					<text class="sort-label">排序</text>
					<view
						v-for="s in userSortOptions"
						:key="s.value"
						class="sort-item"
						:class="{ active: userSort === s.value }"
						@click="switchUserSort(s.value)"
					>{{ s.label }}</view>
				</view>
				<view v-if="users.loading" class="empty">加载中...</view>
				<view v-else-if="!users.list.length" class="empty">暂无用户</view>
				<view v-else>
					<view v-for="u in users.list" :key="u._id" class="row-item" @click="copyOpenid(u)">
						<view class="row-top">
							<text class="row-name">{{ u.nickname || '未设置昵称' }}</text>
							<text v-if="u.is_admin" class="tag-admin">管理员</text>
							<text class="row-time">{{ formatTime(u.create_date) }}</text>
						</view>
						<text class="row-sub">openid：{{ u.openid }}</text>
						<view class="row-meta">
							<text class="row-meta-item">贡献 {{ u.contribution_count }} 次</text>
							<text class="row-meta-item">积分 {{ u.contribution_points }}</text>
							<text class="row-meta-item">最近登录 {{ formatTime(u.last_login_date) }}</text>
						</view>
					</view>
				</view>
				<view class="pager">
					<view class="pager-info">共 {{ users.total }} 条 · 第 {{ users.page }}/{{ pageCount(users) }} 页</view>
					<view class="pager-btns">
						<view class="pager-btn" :class="{ disabled: users.page <= 1 }" @click="prevPage('users')">上一页</view>
						<view
							v-for="(p, idx) in pageNumbers(users)"
							:key="'up' + idx"
							class="pager-num"
							:class="{ active: p === users.page, dots: p === '...' }"
							@click="onPageTap('users', p)"
						>{{ p }}</view>
						<view class="pager-btn" :class="{ disabled: users.page >= pageCount(users) }" @click="nextPage('users')">下一页</view>
					</view>
				</view>
			</template>

			<template v-else>
				<view v-if="comments.loading" class="empty">加载中...</view>
				<view v-else-if="!comments.list.length" class="empty">暂无评论</view>
				<view v-else>
					<view v-for="c in comments.list" :key="c._id" class="row-item" @click="openSpot(c)">
						<view class="row-top">
							<text class="row-name">{{ c.nickname || '匿名用户' }}</text>
							<text class="row-rating">★ {{ c.rating }}</text>
							<text class="row-time">{{ formatTime(c.create_date) }}</text>
						</view>
						<text class="row-content">{{ c.content }}</text>
						<view class="row-bottom">
							<text class="row-sub">地点：{{ c.spot_name || c.spot_id || '未知地点' }}</text>
							<text class="row-arrow">查看 ›</text>
						</view>
					</view>
				</view>
				<view class="pager">
					<view class="pager-info">共 {{ comments.total }} 条 · 第 {{ comments.page }}/{{ pageCount(comments) }} 页</view>
					<view class="pager-btns">
						<view class="pager-btn" :class="{ disabled: comments.page <= 1 }" @click="prevPage('comments')">上一页</view>
						<view
							v-for="(p, idx) in pageNumbers(comments)"
							:key="'cp' + idx"
							class="pager-num"
							:class="{ active: p === comments.page, dots: p === '...' }"
							@click="onPageTap('comments', p)"
						>{{ p }}</view>
						<view class="pager-btn" :class="{ disabled: comments.page >= pageCount(comments) }" @click="nextPage('comments')">下一页</view>
					</view>
				</view>
			</template>
		</view>
	</view>
</template>

<script setup>
	import { ref, reactive, computed } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import { ensureLogin, getToken, isInitialAdmin, refreshAuthFlags } from '@/utils/auth.js'

	const adminStatsObj = uniCloud.importObject('admin-stats', {
		customUI: true
	})

	const stats = reactive({
		userCount: 0,
		commentCount: 0,
		spotCount: 0,
		approvedCount: 0,
		pendingCount: 0,
		rejectedCount: 0
	})
	const rangeOptions = [
		{ label: '近3天', value: 3 },
		{ label: '近7天', value: 7 },
		{ label: '近30天', value: 30 }
	]
	const days = ref(7)
	const growth = reactive({
		userDaily: [],
		commentDaily: []
	})
	const tab = ref('users')
	const userKeyword = ref('')
	const userSort = ref('create')
	const userSortOptions = [
		{ label: '注册时间', value: 'create' },
		{ label: '最近登录', value: 'login' },
		{ label: '贡献最多', value: 'points' }
	]
	const users = reactive({
		list: [],
		total: 0,
		page: 1,
		pageSize: 10,
		loading: false
	})
	const comments = reactive({
		list: [],
		total: 0,
		page: 1,
		pageSize: 10,
		loading: false
	})

	const maxUser = computed(() => Math.max(1, ...growth.userDaily.map(d => Number(d && d.count) || 0)))
	const maxComment = computed(() => Math.max(1, ...growth.commentDaily.map(d => Number(d && d.count) || 0)))

	function toast(title) {
		uni.showToast({
			title,
			icon: 'none'
		})
	}

	onLoad(async () => {
		try {
			await ensureLogin()
		} catch (e) {}
		await refreshAuthFlags().catch(() => {})
		if (!isInitialAdmin()) {
			uni.showToast({
				title: '仅初始管理员可访问',
				icon: 'none'
			})
			setTimeout(() => {
				uni.switchTab({
					url: '/pages/map/map'
				})
			}, 800)
			return
		}
		loadOverview()
		loadGrowth()
		loadUsers()
	})

	async function loadOverview() {
		try {
			const res = await adminStatsObj.overview(getToken())
			const data = (res && res.data) || {}
			stats.userCount = data.userCount || 0
			stats.commentCount = data.commentCount || 0
			stats.spotCount = data.spotCount || 0
			stats.approvedCount = data.approvedCount || 0
			stats.pendingCount = data.pendingCount || 0
			stats.rejectedCount = data.rejectedCount || 0
		} catch (e) {
			toast((e && (e.errMsg || e.message)) || '统计加载失败')
		}
	}

	async function loadGrowth() {
		try {
			const res = await adminStatsObj.growth(getToken(), { days: days.value })
			const data = (res && res.data) || {}
			growth.userDaily = data.userDaily || []
			growth.commentDaily = data.commentDaily || []
		} catch (e) {
			growth.userDaily = []
			growth.commentDaily = []
			toast((e && (e.errMsg || e.message)) || '趋势加载失败')
		}
	}

	function switchDays(value) {
		if (days.value === value) return
		days.value = value
		loadGrowth()
	}

	async function loadUsers() {
		if (users.loading) return
		users.loading = true
		try {
			const res = await adminStatsObj.users(getToken(), {
				page: users.page,
				pageSize: users.pageSize,
				keyword: userKeyword.value.trim(),
				sort: userSort.value
			})
			const data = (res && res.data) || {}
			users.list = data.list || []
			users.total = data.total || 0
		} catch (e) {
			users.list = []
			users.total = 0
			toast((e && (e.errMsg || e.message)) || '用户加载失败')
		} finally {
			users.loading = false
		}
	}

	async function loadComments() {
		if (comments.loading) return
		comments.loading = true
		try {
			const res = await adminStatsObj.comments(getToken(), {
				page: comments.page,
				pageSize: comments.pageSize
			})
			const data = (res && res.data) || {}
			comments.list = data.list || []
			comments.total = data.total || 0
		} catch (e) {
			comments.list = []
			comments.total = 0
			toast((e && (e.errMsg || e.message)) || '评论加载失败')
		} finally {
			comments.loading = false
		}
	}

	function searchUsers() {
		users.page = 1
		loadUsers()
	}

	function switchUserSort(value) {
		if (userSort.value === value) return
		userSort.value = value
		users.page = 1
		loadUsers()
	}

	function switchTab(t) {
		if (tab.value === t) return
		tab.value = t
		if (t === 'users' && !users.list.length) loadUsers()
		if (t === 'comments' && !comments.list.length) loadComments()
	}

	function pageCount(state) {
		const total = Number(state.total) || 0
		const size = Number(state.pageSize) || 10
		return Math.max(1, Math.ceil(total / size))
	}

	// 分页页码（总页数多时用省略号收缩，支持点击页码跳转）
	function pageNumbers(state) {
		const total = pageCount(state)
		const cur = Number(state.page) || 1
		if (total <= 5) {
			const arr = []
			for (let i = 1; i <= total; i++) arr.push(i)
			return arr
		}
		const arr = [1]
		const start = Math.max(2, cur - 1)
		const end = Math.min(total - 1, cur + 1)
		if (start > 2) arr.push('...')
		for (let i = start; i <= end; i++) arr.push(i)
		if (end < total - 1) arr.push('...')
		arr.push(total)
		return arr
	}

	function onPageTap(which, p) {
		if (p === '...') return
		const state = which === 'users' ? users : comments
		const target = Number(p)
		if (!Number.isFinite(target) || target < 1 || target > pageCount(state)) return
		if (target === state.page) return
		state.page = target
		if (which === 'users') loadUsers()
		else loadComments()
	}

	function prevPage(which) {
		const state = which === 'users' ? users : comments
		if (state.page <= 1) return
		state.page -= 1
		if (which === 'users') loadUsers()
		else loadComments()
	}

	function nextPage(which) {
		const state = which === 'users' ? users : comments
		if (state.page >= pageCount(state)) return
		state.page += 1
		if (which === 'users') loadUsers()
		else loadComments()
	}

	function copyOpenid(u) {
		if (!u || !u.openid) return
		uni.setClipboardData({
			data: u.openid,
			success: () => {
				uni.showToast({
					title: '已复制 openid',
					icon: 'none'
				})
			}
		})
	}

	// 跳转到该评论所在地点详情
	function openSpot(c) {
		if (!c || !c.spot_id) {
			toast('该评论未关联地点')
			return
		}
		try {
			uni.setStorageSync('open_spot_id', c.spot_id)
		} catch (e) {}
		uni.switchTab({
			url: '/pages/map/map'
		})
	}

	function sumOf(list) {
		return (list || []).reduce((sum, d) => sum + (Number(d && d.count) || 0), 0)
	}

	function barHeight(count, max) {
		const c = Number(count) || 0
		if (c <= 0) return '4rpx'
		const h = Math.max(8, Math.round((c / Math.max(1, Number(max) || 1)) * 120))
		return h + 'rpx'
	}

	function formatTime(ts) {
		if (!ts) return '—'
		const d = new Date(Number(ts))
		const p = (n) => (n < 10 ? '0' + n : '' + n)
		return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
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

	.stat-grid {
		display: flex;
		flex-wrap: wrap;
		margin: 0 -8rpx 4rpx;
	}

	.stat-card {
		width: calc(33.333% - 16rpx);
		margin: 0 8rpx 16rpx;
		padding: 20rpx 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		background-color: $bg-card;
		border-radius: $radius-md;
		box-shadow: 0 2rpx 8rpx rgba(60, 64, 67, 0.08);
	}

	.stat-num {
		font-size: 40rpx;
		font-weight: 600;
		color: $brand;
		line-height: 1.1;
	}

	.stat-label {
		margin-top: 8rpx;
		font-size: 20rpx;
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
		margin-bottom: 12rpx;
	}

	.card-title {
		font-size: 26rpx;
		font-weight: 600;
		color: $text-main;
	}

	.range {
		display: flex;
	}

	.range-item {
		margin-left: 8rpx;
		padding: 0 18rpx;
		height: 48rpx;
		line-height: 48rpx;
		font-size: 20rpx;
		color: $text-secondary;
		background-color: $bg-fill;
		border-radius: $radius-pill;
	}

	.range-item.active {
		color: $brand;
		background-color: $brand-soft;
		font-weight: 500;
	}

	.chart-block {
		margin-top: 8rpx;
	}

	.chart-title-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 6rpx;
	}

	.chart-name {
		font-size: 22rpx;
		font-weight: 500;
		color: $text-regular;
	}

	.chart-total {
		font-size: 20rpx;
		color: $text-secondary;
	}

	.chart-scroll {
		width: 100%;
	}

	.chart {
		display: flex;
		align-items: flex-end;
		padding: 4rpx 0 8rpx;
	}

	.bar-col {
		width: 56rpx;
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.bar-num {
		height: 24rpx;
		line-height: 24rpx;
		font-size: 16rpx;
		color: $text-secondary;
	}

	.bar-track {
		height: 120rpx;
		display: flex;
		align-items: flex-end;
	}

	.bar {
		width: 22rpx;
		min-height: 4rpx;
		border-radius: 8rpx 8rpx 2rpx 2rpx;
	}

	.bar-user {
		background-color: $brand;
	}

	.bar-comment {
		background-color: $orange;
	}

	.bar-label {
		margin-top: 6rpx;
		font-size: 16rpx;
		color: $text-placeholder;
	}

	.tabs {
		display: flex;
		margin-bottom: 16rpx;
		padding: 6rpx;
		background-color: $bg-fill;
		border-radius: $radius-pill;
	}

	.tab {
		flex: 1;
		height: 56rpx;
		line-height: 56rpx;
		text-align: center;
		font-size: 24rpx;
		color: $text-secondary;
		border-radius: $radius-pill;
	}

	.tab.active {
		color: $brand;
		font-weight: 600;
		background-color: $bg-card;
		box-shadow: 0 2rpx 6rpx rgba(60, 64, 67, 0.12);
	}

	.search-row {
		display: flex;
		align-items: center;
		margin-bottom: 12rpx;
	}

	.search-input {
		flex: 1;
		height: 64rpx;
		padding: 0 20rpx;
		font-size: 24rpx;
		color: $text-main;
		background-color: $bg-fill;
		border-radius: $radius-pill;
	}

	.search-btn {
		margin-left: 12rpx;
		padding: 0 24rpx;
		height: 64rpx;
		line-height: 64rpx;
		font-size: 22rpx;
		color: $text-inverse;
		background-color: $brand;
		border-radius: $radius-pill;
	}

	.sort-row {
		display: flex;
		align-items: center;
		margin-bottom: 12rpx;
	}

	.sort-label {
		margin-right: 10rpx;
		font-size: 20rpx;
		color: $text-secondary;
	}

	.sort-item {
		margin-right: 10rpx;
		padding: 0 18rpx;
		height: 48rpx;
		line-height: 48rpx;
		font-size: 20rpx;
		color: $text-secondary;
		background-color: $bg-fill;
		border: 2rpx solid transparent;
		border-radius: $radius-pill;
	}

	.sort-item.active {
		color: $brand;
		background-color: $brand-soft;
		border-color: $brand;
		font-weight: 500;
	}

	.empty {
		padding: 40rpx 0;
		text-align: center;
		font-size: 22rpx;
		color: $text-placeholder;
	}

	.row-item {
		padding: 16rpx 0;
		border-bottom: 2rpx solid $border-color;
	}

	.row-top {
		display: flex;
		align-items: center;
	}

	.row-name {
		font-size: 24rpx;
		font-weight: 600;
		color: $text-main;
	}

	.tag-admin {
		margin-left: 8rpx;
		padding: 0 10rpx;
		height: 30rpx;
		line-height: 30rpx;
		font-size: 16rpx;
		color: $brand;
		background-color: $brand-soft;
		border-radius: 8rpx;
	}

	.row-rating {
		margin-left: 8rpx;
		font-size: 20rpx;
		color: #E8710A;
	}

	.row-time {
		margin-left: auto;
		font-size: 18rpx;
		color: $text-placeholder;
	}

	.row-sub {
		flex: 1;
		display: block;
		margin-top: 6rpx;
		font-size: 20rpx;
		color: $text-secondary;
		word-break: break-all;
	}

	.row-content {
		display: block;
		margin-top: 6rpx;
		font-size: 24rpx;
		line-height: 1.5;
		color: $text-regular;
	}

	.row-bottom {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.row-arrow {
		margin-left: 12rpx;
		font-size: 20rpx;
		color: $brand;
	}

	.row-meta {
		display: flex;
		flex-wrap: wrap;
		margin-top: 6rpx;
	}

	.row-meta-item {
		margin-right: 16rpx;
		font-size: 18rpx;
		color: $text-placeholder;
	}

	.pager {
		padding-top: 16rpx;
	}

	.pager-info {
		font-size: 20rpx;
		color: $text-secondary;
	}

	.pager-btns {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		margin-top: 10rpx;
	}

	.pager-btn {
		margin-right: 10rpx;
		padding: 0 20rpx;
		height: 52rpx;
		line-height: 52rpx;
		font-size: 20rpx;
		color: $brand;
		background-color: $brand-soft;
		border-radius: $radius-pill;
	}

	.pager-btn.disabled {
		opacity: 0.4;
	}

	.pager-num {
		min-width: 52rpx;
		height: 52rpx;
		line-height: 52rpx;
		margin-right: 10rpx;
		padding: 0 8rpx;
		text-align: center;
		font-size: 20rpx;
		color: $text-secondary;
		background-color: $bg-fill;
		border-radius: $radius-pill;
		box-sizing: border-box;
	}

	.pager-num.active {
		color: $text-inverse;
		background-color: $brand;
		font-weight: 600;
	}

	.pager-num.dots {
		background-color: transparent;
		color: $text-placeholder;
	}
</style>
