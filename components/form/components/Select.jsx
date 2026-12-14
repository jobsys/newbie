import { Button, Divider, Input, Select } from "antdv-next";
import { PlusOutlined } from "@antdv-next/icons";
import { isFunction, isNumber, isObject, isString } from "lodash-es";
import { genPixel } from "../../../utils/style.js";
import { useT } from "../../../hooks/index.js";
import { placeholder, resolveSelectorState } from "../utils.js";
import { renderOptionExtras } from "./optionExtra.jsx";

const toOptionObject = op => {
	if (isString(op) || isNumber(op)) {
		return { value: op, label: String(op) };
	}
	if (isObject(op)) {
		const value = op.value !== undefined ? op.value : op.label;
		const label = op.label !== undefined ? op.label : String(value ?? "");
		return { ...op, value, label };
	}
	return null;
};

const mergeUniqueOptions = (baseOptions, extraOptions) => {
	if (!extraOptions?.length) {
		return baseOptions;
	}
	const seen = new Set(baseOptions.map(op => op.value));
	const merged = [...baseOptions];
	extraOptions.forEach(op => {
		if (op && !seen.has(op.value)) {
			seen.add(op.value);
			merged.push(op);
		}
	});
	return merged;
};

/**
 * 选择框
 *
 * @param {NewbieFormItemConfig} item 字段配置
 * @param {Object} submitForm Form 数据
 * @param {Object} [itemState] 字段响应式状态
 * @return {JSX.Element}
 */
