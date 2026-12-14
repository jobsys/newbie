import { afterEach, describe, expect, it, vi } from "vitest";
import { h, nextTick } from "vue";
import { mount } from "@vue/test-utils";
import {
	NewbieFormDesigner,
	clearFormDesignerRegistry,
	registerFormDesignerOptionExtension,
	registerFormDesignerPropExtension,
	registerFormDesignerWidgets,
	unregisterFormDesignerOptionExtension,
	unregisterFormDesignerPropExtension,
	unregisterFormDesignerWidgets,
} from "../../components/form-designer/index.js";
import NewbieForm from "../../components/form/NewbieForm.jsx";
import ComputedField from "../../components/form/components/ComputedField.jsx";
import {
	formItemToProps,
	propsToFormItem,
	widgetToProps,
} from "../../components/form-designer/widgetProps.js";
import OptionsEditorModal from "../../components/form-designer/OptionsEditorModal.jsx";

afterEach(() => {
	clearFormDesignerRegistry();
	document.body.innerHTML = "";
});

describe("widgetProps 属性映射与动态扩展", () => {
	it("支持 input/textarea 的 maxLength 双向同步与 showCount", () => {
		const widget = {
			key: "input-1",
			type: "input",
			name: "文本",
			props: {
				key: "input-1",
				type: "input",
				title: "文本",
				maxLength: 50,
				defaultProps: { showCount: true, allowClear: true },
			},
		};

		const schema = widgetToProps(widget);
		expect(schema.some(f => f.key === "maxLength")).toBe(true);
		expect(schema.some(f => f.key === "showCount")).toBe(true);
		expect(schema.some(f => f.key === "allowClear")).toBe(true);

		const formData = formItemToProps(widget);
		expect(formData.maxLength).toBe(50);
		expect(formData.showCount).toBe(true);
		expect(formData.allowClear).toBe(true);

		propsToFormItem({ ...formData, maxLength: 120, showCount: false }, widget);
		expect(widget.props.maxLength).toBe(120);
		expect(widget.props.defaultProps.maxlength).toBe(120);
		expect(widget.props.defaultProps.showCount).toBeUndefined();

		propsToFormItem({ ...formData, maxLength: 0 }, widget);
		expect(widget.props.maxLength).toBeUndefined();
		expect(widget.props.defaultProps.maxlength).toBeUndefined();
	});

	it("支持 number 与 computed 内置增强属性", () => {
		const numWidget = {
			key: "number-1",
			type: "number",
			props: {
				key: "number-1",
				type: "number",
				title: "分数",
				defaultProps: { min: 0, max: 100, step: 0.5, precision: 1 },
			},
		};
		const numSchema = widgetToProps(numWidget);
		expect(numSchema.map(f => f.key)).toEqual(
			expect.arrayContaining(["min", "max", "step", "precision", "defaultValue"])
		);
		const numData = formItemToProps(numWidget);
		expect(numData).toMatchObject({ min: 0, max: 100, step: 0.5, precision: 1 });

		const compWidget = {
			key: "computed-1",
			type: "computed",
			props: { key: "computed-1", type: "computed", title: "总分" },
		};
		const compSchema = widgetToProps(compWidget);
		expect(compSchema.map(f => f.key)).toEqual(
			expect.arrayContaining(["decimal", "prefix", "suffix"])
		);
	});

	it("支持 propExtensions 锚点插入、点路径自动读写及函数式解析", () => {
		const widget = {
			key: "input-1",
			type: "input",
			props: {
				key: "input-1",
				type: "input",
				title: "姓名",
				meta: { scoreWeight: 2 },
			},
		};
		const extensions = [
			{
				types: ["input"],
				position: "after",
				target: "title",
				fields: [
					{
						key: "scoreWeight",
						title: "权重",
						type: "number",
						propPath: "meta.scoreWeight",
					},
				],
			},
			w =>
				w.type === "input"
					? {
							position: "before",
							target: "required",
							fields: [{ key: "bizTag", title: "业务标签", type: "input" }],
						}
					: null,
		];

		const schema = widgetToProps(widget, null, extensions);
		const keys = schema.map(f => f.key);
		expect(keys.indexOf("scoreWeight")).toBe(keys.indexOf("title") + 1);
		expect(keys.indexOf("bizTag")).toBe(keys.indexOf("required") - 1);

		const data = formItemToProps(widget, null, extensions);
		expect(data.scoreWeight).toBe(2);

		propsToFormItem({ ...data, scoreWeight: 5, bizTag: "vip" }, widget, null, extensions);
		expect(widget.props.meta.scoreWeight).toBe(5);
		expect(widget.props.bizTag).toBe("vip");
	});

	it("mergePropFields 覆盖同名 key 且 target 缺失或自指时不吞掉相邻字段", () => {
		const widget = { key: "input-1", type: "input", props: {} };

		const missingTargetKeys = widgetToProps(widget, null, [
			{
				types: ["input"],
				position: "after",
				target: "not-exist",
				fields: [{ key: "title", title: "自定义标题", type: "input" }],
			},
		]).map(f => f.key);
		expect(missingTargetKeys).toContain("required");
		expect(missingTargetKeys.indexOf("title")).toBe(1);

		const selfTargetKeys = widgetToProps(widget, null, [
			{
				types: ["input"],
				position: "before",
				target: "title",
				fields: [{ key: "title", title: "自指标题", type: "input" }],
			},
		]).map(f => f.key);
		expect(selfTargetKeys).toContain("required");
		expect(selfTargetKeys.indexOf("title")).toBe(1);
	});
});

