import { computed, defineComponent, reactive, watch } from "vue";
import {
	Alert,
	Button,
	Checkbox,
	Col,
	Dropdown,
	Input,
	InputNumber,
	Menu,
	MenuItem,
	message,
	Modal,
	Row,
	Segmented,
	Select,
	Space,
	Switch,
	TextArea,
} from "antdv-next";
import {
	ArrowDownOutlined,
	ArrowUpOutlined,
	DeleteOutlined,
	DownOutlined,
	PlusOutlined,
} from "@antdv-next/icons";
import { isEqual, isFunction, isObject, uniq } from "lodash-es";
import { t, useT } from "../../hooks";

let uidSeed = 0;
const nextUid = () => {
	uidSeed += 1;
	return `opt-${uidSeed}`;
};

const STRUCTURED_OPTION_TYPES = new Set(["radio", "checkbox", "select"]);

const onLabelInput = (row, val) => {
	row.label = val;
	if (!row.customValue) {
		row.value = val;
	}
};

const renderExtensionControl = (ext, row) => {
	if (!ext.key) {
		return null;
	}
	if (isFunction(ext.render)) {
		return ext.render({
			row,
			value: row.ext[ext.key],
			onChange: val => {
				row.ext[ext.key] = val;
			},
		});
	}
	const type = ext.type || "input";
	if (type === "checkbox") {
		return (
			<Checkbox
				checked={Boolean(row.ext[ext.key])}
				onChange={e => {
					row.ext[ext.key] = Boolean(e?.target?.checked ?? e);
				}}
			>
				{() => ext.title || ext.key}
			</Checkbox>
		);
	}
	if (type === "switch") {
		return (
			<Space size={4}>
				{() => [
					ext.title ? <span class="option-ext-label">{ext.title}</span> : null,
					<Switch
						size="small"
						checked={Boolean(row.ext[ext.key])}
						onChange={val => {
							row.ext[ext.key] = Boolean(val);
						}}
					/>,
				]}
			</Space>
		);
	}
	if (type === "number") {
		return (
			<InputNumber
				size="small"
				value={row.ext[ext.key]}
				placeholder={ext.placeholder || ext.title}
				onChange={val => {
					row.ext[ext.key] = val;
				}}
				style={{ width: ext.width || "90px" }}
			/>
		);
	}
	if (type === "select") {
		return (
			<Select
				size="small"
				value={row.ext[ext.key]}
				options={ext.options || []}
				placeholder={ext.placeholder || ext.title}
				onChange={val => {
					row.ext[ext.key] = val;
				}}
				style={{ width: ext.width || "110px" }}
			/>
		);
	}
	return (
		<Input
			size="small"
			value={row.ext[ext.key]}
			placeholder={ext.placeholder || ext.title}
			onChange={e => {
				row.ext[ext.key] = e?.target?.value ?? e;
			}}
			style={{ width: ext.width || "120px" }}
		/>
	);
};

const matchExtension = (ext, fieldType, optionKey) => {
	if (!ext || optionKey !== "options") {
		return false;
	}
	if (!ext.types || ext.types === "*") {
		return true;
	}
	if (isFunction(ext.types)) {
		return Boolean(ext.types({ type: fieldType }));
	}
	if (Array.isArray(ext.types)) {
		return ext.types.includes("*") || ext.types.includes(fieldType);
	}
	return ext.types === fieldType;
};

const resolveOptionExtensions = (extensions, fieldType, optionKey) => {
	if (!Array.isArray(extensions) || optionKey !== "options") {
		return [];
	}
	const resolved = [];
	extensions.forEach(entry => {
		if (!entry) {
			return;
		}
		let item = entry;
		if (isFunction(entry)) {
			item = entry({ type: fieldType });
		} else if (isFunction(entry.resolver)) {
			item = entry.resolver({ type: fieldType });
		}
		if (!item) {
			return;
		}
		if (Array.isArray(item)) {
			item.forEach(sub => {
				if (sub && matchExtension(sub, fieldType, optionKey)) {
					resolved.push(sub);
				}
			});
		} else if (matchExtension(item, fieldType, optionKey)) {
			resolved.push(item);
		}
	});
	return resolved;
};

