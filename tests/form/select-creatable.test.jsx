import { afterEach, describe, expect, it, vi } from "vitest";
import { h, nextTick } from "vue";
import { mount } from "@vue/test-utils";
import NewbieForm from "../../components/form/NewbieForm.jsx";

afterEach(() => {
	document.body.innerHTML = "";
});

const openSelectDropdown = async wrapper => {
	const selector = wrapper.find(".ant-select");
	await selector.trigger("mousedown");
	await selector.trigger("click");
	await nextTick();
};

describe("NewbieForm Select creatable 扩展能力", () => {
	it("支持 creatable: true 内联输入并自动追加选中（单选与多选去重）", async () => {
		const wrapper = mount(NewbieForm, {
			props: {
				closable: false,
				form: [
					{
						key: "category",
						type: "select",
						title: "分类",
						options: ["默认分类"],
						creatable: true,
					},
					{
						key: "tags",
						type: "select",
						title: "标签",
						options: [{ label: "A", value: "a" }],
						defaultProps: { mode: "multiple" },
						creatable: {
							mode: "inline",
							buttonText: "新增标签",
						},
					},
				],
			},
		});
		await nextTick();

		// 打开第一个 Select（单选）
		const selects = wrapper.findAllComponents({ name: "ASelect" });
		await selects[0].vm.$emit("openChange", true);
		await nextTick();

		const input = document.body.querySelector(".newbie-form__select-creatable-inline input");
		expect(input).toBeTruthy();
		input.value = "新分类";
		input.dispatchEvent(new Event("input"));
		await nextTick();

		const addBtn = document.body.querySelector(".newbie-form__select-creatable-inline button");
		addBtn.click();
		await nextTick();

		expect(wrapper.vm.getForm().category).toBe("新分类");

		// 打开第二个 Select（多选）并创建选项
		await selects[1].vm.$emit("openChange", true);
		await nextTick();

		const inputs = document.body.querySelectorAll(".newbie-form__select-creatable-inline input");
		const multiInput = inputs[inputs.length - 1];
		multiInput.value = "b";
		multiInput.dispatchEvent(new Event("input"));
		await nextTick();

		const btns = document.body.querySelectorAll(".newbie-form__select-creatable-inline button");
		btns[btns.length - 1].click();
		await nextTick();

		expect(wrapper.vm.getForm().tags).toEqual(["b"]);

		wrapper.unmount();
	});

	it("支持 mode: 'inline' 异步 onCreate 返回对象并回填", async () => {
		const onCreate = vi.fn(async text => ({ label: `单位-${text}`, value: 99 }));
		const wrapper = mount(NewbieForm, {
			props: {
				closable: false,
				form: [
					{
						key: "org",
						type: "select",
						title: "单位",
						options: [],
						creatable: {
							mode: "inline",
							onCreate,
						},
					},
				],
			},
		});
		await nextTick();

		await openSelectDropdown(wrapper);
		const input = document.body.querySelector(".newbie-form__select-creatable-inline input");
		input.value = "心晴";
		input.dispatchEvent(new Event("input"));
		await nextTick();

		const addBtn = document.body.querySelector(".newbie-form__select-creatable-inline button");
		addBtn.click();
		await new Promise(resolve => setTimeout(resolve, 20));
		await nextTick();

		expect(onCreate).toHaveBeenCalledTimes(1);
		expect(onCreate.mock.calls[0][0]).toBe("心晴");
		expect(wrapper.vm.getForm().org).toBe(99);
		wrapper.unmount();
	});

	it("支持 mode: 'action' 点击收起下拉并通过 ctx.commit 命令式回填", async () => {
		let capturedCtx = null;
		const wrapper = mount(NewbieForm, {
			props: {
				closable: false,
				form: [
					{
						key: "partner_org_id",
						type: "select",
						title: "合作单位",
						options: [],
						creatable: {
							mode: "action",
							buttonText: "新建合作单位",
							onCreate: ctx => {
								capturedCtx = ctx;
							},
						},
					},
				],
			},
		});
		await nextTick();

		const selectComp = wrapper.findComponent({ name: "ASelect" });
		await selectComp.vm.$emit("search", "阳光");
		await selectComp.vm.$emit("openChange", true);
		await nextTick();

		const actionBtn = document.body.querySelector(".newbie-form__select-creatable button");
		expect(actionBtn).toBeTruthy();
		expect(actionBtn.textContent).toContain("新建合作单位");
		actionBtn.click();
		await nextTick();

		expect(capturedCtx).toBeTruthy();
		expect(capturedCtx.searchText).toBe("阳光");
		// 下拉应已关闭
		expect(selectComp.props("open")).toBe(false);

		// 模拟外部弹窗保存后命令式回填
		capturedCtx.commit({ label: "阳光心理机构", value: 108 });
		await nextTick();

		expect(wrapper.vm.getForm().partner_org_id).toBe(108);
		expect(selectComp.props("options")).toEqual([{ label: "阳光心理机构", value: 108 }]);

		wrapper.unmount();
	});

	it("支持 renderFooter 自定义扩展底部区域", async () => {
		const wrapper = mount(NewbieForm, {
			props: {
				closable: false,
				form: [
					{
						key: "custom",
						type: "select",
						title: "自定义",
						options: [],
						creatable: {
							renderFooter: ctx =>
								h(
									"button",
									{
										class: "custom-create-footer-btn",
										onClick: () => ctx.commit({ label: "自定义项", value: "c1" }),
									},
									"自定义新增"
								),
						},
					},
				],
			},
		});
		await nextTick();

		await openSelectDropdown(wrapper);
		const customBtn = document.body.querySelector(".custom-create-footer-btn");
		expect(customBtn).toBeTruthy();
		customBtn.click();
		await nextTick();

		expect(wrapper.vm.getForm().custom).toBe("c1");
		wrapper.unmount();
	});
});