describe("OptionsEditorModal 结构化选项编辑与兼容性", () => {
	it("未启用高级属性时输出纯 string[] 保持向后兼容", async () => {
		const onConfirm = vi.fn();
		const wrapper = mount(OptionsEditorModal, {
			props: {
				open: true,
				fieldType: "radio",
				optionKey: "options",
				options: ["选项A", "选项B"],
				onConfirm,
			},
		});
		await nextTick();
		// 触发确认（通过查找 Modal 确认按钮）
		const okBtn = document.body.querySelector(".ant-modal-footer .ant-btn-primary");
		expect(okBtn).toBeTruthy();
		okBtn.click();
		await nextTick();

		expect(onConfirm).toHaveBeenCalledWith(["选项A", "选项B"]);
		wrapper.unmount();
	});

	it("开启 defaultSelected 与 extraInput 后输出结构化对象并支持单选互斥与逐行保留形态", async () => {
		const onConfirm = vi.fn();
		const wrapper = mount(OptionsEditorModal, {
			props: {
				open: true,
				fieldType: "radio",
				optionKey: "options",
				options: [
					{ label: "是", value: "是", defaultSelected: true },
					{ label: "否", value: "否", defaultSelected: true }, // 导入多个默认选中应归一化为只保留第一个
					{ label: "其他", value: "other", extraInput: true, extraInputType: "textarea" },
					"普通文本项",
				],
				optionExtensions: [
					// 函数式 optionExtension + boolean defaultValue: true
					() => ({
						key: "visible",
						title: "展示",
						type: "switch",
						defaultValue: true,
					}),
				],
				onConfirm,
			},
		});
		await nextTick();

		// 单选勾选第二项「否」的「默认选中」应触发互斥，取消第一项「是」的默认选中
		const rows = document.body.querySelectorAll(".newbie-options-editor__row");
		expect(rows).toHaveLength(4);
		// 第三行自定义 value (label="其他", value="other") 应渲染自定义 value 输入框
		expect(rows[2].querySelector(".newbie-options-editor__custom-value")).toBeTruthy();

		const secondRowDefaultCheckbox = rows[1].querySelector("input[type='checkbox']");
		secondRowDefaultCheckbox.checked = true;
		secondRowDefaultCheckbox.dispatchEvent(new Event("change"));
		await nextTick();

		// 关掉第一行的扩展开关（defaultValue: true -> false）应显式保留 false
		const firstRowSwitch = rows[0].querySelector(".ant-switch");
		expect(firstRowSwitch).toBeTruthy();
		firstRowSwitch.click();
		await nextTick();

		const okBtn = document.body.querySelector(".ant-modal-footer .ant-btn-primary");
		okBtn.click();
		await nextTick();

		expect(onConfirm).toHaveBeenCalledWith([
			{ label: "是", value: "是", visible: false },
			{ label: "否", value: "否", defaultSelected: true },
			{ label: "其他", value: "other", extraInput: true, extraInputType: "textarea" },
			"普通文本项",
		]);
		wrapper.unmount();
	});

	it("批量文本与可视化模式往返时保留同名项高级配置", async () => {
		const onConfirm = vi.fn();
		const wrapper = mount(OptionsEditorModal, {
			props: {
				open: true,
				fieldType: "checkbox",
				optionKey: "options",
				options: [
					{ label: "甲", value: "甲", defaultSelected: true },
					{ label: "乙", value: "乙", extraInput: true },
				],
				onConfirm,
			},
		});
		await nextTick();

		// 切换到批量文本模式
		const segmentedItems = document.body.querySelectorAll(".ant-segmented-item");
		segmentedItems[1].click();
		await nextTick();

		const textarea = document.body.querySelector(".newbie-options-editor textarea");
		expect(textarea.value).toBe("甲\n乙");
		textarea.value = "甲\n丙";
		textarea.dispatchEvent(new Event("input"));
		await nextTick();

		const okBtn = document.body.querySelector(".ant-modal-footer .ant-btn-primary");
		okBtn.click();
		await nextTick();

		expect(onConfirm).toHaveBeenCalledWith([
			{ label: "甲", value: "甲", defaultSelected: true },
			"丙",
		]);
		wrapper.unmount();
	});
});

