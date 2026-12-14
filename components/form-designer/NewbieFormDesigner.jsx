import { computed, defineComponent, nextTick, reactive, ref, watch, withModifiers } from "vue";
import "./index.less";
import Draggable from "vuedraggable/src/vuedraggable";
import { cloneDeep, isArray, isFunction } from "lodash-es";
import {
	Badge,
	Button,
	Divider,
	Empty,
	Form,
	FormItem,
	Modal,
	Space,
	Tooltip,
} from "antdv-next";

import createFormItem from "../form/components/FormItem.jsx";
import { createFormModel } from "../form/model.js";
import {
	CalculatorOutlined,
	CopyOutlined,
	DeleteOutlined,
	DragOutlined,
	FunctionOutlined,
	SaveOutlined,
	SmileTwoTone,
} from "@antdv-next/icons";
import NewbieForm from "../form/NewbieForm.jsx";
import { getDefaultWidgets } from "./defaultWidgets.jsx";
import { DesignerThemeScope } from "./themeVars.jsx";
import {
	formItemToProps,
	propsToFormItem,
	setByPath,
	widgetToProps,
} from "./widgetProps.js";
import {
	getRegisteredOptionExtensions,
	getRegisteredPropExtensions,
	getRegisteredWidgetGroups,
} from "./registry.js";
import { genPixel } from "../../utils/style.js";
import { t, useT } from "../../hooks";
import GlobalLogicPanel from "./GlobalLogicPanel.jsx";
import FormulaEditor from "./FormulaEditor.jsx";
import OptionsEditorModal from "./OptionsEditorModal.jsx";

/**
 * 表单设计组件
 *
 * @version 2.0.0
 */