const render = (item, submitForm, itemState) => {
	const { rawOptions, isLoading, isDisabled, slots } = resolveSelectorState(
		item,
		submitForm,
		itemState
	);
	const baseOptions = rawOptions.map(toOptionObject).filter(Boolean);

	const creatableConfig = item.creatable
		? item.creatable === true
			? { mode: "inline" }
			: item.creatable
		: null;

	const stateObj = itemState || {};
	if (creatableConfig) {
		if (!Array.isArray(stateObj.createdOptions)) {
			stateObj.createdOptions = [];
		}
		if (stateObj.dropdownOpen === undefined) {
			stateObj.dropdownOpen = false;
		}
		if (stateObj.createInput === undefined) {
			stateObj.createInput = "";
		}
		if (stateObj.creating === undefined) {
			stateObj.creating = false;
		}
		if (stateObj.searchText === undefined) {
			stateObj.searchText = "";
		}
	}

	const options = creatableConfig
		? mergeUniqueOptions(baseOptions, stateObj.createdOptions)
		: baseOptions;

	const isMultiple =
		item.defaultProps?.mode === "multiple" || item.defaultProps?.mode === "tags";

	const buildCreatableContext = () => {
		const close = () => {
			stateObj.dropdownOpen = false;
		};

		const appendOption = rawOpt => {
			const normalized = toOptionObject(rawOpt);
			if (!normalized) {
				return null;
			}
			const existsInBase = baseOptions.some(op => op.value === normalized.value);
			const existsInCreated = stateObj.createdOptions.some(
				op => op.value === normalized.value
			);
			if (!existsInBase && !existsInCreated) {
				stateObj.createdOptions = [...stateObj.createdOptions, normalized];
			}
			return normalized;
		};

		const selectOption = rawOpt => {
			const normalized = toOptionObject(rawOpt);
			if (!normalized) {
				return;
			}
			if (isMultiple) {
				const current = Array.isArray(submitForm[item.key]) ? submitForm[item.key] : [];
				if (!current.includes(normalized.value)) {
					submitForm[item.key] = [...current, normalized.value];
				}
			} else {
				submitForm[item.key] = normalized.value;
			}
		};

		const commit = rawOpt => {
			const normalized = appendOption(rawOpt);
			if (!normalized) {
				return null;
			}
			if (creatableConfig?.autoSelect !== false) {
				selectOption(normalized);
			}
			return normalized;
		};

		return {
			searchText: stateObj.searchText || "",
			submitForm,
			item,
			close,
			appendOption,
			selectOption,
			commit,
		};
	};

	const handleInlineCreate = async () => {
		if (stateObj.creating) {
			return;
		}
		const text = String(stateObj.createInput || stateObj.searchText || "").trim();
		if (!text) {
			return;
		}
		const ctx = buildCreatableContext();
		if (isFunction(creatableConfig.onCreate)) {
			stateObj.creating = true;
			try {
				const res = await creatableConfig.onCreate(text, ctx);
				if (res && res !== false) {
					ctx.commit(res);
				}
			} finally {
				stateObj.creating = false;
			}
		} else {
			ctx.commit({ label: text, value: text });
		}
		stateObj.createInput = "";
		if (!isMultiple) {
			stateObj.dropdownOpen = false;
		}
	};

	const handleActionCreate = async () => {
		if (stateObj.creating) {
			return;
		}
		const ctx = buildCreatableContext();
		ctx.close();
		if (!isFunction(creatableConfig.onCreate)) {
			return;
		}
		stateObj.creating = true;
		try {
			const res = await creatableConfig.onCreate(ctx);
			if (res && res !== false) {
				ctx.commit(res);
			}
		} finally {
			stateObj.creating = false;
		}
	};

	const mergedSlots = { ...slots };
	if (creatableConfig) {
		const origPopupRender = mergedSlots.popupRender || item.defaultProps?.popupRender;
		mergedSlots.popupRender = menu => {
			const renderedMenu = origPopupRender ? origPopupRender(menu) : menu;
			const ctx = buildCreatableContext();
			const mode = creatableConfig.mode || "inline";

			return (
				<div>
					{renderedMenu}
					<Divider style={{ margin: "6px 0" }} />
					<div
						class="newbie-form__select-creatable"
						onMousedown={e => e.stopPropagation()}
					>
						{isFunction(creatableConfig.renderFooter) ? (
							creatableConfig.renderFooter(ctx)
						) : mode === "action" ? (
							<Button
								type="link"
								block
								size="small"
								icon={<PlusOutlined />}
								loading={stateObj.creating}
								onMousedown={e => e.preventDefault()}
								onClick={handleActionCreate}
							>
								{() =>
									creatableConfig.buttonText ||
									useT("form.select-create-action")
								}
							</Button>
						) : (
							<div class="newbie-form__select-creatable-inline">
								<Input
									size="small"
									value={stateObj.createInput}
									placeholder={
										creatableConfig.placeholder ||
										useT("form.select-create-placeholder")
									}
									onUpdate:value={val => {
										stateObj.createInput = val;
									}}
									onPressEnter={handleInlineCreate}
								/>
								<Button
									type="primary"
									size="small"
									loading={stateObj.creating}
									onMousedown={e => e.preventDefault()}
									onClick={handleInlineCreate}
								>
									{() =>
										creatableConfig.buttonText ||
										useT("form.select-create-add")
									}
								</Button>
							</div>
						)}
					</div>
				</div>
			);
		};
	}

	const extraSelectProps = creatableConfig
		? {
				open: stateObj.dropdownOpen,
				onOpenChange: val => {
					stateObj.dropdownOpen = val;
					item.defaultProps?.onOpenChange?.(val);
				},
				onSearch: val => {
					stateObj.searchText = val;
					item.defaultProps?.onSearch?.(val);
				},
			}
		: {};

	const control = (
		<Select
			v-model:value={submitForm[item.key]}
			options={options}
			allowClear
			placeholder={placeholder(item, "select")}
			popupMatchSelectWidth={!item.width}
			showSearch={true}
			optionFilterProp={"label"}
			style={item.style || (item.width ? { width: genPixel(item.width) } : {})}
			class={{ readonly: item.readonly, ...item.class }}
			{...item.defaultProps}
			{...extraSelectProps}
			disabled={isDisabled}
			loading={isLoading}
		>
			{mergedSlots}
		</Select>
	);

	const extras = renderOptionExtras(item, submitForm, options);
	return extras ? (
		<div class="newbie-form__option-field">
			{control}
			{extras}
		</div>
	) : (
		control
	);
};

export default render;