describe("NewbieFormDesigner 兼容、动态接口与暴露方法", () => {
	it("兼容旧数组与新 { fields, logic } 格式并能保存与通过 expose 操作", async () => {
		const onSubmit = vi.fn();
		const wrapper = mount(NewbieFormDesigner, {
			props: {
				formItems: {
					fields: [
						{ key: "radio-1", type: "radio", title: "单选", options: ["甲", "乙"] },
					],
					logic: { rules: [{ id: "r1", targetKey: "radio-1", action: "show", conditions: [] }] },
				},
				onSubmit,
			},
		});
		await nextTick();

		const api = wrapper.vm;
		const config = api.getFormConfig();
		expect(config.fields).toHaveLength(1);
		expect(config.fields[0].key).toBe("radio-1");
		expect(config.logic.rules).toHaveLength(1);

		const added = api.addWidget({ name: "文本", type: "input" });
		expect(added.key).toBe("input-1");
		expect(api.getFormConfig().fields).toHaveLength(2);

		await wrapper.find(".newbie-form-designer__painter-toolbar .ant-btn-primary").trigger("click");
		expect(onSubmit).toHaveBeenCalledTimes(1);
		expect(onSubmit.mock.calls[0][0].fields).toHaveLength(2);
		wrapper.unmount();
	});

	it("支持全局注册扩展、自定义组件分组与面板插槽", async () => {
		registerFormDesignerPropExtension({
			id: "test-global-ext",
			types: ["input"],
			fields: [{ key: "globalFlag", title: "全局标记", type: "switch" }],
		});
		registerFormDesignerOptionExtension({
			id: "test-opt-ext",
			types: ["radio"],
			key: "hint",
			title: "提示",
			type: "input",
		});
		registerFormDesignerWidgets({
			id: "test-widgets",
			title: "业务题型",
			children: [{ name: "心理量表", type: "input" }],
		});

		const wrapper = mount(NewbieFormDesigner, {
			props: {
				formItems: [{ key: "input-1", type: "input", title: "姓名" }],
			},
			slots: {
				"props-prepend": ({ item }) => h("div", { class: "custom-prepend" }, item.key),
				"props-append": () => h("div", { class: "custom-append" }, "extra-panel"),
				"toolbar-extra": () => h("button", { class: "custom-toolbar-btn" }, "预览"),
			},
		});
		await nextTick();

		expect(wrapper.text()).toContain("业务题型");
		expect(wrapper.find(".custom-toolbar-btn").exists()).toBe(true);

		wrapper.vm.selectItem(0);
		await nextTick();

		expect(wrapper.find(".custom-prepend").text()).toBe("input-1");
		expect(wrapper.find(".custom-append").text()).toBe("extra-panel");
		expect(wrapper.find(".newbie-form-designer__props-container").text()).toContain("全局标记");
		wrapper.unmount();
	});

	it("支持 props-field-* 插槽、复制题目、unregister* 与 expose.clear() 同步清空", async () => {
		const propExtId = registerFormDesignerPropExtension({
			types: ["input"],
			position: "after",
			target: "title",
			fields: [{ key: "customSlot", title: "自定义插槽", type: "slot" }],
		});
		const widgetId = registerFormDesignerWidgets({
			title: "临时分组",
			children: [{ name: "临时题", type: "input" }],
		});
		const optExtId = registerFormDesignerOptionExtension({
			id: "temp-opt-ext",
			types: ["radio"],
			key: "tag",
			title: "标签",
		});

		const wrapper = mount(NewbieFormDesigner, {
			props: {
				formItems: [{ key: "input-1", type: "input", title: "第一题" }],
				propExtensions: [
					// 覆盖同名 key title 并移位到 required 之后
					{
						types: ["input"],
						position: "after",
						target: "required",
						fields: [{ key: "title", title: "题目名称", type: "input" }],
					},
				],
			},
			slots: {
				"props-field-customSlot": ({ currentItem }) =>
					h("div", { class: "slot-field-marker" }, `slot:${currentItem.key}`),
			},
		});
		await nextTick();

		wrapper.vm.selectItem(0);
		await nextTick();
		expect(wrapper.find(".slot-field-marker").text()).toBe("slot:input-1");

		// 验证 mergePropFields 覆盖并按 target 移位：title 应在 required 之后
		const schema = widgetToProps(
			{ key: "input-1", type: "input", props: {} },
			null,
			[
				{
					types: ["input"],
					position: "after",
					target: "required",
					fields: [{ key: "title", title: "题目名称", type: "input" }],
				},
			]
		);
		const keys = schema.map(f => f.key);
		expect(keys.indexOf("title")).toBe(keys.indexOf("required") + 1);

		// 点击画布中的复制按钮
		const copyBtn = wrapper.find(".painter-item .op-container .op-item");
		await copyBtn.trigger("click");
		await nextTick();
		expect(wrapper.vm.getFormConfig().fields).toHaveLength(2);
		expect(wrapper.vm.getFormConfig().fields[1].key).toBe("input-2");

		// 同步清空（不弹窗）
		wrapper.vm.clear();
		await nextTick();
		expect(wrapper.vm.getFormConfig().fields).toHaveLength(0);

		// 注销 API 验证
		unregisterFormDesignerPropExtension(propExtId);
		unregisterFormDesignerWidgets(widgetId);
		unregisterFormDesignerOptionExtension(optExtId);
		await nextTick();
		expect(wrapper.text()).not.toContain("临时分组");

		wrapper.unmount();
	});
});