export default defineComponent({
	name: "NewbieFormDesigner",
	props: {
		/**
		 * 标题
		 */
		title: { type: String, default: "" },

		/**
		 * 额外的业务组件
		 */
		widgets: { type: Array, default: () => [] },

		/**
		 * 表单项（支持 Array / { fields, logic } / Function）
		 */
		formItems: { type: [Array, Object, Function], default: () => [] },

		/**
		 * 组件高度
		 */
		height: { type: [String, Number], default: "100%" },

		/**
		 * 设计类型，默认为表单设置，可选 quiz: 知识竞赛设计（题目带答案和解析）
		 */
		mode: { type: String, default: null },

		/**
		 * 动态属性面板扩展配置（支持数组或解析函数）
		 */
		propExtensions: { type: [Array, Function], default: () => [] },

		/**
		 * 动态选项编辑器扩展配置
		 */
		optionExtensions: { type: Array, default: () => [] },

		/**
		 * 是否隐藏顶部/底部逻辑规则按钮
		 */
		hideLogic: { type: Boolean, default: false },
	},
	emits: ["submit"],
	setup(props, { emit, slots, expose }) {
		const propFormRef = ref(null);
		const logicRules = ref([]);
		const rulesUserModified = ref(false);
		let isSyncingProps = false;
		let syncToken = 0;

		const runWithSyncGuard = fn => {
			syncToken += 1;
			const token = syncToken;
			isSyncingProps = true;
			fn();
			nextTick(() => {
				if (syncToken === token) {
					isSyncingProps = false;
				}
			});
		};

		const state = reactive({
			painterItems: [],
			dragOptions: {
				animation: 150,
				group: "designer",
				disabled: false,
				ghostClass: "ghost",
			},
			isDragging: false,
			currentItem: null,
			currentIndex: null,
			propsFormData: {},
			showOptionsModal: false,
			currentOptionItem: null,
			showLogicPanel: false,
		});

		const canvasModel = createFormModel();

		const canvasFormState = new Proxy(
			{},
			{
				get(target, key) {
					if (typeof key !== "string") {
						return undefined;
					}
					if (!target[key]) {
						target[key] = reactive({});
					}
					return target[key];
				},
			}
		);

		let typeMaxSeq = {};

		const getNextKey = type => {
			if (!(type in typeMaxSeq)) {
				let maxSeq = 0;
				state.painterItems.forEach(item => {
					if (item.type === type && item.key) {
						const pattern = `${type}-(\\d+)$`;
						const match = item.key.match(new RegExp(pattern));
						if (match) {
							maxSeq = Math.max(maxSeq, parseInt(match[1], 10));
						}
					}
				});
				typeMaxSeq[type] = maxSeq;
			}
			typeMaxSeq[type] += 1;
			return `${type}-${typeMaxSeq[type]}`;
		};

		const mergedPropExtensions = computed(() => {
			const globalExts = getRegisteredPropExtensions();
			const localExts = isFunction(props.propExtensions)
				? [props.propExtensions]
				: Array.isArray(props.propExtensions)
					? props.propExtensions
					: [];
			return [...globalExts, ...localExts];
		});

		const mergedOptionExtensions = computed(() => [
			...getRegisteredOptionExtensions(),
			...(Array.isArray(props.optionExtensions) ? props.optionExtensions : []),
		]);

		const activePropSchema = computed(() => {
			if (!state.currentItem) {
				return [];
			}
			return widgetToProps(state.currentItem, props.mode, mergedPropExtensions.value);
		});

		const onSelectItem = index => {
			const item = state.painterItems[index];
			if (!item) {
				state.currentItem = null;
				state.currentIndex = null;
				state.propsFormData = {};
				return;
			}
			runWithSyncGuard(() => {
				state.currentItem = item;
				state.currentIndex = index;
				state.propsFormData = formItemToProps(item, props.mode, mergedPropExtensions.value);
			});
		};

		const bumpTypeMaxSeqFromItems = items => {
			items.forEach(item => {
				if (item?.type && item?.key) {
					const match = String(item.key).match(new RegExp(`^${item.type}-(\\d+)$`));
					if (match) {
						const seq = parseInt(match[1], 10);
						typeMaxSeq[item.type] = Math.max(typeMaxSeq[item.type] || 0, seq);
					}
				}
			});
		};

		const prepareFormItems = (source, { resetSeq = false } = {}) => {
			const rawSource = source !== undefined ? source : props.formItems;
			let items = [];
			let logic = { rules: [] };
			if (isFunction(rawSource)) {
				items = rawSource();
			} else {
				items = cloneDeep(rawSource);
			}
			if (!Array.isArray(items) && items && items.fields) {
				logic = items.logic || { rules: [] };
				items = items.fields;
			}
			if (!Array.isArray(items)) {
				items = [];
			}
			if (Array.isArray(logic.rules) && !rulesUserModified.value) {
				logicRules.value = logic.rules;
			}
			const prevKey = state.currentItem?.key;
			if (resetSeq) {
				typeMaxSeq = {};
			}
			bumpTypeMaxSeqFromItems(items);
			state.painterItems = items.map(item => ({
				key: item.key,
				type: item.type,
				name: item.title,
				props: item,
			}));
			if (prevKey) {
				const foundIndex = state.painterItems.findIndex(item => item.key === prevKey);
				if (foundIndex !== -1) {
					onSelectItem(foundIndex);
				} else {
					state.currentItem = null;
					state.currentIndex = null;
					state.propsFormData = {};
				}
			}
		};

		watch(
			() => props.formItems,
			() => prepareFormItems(),
			{ deep: true }
		);

		prepareFormItems();

		const widgets = computed(() =>
			getDefaultWidgets(props.mode)
				.concat(getRegisteredWidgetGroups())
				.concat(props.widgets || [])
				.map(item => {
					if (isArray(item)) {
						return { children: item };
					}
					return item;
				})
		);

		const onCloneWidget = item => {
			const painterItem = cloneDeep(item);
			const type = painterItem.type || "field";
			painterItem.key = getNextKey(type);
			if (!painterItem.props) {
				painterItem.props = {};
			}
			painterItem.props.title = painterItem.props.title || painterItem.name;
			painterItem.props.key = painterItem.key;
			painterItem.props.type = painterItem.type;
			painterItem.props.placeholder = painterItem.props.placeholder || " - ";

			return painterItem;
		};

		const onSelectWidget = item => {
			const painterItem = onCloneWidget(item);
			state.painterItems.push(painterItem);
			onSelectItem(state.painterItems.length - 1);
			return painterItem;
		};

		const onAddItem = ({ newIndex }) => {
			if (typeof newIndex === "number" && newIndex >= 0 && newIndex < state.painterItems.length) {
				onSelectItem(newIndex);
			}
		};

		const onDuplicateItem = index => {
			const source = state.painterItems[index];
			if (!source) {
				return;
			}
			const cloned = cloneDeep(source);
			const newKey = getNextKey(cloned.type || "field");
			cloned.key = newKey;
			if (!cloned.props) {
				cloned.props = {};
			}
			cloned.props.key = newKey;
			state.painterItems.splice(index + 1, 0, cloned);
			onSelectItem(index + 1);
		};

		const onDeleteItem = index => {
			if (state.painterItems[index]?.key === state.currentItem?.key) {
				state.currentItem = null;
				state.currentIndex = null;
				state.propsFormData = {};
			}
			state.painterItems.splice(index, 1);
		};

		const onEditOptions = item => {
			state.currentOptionItem = item;
			state.showOptionsModal = true;
		};

		const onConfirmOptions = result => {
			if (!state.currentItem || !state.currentOptionItem) {
				return;
			}
			const optionKey = state.currentOptionItem.key;
			if (!state.currentItem.props) {
				state.currentItem.props = {};
			}
			state.currentItem.props[optionKey] = result;
			runWithSyncGuard(() => {
				state.propsFormData = {
					...state.propsFormData,
					[optionKey]: result,
				};
			});
		};

		const updateProp = (path, value) => {
			if (!state.currentItem) {
				return;
			}
			if (!state.currentItem.props) {
				state.currentItem.props = {};
			}
			setByPath(state.currentItem.props, path, value);
			runWithSyncGuard(() => {
				state.propsFormData = formItemToProps(
					state.currentItem,
					props.mode,
					mergedPropExtensions.value
				);
			});
		};

		const clearForm = () => {
			state.painterItems = [];
			state.currentItem = null;
			state.currentIndex = null;
			state.propsFormData = {};
			canvasModel.replace({});
		};

		const onClearForm = () => {
			Modal.confirm({
				title: t("form-designer.clear-form"),
				content: t("form-designer.clear-form-confirm"),
				onOk: clearForm,
			});
		};

		const getFormConfig = () => ({
			fields: state.painterItems?.length ? state.painterItems.map(item => item.props) : [],
			logic: { rules: logicRules.value },
		});

		const setFormConfig = config => {
			rulesUserModified.value = false;
			prepareFormItems(config, { resetSeq: true });
		};

		const onSubmit = () => {
			emit("submit", getFormConfig());
		};

		const propSubmitForm = computed(() => propFormRef.value?.getForm());

		watch(
			() => propSubmitForm.value,
			formatForm => {
				if (isSyncingProps || !state.currentItem || !formatForm) {
					return;
				}
				propsToFormItem(
					formatForm,
					state.currentItem,
					props.mode,
					mergedPropExtensions.value
				);
			},
			{ deep: true }
		);

		expose({
			getFormConfig,
			setFormConfig,
			selectItem: onSelectItem,
			addWidget: onSelectWidget,
			clear: clearForm,
			confirmClear: onClearForm,
		});

		const widgetListElems = () =>
			widgets.value.map((item, groupIndex) => (
				<div key={item.id || item.title || groupIndex} class={"widget-list-container"}>
					<div class={"widget-list-title"}>
						{item.title || useT("form-designer.default-group")}
					</div>
					<Draggable
						tag={"div"}
						list={item.children}
						sort={false}
						group={{ name: "designer", pull: "clone", put: false }}
						clone={onCloneWidget}
						handle={".drag-handle"}
						class={"widget-list"}
						itemKey={"name"}
					>
						{{
							item: ({ element }) => (
								<Button
									class={"widget-item drag-handle"}
									onClick={() => onSelectWidget(element)}
								>
									{() => [
										element.icon ? (
											<span role="img" class={"widget-icon"}>
												{isFunction(element.icon)
													? element.icon()
													: element.icon}
											</span>
										) : null,
										<span class={"widget-name"}>{element.name}</span>,
									]}
								</Button>
							),
						}}
					</Draggable>
				</div>
			));

		const widgetContainerElem = () => (
			<div class={"newbie-form-designer__widget-container"}>
				<div class={"widget-container"}>{widgetListElems()}</div>
			</div>
		);

		return () => {
			const painterContainerElem = () => (
				<div class="newbie-form-designer__painter-container">
					<div class="newbie-form-designer__painter-scroll">
						<Form
							labelCol={{ span: 24 }}
							wrapperCol={{ span: 24 }}
							model={canvasModel.model}
							labelAlign={"start"}
							class={"newbie-form"}
						>
							{() => [
								props.title ? <div class={"painter-title"}>{props.title}</div> : null,
								state.painterItems.length ? null : (
									<div class={"newbie-form-designer__help-wrapper"}>
										<p>
											<SmileTwoTone style={{ marginRight: "4px" }} />
											{useT("form-designer.drag-hint")}
										</p>
									</div>
								),
								<Draggable
									list={state.painterItems}
									class={"painter-wrapper"}
									handle={".painter-item"}
									itemKey={"key"}
									{...state.dragOptions}
									onStart={() => (state.isDragging = true)}
									onEnd={() => (state.isDragging = false)}
									onAdd={onAddItem}
								>
									{{
										item: ({ element, index }) => {
											const itemIndex = `${String(index + 1).padStart(2, "0")}.`;
											return (
												<div
													class={`painter-item ${
														state.currentItem?.key === element.key
															? "active"
															: ""
													}`}
													key={element.key}
													onClick={() => onSelectItem(index)}
												>
													<div class={"drag-handle"}>
														<DragOutlined />
													</div>
													<div class={"op-container"}>
														<div
															class={"op-item"}
															onClick={withModifiers(
																() => onDuplicateItem(index),
																["stop"]
															)}
														>
															<Tooltip title={useT("form-designer.duplicate")}>
																<CopyOutlined />
															</Tooltip>
														</div>
														<div
															class={"op-item op-item--danger"}
															onClick={withModifiers(
																() => onDeleteItem(index),
																["stop"]
															)}
														>
															<Tooltip title={useT("common.delete")}>
																<DeleteOutlined />
															</Tooltip>
														</div>
													</div>
													{element.props.break ? (
														<Divider>
															{() => useT("form-designer.page-break")}
														</Divider>
													) : null}
													{createFormItem(
														{
															formItemSlots: {
																label: () => (
																	<div class={"item-label"}>
																		<span class={"item-index"}>
																			{itemIndex}
																		</span>
																		<span class={"item-name"}>
																			<span class={"item-key"}>
																				[{element.props.key}]
																			</span>
																			{element.props.title}
																			{element.type === "computed" ? (
																				<Tooltip
																					title={useT(
																						"form-designer.computed-field-tip"
																					)}
																				>
																					<span
																						class={
																							"item-computed-badge"
																						}
																					>
																						<CalculatorOutlined
																							style={{
																								marginRight: 4,
																							}}
																						/>
																						{useT(
																							"form-designer.computed-field"
																						)}
																					</span>
																				</Tooltip>
																			) : null}
																		</span>
																	</div>
																),
															},
															...element.props,
														},
														canvasModel.flat,
														{ props: {}, formState: canvasFormState }
													)}
												</div>
											);
										},
									}}
								</Draggable>,
							]}
						</Form>
					</div>
					<div class={"newbie-form-designer__painter-toolbar"}>
						<Tooltip title={useT("form-designer.clear-form")}>
							<Button
								type={"default"}
								danger
								icon={<DeleteOutlined />}
								onClick={onClearForm}
							>
								{() => useT("form-designer.clear-form")}
							</Button>
						</Tooltip>
						<Space size={8}>
							{() => [
								slots["toolbar-extra"]?.({
									items: state.painterItems,
									logic: logicRules.value,
								}),
								!props.hideLogic ? (
									<Badge count={logicRules.value.length} offset={[-4, 0]}>
										<Button
											type={"default"}
											icon={<FunctionOutlined />}
											onClick={() => {
												state.showLogicPanel = true;
											}}
										>
											{() => useT("form-designer.logic")}
										</Button>
									</Badge>
								) : null,
								<Button
									type={"primary"}
									icon={<SaveOutlined />}
									onClick={onSubmit}
								>
									{() => useT("form-designer.save-form")}
								</Button>,
							]}
						</Space>
					</div>
				</div>
			);

			const customFormSlots = {};
			activePropSchema.value.forEach(field => {
				if (field?.type === "slot" && field.key && field.key !== "options" && field.key !== "rows") {
					const slotFn = slots[`props-field-${field.key}`];
					if (slotFn) {
						customFormSlots[field.key] = slotProps =>
							slotFn({
								...slotProps,
								field,
								currentItem: state.currentItem,
								updateProp,
							});
					}
				}
			});

			const propsContainerElem = () => (
				<div class={"newbie-form-designer__props-container"}>
					{state.currentItem ? (
						[
							<div class={"widget-name"}>
								{state.currentItem.icon ? (
									<span role="img" class={"widget-icon"}>
										{isFunction(state.currentItem.icon)
											? state.currentItem.icon()
											: state.currentItem.icon}
									</span>
								) : null}
								{state.currentItem.name}
							</div>,
							slots["props-prepend"]?.({
								item: state.currentItem,
								props: state.currentItem.props,
								updateProp,
							}),
							<NewbieForm
								key={state.currentItem.key}
								ref={propFormRef}
								form={activePropSchema.value}
								cardWrapper={false}
								closable={false}
								data={state.propsFormData}
							>
								{{
									options: ({ item }) => (
										<FormItem label={item.title}>
											{() => (
												<Button
													type={"primary"}
													onClick={() => onEditOptions(item)}
												>
													{() => useT("form-designer.set-options")}
												</Button>
											)}
										</FormItem>
									),
									rows: ({ item }) => (
										<FormItem label={item.title}>
											{() => (
												<Button
													type={"primary"}
													onClick={() => onEditOptions(item)}
												>
													{() => useT("form-designer.set-row-titles")}
												</Button>
											)}
										</FormItem>
									),
									...customFormSlots,
								}}
							</NewbieForm>,
							state.currentItem.type === "computed" ? (
								<div style={{ padding: "0 16px 16px" }}>
									<FormulaEditor
										value={state.currentItem.props.formula}
										onChange={val => {
											state.currentItem.props.formula = val;
										}}
										availableFields={state.painterItems
											.filter(
												p =>
													p.type !== "computed" &&
													p.props.key !== state.currentItem.props.key
											)
											.map(p => ({
												key: p.props.key,
												title: p.props.title,
											}))}
										previewData={canvasModel.flat}
										fieldKey={state.currentItem.props.key}
									/>
								</div>
							) : null,
							slots["props-append"]?.({
								item: state.currentItem,
								props: state.currentItem.props,
								updateProp,
							}),
						]
					) : (
						<div class={"empty-props"}>
							<Empty description={useT("form-designer.empty-props")} />
						</div>
					)}
				</div>
			);

			const currentOptionKey = state.currentOptionItem?.key || "options";
			const currentOptionsValue = state.currentItem?.props?.[currentOptionKey] || [];
			const isOptionMultiple =
				state.currentItem?.type === "select" &&
				state.currentItem?.props?.defaultProps?.mode === "multiple";

			return (
				<DesignerThemeScope>
					<div class={"newbie-form-designer"} style={{ height: genPixel(props.height) }}>
						{widgetContainerElem()}
						{painterContainerElem()}
						{propsContainerElem()}
						<OptionsEditorModal
							open={state.showOptionsModal}
							onUpdate:open={val => {
								state.showOptionsModal = val;
							}}
							fieldType={state.currentItem?.type || "radio"}
							optionKey={currentOptionKey}
							options={currentOptionsValue}
							mode={props.mode}
							isMultiple={isOptionMultiple}
							optionExtensions={mergedOptionExtensions.value}
							onConfirm={onConfirmOptions}
						/>
						{!props.hideLogic ? (
							<GlobalLogicPanel
								rules={logicRules.value}
								onChange={rules => {
									logicRules.value = rules;
									rulesUserModified.value = true;
								}}
								availableFields={state.painterItems.map(item => ({
									key: item.key,
									title: item.props.title || item.name,
									type: item.type,
									props: item.props,
								}))}
								open={state.showLogicPanel}
								onClose={() => {
									state.showLogicPanel = false;
								}}
							/>
						) : null}
					</div>
				</DesignerThemeScope>
			);
		};
	},
});
