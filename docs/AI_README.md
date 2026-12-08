# AI 助手功能说明（README）

> 本文档说明「毕节小摊边」AI 智能助手功能的架构、配置、部署、使用与排查。
> 相关更新日志见 `docs/CHANGELOG.md`，介绍类知识库见 `docs/AI_KNOWLEDGE.md`。

---

## 一、功能概览

底部新增「AI」tab，对话式交互，自动判断用户意图并分派：

| 能力 | 说明 |
| --- | --- |
| 自动填表（fill_form） | 用一句话描述地点，自动抽取并填好「新增地点」共创表单（仅管理员）；地址去省市、坐标取腾讯地图搜索结果，确认后可一键填入共创表单 |
| 地点推荐（recommend） | 按需求检索已收录地点（名称/类型/地址/描述关键词打分，最多 5 条），点击直接在地图打开详情 |
| 介绍小程序（about） | 基于内置知识库回答菜单、功能、权限、积分、联系开发者、更新历史等 |
| 闲聊（chat） | 其它对话，语气年轻、俏皮、幽默 |

其它特性：
- 连续多轮对话（结合上下文，如 AI 反问后回复「可以」即执行）。
- 纯聊天回复打字机逐字输出，可随时「停止」中断。
- 每日 token 用量限额（每用户）。
- 消息文本可长按复制；AI 头像可点击放大。
- 对话落库：当天保留详细记录、历史按日期 AI 摘要（用于记录与限额统计）。

---

## 二、目录结构

```
pages/ai/ai.vue                       # AI 对话页面（前端）
uniCloud-alipay/
├─ database/ai-chats.schema.json       # 会话记录表
└─ cloudfunctions/ai/
   ├─ index.obj.js                     # 云对象入口：登录/入参校验、parseSpot、chat
   ├─ package.json                     # 依赖 app-config、cloud-auth
   └─ lib/
      ├─ conversation.js               # 意图识别 + 分派（fill_form/recommend/about/chat）
      ├─ form.js                       # 功能一：抽取并补全共创表单
      ├─ recommend.js                  # 功能二：地点库检索推荐
      ├─ about.js                      # 功能三：介绍小程序（基于 knowledge）
      ├─ knowledge.js                  # 介绍类知识库（运行时）
      ├─ prompts.js                    # 提示词与统一语气 TONE
      ├─ deepseek.js                   # DeepSeek 调用（JSON/文本模式、重试、容错）
      ├─ tencent.js                    # 腾讯地图搜索、地址去省市
      ├─ constants.js                  # 地点类型枚举/中文名
      └─ store.js                      # 对话存储、历史摘要、当日 token 统计
```

---

## 三、配置项

配置集中在 `uniCloud-alipay/cloudfunctions/common/app-config/index.js`（或环境变量，环境变量优先）：

| 变量 | 说明 | 默认 |
| --- | --- | --- |
| `DEEPSEEK_API_KEY` | DeepSeek API Key（必填） | 空 |
| `DEEPSEEK_BASE_URL` | 接口地址 | `https://api.deepseek.com` |
| `DEEPSEEK_MODEL` | 模型名，**建议 `deepseek-chat`** | `deepseek-chat` |
| `AI_DAILY_TOKEN_LIMIT` | 每用户每天 token 上限（`<=0` 不限制） | `100000` |
| `TENCENT_MAP_KEY` / `TENCENT_MAP_SK` | 腾讯地图 Key/签名（自动填表坐标用） | 已有 |

> `deepseek-chat` 支持 JSON 模式，输出稳定；`deepseek-flash`/推理型模型可能出现 `content` 为空、JSON 不稳定等问题，建议使用 `deepseek-chat`。

---

## 四、部署步骤

1. **配置密钥**：在 `app-config/index.js` 或云对象环境变量中填写 `DEEPSEEK_API_KEY`（可在 https://platform.deepseek.com 获取）。
2. **建表**：上传 `uniCloud-alipay/database/ai-chats.schema.json`（在 HBuilderX 对数据库目录上传/同步）。
3. **部署云对象**：右键 `uniCloud-alipay/cloudfunctions/ai` → 上传部署。
   - `app-config`、`cloud-auth` 为公共模块，会随 `ai` 一起打包。
4. **tabbar**：`pages.json` 已含 AI tab（图标 `static/tabbar/ai.png`、`ai-active.png`）。
5. 重新运行/编译小程序。

---

## 五、云对象接口

`uniCloud.importObject('ai', { customUI: true })`

