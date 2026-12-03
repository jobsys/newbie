export default {
	slug: "survey",
	component: "NewbieSurvey",
	title: "Survey 问卷调查",
	description:
		"基于 NewbieForm 与 antdv-next Progress / Steps / Result 封装的 PC 端分章节问卷组件，支持按 break 自动拆章、章节校验门禁、逐章/整卷提交、开场/结束页及矩阵题型。",
	category: "data-entry",
	since: "1.0.0",
	whenToUse: [
		"需要构建多章节、分步骤填写与校验的 PC 端问卷或测评表单。",
		"需要支持开场引导页、顶部进度条、章节步骤导航与提交结果页。",
		"需要支持矩阵单选、矩阵多选、矩阵量表等问卷题型，以及逐章保存和断点续填。",
	],
	demos: [
		{
			id: "basic",
			title: "基础分章问卷",
			description:
				"通过题目 break 属性自动拆分为多章，启用开场页、全局题号与 slug 提交包装，支持矩阵量表和矩阵多选题型。",
			file: "survey/basic.vue",
		},
		{
			id: "chapter-submit",
			title: "逐章提交与断点续填",
			description:
				"配置 submitMode='chapter' 后每点击下一页都会校验并单独提交当前章节数据；配合 startChapter 可从指定章节续填。",
			file: "survey/chapter-submit.vue",
		},
		{
			id: "custom",
			title: "自定义插槽、只读预览与全局配置",
			description:
				"通过 #intro / #finish 自定义开场页与结束页，支持 readonly 预览整卷内容，并可通过 NewbieProvider 全局覆盖文案与样式默认值。",
			file: "survey/custom.vue",
		},
	],
	api: {
		props: [
			{ name: "title", description: "问卷标题", type: "`string`", default: '`""`' },
			{ name: "description", description: "问卷说明 / 开场白", type: "`string`", default: '`""`' },
			{
				name: "questions",
				description:
					"题目列表、返回题目列表的函数，或 `{ fields, logic }` 配置对象（通过 item.break 拆分为多个章节）",
				type: "`NewbieFormItemConfig[]` | `() => NewbieFormItemConfig[]` | `{ fields, logic }`",
				default: "`[]`",
			},
			{ name: "data", description: "初始答卷数据", type: "`Record<string, any>`", default: "`{}`" },
			{ name: "showIntro", description: "是否显示开场页", type: "`boolean`", default: "`false`" },
			{ name: "showFinish", description: "提交后是否显示结束页", type: "`boolean`", default: "`true`" },
			{
				name: "showFinishButton",
				description: "结束页是否显示完成按钮",
				type: "`boolean`",
				default: "`true`",
			},
			{
				name: "submitUrl",
				description: "问卷提交接口 URL（不传时直接触发 submit / success 事件由外部处理）",
				type: "`string`",
				default: '`""`',
			},
			{
				name: "beforeSubmit",
				description: "提交前拦截/转换回调，返回 false 阻止提交，返回对象则替换提交数据",
				type: "`(payload: Record<string, any>) => boolean | Record<string, any> | Promise<boolean | Record<string, any>>`",
				default: "`null`",
			},
			{ name: "readonly", description: "是否只读", type: "`boolean`", default: "`false`" },
			{ name: "disabled", description: "是否禁用", type: "`boolean`", default: "`false`" },
			{
				name: "formProps",
				description: "透传给章节 NewbieForm 的附加属性",
				type: "`Record<string, any>`",
				default: "`{}`",
			},
			{
				name: "slug",
				description: "问卷标识（传入后提交载荷自动包装为 `{ slug, answers }`）",
				type: "`number` | `string`",
				default: '`""`',
			},
			{
				name: "startChapter",
				description: "起始章节（从 1 开始，如续填上次完成章节；0 表示从第 1 章开始）",
				type: "`number`",
				default: "`0`",
			},
			{
				name: "showProgress",
				description: "是否显示顶部进度条（支持全局覆盖）",
				type: "`boolean`",
				default: "`true`",
			},
			{
				name: "showStepIndicator",
				description: "是否显示页码指示（支持全局覆盖）",
				type: "`boolean`",
				default: "`true`",
			},
			{
				name: "showSteps",
				description: "多章节时是否显示步骤导航条（支持全局覆盖）",
				type: "`boolean`",
				default: "`true`",
			},
			{
				name: "startButtonText",
				description: "开场页开始按钮文案（支持全局覆盖）",
				type: "`string`",
				default: "`\"开始填写\"`",
			},
			{
				name: "prevButtonText",
				description: "上一页按钮文案（支持全局覆盖）",
				type: "`string`",
				default: "`\"上一页\"`",
			},
			{
				name: "nextButtonText",
				description: "下一页按钮文案（支持全局覆盖）",
				type: "`string`",
				default: "`\"下一页\"`",
			},
			{
				name: "submitButtonText",
				description: "提交问卷按钮文案（支持全局覆盖）",
				type: "`string`",
				default: "`\"提交问卷\"`",
			},
			{
				name: "finishTitle",
				description: "结束页标题（支持全局覆盖）",
				type: "`string`",
				default: "`\"提交成功\"`",
			},
			{
				name: "finishDescription",
				description: "结束页描述（支持全局覆盖）",
				type: "`string`",
				default: "`\"感谢您的参与！\"`",
			},
			{
				name: "submitMode",
				description: "提交模式：'final' 仅最后一章提交，'chapter' 每章独立提交（支持全局覆盖）",
				type: "`\"final\"` | `\"chapter\"`",
				default: "`\"final\"`",
			},
			{
				name: "showQuestionNumber",
				description: "是否自动为题目标题添加全局序号（支持全局覆盖）",
				type: "`boolean`",
				default: "`false`",
			},
			{
				name: "finishButtonText",
				description: "结束页完成按钮文案（支持全局覆盖）",
				type: "`string`",
				default: "`\"完成\"`",
			},
			{
				name: "cardWrapper",
				description: "是否使用卡片容器包裹（支持全局覆盖）",
				type: "`boolean`",
				default: "`true`",
			},
			{
				name: "maxWidth",
				description: "容器最大宽度，数字按 px 处理，0 或空字符串表示不限制（支持全局覆盖）",
				type: "`number` | `string`",
				default: "`840`",
			},
		],
		events: [
			{ name: "start", description: "点击开场页开始按钮时触发", params: "-" },
			{
				name: "step-change",
				description: "章节切换时触发",
				params: "`({ current: number, total: number, chapter: SurveyChapter }) => void`",
			},
			{
				name: "chapter-submit",
				description: "submitMode='chapter' 下每章校验通过准备提交时触发",
				params: "`({ chapterIndex: number, payload: Record<string, any> }) => void`",
			},
			{
				name: "chapter-success",
				description: "submitMode='chapter' 下章节提交成功时触发",
				params: "`({ chapterIndex: number, response: any }) => void`",
			},
			{
				name: "submit",
				description: "最后一章校验通过准备提交时触发",
				params: "`(payload: Record<string, any>) => void`",
			},
			{
				name: "success",
				description: "问卷提交成功时触发（配置 submitUrl 时为接口响应，否则为提交载荷）",
				params: "`(res: any) => void`",
			},
			{ name: "finish", description: "点击结束页完成按钮时触发", params: "-" },
		],
		slots: [
			{ name: "intro", description: "自定义开场页内容，作用域 `{ start }`" },
			{
				name: "finish",
				description: "自定义结束页内容，作用域 `{ reset, finish, answers }`",
			},
			{
				name: "[fieldKey]",
				description: "透传给内部 NewbieForm 的自定义题型插槽（type: 'slot' 时生效）",
			},
		],
		methods: [
			{ name: "start", description: "从开场页进入答题阶段", params: "`() => void`" },
			{ name: "prev", description: "暂存当前章答案并跳转到上一章", params: "`() => void`" },
			{
				name: "next",
				description: "校验当前章并跳转到下一章（chapter 模式下会先提交当前章）",
				params: "`() => Promise<void>`",
			},
			{ name: "goTo", description: "跳转到指定索引章节（0-based）", params: "`(index: number) => void`" },
			{ name: "submit", description: "校验当前章并提交问卷", params: "`() => Promise<void>`" },
			{ name: "reset", description: "重置答卷与章节进度", params: "`() => void`" },
			{ name: "getAnswers", description: "获取当前已收集的所有答案深拷贝", params: "`() => Record<string, any>`" },
		],
	},
	provider: [
		{
			namespace: "survey",
			description: "统一配置问卷外观、交互文案与默认行为，实例 props 优先级更高。",
			rows: [
				["showProgress", "是否显示顶部进度条", "`boolean`", "`true`"],
				["showStepIndicator", "是否显示页码指示", "`boolean`", "`true`"],
				["showSteps", "多章节时是否显示步骤导航条", "`boolean`", "`true`"],
				["startButtonText", "开场页开始按钮文案（空串使用 i18n）", "`string`", '`""`'],
				["prevButtonText", "上一页按钮文案（空串使用 i18n）", "`string`", '`""`'],
				["nextButtonText", "下一页按钮文案（空串使用 i18n）", "`string`", '`""`'],
				["submitButtonText", "提交问卷按钮文案（空串使用 i18n）", "`string`", '`""`'],
				["finishTitle", "结束页标题（空串使用 i18n）", "`string`", '`""`'],
				["finishDescription", "结束页描述（空串使用 i18n）", "`string`", '`""`'],
				["submitMode", "提交模式（final / chapter）", "`string`", '`\"final\"`'],
				["showQuestionNumber", "是否自动为题目标题添加全局序号", "`boolean`", "`false`"],
				["finishButtonText", "结束页完成按钮文案（空串使用 i18n）", "`string`", '`""`'],
				["cardWrapper", "是否使用卡片容器包裹", "`boolean`", "`true`"],
				["maxWidth", "问卷容器最大宽度", "`number | string`", "`840`"],
			],
		},
	],
	faq: [
		{
			title: "如何划分问卷章节？",
			content:
				"在某一道题的配置中设置 `break: true` 或 `break: '第二章：课程评价'`，组件会从该题开始自动切分新章节；若第 1 题配置了字符串 `break`，会直接作为第一章标题。",
		},
		{
			title: "整卷提交（final）和逐章提交（chapter）有什么区别？",
			content:
				"`final` 模式下用户翻页只暂存当前章答案，最后点击提交时一次性输出全部章节的答案；`chapter` 模式下每次点击下一页或提交按钮都会只提交当前章节的题目答案，适合长问卷逐章落库与 `startChapter` 断点续填。",
		},
	],
};
