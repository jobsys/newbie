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
import { NewbieSurvey } from "../../../../components/index.js";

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
