# Survey 问卷调查

> 基于 NewbieForm 与 antdv-next Progress / Steps / Result 封装的 PC 端分章节问卷组件，支持按 break 自动拆章、章节校验门禁、逐章/整卷提交、开场/结束页及矩阵题型。

> 本文件由 `pnpm docs:readme` 根据 `playground/docs/pages/survey.js` 生成，请修改页面配置后重新生成，不要直接编辑。

## 何时使用

- 需要构建多章节、分步骤填写与校验的 PC 端问卷或测评表单。
- 需要支持开场引导页、顶部进度条、章节步骤导航与提交结果页。
- 需要支持矩阵单选、矩阵多选、矩阵量表等问卷题型，以及逐章保存和断点续填。

## 安装

```bash
pnpm add jobsys-newbie antdv-next @antdv-next/icons
```

```js
import { NewbieSurvey } from "jobsys-newbie";
```

也可以全局注册整个组件库：

```js
import Newbie from "jobsys-newbie";
app.use(Newbie);
```

完整交互示例：本地运行 `pnpm dev` 后访问 `#/components/survey`。

## 基础用法

`基础分章问卷`：通过题目 break 属性自动拆分为多章，启用开场页、全局题号与 slug 提交包装，支持矩阵量表和矩阵多选题型。

```vue
<template>
	<div class="demo-survey-wrap">
		<NewbieSurvey
			title="教学质量问卷调查"
			slug="course-quality-2026"
			description="本问卷共分三章，预计耗时 2 分钟，请真实评价您的学习体验。"
			show-intro
			show-question-number
			:questions="questions"
			@success="onSuccess"
			@finish="onFinish"
		/>

		<pre v-if="result" class="demo-survey-result">{{ JSON.stringify(result, null, 2) }}</pre>
	</div>
</template>

<script setup>
import { ref } from "vue";
import { message } from "antdv-next";
import { NewbieSurvey } from "jobsys-newbie";

const questions = [
	{
		key: "name",
		title: "姓名",
		required: true,
		break: "第一章：基本信息",
	},
	{
		key: "grade",
		title: "年级",
		type: "radio",
		required: true,
		options: ["大一", "大二", "大三", "大四"],
	},
	{
		key: "teachingQuality",
		title: "教学质量评价",
		type: "matrix-scale",
		required: true,
		break: "第二章：课程评价",
		rows: ["备课充分度", "课堂互动性", "作业反馈"],
		level: 5,
	},
	{
		key: "preferredMethods",
		title: "教学方式偏好",
		type: "matrix-checkbox",
		rows: ["理论课", "实验课"],
		options: ["案例讲解", "分组讨论", "随堂测验"],
	},
	{
		key: "suggestion",
		title: "其他建议",
		type: "textarea",
		break: "第三章：意见建议",
	},
];

const result = ref(null);

const onSuccess = payload => {
	result.value = payload;
	message.success("问卷已提交");
};

const onFinish = () => {
	message.info("已触发 @finish 事件");
};
</script>

<style scoped>
.demo-survey-wrap {
	display: flex;
	flex-direction: column;
	gap: 16px;
}

.demo-survey-result {
	margin: 0;
	padding: 12px 16px;
	border-radius: var(--newbie-radius, 8px);
	font-size: 12px;
	overflow-x: auto;
	background: var(--newbie-color-fill-quaternary, rgba(0, 0, 0, 0.03));
	color: var(--newbie-color-text, rgba(0, 0, 0, 0.88));
}
</style>
```

## 更多示例

| 示例                           | 说明                                                                                                                       | 源码                                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 基础分章问卷                   | 通过题目 break 属性自动拆分为多章，启用开场页、全局题号与 slug 提交包装，支持矩阵量表和矩阵多选题型。                      | [survey/basic.vue](../../playground/docs/demos/survey/basic.vue)                   |
| 逐章提交与断点续填             | 配置 submitMode='chapter' 后每点击下一页都会校验并单独提交当前章节数据；配合 startChapter 可从指定章节续填。               | [survey/chapter-submit.vue](../../playground/docs/demos/survey/chapter-submit.vue) |
| 自定义插槽、只读预览与全局配置 | 通过 #intro / #finish 自定义开场页与结束页，支持 readonly 预览整卷内容，并可通过 NewbieProvider 全局覆盖文案与样式默认值。 | [survey/custom.vue](../../playground/docs/demos/survey/custom.vue)                 |

