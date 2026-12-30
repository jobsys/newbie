export default {
	slug: "search",
	component: "NewbieSearch",
	title: "Search 搜索栏",
	description:
		"把表格列配置直接变成搜索条件，支持条件运算、展开单选/多选、排序设置、持久化和自定义渲染。",
	category: "data-entry",
	since: "1.0.0",
	whenToUse: [
		"列表页需要一套统一风格的搜索栏。",
		"搜索条件来自表格列配置，希望减少重复定义。",
		"需要展开条件、多选、排序或保存上次查询。",
	],
	demos: [
		{
			id: "basic",
			title: "基础用法",
			description:
				"filterableColumns 定义搜索项，type 决定输入控件。点击搜索后通过 search 事件拿到 newbieQuery。",
			file: "search/basic.vue",
		},
		{
			id: "status",
			title: "状态分段筛选",
			description:
				"statusFilter 把状态切换成 Segmented；span 控制占用列数，countRequest 通过独立接口补全各状态计数。",
			file: "search/status.vue",
		},
		{
			id: "multi-status",
			title: "多组状态分段筛选",
			description:
				"statusFilter 支持传入数组（或在 filterableColumns 中配置多个 type: 'segmented'），每组分段独立输出查询条件并联动刷新其他分段的计数。",
			file: "search/multi-status.vue",
		},
		{
			id: "expandable",
			title: "展开单选与多选",
			description:
				"expandable 为 true 时展开单选，为 \"multiple\" 时展开多选；多选条件的值会自动使用 include。选项渲染成胶囊，超过 20 个时默认折叠、可展开全部，选中项始终可见，行尾提供已选计数与清除。",
			file: "search/expandable.vue",
		},
		{
			id: "sortable",
			title: "排序设置",
			description:
				"sortableColumns 会生成排序设置入口，搜索时通过 newbieSort 返回字段与方向。",
			file: "search/sortable.vue",
		},
		{
			id: "custom",
			title: "自定义搜索项",
			description:
				"customRender 返回 displayValue 等展示信息，配合以 item.key 命名的插槽渲染真正的输入组件。",
			file: "search/custom.vue",
		},
		{
			id: "persistence",
			title: "持久化",
			description:
				"persistence 支持内存与 localStorage 两层存储，保存搜索条件与排序；localStorage 默认不自动套用，可通过“恢复上次查询”入口应用，也可配置 restore: 'auto' 自动恢复。",
			file: "search/persistence.vue",
		},
	],
	api: {
		props: [
			{
				name: "filterableColumns",
				description: "搜索项配置",
				type: "`SearchItemConfig[]` | `() => SearchItemConfig[]`",
				default: "`[]`",
			},
			{
				name: "sortableColumns",
				description: "可排序的字段配置，通常与 filterableColumns 相同",
				type: "`SearchItemConfig[]` | `() => SearchItemConfig[]`",
				default: "`[]`",
			},
			{
				name: "disableConditions",
				description: "是否全局禁用条件选择",
				type: "`boolean`",
				default: "`false`",
			},
			{
				name: "autoQuery",
				description: "条件变化后是否自动搜索（约 300ms 防抖，初始化与 `setQueryForm` 不会触发）",
				type: "`boolean`",
				default: "`false`",
			},
			{
				name: "gutter",
				description: "搜索项间距",
				type: "`number` | `string`",
				default: "`16`",
			},
			{
				name: "persistence",
				description:
					"持久化配置。`restore` 控制冷数据（localStorage）的使用方式：`manual` 显示“恢复上次查询”入口，`auto` 在挂载时自动恢复；不传时 localStorage 为 `manual`、内存为 `auto`",
				type: "`boolean` | `string` | `{ key?: string; storage?: 'memory' | 'local'; restore?: 'auto' | 'manual' }`",
				default: "`false`",
			},
			{
				name: "statusFilter",
				description:
					"状态分段筛选，支持传单个配置或配置数组。表格里也可以不传该 prop，而在多个 `isOnlyForQuery` 列的 `filterable` 中写 `type: 'segmented'`；同 key 的普通搜索项会被忽略",
				type: "`StatusFilterConfig` | `StatusFilterConfig[]`",
				default: "-",
			},
		],
		events: [
			{
				name: "search",
				description:
					"点击搜索或 autoQuery 自动触发时触发，始终包含 `newbieQuery` 与 `newbieSort` 两个字段（空对象也保留）",
				params: "`({ newbieQuery: object; newbieSort: object }) => void`",
			},
		],
		slots: [
			{
				name: "<item.key>",
				description: "以搜索项的 key 命名，用于自定义渲染该搜索项",
			},
		],
		methods: [
			{
				name: "getQueryForm",
				description:
					"获取当前搜索条件，格式为 { key: { condition, type, value } }；只读，不会写入持久化",
				params: "`() => object`",
			},
			{
				name: "setQueryForm",
				description: "设置搜索项的值",
				params: "`(fields: Record<string, any>) => void`",
			},
			{
				name: "getSortForm",
				description: "获取排序结果，格式为 { key: 'asc' | 'desc' }；只读，不会写入持久化",
				params: "`() => object`",
			},
			{
				name: "getSearch",
				description:
					"获取可直接提交给后端的 { newbieQuery, newbieSort }，始终包含这两个字段（空对象也保留）",
				params: "`() => { newbieQuery: object; newbieSort: object }`",
			},
			{
				name: "refreshStatusCounts",
				description:
					"重新请求状态分段计数；`force` 为 false 时仅在排除 status 的查询变化后请求",
				params: "`(force?: boolean) => Promise<object>`",
			},
		],
		types: [
			{
				id: "search-item",
				title: "SearchItemConfig",
				description: "搜索项配置。",
				columns: ["字段", "说明", "类型", "默认值"],
				rows: [
					["key", "搜索项的字段名", "`string`", "-"],
					["title", "搜索项标题", "`string`", "-"],
					[
						"type",
						"控件类型；`segmented` 仅用于状态栏，不参与普通搜索项",
						"`input` | `textarea` | `number` | `select` | `cascade` | `date` | `switch` | `segmented`",
						"`input`",
					],
					["sortOrder", "默认排序，数字越大越靠前", "`number`", "`0`"],
					[
					"expandable",
					"展开单选或多选；选项渲染成胶囊，超过 20 个时默认折叠为 16 个，可展开全部，选中项即使被折叠也保持可见，行尾提供已选计数与清除入口",
					"`boolean` | `\"multiple\"`",
					"`false`",
				],
					["options", "选项，支持字符串、数字或 { label, value }", "`array` | `() => array`", "`[]`"],
					["inputProps", "透传给输入控件的属性", "`object`", "`{}`"],
					["disableConditions", "是否禁用条件选择", "`boolean`", "`false`"],
					["conditions", "允许的条件白名单", "`string[]`", "`[]`"],
					["defaultValue", "默认值", "`any`", "-"],
					["defaultCondition", "默认条件", "`string`", "`equal`"],
					[
						"customRender",
						"自定义渲染，返回 { conditions, Component, displayValue, onComponentOpen }",
						"`Function`",
						"-",
					],
					[
						"collectItem",
						"自定义收集值，返回 { value, searchLabel }",
						"`Function`",
						"-",
					],
				],
			},
			{
				id: "status-filter",
				title: "StatusFilterConfig",
				description:
					"状态分段筛选配置。直接使用时传 statusFilter；表格中可写在 isOnlyForQuery 列的 filterable 里，此时额外提供 type: 'segmented'。",
				columns: ["字段", "说明", "类型", "默认值"],
				rows: [
					["key", "输出到 newbieQuery 的字段名", "`string`", "`status`"],
					["title", "无障碍标签，不显示在界面上", "`string`", "-"],
					[
						"options",
						"状态选项，支持 { label, value, count, disabled, tooltip }",
						"`array` | `() => array`",
						"`[]`",
					],
					["defaultValue", "默认选中的值，未匹配时取第一个选项", "`any`", "-"],
					["allValue", "代表“全部 / 不过滤”的值，选中时不写入 newbieQuery", "`string` | `number`", "`''`"],
					["span", "占用的网格列数；不传时按内容宽度向上取整列，窄屏自动占满整行，内容超出时横向滚动", "`number`", "自动"],
					["queryType", "写入 newbieQuery 的类型", "`string`", "`select`"],
					["condition", "写入 newbieQuery 的条件", "`string`", "`equal`"],
					["immediate", "点击状态后是否立即触发搜索", "`boolean`", "`true`"],
					["counts", "静态计数映射，可传响应式对象", "`Record<string | number, number>`", "-"],
					[
						"countRequest",
						"异步计数接口。挂载时以及非状态条件变化后的搜索时调用；query 已排除 status",
						"`(ctx) => Promise<CountsResult> | CountsResult`",
						"-",
					],
					["onCountError", "计数接口失败回调，默认输出 console.error 并保留上次计数", "`(error) => void`", "-"],
					["inputProps", "透传给 antdv-next Segmented", "`object`", "`{}`"],
					["labelRender", "自定义选项渲染", "`Function`", "-"],
				],
			},
			{
				id: "conditions",
				title: "内置条件",
				description: "不同控件支持的条件不同，可通过 conditions 进一步筛选。",
				columns: ["控件类型", "支持的条件"],
				rows: [
					["input", "`equal`、`notEqual`、`include`、`exclude`、`null`、`notNull`"],
					["textarea", "`equal`、`exclude`"],
					["number", "`equal`、`notEqual`、`lessThan`、`greaterThan`、`between`"],
					["select", "`equal`、`notEqual`、`include`、`exclude`、`null`、`notNull`"],
					["cascade", "`equal`、`notEqual`、`include`、`null`"],
					["date", "`equal`、`lessThan`、`greaterThan`、`between`、`null`、`notNull`"],
					["switch", "`equal`"],
				],
			},
		],
	},
	provider: [
		{
			namespace: "search",
			description: "搜索栏样式类与值格式化。",
			rows: [
				["maskClass", "搜索项外层的额外类名", "`string`", "`\"\"`"],
				["inputClass", "弹层中输入框的额外类名", "`string`", "`\"\"`"],
				[
					"valueFormatter",
					"按搜索项类型索引的格式化函数，如 { date: value => value.format('YYYY-MM-DD') }",
					"`object`",
					"`null`",
				],
			],
		},
	],
	faq: [
		{
			title: "日期搜索如何格式化成字符串？",
			content:
				"通过 `NewbieProvider` 配置 `search.valueFormatter`：\n\n```js\n<NewbieProvider :config=\"{\n  search: {\n    valueFormatter: {\n      date: value => value.format('YYYY-MM-DD'),\n    },\n  },\n}\" />\n```\n\n格式化只影响 `getQueryForm` / `getSearch` 返回给业务的值，界面仍使用 dayjs 对象。",
		},
		{
			title: "搜索事件里的参数为什么不是 queryForm？",
			content:
				"迁移到 4.0 后，`search` 事件统一返回 `{ newbieQuery, newbieSort }`，可以直接提交给后端。仍可以通过 ref 调用 `getQueryForm()` 获取旧的按 key 索引结构。",
		},
		{
			title: "持久化的 key 如何生成？",
			content:
				"不传 key 时使用当前 URL 的 SM3 摘要；传字符串时使用 `location.pathname + key` 的摘要，避免不同页面互相覆盖。存储键带版本前缀（如 `nbp_v2_table_<hash>_state`），快照结构升级后旧数据会自动失效。",
		},
		{
			title: "内存与 localStorage 的恢复策略有什么不同？",
			content:
				"读取顺序固定为“内存 → localStorage（命中后回填内存）→ 默认值”。内存数据总是自动恢复，因此同一 SPA 内切换页面不会丢失条件；localStorage 属于跨会话冷数据，搜索栏默认只显示“恢复上次查询”入口（`restore: 'manual'`），避免旧条件悄悄影响本次查询，也可以通过 `{ storage: 'local', restore: 'auto' }` 改为自动恢复。",
		},
		{
			title: "状态计数从哪里来？",
			content:
				"初始化时不需要预先准备计数。可以给 `option.count` / `statusFilter.counts` 传静态值，也可以配置 `statusFilter.countRequest` 接独立接口。\n\n组件会在挂载时、以及“排除 status 后的 query”变化后的搜索时调用它：\n\n```js\ncountRequest: async ({ query, signal }) => {\n  const { data } = await axios.get('/api/campaigns/status-counts', {\n    params: { query },\n    signal,\n  });\n  return data;\n}\n```\n\n返回值支持 `{ total, counts }`、纯映射 `{ sent: 96 }`、`[{ value, count }]`。`query` 已排除 status，所以只切换状态不会重复请求；需要手动刷新时调用 `searchRef.value.refreshStatusCounts()`。",
		},
		{
			title: "NewbieTable 中如何配置状态分段？",
			content:
				"不用新增 Table prop，给一条 `isOnlyForQuery` 列的 `filterable` 写 `type: 'segmented'` 即可：\n\n```js\n{\n  title: '状态',\n  key: 'status',\n  isOnlyForQuery: true,\n  filterable: {\n    type: 'segmented',\n    span: 2,\n    options: [\n      { label: '全部', value: '' },\n      { label: '已发送', value: 'sent' },\n    ],\n    countRequest: ({ query }) => api.getCounts(query),\n  },\n}\n```\n\n`NewbieSearch` 会把它从普通搜索项中移除并渲染成状态栏。新增/删除数据后可调用 `tableRef.value.refreshStatusCounts()` 同步刷新计数。",
		},
	],
};
