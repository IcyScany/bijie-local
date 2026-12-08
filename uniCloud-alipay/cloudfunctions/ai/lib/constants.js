'use strict'

// 与 utils/place-types.json 保持一致的地点类型
const TYPE_VALUES = ['food', 'view', 'toilet', 'shop', 'other']

const TYPE_LABELS = {
	food: '美食',
	view: '景点',
	toilet: '便民厕所',
	shop: '便民商店',
	other: '其他'
}

module.exports = {
	TYPE_VALUES,
	TYPE_LABELS
}
