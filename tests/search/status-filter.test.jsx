import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { flushPromises, mount } from "@vue/test-utils";

import NewbieSearch from "../../components/search/NewbieSearch.jsx";

const columns = [{ key: "name", title: "姓名", type: "input" }];

const statusOptions = [
	{ label: "全部", value: "" },
	{ label: "已发送", value: "sent", count: 96 },
	{ label: "草稿", value: "draft", count: 18 },
];

const mountSearch = (props = {}) =>
	mount(NewbieSearch, {
		props: {
			filterableColumns: columns,
			...props,
		},
	});

const clickStatus = async (wrapper, label) => {
	const item = wrapper
		.findAll(".ant-segmented-item")
		.find(candidate => candidate.text().includes(label));
	expect(item).toBeTruthy();
	await item.find("input").setValue();
	await nextTick();
};

beforeEach(() => {
	window.localStorage.clear();
});

describe("NewbieSearch 状态分段筛选", () => {
	it("statusFilter 渲染分段、计数，并只在非全部时输出查询", async () => {
		const wrapper = mountSearch({
			statusFilter: {
				key: "status",
				span: 2,
				options: statusOptions,
				// counts 优先于 option.count
				counts: { sent: 98 },
			},
		});
		await nextTick();

		const status = wrapper.find(".newbie-search-status");
		expect(status.exists()).toBe(true);
		expect(wrapper.find(".newbie-search-top-row").exists()).toBe(true);
		expect(wrapper.find(".newbie-search-status-group").exists()).toBe(true);
		expect(status.text()).toContain("全部");
		expect(status.text()).toContain("98");

		// 状态栏不进入普通搜索项网格，也不产生条件标签
		expect(wrapper.findAll(".newbie-search-item").length).toBe(1);
		expect(wrapper.find(".newbie-search-label").exists()).toBe(false);

		const vm = wrapper.findComponent(NewbieSearch).vm;
		expect(vm.getSearch().newbieQuery.status).toBeUndefined();

		await clickStatus(wrapper, "已发送");

		expect(vm.getSearch().newbieQuery.status).toEqual({
			condition: "equal",
			type: "select",
			value: "sent",
		});

		// 点击状态立即搜索
		expect(wrapper.emitted("search").at(-1)[0].newbieQuery.status.value).toBe("sent");
		wrapper.unmount();
	});

	it("isOnlyForQuery 列通过 filterable.type: 'segmented' 提供状态栏", async () => {
		const wrapper = mountSearch({
			filterableColumns: [
				{ key: "name", title: "姓名", type: "input" },
				{
					key: "status",
					title: "状态",
					type: "segmented",
					span: 1,
					options: [
						{ label: "全部", value: "" },
						{ label: "已支付", value: "paid" },
					],
				},
			],
		});
		await nextTick();

		expect(wrapper.find(".newbie-search-status").exists()).toBe(true);
		expect(wrapper.find(".newbie-search-status-group").exists()).toBe(true);

		// segmented 列不再渲染成普通搜索项
		expect(wrapper.findAll(".newbie-search-item").length).toBe(1);

		const vm = wrapper.findComponent(NewbieSearch).vm;
		await clickStatus(wrapper, "已支付");
		expect(vm.getSearch().newbieQuery.status.value).toBe("paid");

		wrapper.unmount();
	});

	it("countRequest 只在挂载和状态之外的查询变化时请求", async () => {
		const countRequest = vi.fn(async () => ({
			total: 128,
			counts: { sent: 96, draft: 18 },
		}));

		const wrapper = mountSearch({
			statusFilter: {
				key: "status",
				options: statusOptions,
				countRequest,
			},
		});
		await nextTick();
		await flushPromises();

		expect(countRequest).toHaveBeenCalledTimes(1);
		expect(countRequest.mock.calls[0][0].query).toEqual({});
		expect(countRequest.mock.calls[0][0].statusKey).toBe("status");
		expect(wrapper.find(".newbie-search-status").text()).toContain("128");
		expect(wrapper.find(".newbie-search-status").text()).toContain("96");

		// 状态本身不参与计数：切换状态只有搜索，不重复计数请求
		await clickStatus(wrapper, "已发送");
		await flushPromises();
		expect(countRequest).toHaveBeenCalledTimes(1);

		// 其他条件变化并搜索后，用排除 status 的 query 重新请求
		const vm = wrapper.findComponent(NewbieSearch).vm;
		vm.setQueryForm({ name: "abc" });
		await nextTick();
		await wrapper.find(".newbie-search-operation .ant-btn-primary").trigger("click");
		await flushPromises();

		expect(countRequest).toHaveBeenCalledTimes(2);
		expect(countRequest.mock.calls[1][0].query.name).toEqual({
			condition: "equal",
			type: "input",
			value: "abc",
		});
		expect(countRequest.mock.calls[1][0].query.status).toBeUndefined();

		wrapper.unmount();
	});

	it("countRequest 支持数组结构，失败时保留上一次计数", async () => {
		const countRequest = vi
			.fn()
			.mockResolvedValueOnce([
				{ value: "", count: 12 },
				{ value: "sent", count: 3 },
			])
			.mockRejectedValueOnce(new Error("network"));

		const onCountError = vi.fn();

		const wrapper = mountSearch({
			statusFilter: {
				key: "status",
				options: statusOptions,
				countRequest,
				onCountError,
			},
		});
		await nextTick();
		await flushPromises();

		const status = wrapper.find(".newbie-search-status");
		expect(status.text()).toContain("12");
		expect(status.text()).toContain("3");

		await wrapper.findComponent(NewbieSearch).vm.refreshStatusCounts();
		await flushPromises();

		expect(onCountError).toHaveBeenCalledTimes(1);
		expect(wrapper.find(".newbie-search-status").text()).toContain("12");

		wrapper.unmount();
	});

	it("immediate: false 时只改值，等用户点击搜索", async () => {
		const wrapper = mountSearch({
			statusFilter: {
				key: "status",
				options: statusOptions,
				immediate: false,
			},
		});
		await nextTick();

		await clickStatus(wrapper, "草稿");
		expect(wrapper.emitted("search")).toBeFalsy();

		await wrapper.find(".newbie-search-operation .ant-btn-primary").trigger("click");
		await nextTick();

		expect(wrapper.emitted("search").at(-1)[0].newbieQuery.status.value).toBe("draft");
		wrapper.unmount();
	});

	it("状态栏与操作区占满首行时，折叠显示下一整行搜索项", async () => {
		const wrapper = mountSearch({
			statusFilter: {
				key: "status",
				span: 2,
				options: statusOptions,
			},
			filterableColumns: Array.from({ length: 5 }, (_, index) => ({
				key: `field-${index}`,
				title: `字段${index}`,
				type: "input",
			})),
		});
		await nextTick();
		await nextTick();

		// jsdom 无容器宽度，默认 4 列；span 2 + 操作区 2 占满首行
		expect(wrapper.find(".newbie-search-top-row .newbie-search-operation").exists()).toBe(true);
		expect(wrapper.findAll(".newbie-search-item:not(.hidden)").length).toBe(4);
		expect(wrapper.findAll(".newbie-search-item.hidden").length).toBe(1);
		expect(wrapper.find(".newbie-search-toggle").exists()).toBe(true);

		wrapper.unmount();
	});

	it("清空后回到默认的全部状态", async () => {
		const wrapper = mountSearch({
			statusFilter: {
				key: "status",
				options: statusOptions,
			},
		});
		await nextTick();

		await clickStatus(wrapper, "已发送");
		expect(wrapper.findComponent(NewbieSearch).vm.getSearch().newbieQuery.status).toBeTruthy();

		const clearButton = wrapper
			.findAll(".newbie-search-operation button")
			.find(button => button.find(".anticon-clear").exists());
		await clearButton.trigger("click");
		await nextTick();

		expect(
			wrapper.findComponent(NewbieSearch).vm.getSearch().newbieQuery.status
		).toBeUndefined();
		expect(wrapper.find(".ant-segmented-item-selected").text()).toContain("全部");

		wrapper.unmount();
	});

	it("状态值参与持久化并在重新挂载后恢复", async () => {
		const props = {
			persistence: { key: `status-${Date.now()}` },
			statusFilter: {
				key: "status",
				options: statusOptions,
			},
		};

		const first = mountSearch(props);
		await nextTick();
		await clickStatus(first, "已发送");
		expect(first.emitted("search").at(-1)[0].newbieQuery.status.value).toBe("sent");
		first.unmount();

		const second = mountSearch(props);
		await nextTick();

		expect(second.find(".ant-segmented-item-selected").text()).toContain("已发送");
		expect(second.findComponent(NewbieSearch).vm.getSearch().newbieQuery.status).toEqual({
			condition: "equal",
			type: "select",
			value: "sent",
		});
		second.unmount();
	});

	it("默认以全圆角胶囊渲染，并支持 inputProps.shape 覆盖", async () => {
		const roundWrapper = mountSearch({
			statusFilter: {
				key: "status",
				options: statusOptions,
			},
		});
		await nextTick();

		expect(roundWrapper.find(".newbie-search-status-track.is-round").exists()).toBe(true);
		expect(roundWrapper.find(".ant-segmented-shape-round").exists()).toBe(true);
		roundWrapper.unmount();

		const defaultWrapper = mountSearch({
			statusFilter: {
				key: "status",
				options: statusOptions,
				inputProps: { shape: "default" },
			},
		});
		await nextTick();

		expect(defaultWrapper.find(".newbie-search-status-track.is-round").exists()).toBe(false);
		expect(defaultWrapper.find(".ant-segmented-shape-round").exists()).toBe(false);
		defaultWrapper.unmount();
	});

	it("非 touch 指针悬停显示滑动胶囊，移出时隐藏且 touch 不触发", async () => {
		const wrapper = mountSearch({
			statusFilter: {
				key: "status",
				options: statusOptions,
			},
		});
		await nextTick();

		const track = wrapper.find(".newbie-search-status-track");
		const hoverPill = wrapper.find(".newbie-search-status-hover");
		const items = wrapper.findAll(".ant-segmented-item");
		expect(items.length).toBeGreaterThanOrEqual(2);
		expect(hoverPill.classes()).not.toContain("is-visible");

		// touch 指针不触发悬停胶囊
		const touchEvent = new Event("pointerover", { bubbles: true });
		Object.defineProperty(touchEvent, "pointerType", { value: "touch" });
		items[1].element.dispatchEvent(touchEvent);
		await nextTick();
		expect(hoverPill.classes()).not.toContain("is-visible");

		// mouse 指针悬停显示，移出隐藏
		const mouseEvent = new Event("pointerover", { bubbles: true });
		Object.defineProperty(mouseEvent, "pointerType", { value: "mouse" });
		items[1].element.dispatchEvent(mouseEvent);
		await nextTick();
		expect(hoverPill.classes()).toContain("is-visible");

		await track.trigger("pointerleave");
		await nextTick();
		expect(hoverPill.classes()).not.toContain("is-visible");

		wrapper.unmount();
	});

	it("statusFilter 支持数组配置多组分段，各自输出查询并在清空后重置", async () => {
		const wrapper = mountSearch({
			statusFilter: [
				{
					key: "status",
					span: 2,
					options: statusOptions,
				},
				{
					key: "channel",
					span: 2,
					options: [
						{ label: "全部渠道", value: "" },
						{ label: "Web", value: "web" },
						{ label: "App", value: "app" },
					],
				},
			],
		});
		await nextTick();

		expect(wrapper.findAll(".newbie-search-status").length).toBe(2);

		await clickStatus(wrapper, "已发送");
		await clickStatus(wrapper, "Web");

		const vm = wrapper.findComponent(NewbieSearch).vm;
		expect(vm.getSearch().newbieQuery).toEqual({
			status: { condition: "equal", type: "select", value: "sent" },
			channel: { condition: "equal", type: "select", value: "web" },
		});

		const clearButton = wrapper
			.findAll(".newbie-search-operation button")
			.find(button => button.find(".anticon-clear").exists());
		await clearButton.trigger("click");
		await nextTick();

		expect(vm.getSearch().newbieQuery).toEqual({});
		wrapper.unmount();
	});

	it("filterableColumns 支持多个 type: 'segmented' 项且不进入普通搜索项", async () => {
		const wrapper = mountSearch({
			filterableColumns: [
				{ key: "name", title: "姓名", type: "input" },
				{
					key: "status",
					title: "状态",
					type: "segmented",
					options: [
						{ label: "全部", value: "" },
						{ label: "已支付", value: "paid" },
					],
				},
				{
					key: "channel",
					title: "渠道",
					type: "segmented",
					options: [
						{ label: "全部渠道", value: "" },
						{ label: "小程序", value: "miniapp" },
					],
				},
			],
		});
		await nextTick();

		expect(wrapper.findAll(".newbie-search-status").length).toBe(2);
		expect(wrapper.findAll(".newbie-search-item").length).toBe(1);

		await clickStatus(wrapper, "已支付");
		await clickStatus(wrapper, "小程序");

		expect(wrapper.findComponent(NewbieSearch).vm.getSearch().newbieQuery).toEqual({
			status: { condition: "equal", type: "select", value: "paid" },
			channel: { condition: "equal", type: "select", value: "miniapp" },
		});

		wrapper.unmount();
	});

	it("多组分段 countRequest 互相联动但切换自身不重复请求", async () => {
		const statusCountRequest = vi.fn(async () => ({
			total: 10,
			counts: { sent: 6, draft: 4 },
		}));
		const channelCountRequest = vi.fn(async () => ({
			total: 10,
			counts: { web: 7, app: 3 },
		}));

		const wrapper = mountSearch({
			statusFilter: [
				{
					key: "status",
					options: statusOptions,
					countRequest: statusCountRequest,
				},
				{
					key: "channel",
					options: [
						{ label: "全部渠道", value: "" },
						{ label: "Web", value: "web" },
						{ label: "App", value: "app" },
					],
					countRequest: channelCountRequest,
				},
			],
		});
		await nextTick();
		await flushPromises();

		expect(statusCountRequest).toHaveBeenCalledTimes(1);
		expect(channelCountRequest).toHaveBeenCalledTimes(1);

		// 切换 status：status 自身不重请求，channel 收到带 status 的 query 并重新计数
		await clickStatus(wrapper, "已发送");
		await flushPromises();

		expect(statusCountRequest).toHaveBeenCalledTimes(1);
		expect(channelCountRequest).toHaveBeenCalledTimes(2);
		expect(channelCountRequest.mock.calls[1][0].query.status?.value).toBe("sent");
		expect(channelCountRequest.mock.calls[1][0].query.channel).toBeUndefined();

		wrapper.unmount();
	});

	it("多组分段占满首行时操作区换行，搜索项按整行折叠", async () => {
		const wrapper = mountSearch({
			statusFilter: [
				{ key: "status", span: 2, options: statusOptions },
				{
					key: "channel",
					span: 2,
					options: [
						{ label: "全部渠道", value: "" },
						{ label: "Web", value: "web" },
					],
				},
			],
			filterableColumns: Array.from({ length: 5 }, (_, index) => ({
				key: `field-${index}`,
				title: `字段${index}`,
				type: "input",
			})),
		});
		await nextTick();
		await nextTick();

		expect(wrapper.find(".newbie-search-operation").element.style.gridColumn).toBe("1 / -1");
		expect(wrapper.findAll(".newbie-search-item:not(.hidden)").length).toBe(4);
		expect(wrapper.findAll(".newbie-search-item.hidden").length).toBe(1);
		expect(wrapper.find(".newbie-search-toggle").exists()).toBe(true);

		wrapper.unmount();
	});

	it("宽屏下多组分段紧贴排列，空余宽度放搜索项，操作区固定在首行右上角", async () => {
		const rectSpy = vi
			.spyOn(HTMLElement.prototype, "getBoundingClientRect")
			.mockImplementation(function () {
				if (this.classList?.contains("newbie-search-form-wrapper")) {
					return { width: 1200, height: 40, top: 0, left: 0, right: 1200, bottom: 40 };
				}
				if (this.classList?.contains("newbie-search-status-group")) {
					return { width: 520, height: 36, top: 0, left: 0, right: 520, bottom: 36 };
				}
				if (this.classList?.contains("newbie-search-operation")) {
					return { width: 210, height: 32, top: 0, left: 0, right: 210, bottom: 32 };
				}
				return { width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 };
			});

		const wrapper = mountSearch({
			statusFilter: [
				{ key: "status", options: statusOptions },
				{
					key: "channel",
					options: [
						{ label: "全部渠道", value: "" },
						{ label: "Web", value: "web" },
					],
				},
			],
			filterableColumns: Array.from({ length: 4 }, (_, index) => ({
				key: `field-${index}`,
				title: `字段${index}`,
				type: "input",
			})),
		});
		await nextTick();
		await nextTick();

		const topRow = wrapper.find(".newbie-search-top-row");
		expect(topRow.exists()).toBe(true);
		expect(topRow.findAll(".newbie-search-status-group .newbie-search-status").length).toBe(2);
		expect(topRow.findAll(".newbie-search-top-fields .newbie-search-item").length).toBe(1);
		expect(topRow.find(".newbie-search-operation").exists()).toBe(true);
		expect(wrapper.find(".newbie-search-overflow .newbie-search-item").exists()).toBe(true);

		rectSpy.mockRestore();
		wrapper.unmount();
	});

	it("临界宽度下含展开按钮与不含展开按钮不会引发首行排布震荡", async () => {
		const rectSpy = vi
			.spyOn(HTMLElement.prototype, "getBoundingClientRect")
			.mockImplementation(function () {
				if (this.classList?.contains("newbie-search-form-wrapper")) {
					return { width: 1050, height: 40, top: 0, left: 0, right: 1050, bottom: 40 };
				}
				if (this.classList?.contains("newbie-search-status-group")) {
					return { width: 560, height: 36, top: 0, left: 0, right: 560, bottom: 36 };
				}
				if (this.classList?.contains("newbie-search-operation")) {
					const hasToggle = Boolean(this.querySelector(".newbie-search-toggle"));
					const width = hasToggle ? 275 : 165;
					return { width, height: 32, top: 0, left: 0, right: width, bottom: 32 };
				}
				if (this.classList?.contains("newbie-search-toggle")) {
					return { width: 102, height: 32, top: 0, left: 0, right: 102, bottom: 32 };
				}
				return { width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 };
			});

		const wrapper = mountSearch({
			statusFilter: [
				{ key: "status", options: statusOptions },
				{
					key: "channel",
					options: [
						{ label: "全部渠道", value: "" },
						{ label: "Web", value: "web" },
					],
				},
			],
			filterableColumns: Array.from({ length: 4 }, (_, index) => ({
				key: `field-${index}`,
				title: `字段${index}`,
				type: "input",
			})),
		});
		await nextTick();
		await new Promise(resolve => setTimeout(resolve, 50));
		await nextTick();

		expect(wrapper.find(".newbie-search-top-fields").exists()).toBe(false);
		expect(wrapper.findAll(".newbie-search-item:not(.hidden)").length).toBe(4);
		expect(wrapper.find(".newbie-search-toggle").exists()).toBe(false);

		rectSpy.mockRestore();
		wrapper.unmount();
	});
});