const shouldPersistExtValue = (ext, val) => {
	if (val === undefined) {
		return false;
	}
	if (ext.defaultValue !== undefined) {
		return val !== ext.defaultValue;
	}
	return val !== "" && val !== false;
};

export default defineComponent({
	name: "OptionsEditorModal",
	props: {
		open: { type: Boolean, default: false },
		fieldType: { type: String, default: "radio" },
		optionKey: { type: String, default: "options" },
		options: { type: Array, default: () => [] },
		mode: { type: String, default: null },
		isMultiple: { type: Boolean, default: false },
		optionExtensions: { type: Array, default: () => [] },
	},
	emits: ["update:open", "confirm"],
	setup(props, { emit }) {
		const state = reactive({
			editMode: "visual", // visual | batch
			rows: [],
			batchText: "",
			rateText: "",
		});

		const isRateType = computed(() => props.fieldType?.startsWith("rate-"));
		const supportsStructured = computed(
			() => props.optionKey === "options" && STRUCTURED_OPTION_TYPES.has(props.fieldType)
		);
		const allowMultipleDefault = computed(
			() => props.fieldType === "checkbox" || Boolean(props.isMultiple)
		);

		const activeOptionExtensions = computed(() =>
			resolveOptionExtensions(props.optionExtensions, props.fieldType, props.optionKey)
		);

		const normalizeRow = raw => {
			if (isObject(raw)) {
				const label = String(raw.label ?? raw.value ?? "");
				const value = String(raw.value ?? raw.label ?? "");
				const extData = {};
				activeOptionExtensions.value.forEach(ext => {
					if (ext.key) {
						extData[ext.key] =
							raw[ext.key] !== undefined ? raw[ext.key] : ext.defaultValue;
					}
				});
				return {
					uid: nextUid(),
					customValue: label !== value,
					label,
					value,
					rate: raw.rate !== undefined ? String(raw.rate) : "",
					defaultSelected: Boolean(raw.defaultSelected),
					extraInput: Boolean(raw.extraInput),
					extraInputType: raw.extraInputType || "input",
					ext: extData,
				};
			}
			const text = raw === undefined || raw === null ? "" : String(raw);
			const extData = {};
			activeOptionExtensions.value.forEach(ext => {
				if (ext.key && ext.defaultValue !== undefined) {
					extData[ext.key] = ext.defaultValue;
				}
			});
			return {
				uid: nextUid(),
				customValue: false,
				label: text,
				value: text,
				rate: "",
				defaultSelected: false,
				extraInput: false,
				extraInputType: "input",
				ext: extData,
			};
		};

		const syncStateFromProps = () => {
			const list = Array.isArray(props.options) ? props.options : [];
			const rows = list.map(normalizeRow);
			if (!allowMultipleDefault.value) {
				let seenDefault = false;
				rows.forEach(row => {
					if (row.defaultSelected) {
						if (seenDefault) {
							row.defaultSelected = false;
						} else {
							seenDefault = true;
						}
					}
				});
			}
			state.rows = rows;
			if (isRateType.value) {
				state.batchText = state.rows.map(r => r.value).join("\n");
				state.rateText = state.rows.map(r => r.rate).join("\n");
			} else {
				state.batchText = state.rows.map(r => r.label).join("\n");
				state.rateText = "";
			}
			state.editMode = supportsStructured.value ? "visual" : "batch";
		};

		watch(
			() => props.open,
			open => {
				if (open) {
					syncStateFromProps();
				}
			},
			{ immediate: true }
		);

		const syncBatchToRows = () => {
			const lines = state.batchText
				.split("\n")
				.map(line => line.trim())
				.filter(Boolean);
			const existingMap = new Map();
			state.rows.forEach(row => {
				if (!existingMap.has(row.label)) {
					existingMap.set(row.label, row);
				}
			});
			state.rows = lines.map(text => {
				const old = existingMap.get(text);
				if (old) {
					return { ...old };
				}
				return normalizeRow(text);
			});
		};

		const onSwitchEditMode = nextMode => {
			if (nextMode === state.editMode) {
				return;
			}
			if (nextMode === "batch") {
				state.batchText = state.rows
					.map(r => r.label.trim())
					.filter(Boolean)
					.join("\n");
			} else {
				syncBatchToRows();
			}
			state.editMode = nextMode;
		};

		const onAddRow = () => {
			state.rows.push(
				normalizeRow(
					t("form-designer.default-option-label", { index: state.rows.length + 1 })
				)
			);
		};

		const onRemoveRow = index => {
			state.rows.splice(index, 1);
		};

		const onMoveRow = (index, delta) => {
			const target = index + delta;
			if (target < 0 || target >= state.rows.length) {
				return;
			}
			const [moved] = state.rows.splice(index, 1);
			state.rows.splice(target, 0, moved);
		};

		const onToggleDefaultSelected = (index, checked) => {
			if (checked && !allowMultipleDefault.value) {
				state.rows.forEach((row, i) => {
					row.defaultSelected = i === index;
				});
			} else {
				state.rows[index].defaultSelected = Boolean(checked);
			}
		};

		const onRateGenerate = e => {
			const { key } = e;
			if (key === "increase") {
				state.rateText = state.batchText
					.split("\n")
					.map((item, index) => index + 1)
					.join("\n");
			} else {
				state.rateText = state.rateText
					.split("\n")
					.map(item => {
						if (!isNaN(item) && !isNaN(parseFloat(item))) {
							return key === "add1" ? Number(item) + 1 : Number(item) - 1;
						}
						return item;
					})
					.join("\n");
			}
		};

		const serializeRow = row => {
			const hasExtValue = activeOptionExtensions.value.some(ext =>
				shouldPersistExtValue(ext, row.ext?.[ext.key])
			);

			const hasAdvanced =
				row.defaultSelected || row.extraInput || hasExtValue || row.label !== row.value;

			if (!hasAdvanced) {
				return row.label;
			}

			const obj = {
				label: row.label,
				value: row.value,
			};
			if (row.defaultSelected) {
				obj.defaultSelected = true;
			}
			if (row.extraInput) {
				obj.extraInput = true;
				obj.extraInputType = row.extraInputType || "input";
			}
			activeOptionExtensions.value.forEach(ext => {
				if (!ext.key) {
					return;
				}
				const val = row.ext?.[ext.key];
				if (shouldPersistExtValue(ext, val)) {
					obj[ext.key] = val;
				}
			});
			return obj;
		};

		const handleOk = () => {
			if (isRateType.value) {
				if (!state.batchText.trim()) {
					message.warn(t("form-designer.options-required"));
					return;
				}
				const options = state.batchText
					.split("\n")
					.map(o => o.trim())
					.filter(Boolean);
				const rates = state.rateText.split("\n");

				if (!isEqual(options, uniq(options))) {
					message.warn(t("form-designer.options-duplicate"));
					return;
				}

				const result = options.map((item, index) => ({
					label: item,
					value: item,
					rate: rates[index] ? String(rates[index]).trim() : 0,
				}));
				emit("confirm", result);
				emit("update:open", false);
				return;
			}

			if (supportsStructured.value && state.editMode === "batch") {
				syncBatchToRows();
			}

			let workingRows = supportsStructured.value
				? state.rows
						.map(r => ({
							...r,
							label: r.label.trim(),
							value: (r.customValue ? r.value : r.label).trim(),
						}))
						.filter(r => r.label)
				: state.batchText
						.split("\n")
						.map(o => o.trim())
						.filter(Boolean)
						.map(text => normalizeRow(text));

			if (!workingRows.length) {
				message.warn(t("form-designer.options-required"));
				return;
			}

			if (props.mode === "quiz") {
				workingRows = workingRows.map((row, index) => {
					if (!/^[A-Z]\.\s?/.test(row.label)) {
						const prefixed = `${String.fromCharCode(65 + index)}. ${row.label}`;
						return {
							...row,
							label: prefixed,
							value: row.customValue ? row.value : prefixed,
						};
					}
					return row;
				});
			}

			const labels = workingRows.map(r => r.label);
			if (!isEqual(labels, uniq(labels))) {
				message.warn(t("form-designer.options-duplicate"));
				return;
			}

			// 逐行保留形态：普通选项保持 string，仅启用高级属性/扩展/自定义 value 的行输出对象
			const result = supportsStructured.value
				? workingRows.map(serializeRow)
				: workingRows.map(r => r.label);

			emit("confirm", result);
			emit("update:open", false);
		};

		return () => (
			<Modal
				open={props.open}
				onUpdate:open={val => emit("update:open", val)}
				title={useT("form-designer.options-title")}
				width={supportsStructured.value ? 680 : 520}
				onOk={handleOk}
			>
				{() => {
					if (isRateType.value) {
						return [
							<Alert
								message={useT("form-designer.options-alert-strict")}
								style={{ marginBottom: "10px" }}
							/>,
							<Row gutter={8}>
								{() => [
									<Col span={14}>
										{() => [
											<div>{useT("form.options")}</div>,
											<TextArea
												v-model:value={state.batchText}
												placeholder={useT("form-designer.options-placeholder")}
												auto-size={{ minRows: 14, maxRows: 14 }}
											/>,
										]}
									</Col>,
									<Col span={10}>
										{() => [
											<Dropdown>
												{{
													default: () => (
														<div>
															<a class="ant-dropdown-link">
																{useT("form-designer.score-label")}
																<DownOutlined
																	style={{
																		marginLeft: "4px",
																		fontSize: "12px",
																	}}
																/>
															</a>
														</div>
													),
													popupRender: () => (
														<Menu onClick={onRateGenerate}>
															{() => [
																<MenuItem key="increase">
																	{() => useT("form-designer.score-increase")}
																</MenuItem>,
																<MenuItem key="add1">
																	{() => useT("form-designer.score-add-one")}
																</MenuItem>,
																<MenuItem key="minus1">
																	{() => useT("form-designer.score-minus-one")}
																</MenuItem>,
															]}
														</Menu>
													),
												}}
											</Dropdown>,
											<TextArea
												v-model:value={state.rateText}
												placeholder={useT("form-designer.score-placeholder")}
												auto-size={{ minRows: 14, maxRows: 14 }}
											/>,
										]}
									</Col>,
								]}
							</Row>,
						];
					}

					if (!supportsStructured.value) {
						return [
							<Alert
								message={
									props.mode === "quiz"
										? useT("form-designer.options-alert-quiz")
										: useT("form-designer.options-alert")
								}
								style={{ marginBottom: "10px" }}
							/>,
							<TextArea
								v-model:value={state.batchText}
								placeholder={useT("form-designer.options-placeholder")}
								auto-size={{ minRows: 14, maxRows: 14 }}
							/>,
						];
					}

					return (
						<div class="newbie-options-editor">
							<div class="newbie-options-editor__toolbar">
								<Segmented
									size="small"
									value={state.editMode}
									onChange={onSwitchEditMode}
									options={[
										{
											label: t("form-designer.options-mode-visual"),
											value: "visual",
										},
										{
											label: t("form-designer.options-mode-batch"),
											value: "batch",
										},
									]}
								/>
								{state.editMode === "visual" ? (
									<span class="newbie-options-editor__count">
										{t("table.total", { total: state.rows.length })}
									</span>
								) : null}
							</div>

							{state.editMode === "batch" ? (
								<div>
									<Alert
										message={
											props.mode === "quiz"
												? useT("form-designer.options-alert-quiz")
												: useT("form-designer.options-alert-preserve")
										}
										style={{ marginBottom: "10px" }}
									/>
									<TextArea
										v-model:value={state.batchText}
										placeholder={useT("form-designer.options-placeholder")}
										auto-size={{ minRows: 12, maxRows: 12 }}
									/>
								</div>
							) : (
								<div>
									<div class="newbie-options-editor__header">
										<span class="newbie-options-editor__cell-center">#</span>
										<span>{useT("form.options")}</span>
										<span class="newbie-options-editor__cell-center">
											{useT("form-designer.default-selected")}
										</span>
										<span class="newbie-options-editor__cell-center">
											{useT("form-designer.extra-input")}
										</span>
										<span class="newbie-options-editor__cell-center" />
									</div>
									<div class="newbie-options-editor__list">
										{state.rows.map((row, index) => {
											const hasSubRow =
												row.extraInput ||
												row.customValue ||
												activeOptionExtensions.value.length > 0;
											return (
												<div key={row.uid} class="newbie-options-editor__row">
													<div class="newbie-options-editor__main">
														<span class="newbie-options-editor__index">
															{index + 1}
														</span>
														<Input
															class="newbie-options-editor__input"
															size="small"
															value={row.label}
															placeholder={`${t("form.options")} ${index + 1}`}
															onChange={e =>
																onLabelInput(
																	row,
																	e?.target?.value ?? ""
																)
															}
														/>
														<span class="newbie-options-editor__cell-center">
															<Checkbox
																checked={row.defaultSelected}
																onChange={e =>
																	onToggleDefaultSelected(
																		index,
																		e?.target?.checked ?? e
																	)
																}
															/>
														</span>
														<span class="newbie-options-editor__cell-center">
															<Checkbox
																checked={row.extraInput}
																onChange={e => {
																	row.extraInput = Boolean(
																		e?.target?.checked ?? e
																	);
																}}
															/>
														</span>
														<div class="newbie-options-editor__actions">
															<Button
																type="text"
																size="small"
																disabled={index === 0}
																icon={<ArrowUpOutlined />}
																onClick={() => onMoveRow(index, -1)}
															/>
															<Button
																type="text"
																size="small"
																disabled={
																	index === state.rows.length - 1
																}
																icon={<ArrowDownOutlined />}
																onClick={() => onMoveRow(index, 1)}
															/>
															<Button
																type="text"
																size="small"
																danger
																icon={<DeleteOutlined />}
																onClick={() => onRemoveRow(index)}
															/>
														</div>
													</div>
													{hasSubRow ? (
														<div class="newbie-options-editor__sub">
															{row.extraInput ? (
																<Space size={6}>
																	{() => [
																		<span class="option-ext-label">
																			{useT(
																				"form-designer.extra-input"
																			)}
																			:
																		</span>,
																		<Select
																			size="small"
																			value={
																				row.extraInputType
																			}
																			onChange={val => {
																				row.extraInputType =
																					val;
																			}}
																			style={{
																				width: "108px",
																			}}
																			options={[
																				{
																					label: t(
																						"form-designer.extra-input-single"
																					),
																					value: "input",
																				},
																				{
																					label: t(
																						"form-designer.extra-input-multi"
																					),
																					value: "textarea",
																				},
																			]}
																		/>,
																	]}
																</Space>
															) : null}
															{row.customValue ? (
																<Space
																	size={4}
																	class="newbie-options-editor__custom-value"
																>
																	{() => [
																		<Input
																			size="small"
																			value={row.value}
																			placeholder={t(
																				"form-designer.option-value-placeholder"
																			)}
																			style={{
																				width: "120px",
																			}}
																			onChange={e => {
																				row.value =
																					e?.target
																						?.value ??
																					"";
																			}}
																		/>,
																		<Button
																			type="link"
																			size="small"
																			onClick={() => {
																				row.customValue = false;
																				row.value =
																					row.label;
																			}}
																		>
																			{() =>
																				useT(
																					"form-designer.option-sync-value"
																				)
																			}
																		</Button>,
																	]}
																</Space>
															) : null}
															{activeOptionExtensions.value.map(
																(ext, extIdx) => (
																	<span
																		key={
																			ext.id ||
																			ext.key ||
																			extIdx
																		}
																		class="newbie-options-editor__ext-item"
																	>
																		{renderExtensionControl(
																			ext,
																			row
																		)}
																	</span>
																)
															)}
														</div>
													) : null}
												</div>
											);
										})}
									</div>
									<Button
										type="dashed"
										block
										class="newbie-options-editor__add-btn"
										icon={<PlusOutlined />}
										onClick={onAddRow}
									>
										{() => useT("form-designer.add-option")}
									</Button>
								</div>
							)}
						</div>
					);
				}}
			</Modal>
		);
	},
});