describe("NewbieForm 运行时消费 defaultSelected、extraInput 与 ComputedField", () => {
	it("自动按 defaultSelected 预选，选中 extraInput 选项时渲染补充输入框并同步到 __extra", async () => {
		const wrapper = mount(NewbieForm, {
			props: {
				closable: false,
				form: [
					{
						key: "reason",
						type: "radio",
						title: "来访原因",
						options: [
							{ label: "学业", value: "study", defaultSelected: true },
							{
								label: "其他",
								value: "other",
								extraInput: true,
								extraInputType: "input",
							},
						],
					},
					{
						key: "tags",
						type: "checkbox",
						title: "关注项",
						options: [
							{ label: "睡眠", value: "sleep", defaultSelected: true },
							{
								label: "补充",
								value: "more",
								defaultSelected: true,
								extraInput: true,
								extraInputType: "textarea",
							},
						],
					},
					{
						key: "score",
						type: "number",
						title: "得分",
						defaultValue: 10,
					},
					{
						key: "total",
						type: "computed",
						title: "加权分",
						formula: "[score] * 1.25",
						decimal: 2,
						prefix: "约",
						suffix: "分",
					},
				],
			},
		});
		await nextTick();

		const formModel = wrapper.vm.getForm();
		// defaultSelected 自动初始化；未输入补充文本前不应创建空的 __extra
		expect(formModel.reason).toBe("study");
		expect(formModel.tags).toEqual(["sleep", "more"]);
		expect(formModel.tags__extra).toBeUndefined();

		// checkbox 的 "more" 选中且带有 extraInput: true，应渲染补充输入框
		const extraTextarea = wrapper.find(".newbie-form__option-extras textarea");
		expect(extraTextarea.exists()).toBe(true);
		await extraTextarea.setValue("最近一周失眠");
		await nextTick();
		expect(wrapper.vm.getForm().tags__extra).toEqual({ more: "最近一周失眠" });

		// 取消选中 "more" 后应自动清理残留的 tags__extra
		const checkboxes = wrapper.findAll(".ant-checkbox-input");
		await checkboxes[1].setValue(false);
		await nextTick();
		expect(wrapper.vm.getForm().tags__extra).toBeUndefined();

		// NewbieForm 中 computed 字段实时求值写入提交数据
		expect(wrapper.vm.getForm().total).toBe(12.5);

		// ComputedField 在设计器画布预览中渲染 decimal、prefix 与 suffix
		const computedWrapper = mount({
			render() {
				return ComputedField(
					{
						key: "total",
						type: "computed",
						title: "加权分",
						formula: "[score] * 1.25",
						decimal: 2,
						prefix: "约",
						suffix: "分",
					},
					{ score: 10 }
				);
			},
		});
		await nextTick();
		expect(computedWrapper.text()).toContain("约");
		expect(computedWrapper.text()).toContain("分");
		expect(computedWrapper.find("input").element.value).toBe("12.50");

		computedWrapper.unmount();
		wrapper.unmount();
	});
});
