// 地址格式化：
// 1) 去掉开头的省级前缀（xx省 / xx自治区 / xx特别行政区）；
// 2) 毕节市去掉市级，从区县开始展示（如「七星关区公园路」）；
// 3) 非毕节地点保留市级展示（如「贵阳市南明区…」）。
export function formatAddress(addr) {
	const raw = String(addr || '').trim()
	if (!raw) return ''
	let s = raw.replace(/^[^省市区县路街号]{1,10}?(省|自治区|特别行政区)/, '').trim()
	if (/^毕节(市|地区)/.test(s)) {
		s = s.replace(/^毕节(市|地区)/, '').trim()
	}
	return s || raw
}