| 方法 | 参数 | 返回 | 说明 |
| --- | --- | --- | --- |
| `parseSpot(text, token)` | 文本、token | `{ code:0, data:{name,type,address,remark,longitude,latitude} }` | 功能一：直接解析表单（需管理员） |
| `chat(text, token, history)` | 文本、token、历史数组 | `{ code:0, data:{ intent, reply, form?, spots?, usage? } }` | 智能对话，自动分派意图 |

- `history` 格式：`[{ role:'user'|'assistant', content }]`，用于多轮上下文（前端保留最近数条）。
- `chat` 需登录；`fill_form` 需管理员（白名单）。
- 每次 `chat` 会累计本次 `total_tokens` 到当天记录，并做当日限额校验。

---

## 六、关键流程

### 1. 意图识别（conversation.js）
一次 DeepSeek 调用（`CHAT_SYSTEM_PROMPT`，JSON 模式）返回：
- `fill_form`：填表 → 校验管理员 → `enrichForm`（去省市、补坐标）。
- `recommend`：`recommendSpots` 检索库；无结果则提示联系管理员添加。
- `about`：`answerAbout`（纯文本模式，基于 `knowledge.js`）。
- 其它：`chat`。

### 2. 自动填表（form.js + tencent.js）
- `searchPoi` 先搜「七星关区」，无结果再扩大到「毕节」。
- 地址用腾讯返回 POI 地址（`stripProvinceCity` 去「xx省xx市」），坐标取腾讯搜索结果。
- 前端确认后写入 `contribute_prefill`（`mode:'new'`）并跳转共创页。

### 3. 地点推荐（recommend.js）
- 查 `spots` 中 `approved` 记录（可带类型过滤）。
- 关键词在「名称/类型/地址/描述」打分排序，取前 5，返回精简字段。

### 4. 介绍小程序（about.js + knowledge.js）
- 基于知识库纯文本回答；AI 失败时回退为一段固定小程序介绍，避免空答。

### 5. 会话存储与限额（store.js）
- 表 `ai-chats`：`{ openid, date, detail[], summary, tokens, ... }`。
- 当天：明细追加到 `detail`，`tokens` 累计。
- 历史：跨天时把旧日期 `detail` 用 AI 汇总为 `summary` 并清空明细。
- 限额：`getTodayTokens(openid)` 与 `AI_DAILY_TOKEN_LIMIT` 比较，调用前校验。

---

## 七、前端页面要点（pages/ai/ai.vue）

- 顶部欢迎头像（`static/img/chat-robot.png`，可点击放大）。
- 消息气泡：用户右侧、AI 左侧；文本支持 `selectable` 复制。
- 纯聊天 / 介绍回复：打字机逐字显示（`startTyping`），可「停止」中断。
- 填表结果：展示字段 + 「填入共创表单」按钮。
- 推荐结果：卡片列表，类型标签颜色取自 `utils/place-types.json`，点击跳地图详情。
- 输入框：整行胶囊样式 + 圆形发送图标（`static/icons/arrow_up.svg`）。

---

## 八、常见问题排查

| 现象 | 排查 |
| --- | --- |
| 总是回「稍等，我这边网络有点飘…」 | 看日志 `DeepSeek 返回 content / reasoning`；若 `content` 空、`reasoning` 有值，多为推理型模型，改用 `deepseek-chat`；若是请求 error，检查 Key/额度/网络 |
| 关于小程序答非所问或兜底 | 确认已重新部署 `ai` 云对象；确认 `about.js` 能正常拿到文本；必要时更新 `knowledge.js` |
| 推荐不到结果 | 库中无匹配关键词；确认 `spots` 有 `approved` 数据；换关键词重试 |
| 自动填表坐标不准/为空 | 检查腾讯地图 Key/SK；搜索范围先七星关区后毕节，区级不支持会自动扩大到毕节 |
| 提示「今天的 AI 额度用完啦」 | 达到 `AI_DAILY_TOKEN_LIMIT`，可调大或设 `<=0` |
| 普通用户填表被拒 | 填表为管理员共创功能，普通用户仅提示联系管理员（白名单判断） |

调试可保留 `deepseek.js` 中的日志：`DeepSeek 返回 content: ... reasoning: ...`。

---

## 九、维护约定

- 调整语气：`lib/prompts.js` 的 `TONE`。
- 调整意图判断：`lib/prompts.js` 的 `CHAT_SYSTEM_PROMPT`。
- 更新介绍内容：`lib/knowledge.js`，并同步 `docs/AI_KNOWLEDGE.md`。
- 调整推荐/填表逻辑：`lib/recommend.js`、`lib/form.js`、`lib/tencent.js`。
- 修改后需重新上传部署 `ai` 云对象；公共模块 `app-config` 变更需随依赖它的云对象重新部署。