## Props

| 参数               | 说明                                                                                            | 类型                                                                                                          | 默认值             |
| ------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------ |
| title              | 问卷标题                                                                                        | `string`                                                                                                      | `""`               |
| description        | 问卷说明 / 开场白                                                                               | `string`                                                                                                      | `""`               |
| questions          | 题目列表、返回题目列表的函数，或 `{ fields, logic }` 配置对象（通过 item.break 拆分为多个章节） | `NewbieFormItemConfig[]` \| `() => NewbieFormItemConfig[]` \| `{ fields, logic }`                             | `[]`               |
| data               | 初始答卷数据                                                                                    | `Record<string, any>`                                                                                         | `{}`               |
| showIntro          | 是否显示开场页                                                                                  | `boolean`                                                                                                     | `false`            |
| showFinish         | 提交后是否显示结束页                                                                            | `boolean`                                                                                                     | `true`             |
| showFinishButton   | 结束页是否显示完成按钮                                                                          | `boolean`                                                                                                     | `true`             |
| submitUrl          | 问卷提交接口 URL（不传时直接触发 submit / success 事件由外部处理）                              | `string`                                                                                                      | `""`               |
| beforeSubmit       | 提交前拦截/转换回调，返回 false 阻止提交，返回对象则替换提交数据                                | `(payload: Record<string, any>) => boolean \| Record<string, any> \| Promise<boolean \| Record<string, any>>` | `null`             |
| readonly           | 是否只读                                                                                        | `boolean`                                                                                                     | `false`            |
| disabled           | 是否禁用                                                                                        | `boolean`                                                                                                     | `false`            |
| formProps          | 透传给章节 NewbieForm 的附加属性                                                                | `Record<string, any>`                                                                                         | `{}`               |
| slug               | 问卷标识（传入后提交载荷自动包装为 `{ slug, answers }`）                                        | `number` \| `string`                                                                                          | `""`               |
| startChapter       | 起始章节（从 1 开始，如续填上次完成章节；0 表示从第 1 章开始）                                  | `number`                                                                                                      | `0`                |
| showProgress       | 是否显示顶部进度条（支持全局覆盖）                                                              | `boolean`                                                                                                     | `true`             |
| showStepIndicator  | 是否显示页码指示（支持全局覆盖）                                                                | `boolean`                                                                                                     | `true`             |
| showSteps          | 多章节时是否显示步骤导航条（支持全局覆盖）                                                      | `boolean`                                                                                                     | `true`             |
| startButtonText    | 开场页开始按钮文案（支持全局覆盖）                                                              | `string`                                                                                                      | `"开始填写"`       |
| prevButtonText     | 上一页按钮文案（支持全局覆盖）                                                                  | `string`                                                                                                      | `"上一页"`         |
| nextButtonText     | 下一页按钮文案（支持全局覆盖）                                                                  | `string`                                                                                                      | `"下一页"`         |
| submitButtonText   | 提交问卷按钮文案（支持全局覆盖）                                                                | `string`                                                                                                      | `"提交问卷"`       |
| finishTitle        | 结束页标题（支持全局覆盖）                                                                      | `string`                                                                                                      | `"提交成功"`       |
| finishDescription  | 结束页描述（支持全局覆盖）                                                                      | `string`                                                                                                      | `"感谢您的参与！"` |
| submitMode         | 提交模式：'final' 仅最后一章提交，'chapter' 每章独立提交（支持全局覆盖）                        | `"final"` \| `"chapter"`                                                                                      | `"final"`          |
| showQuestionNumber | 是否自动为题目标题添加全局序号（支持全局覆盖）                                                  | `boolean`                                                                                                     | `false`            |
| finishButtonText   | 结束页完成按钮文案（支持全局覆盖）                                                              | `string`                                                                                                      | `"完成"`           |
| cardWrapper        | 是否使用卡片容器包裹（支持全局覆盖）                                                            | `boolean`                                                                                                     | `true`             |
| maxWidth           | 容器最大宽度，数字按 px 处理，0 或空字符串表示不限制（支持全局覆盖）                            | `number` \| `string`                                                                                          | `840`              |

## Events

