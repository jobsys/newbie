import { describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { Cascader, Select, TreeSelect } from "antdv-next";
import NewbieForm from "../../components/form/NewbieForm.jsx";

const deferred = () => {
	let resolve;
	let reject;
	const promise = new Promise((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
};

const mountForm = (formProps = {}) =>
	mount(NewbieForm, {
		props: {
			cardWrapper: false,
			hideButtons: true,
			...formProps,
		},
	});

describe("NewbieForm 依赖异步选项（dependsOn + loadOptions）", () => {
	it("父字段变更触发 loadOptions，加载期间显示 loading，完成后注入选项", async () => {
		const loadDef = deferred();
		const loadRooms = vi.fn(() => loadDef.promise);

		const wrapper = mountForm({
			form: [
				{
					key: "building_id",
					title: "宿舍楼",
					type: "select",
					options: [
						{ value: 1, label: "1栋" },
						{ value: 2, label: "2栋" },
					],
				},
				{
					key: "room_id",
					title: "房间",
					type: "select",
					dependsOn: "building_id",
					loadOptions: loadRooms,
				},
			],
		});

		await nextTick();
		await flushPromises();

		const formVm = wrapper.findComponent(NewbieForm).vm;
		const selects = () => wrapper.findAllComponents(Select);

		// 初始未选宿舍楼：不发起请求，room_id 不处于 loading
		expect(loadRooms).not.toHaveBeenCalled();
		expect(selects()[1].props("loading")).toBe(false);

		// 选择宿舍楼后触发加载
		formVm.setForm({ building_id: 1 });
		await nextTick();
		await nextTick();

		expect(loadRooms).toHaveBeenCalledTimes(1);
		expect(loadRooms.mock.calls[0][0]).toEqual({ building_id: 1 });
		expect(selects()[1].props("loading")).toBe(true);
		expect(selects()[1].vm.$slots.notFoundContent).toBeTypeOf("function");

		loadDef.resolve([{ value: 101, label: "101室" }]);
		await flushPromises();
		await nextTick();

		expect(selects()[1].props("loading")).toBe(false);
		expect(selects()[1].props("options")).toEqual([{ value: 101, label: "101室" }]);

		wrapper.unmount();
	});

	it("支持多级级联：切换父字段时自动清空下游值与选项", async () => {
		const loadRooms = vi.fn(async ({ building_id }) => [
			{ value: `${building_id}-101`, label: `${building_id}栋-101` },
		]);
		const loadStudents = vi.fn(async ({ room_id }) => [
			{ value: `stu-${room_id}`, label: `学生(${room_id})` },
		]);

		const wrapper = mountForm({
			form: [
				{
					key: "building_id",
					title: "宿舍楼",
					type: "select",
					options: [
						{ value: "B1", label: "1栋" },
						{ value: "B2", label: "2栋" },
					],
				},
				{
					key: "room_id",
					title: "房间",
					type: "select",
					dependsOn: "building_id",
					loadOptions: loadRooms,
				},
				{
					key: "student_ids",
					title: "涉及学生",
					type: "select",
					dependsOn: "room_id",
					loadOptions: loadStudents,
					defaultProps: { mode: "multiple" },
				},
			],
		});

		await nextTick();
		const formVm = wrapper.findComponent(NewbieForm).vm;

		formVm.setForm({ building_id: "B1" });
		await flushPromises();
		await nextTick();

		formVm.setForm({ room_id: "B1-101" });
		await flushPromises();
		await nextTick();

		formVm.setForm({ student_ids: ["stu-B1-101"] });
		await nextTick();
		expect(formVm.getForm()).toEqual({
			building_id: "B1",
			room_id: "B1-101",
			student_ids: ["stu-B1-101"],
		});

		// 切换宿舍楼：room_id 清空为 undefined，student_ids 链式清空为 []，且清空下游选项
		formVm.setForm({ building_id: "B2" });
		await nextTick();
		await flushPromises();
		await nextTick();

		expect(formVm.getForm()).toEqual({
			building_id: "B2",
			room_id: undefined,
			student_ids: [],
		});
		const selects = wrapper.findAllComponents(Select);
		expect(selects[1].props("options")).toEqual([{ value: "B2-101", label: "B2栋-101" }]);
		expect(selects[2].props("options")).toEqual([]);

		wrapper.unmount();
	});

	it("编辑回显时自动加载初始依赖选项，保留回显值且 isDirty 为 false", async () => {
		const loadRooms = vi.fn(async ({ building_id }) => [
			{ value: 101, label: `${building_id}-101` },
		]);
		const loadStudents = vi.fn(async ({ room_id }) => [
			{ value: 9, label: `张三(${room_id})` },
		]);

		const wrapper = mountForm({
			data: { building_id: 1, room_id: 101, student_ids: [9] },
			form: [
				{ key: "building_id", title: "宿舍楼", type: "select", options: [{ value: 1, label: "1栋" }] },
				{ key: "room_id", title: "房间", type: "select", dependsOn: "building_id", loadOptions: loadRooms },
				{
					key: "student_ids",
					title: "学生",
					type: "select",
					dependsOn: "room_id",
					loadOptions: loadStudents,
					defaultProps: { mode: "multiple" },
				},
			],
		});

		await nextTick();
		await flushPromises();
		await nextTick();

		const formVm = wrapper.findComponent(NewbieForm).vm;
		expect(loadRooms).toHaveBeenCalledWith({ building_id: 1 }, expect.objectContaining({ submitForm: expect.any(Object) }));
		expect(loadStudents).toHaveBeenCalledWith({ room_id: 101 }, expect.objectContaining({ submitForm: expect.any(Object) }));
		expect(formVm.getForm()).toEqual({
			building_id: 1,
			room_id: 101,
			student_ids: [9],
		});
		expect(formVm.isDirty()).toBe(false);

		wrapper.unmount();
	});

	it("竞态保护：快速切换父字段时中止旧请求，旧响应不覆盖新选项", async () => {
		const first = deferred();
		const second = deferred();
		const signals = [];
		const loadRooms = vi.fn((deps, { signal }) => {
			signals.push(signal);
			return deps.building_id === 1 ? first.promise : second.promise;
		});

		const wrapper = mountForm({
			form: [
				{ key: "building_id", title: "宿舍楼", type: "select", options: [{ value: 1, label: "1栋" }, { value: 2, label: "2栋" }] },
				{ key: "room_id", title: "房间", type: "select", dependsOn: "building_id", loadOptions: loadRooms },
			],
		});

		await nextTick();
		const formVm = wrapper.findComponent(NewbieForm).vm;

		formVm.setForm({ building_id: 1 });
		await nextTick();
		await nextTick();

		formVm.setForm({ building_id: 2 });
		await nextTick();
		await nextTick();

		expect(signals[0].aborted).toBe(true);
		expect(signals[1].aborted).toBe(false);

		// 新请求先返回，旧请求后返回
		second.resolve([{ value: 201, label: "201室" }]);
		await flushPromises();
		await nextTick();

		first.resolve([{ value: 101, label: "101室" }]);
		await flushPromises();
		await nextTick();

		const selects = wrapper.findAllComponents(Select);
		expect(selects[1].props("loading")).toBe(false);
		expect(selects[1].props("options")).toEqual([{ value: 201, label: "201室" }]);

		wrapper.unmount();
	});

	it("支持 clearOnDependencyChange: false 与 disableWhenDependencyEmpty: true", async () => {
		const loadRooms = vi.fn(async ({ building_id }) => [{ value: 101, label: `${building_id}-101` }]);

		const wrapper = mountForm({
			form: [
				{ key: "building_id", title: "宿舍楼", type: "select", options: [{ value: 1, label: "1栋" }, { value: 2, label: "2栋" }] },
				{
					key: "room_id",
					title: "房间",
					type: "select",
					dependsOn: "building_id",
					loadOptions: loadRooms,
					clearOnDependencyChange: false,
					disableWhenDependencyEmpty: true,
				},
			],
		});

		await nextTick();
		await flushPromises();

		const formVm = wrapper.findComponent(NewbieForm).vm;
		const selects = () => wrapper.findAllComponents(Select);

		// 依赖为空时自动禁用
		expect(selects()[1].props("disabled")).toBe(true);

		formVm.setForm({ building_id: 1 });
		await flushPromises();
		await nextTick();
		expect(selects()[1].props("disabled")).toBe(false);

		formVm.setForm({ room_id: 101 });
		await nextTick();

		// clearOnDependencyChange: false 时保留原值
		formVm.setForm({ building_id: 2 });
		await flushPromises();
		await nextTick();
		expect(formVm.getForm().room_id).toBe(101);

		wrapper.unmount();
	});

	it("reset() 恢复初始值并重拉初始依赖选项，不清空初始子字段", async () => {
		const loadRooms = vi.fn(async ({ building_id }) => [{ value: building_id * 100 + 1, label: `${building_id}栋01` }]);

		const wrapper = mountForm({
			data: { building_id: 1, room_id: 101 },
			form: [
				{ key: "building_id", title: "宿舍楼", type: "select", options: [{ value: 1, label: "1栋" }, { value: 2, label: "2栋" }] },
				{ key: "room_id", title: "房间", type: "select", dependsOn: "building_id", loadOptions: loadRooms },
			],
		});

		await nextTick();
		await flushPromises();

		const formVm = wrapper.findComponent(NewbieForm).vm;
		formVm.setForm({ building_id: 2 });
		await flushPromises();
		await nextTick();
		expect(formVm.getForm().room_id).toBeUndefined();

		formVm.reset();
		await nextTick();
		await flushPromises();
		await nextTick();

		expect(formVm.getForm()).toEqual({ building_id: 1, room_id: 101 });
		expect(wrapper.findAllComponents(Select)[1].props("options")).toEqual([{ value: 101, label: "1栋01" }]);

		wrapper.unmount();
	});

	it("match 返回 defaultProps 时保留原字段的 onChange 与 mode", async () => {
		const onRoomChange = vi.fn();

		const wrapper = mountForm({
			form: [
				{
					key: "room_id",
					title: "房间",
					type: "select",
					defaultProps: { mode: "multiple", onChange: onRoomChange },
					match: () => ({
						options: [{ value: 1, label: "101" }],
						defaultProps: { loading: true },
					}),
				},
			],
		});

		await nextTick();

		const select = wrapper.findComponent(Select);
		expect(select.props("mode")).toBe("multiple");
		expect(select.props("loading")).toBe(true);

		select.vm.$emit("change", [1]);
		await nextTick();
		expect(onRoomChange).toHaveBeenCalledWith([1]);

		wrapper.unmount();
	});

	it("切换父字段重新加载期间立即清空旧选项，避免误选脏数据", async () => {
		const first = deferred();
		const second = deferred();
		const loadRooms = vi.fn(({ building_id }) =>
			building_id === 1 ? first.promise : second.promise
		);

		const wrapper = mountForm({
			form: [
				{
					key: "building_id",
					title: "宿舍楼",
					type: "select",
					options: [
						{ value: 1, label: "1栋" },
						{ value: 2, label: "2栋" },
					],
				},
				{
					key: "room_id",
					title: "房间",
					type: "select",
					dependsOn: "building_id",
					loadOptions: loadRooms,
				},
			],
		});

		await nextTick();
		const formVm = wrapper.findComponent(NewbieForm).vm;
		const roomSelect = () => wrapper.findAllComponents(Select)[1];

		formVm.setForm({ building_id: 1 });
		await nextTick();
		first.resolve([{ value: 101, label: "101室" }]);
		await flushPromises();
		await nextTick();
		expect(roomSelect().props("options")).toEqual([{ value: 101, label: "101室" }]);

		// 切换到 2 栋，在新请求返回前应立即清空 1 栋的旧选项并进入 loading
		formVm.setForm({ building_id: 2 });
		await nextTick();
		await nextTick();

		expect(roomSelect().props("loading")).toBe(true);
		expect(roomSelect().props("options")).toEqual([]);
		expect(roomSelect().vm.$slots.notFoundContent).toBeTypeOf("function");

		second.resolve([{ value: 201, label: "201室" }]);
		await flushPromises();
		await nextTick();

		expect(roomSelect().props("loading")).toBe(false);
		expect(roomSelect().props("options")).toEqual([{ value: 201, label: "201室" }]);

		wrapper.unmount();
	});

	it("支持 TreeSelect 依赖异步加载、disableWhenDependencyEmpty 与多选清空", async () => {
		const loadDepts = vi.fn(async ({ org_id }) => [
			{
				value: `${org_id}-d1`,
				label: `${org_id}研发`,
				children: [{ value: `${org_id}-d1-1`, label: `${org_id}前端` }],
			},
		]);

		const wrapper = mountForm({
			form: [
				{
					key: "org_id",
					title: "机构",
					type: "select",
					options: [
						{ value: "O1", label: "机构1" },
						{ value: "O2", label: "机构2" },
					],
				},
				{
					key: "dept_ids",
					title: "部门",
					type: "tree-select",
					dependsOn: "org_id",
					loadOptions: loadDepts,
					disableWhenDependencyEmpty: true,
					defaultProps: { multiple: true },
				},
			],
		});

		await nextTick();
		await flushPromises();

		const formVm = wrapper.findComponent(NewbieForm).vm;
		const treeSelect = () => wrapper.findComponent(TreeSelect);

		expect(treeSelect().props("disabled")).toBe(true);
		expect(treeSelect().props("treeData")).toEqual([]);

		formVm.setForm({ org_id: "O1" });
		await flushPromises();
		await nextTick();

		expect(treeSelect().props("disabled")).toBe(false);
		expect(treeSelect().props("loading")).toBe(false);
		expect(treeSelect().props("treeData")).toEqual([
			{
				value: "O1-d1",
				label: "O1研发",
				children: [{ value: "O1-d1-1", label: "O1前端" }],
			},
		]);

		formVm.setForm({ dept_ids: ["O1-d1-1"] });
		await nextTick();
		expect(formVm.getForm().dept_ids).toEqual(["O1-d1-1"]);

		formVm.setForm({ org_id: "O2" });
		await nextTick();
		await flushPromises();
		await nextTick();

		expect(formVm.getForm().dept_ids).toEqual([]);
		expect(treeSelect().props("treeData")).toEqual([
			{
				value: "O2-d1",
				label: "O2研发",
				children: [{ value: "O2-d1-1", label: "O2前端" }],
			},
		]);

		wrapper.unmount();
	});

	it("支持 Cascader 异步加载及标量回显保留并在选项就绪后补全父级路径", async () => {
		const first = deferred();
		const second = deferred();
		const loadAreas = vi.fn(({ building_id }) =>
			building_id === 1 ? first.promise : second.promise
		);

		const wrapper = mountForm({
			data: { building_id: 1, area: 1011 },
			form: [
				{
					key: "building_id",
					title: "宿舍楼",
					type: "select",
					options: [
						{ value: 1, label: "1栋" },
						{ value: 2, label: "2栋" },
					],
				},
				{
					key: "area",
					title: "区域",
					type: "cascade",
					dependsOn: "building_id",
					loadOptions: loadAreas,
				},
			],
		});

		await nextTick();
		await nextTick();

		const formVm = wrapper.findComponent(NewbieForm).vm;
		const cascader = () => wrapper.findComponent(Cascader);

		// 选项加载期间不得把标量回显值冲成 []
		expect(cascader().props("loading")).toBe(true);
		expect(formVm.getForm().area).toBe(1011);

		first.resolve([
			{
				value: 10,
				label: "东区",
				children: [{ value: 1011, label: "A座" }],
			},
		]);
		await flushPromises();
		await nextTick();

		expect(cascader().props("loading")).toBe(false);
		expect(formVm.getForm().area).toEqual([10, 1011]);
		expect(cascader().props("value")).toEqual([10, 1011]);

		// 切换父字段后自动清空为 [] 并拉取新选项
		formVm.setForm({ building_id: 2 });
		await nextTick();
		second.resolve([{ value: 20, label: "西区" }]);
		await flushPromises();
		await nextTick();

		expect(formVm.getForm().area).toEqual([]);
		expect(cascader().props("options")).toEqual([{ value: 20, label: "西区" }]);

		wrapper.unmount();
	});

	it("支持多依赖 dependsOn 数组：全部就绪才加载，任一清空即清空并禁用", async () => {
		const loadRooms = vi.fn(async ({ campus_id, building_id }) => [
			{ value: `${campus_id}-${building_id}-101`, label: "101" },
		]);

		const wrapper = mountForm({
			form: [
				{
					key: "campus_id",
					title: "校区",
					type: "select",
					options: [{ value: "C1", label: "主校区" }],
				},
				{
					key: "building_id",
					title: "宿舍楼",
					type: "select",
					options: [{ value: "B1", label: "1栋" }],
				},
				{
					key: "room_id",
					title: "房间",
					type: "select",
					dependsOn: ["campus_id", "building_id"],
					loadOptions: loadRooms,
					disableWhenDependencyEmpty: true,
				},
			],
		});

		await nextTick();
		await flushPromises();

		const formVm = wrapper.findComponent(NewbieForm).vm;
		const roomSelect = () => wrapper.findAllComponents(Select)[2];

		expect(loadRooms).not.toHaveBeenCalled();
		expect(roomSelect().props("disabled")).toBe(true);

		formVm.setForm({ campus_id: "C1" });
		await flushPromises();
		await nextTick();
		expect(loadRooms).not.toHaveBeenCalled();
		expect(roomSelect().props("disabled")).toBe(true);

		formVm.setForm({ building_id: "B1" });
		await flushPromises();
		await nextTick();
		expect(loadRooms).toHaveBeenCalledTimes(1);
		expect(loadRooms).toHaveBeenCalledWith(
			{ campus_id: "C1", building_id: "B1" },
			expect.objectContaining({ submitForm: expect.any(Object) })
		);
		expect(roomSelect().props("disabled")).toBe(false);
		expect(roomSelect().props("options")).toEqual([{ value: "C1-B1-101", label: "101" }]);

		formVm.setForm({ room_id: "C1-B1-101" });
		await nextTick();

		formVm.setForm({ building_id: undefined });
		await flushPromises();
		await nextTick();
		expect(formVm.getForm().room_id).toBeUndefined();
		expect(roomSelect().props("options")).toEqual([]);
		expect(roomSelect().props("disabled")).toBe(true);

		wrapper.unmount();
	});

	it("支持无 dependsOn 的独立异步选项 loadOptions", async () => {
		const loadRoles = vi.fn(async () => [{ value: "admin", label: "管理员" }]);

		const wrapper = mountForm({
			form: [{ key: "role_id", title: "角色", type: "select", loadOptions: loadRoles }],
		});

		await nextTick();
		await flushPromises();
		await nextTick();

		expect(loadRoles).toHaveBeenCalledTimes(1);
		expect(loadRoles.mock.calls[0][0]).toEqual({});
		expect(wrapper.findComponent(Select).props("options")).toEqual([
			{ value: "admin", label: "管理员" },
		]);

		wrapper.unmount();
	});

	it("支持点号路径 dependsOn 与点号路径 key", async () => {
		const loadRooms = vi.fn(async deps => [
			{ value: `${deps["building.id"]}-101`, label: `${deps["building.id"]}栋101` },
		]);

		const wrapper = mountForm({
			form: [
				{
					key: "building.id",
					title: "宿舍楼",
					type: "select",
					options: [
						{ value: 1, label: "1栋" },
						{ value: 2, label: "2栋" },
					],
				},
				{
					key: "room.id",
					title: "房间",
					type: "select",
					dependsOn: "building.id",
					loadOptions: loadRooms,
				},
			],
		});

		await nextTick();
		const formVm = wrapper.findComponent(NewbieForm).vm;

		formVm.setForm({ "building.id": 1 });
		await flushPromises();
		await nextTick();

		expect(loadRooms).toHaveBeenCalledWith(
			{ "building.id": 1 },
			expect.objectContaining({ submitForm: expect.any(Object) })
		);
		expect(wrapper.findAllComponents(Select)[1].props("options")).toEqual([
			{ value: "1-101", label: "1栋101" },
		]);

		formVm.setForm({ "room.id": "1-101" });
		await nextTick();
		formVm.setForm({ "building.id": 2 });
		await flushPromises();
		await nextTick();

		expect(formVm.getForm()["room.id"]).toBeUndefined();
		expect(wrapper.findAllComponents(Select)[1].props("options")).toEqual([
			{ value: "2-101", label: "2栋101" },
		]);

		wrapper.unmount();
	});

	it("支持 combiner 子字段使用 dependsOn + loadOptions", async () => {
		const loadRooms = vi.fn(async ({ building_id }) => [
			{ value: `${building_id}-101`, label: `${building_id}栋101` },
		]);

		const wrapper = mountForm({
			form: [
				{
					type: "combiner",
					title: "楼栋房间",
					children: [
						{
							key: "building_id",
							title: "宿舍楼",
							type: "select",
							options: [
								{ value: 1, label: "1栋" },
								{ value: 2, label: "2栋" },
							],
						},
						{
							key: "room_id",
							title: "房间",
							type: "select",
							dependsOn: "building_id",
							loadOptions: loadRooms,
							disableWhenDependencyEmpty: true,
						},
					],
				},
			],
		});

		await nextTick();
		await flushPromises();

		const formVm = wrapper.findComponent(NewbieForm).vm;
		const roomSelect = () => wrapper.findAllComponents(Select)[1];
		expect(roomSelect().props("disabled")).toBe(true);

		formVm.setForm({ building_id: 1 });
		await flushPromises();
		await nextTick();

		expect(roomSelect().props("disabled")).toBe(false);
		expect(roomSelect().props("options")).toEqual([{ value: "1-101", label: "1栋101" }]);

		formVm.setForm({ room_id: "1-101" });
		await nextTick();
		formVm.setForm({ building_id: 2 });
		await flushPromises();
		await nextTick();

		expect(formVm.getForm().room_id).toBeUndefined();
		expect(roomSelect().props("options")).toEqual([{ value: "2-101", label: "2栋101" }]);

		wrapper.unmount();
	});

	it("动态更新 props.form 时同步注册与清理依赖监听（不重复请求，移除时中止并复位 loading）", async () => {
		const pending = deferred();
		const signals = [];
		const loadRooms = vi.fn((deps, { signal }) => {
			signals.push(signal);
			return deps.building_id === 1
				? Promise.resolve([{ value: 101, label: "101室" }])
				: pending.promise;
		});

		const buildingField = {
			key: "building_id",
			title: "宿舍楼",
			type: "select",
			options: [
				{ value: 1, label: "1栋" },
				{ value: 2, label: "2栋" },
			],
		};
		const roomField = {
			key: "room_id",
			title: "房间",
			type: "select",
			dependsOn: "building_id",
			loadOptions: loadRooms,
		};
		const wrapper = mountForm({
			data: { building_id: 1 },
			form: [],
		});

		await nextTick();
		await flushPromises();
		expect(loadRooms).not.toHaveBeenCalled();

		// 异步加载 schema 后自动建立监听并触发拉取
		await wrapper.setProps({ form: [buildingField, roomField] });
		await nextTick();
		await flushPromises();
		await nextTick();

		expect(loadRooms).toHaveBeenCalledTimes(1);
		expect(wrapper.findAllComponents(Select)[1].props("options")).toEqual([
			{ value: 101, label: "101室" },
		]);

		// 新增无关字段不会导致已就绪字段重复拉取
		await wrapper.setProps({
			form: [buildingField, roomField, { key: "remark", title: "备注", type: "input" }],
		});
		await nextTick();
		await flushPromises();
		expect(loadRooms).toHaveBeenCalledTimes(1);

		// 触发加载中后，把该字段切回普通静态 select：应中止旧请求并复位 loading
		const formVm = wrapper.findComponent(NewbieForm).vm;
		formVm.setForm({ building_id: 2 });
		await nextTick();
		await nextTick();

		expect(signals[1].aborted).toBe(false);
		expect(wrapper.findAllComponents(Select)[1].props("loading")).toBe(true);

		await wrapper.setProps({
			form: [
				buildingField,
				{ key: "room_id", title: "房间", type: "select", options: [{ value: 999, label: "静态房" }] },
			],
		});
		await nextTick();
		await flushPromises();
		await nextTick();

		expect(signals[1].aborted).toBe(true);
		expect(wrapper.findAllComponents(Select)[1].props("loading")).toBe(false);
		expect(wrapper.findAllComponents(Select)[1].props("options")).toEqual([
			{ value: 999, label: "静态房" },
		]);

		wrapper.unmount();
	});

	it("loadOptions 异常时记录日志、复位 loading、清空选项并在后续切换时恢复", async () => {
		const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		const loadRooms = vi.fn(async ({ building_id }) => {
			if (building_id === 1) {
				throw new Error("network failed");
			}
			return [{ value: 201, label: "201室" }];
		});

		const wrapper = mountForm({
			form: [
				{
					key: "building_id",
					title: "宿舍楼",
					type: "select",
					options: [
						{ value: 1, label: "1栋" },
						{ value: 2, label: "2栋" },
					],
				},
				{
					key: "room_id",
					title: "房间",
					type: "select",
					dependsOn: "building_id",
					loadOptions: loadRooms,
				},
			],
		});

		await nextTick();
		const formVm = wrapper.findComponent(NewbieForm).vm;
		const roomSelect = () => wrapper.findAllComponents(Select)[1];

		formVm.setForm({ building_id: 1 });
		await flushPromises();
		await nextTick();

		expect(errorSpy).toHaveBeenCalledTimes(1);
		expect(roomSelect().props("loading")).toBe(false);
		expect(roomSelect().props("options")).toEqual([]);

		formVm.setForm({ building_id: 2 });
		await flushPromises();
		await nextTick();

		expect(roomSelect().props("loading")).toBe(false);
		expect(roomSelect().props("options")).toEqual([{ value: 201, label: "201室" }]);

		errorSpy.mockRestore();
		wrapper.unmount();
	});

	it("defaultProps.disabled: false 不会覆盖 disableWhenDependencyEmpty: true", async () => {
		const loadRooms = vi.fn(async () => [{ value: 101, label: "101室" }]);

		const wrapper = mountForm({
			form: [
				{
					key: "building_id",
					title: "宿舍楼",
					type: "select",
					options: [{ value: 1, label: "1栋" }],
				},
				{
					key: "room_id",
					title: "房间",
					type: "select",
					dependsOn: "building_id",
					loadOptions: loadRooms,
					disableWhenDependencyEmpty: true,
					defaultProps: { disabled: false },
				},
			],
		});

		await nextTick();
		await flushPromises();

		const formVm = wrapper.findComponent(NewbieForm).vm;
		const roomSelect = () => wrapper.findAllComponents(Select)[1];

		expect(roomSelect().props("disabled")).toBe(true);

		formVm.setForm({ building_id: 1 });
		await flushPromises();
		await nextTick();
		expect(roomSelect().props("disabled")).toBe(false);

		wrapper.unmount();
	});

	it("Group 子表单的 select / tree-select 配置 loadOptions 且无静态 options 时表格渲染不报错", async () => {
		const wrapper = mountForm({
			data: {
				items: [{ building_id: 1, room_id: 101, dept_id: "fe" }],
			},
			form: [
				{
					key: "items",
					title: "明细",
					type: "group",
					children: [
						{
							key: "building_id",
							title: "宿舍楼",
							type: "select",
							options: [{ value: 1, label: "1栋" }],
						},
						{
							key: "room_id",
							title: "房间",
							type: "select",
							dependsOn: "building_id",
							loadOptions: async () => [{ value: 101, label: "101室" }],
						},
						{
							key: "dept_id",
							title: "部门",
							type: "tree-select",
							dependsOn: "building_id",
							loadOptions: async () => [{ value: "fe", label: "前端" }],
						},
					],
				},
			],
		});

		await nextTick();
		await flushPromises();
		await nextTick();

		expect(wrapper.text()).toContain("1栋");
		expect(wrapper.text()).toContain("101");
		expect(wrapper.text()).toContain("fe");

		wrapper.unmount();
	});
});
