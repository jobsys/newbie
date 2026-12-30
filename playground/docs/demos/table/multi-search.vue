<template>
	<NewbieTable
		ref="tableRef"
		title="多维度订单列表"
		:columns="columns"
		:data-source="allOrders"
		:pagination="false"
		:table-props="{ scroll: { x: 900, y: 280 } }"
		@fetch="onFetch"
	/>
</template>

<script setup>
import { ref } from "vue";
import { NewbieTable } from "../../../../components/index.js";

const tableRef = ref(null);

const statusLabels = {
	paid: "已支付",
	pending: "待支付",
	refunded: "已退款",
};

const channelLabels = {
	web: "Web 端",
	miniapp: "小程序",
	app: "App",
};

const allOrders = [
	{
		id: 1,
		order_no: "ORD-20261101",
		status: "paid",
		statusText: "已支付",
		channel: "web",
		channelText: "Web 端",
		amount: 299,
		created_at: "2026-11-01",
	},
	{
		id: 2,
		order_no: "ORD-20261102",
		status: "pending",
		statusText: "待支付",
		channel: "miniapp",
		channelText: "小程序",
		amount: 129,
		created_at: "2026-11-02",
	},
	{
		id: 3,
		order_no: "ORD-20261103",
		status: "refunded",
		statusText: "已退款",
		channel: "app",
		channelText: "App",
		amount: 59,
		created_at: "2026-11-03",
	},
	{
		id: 4,
		order_no: "ORD-20261104",
		status: "paid",
		statusText: "已支付",
		channel: "miniapp",
		channelText: "小程序",
		amount: 499,
		created_at: "2026-11-04",
	},
	{
		id: 5,
		order_no: "ORD-20261105",
		status: "paid",
		statusText: "已支付",
		channel: "app",
		channelText: "App",
		amount: 199,
		created_at: "2026-11-05",
	},
	{
		id: 6,
		order_no: "ORD-20261106",
		status: "pending",
		statusText: "待支付",
		channel: "web",
		channelText: "Web 端",
		amount: 89,
		created_at: "2026-11-06",
	},
];

const filterOrders = (query = {}) =>
	allOrders.filter(item => {
		if (query.status?.value && item.status !== query.status.value) return false;
		if (query.channel?.value && item.channel !== query.channel.value) return false;
		if (query.order_no?.value && !item.order_no.includes(String(query.order_no.value))) {
			return false;
		}
		return true;
	});

const columns = [
	{ title: "订单号", dataIndex: "order_no", width: 150, filterable: { disableConditions: true } },
	{ title: "状态", dataIndex: "statusText", width: 100 },
	{ title: "下单渠道", dataIndex: "channelText", width: 100 },
	{ title: "金额", dataIndex: "amount", width: 100, filterable: { type: "number" } },
	{ title: "下单日期", dataIndex: "created_at", width: 140, filterable: { type: "date" } },
	{ title: "备注", dataIndex: "remark", isOnlyForQuery: true, filterable: { type: "textarea" } },
	{
		title: "订单状态",
		key: "status",
		isOnlyForQuery: true,
		filterable: {
			type: "segmented",
			span: 2,
			options: [
				{ label: "全部", value: "" },
				...Object.entries(statusLabels).map(([value, label]) => ({ label, value })),
			],
			countRequest: async ({ query }) => {
				await new Promise(resolve => setTimeout(resolve, 150));
				const matched = filterOrders(query);
				return {
					total: matched.length,
					counts: {
						paid: matched.filter(item => item.status === "paid").length,
						pending: matched.filter(item => item.status === "pending").length,
						refunded: matched.filter(item => item.status === "refunded").length,
					},
				};
			},
		},
	},
	{
		title: "下单渠道",
		key: "channel",
		isOnlyForQuery: true,
		filterable: {
			type: "segmented",
			span: 2,
			options: [
				{ label: "全部渠道", value: "" },
				...Object.entries(channelLabels).map(([value, label]) => ({ label, value })),
			],
			countRequest: async ({ query }) => {
				await new Promise(resolve => setTimeout(resolve, 150));
				const matched = filterOrders(query);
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
	},
];

const onFetch = () => {
	const query = tableRef.value?.getQueryData?.()?.newbieQuery || {};
	tableRef.value?.setData(filterOrders(query));
};
</script>