| 事件名          | 说明                                                              | 参数                                                                   |
| --------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------- |
| start           | 点击开场页开始按钮时触发                                          | -                                                                      |
| step-change     | 章节切换时触发                                                    | `({ current: number, total: number, chapter: SurveyChapter }) => void` |
| chapter-submit  | submitMode='chapter' 下每章校验通过准备提交时触发                 | `({ chapterIndex: number, payload: Record<string, any> }) => void`     |
| chapter-success | submitMode='chapter' 下章节提交成功时触发                         | `({ chapterIndex: number, response: any }) => void`                    |
| submit          | 最后一章校验通过准备提交时触发                                    | `(payload: Record<string, any>) => void`                               |
| success         | 问卷提交成功时触发（配置 submitUrl 时为接口响应，否则为提交载荷） | `(res: any) => void`                                                   |
| finish          | 点击结束页完成按钮时触发                                          | -                                                                      |

## Slots

| 插槽名     | 说明                                                          |
| ---------- | ------------------------------------------------------------- |
| intro      | 自定义开场页内容，作用域 `{ start }`                          |
| finish     | 自定义结束页内容，作用域 `{ reset, finish, answers }`         |
| [fieldKey] | 透传给内部 NewbieForm 的自定义题型插槽（type: 'slot' 时生效） |

## Methods

| 方法       | 说明                                                     | 参数                        |
| ---------- | -------------------------------------------------------- | --------------------------- |
| start      | 从开场页进入答题阶段                                     | `() => void`                |
| prev       | 暂存当前章答案并跳转到上一章                             | `() => void`                |
| next       | 校验当前章并跳转到下一章（chapter 模式下会先提交当前章） | `() => Promise<void>`       |
| goTo       | 跳转到指定索引章节（0-based）                            | `(index: number) => void`   |
| submit     | 校验当前章并提交问卷                                     | `() => Promise<void>`       |
| reset      | 重置答卷与章节进度                                       | `() => void`                |
| getAnswers | 获取当前已收集的所有答案深拷贝                           | `() => Record<string, any>` |

## 全局配置

通过 `<NewbieProvider :config="{ survey: { ... } }">` 覆盖默认值，实例 props 优先级更高。

### survey

统一配置问卷外观、交互文案与默认行为，实例 props 优先级更高。

| 配置项             | 说明                                | 类型               | 默认值    |
| ------------------ | ----------------------------------- | ------------------ | --------- |
| showProgress       | 是否显示顶部进度条                  | `boolean`          | `true`    |
| showStepIndicator  | 是否显示页码指示                    | `boolean`          | `true`    |
| showSteps          | 多章节时是否显示步骤导航条          | `boolean`          | `true`    |
| startButtonText    | 开场页开始按钮文案（空串使用 i18n） | `string`           | `""`      |
| prevButtonText     | 上一页按钮文案（空串使用 i18n）     | `string`           | `""`      |
| nextButtonText     | 下一页按钮文案（空串使用 i18n）     | `string`           | `""`      |
| submitButtonText   | 提交问卷按钮文案（空串使用 i18n）   | `string`           | `""`      |
| finishTitle        | 结束页标题（空串使用 i18n）         | `string`           | `""`      |
| finishDescription  | 结束页描述（空串使用 i18n）         | `string`           | `""`      |
| submitMode         | 提交模式（final / chapter）         | `string`           | `"final"` |
| showQuestionNumber | 是否自动为题目标题添加全局序号      | `boolean`          | `false`   |
| finishButtonText   | 结束页完成按钮文案（空串使用 i18n） | `string`           | `""`      |
| cardWrapper        | 是否使用卡片容器包裹                | `boolean`          | `true`    |
| maxWidth           | 问卷容器最大宽度                    | `number \| string` | `840`     |

## FAQ

### 如何划分问卷章节？

在某一道题的配置中设置 `break: true` 或 `break: '第二章：课程评价'`，组件会从该题开始自动切分新章节；若第 1 题配置了字符串 `break`，会直接作为第一章标题。

### 整卷提交（final）和逐章提交（chapter）有什么区别？

`final` 模式下用户翻页只暂存当前章答案，最后点击提交时一次性输出全部章节的答案；`chapter` 模式下每次点击下一页或提交按钮都会只提交当前章节的题目答案，适合长问卷逐章落库与 `startChapter` 断点续填。
