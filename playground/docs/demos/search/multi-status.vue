<template>
	<Card title="多组状态分段筛选">
		<NewbieSearch
			ref="searchRef"
			:filterable-columns="columns"
			:status-filter="statusFilters"
			@search="onSearch"
		/>
		<pre class="demo-json">{{ result }}</pre>
	</Card>
</template>

<script setup>
import { ref } from "vue";
import { Card } from "antdv-next";
import { NewbieSearch } from "../../../../components/index.js";

const searchRef = ref(null);
const result = ref("切换任意一组分段或点击搜索，查看 newbieQuery 的结果");

const columns = [
	{ title: "活动名称", key: "name", type: "input" },
	{ title: "负责人", key: "owner", type: "input" },
	{ title: "创建日期", key: "created_at", type: "date" },
	{ title: "备注", key: "remark", type: "textarea" },
];

const mockCampaigns = [
	{ name: "春季招新", status: "active", channel: "web" },
	{ name: "校园宣讲", status: "active", channel: "miniapp" },
	{ name: "双十一专场", status: "done", channel: "web" },
	{ name: "秋招内推", status: "done", channel: "app" },
	{ name: "暑期训练营", status: "closed", channel: "miniapp" },
	{ name: "年终盘点", status: "active", channel: "app" },
];

const filterByQuery = (items, query) =>
	items.filter(item => {
		if (query.status?.value && item.status !== query.status.value) return false;
		if (query.channel?.value && item.channel !== query.channel.value) return false;
		if (query.name?.value && !item.name.includes(String(query.name.value))) return false;
		return true;
	});

const statusFilters = [
	{
		key: "status",
		title: "状态",
		span: 2,
		options: [
			{ label: "全部", value: "" },
			{ label: "进行中", value: "active" },
			{ label: "已完成", value: "done" },
			{ label: "已关闭", value: "closed" },
		],
		// query 已排除当前分段 status，但会保留 channel 等其他分段与搜索条件
		countRequest: async ({ query }) => {
			await new Promise(resolve => setTimeout(resolve, 150));
			const matched = filterByQuery(mockCampaigns, query);
			return {
				total: matched.length,
				counts: {
					active: matched.filter(item => item.status === "active").length,
					done: matched.filter(item => item.status === "done").length,
					closed: matched.filter(item => item.status === "closed").length,
				},
			};
		},
	},
	{
		key: "channel",
		title: "投放渠道",
		span: 2,
		options: [
			{ label: "全部渠道", value: "" },
			{ label: "Web", value: "web" },
			{ label: "小程序", value: "miniapp" },
			{ label: "App", value: "app" },
		],
		countRequest: async ({ query }) => {
			await new Promise(resolve => setTimeout(resolve, 150));
			const matched = filterByQuery(mockCampaigns, query);
			return {
				total: matched.length,
				counts: {
					web: matched.filter(item => item.channel === "web").length,
					miniapp: matched.filter(item => item.channel === "miniapp").length,
					app: matched.filter(item => item.channel === "app").length,
				},
			};
		},
	},
];

const onSearch = ({ newbieQuery, newbieSort }) => {
	result.value = JSON.stringify({ newbieQuery, newbieSort }, null, 2);
};
</script>

<style scoped>
.demo-json {
	margin: 16px 0 0;
	padding: 12px;
	max-height: 240px;
	overflow: auto;
	background: var(--newbie-color-fill-alter, rgba(0, 0, 0, 0.03));
	border-radius: 6px;
	font-size: 12px;
	line-height: 1.6;
}
</style>
