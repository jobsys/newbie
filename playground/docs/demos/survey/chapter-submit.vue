<template>
	<div class="demo-survey-wrap">
		<Space align="center" wrap>
			<span>起始章节：</span>
			<Select
				v-model:value="startChapter"
				style="width: 180px"
				:options="[
					{ label: '第 1 章（从头开始）', value: 1 },
					{ label: '第 2 章（续填）', value: 2 },
					{ label: '第 3 章（续填）', value: 3 },
				]"
			/>
			<Button @click="surveyRef?.reset()">重置问卷</Button>
		</Space>

		<NewbieSurvey
			ref="surveyRef"
			title="逐章保存与续填示例"
			slug="chapter-demo-2026"
			submit-mode="chapter"
			:start-chapter="startChapter"
			:questions="questions"
			:before-submit="beforeSubmit"
			@chapter-submit="onChapterSubmit"
			@chapter-success="onChapterSuccess"
			@success="onSuccess"
		/>

		<pre v-if="logs.length" class="demo-survey-result">{{ JSON.stringify(logs, null, 2) }}</pre>
	</div>
</template>

<script setup>
import { ref } from "vue";
import { Button, Select, Space, message } from "antdv-next";
import { NewbieSurvey } from "../../../../components/index.js";

const surveyRef = ref(null);
const startChapter = ref(1);
const logs = ref([]);

const questions = [
	{
		key: "department",
		title: "所在院系",
		required: true,
		break: "基本信息",
	},
	{
		key: "satisfaction",
		title: "整体满意度",
		type: "rate",
		required: true,
		break: "满意度评分",
		defaultValue: 4,
	},
	{
		key: "feedback",
		title: "补充说明",
		type: "textarea",
		break: "意见反馈",
	},
];

const beforeSubmit = payload => {
	return {
		...payload,
		submittedAt: new Date().toISOString(),
	};
};

const onChapterSubmit = ({ chapterIndex, payload }) => {
	logs.value.push({ event: "chapter-submit", chapterIndex, payload });
};

const onChapterSuccess = ({ chapterIndex }) => {
	message.success(`第 ${chapterIndex + 1} 章已暂存`);
};

const onSuccess = payload => {
	logs.value.push({ event: "success", payload });
	message.success("整份问卷已完成提交");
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
