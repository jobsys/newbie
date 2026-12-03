<template>
	<div class="demo-survey-wrap">
		<Space align="center" wrap>
			<span>只读模式：</span>
			<Switch v-model:checked="readonly" />
		</Space>

		<NewbieProvider
			:config="{
				survey: {
					startButtonText: '进入答题',
					nextButtonText: '保存并继续',
					finishTitle: '感谢您的反馈！',
				},
			}"
		>
			<NewbieSurvey
				title="服务体验调研"
				show-intro
				:readonly="readonly"
				:data="initialData"
				:questions="questions"
				@success="onSuccess"
			>
				<template #intro>
					<div class="demo-intro">
						<Tag color="processing">自定义开场插槽</Tag>
						<h3>2026 服务体验专项调研</h3>
						<p>通过 NewbieProvider 统一覆盖文案，并支持 #intro 与 #finish 自定义插槽。</p>
					</div>
				</template>

				<template #finish="{ reset, answers }">
					<div class="demo-finish">
						<h3>问卷提交完成</h3>
						<p>共记录 {{ Object.keys(answers).length }} 道题目答案，可点击下方按钮重新作答。</p>
						<Button type="primary" @click="reset">重新填写</Button>
					</div>
				</template>
			</NewbieSurvey>
		</NewbieProvider>
	</div>
</template>

<script setup>
import { ref } from "vue";
import { Button, Space, Switch, Tag, message } from "antdv-next";
import { NewbieProvider, NewbieSurvey } from "../../../../components/index.js";

const readonly = ref(false);

const initialData = {
	channel: "官网在线咨询",
	score: { 响应速度: "满意", 服务态度: "非常满意" },
};

const questions = [
	{
		key: "channel",
		title: "最近一次使用渠道",
		type: "radio",
		required: true,
		options: ["官网在线咨询", "电话客服", "工单系统"],
		break: "使用情况",
	},
	{
		key: "score",
		title: "各维度评价",
		type: "matrix-radio",
		required: true,
		rows: ["响应速度", "服务态度"],
		options: ["不满意", "一般", "满意", "非常满意"],
		break: "满意度评价",
	},
];

const onSuccess = () => {
	message.success("已触发 @success");
};
</script>

<style scoped>
.demo-survey-wrap {
	display: flex;
	flex-direction: column;
	gap: 16px;
}

.demo-intro,
.demo-finish {
	padding: 12px 0;
	text-align: center;
}

.demo-intro h3,
.demo-finish h3 {
	margin: 12px 0 8px;
	font-size: 20px;
}

.demo-intro p,
.demo-finish p {
	margin: 0 0 16px;
	color: var(--newbie-color-text-secondary, rgba(0, 0, 0, 0.65));
}
</style>
