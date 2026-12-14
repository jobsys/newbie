import { Input } from "antdv-next";
import { isFunction, isNumber, isObject, isString } from "lodash-es";
import { useT } from "../../../hooks/index.js";

/**
 * 标准化选项对象，兼容 string | number | object
 * @param {string|number|Object} op
 * @returns {Object}
 */
export const normalizeOption = op => {
	if (isString(op) || isNumber(op)) {
		return { value: op, label: String(op) };
	}
	if (isObject(op)) {
		const value = op.value !== undefined ? op.value : op.label;
		const label = op.label !== undefined ? op.label : String(value ?? "");
		return { ...op, value, label };
	}
	return op;
};

/**
 * 从选项配置中解析 defaultSelected 默认选中值
 * @param {Object} item
 * @returns {Array|*|undefined}
 */
export const resolveDefaultSelected = item => {
	if (!Array.isArray(item?.options)) {
		return undefined;
	}
	const defaults = item.options
		.map(normalizeOption)
		.filter(op => isObject(op) && op.defaultSelected === true)
		.map(op => op.value);

	if (!defaults.length) {
		return undefined;
	}

	const isMultiple =
		item.type === "checkbox" ||
		(item.type === "select" &&
			(item.defaultProps?.mode === "multiple" || item.defaultProps?.mode === "tags"));

	return isMultiple ? defaults : defaults[0];
};

/**
 * 渲染选项级补充信息输入框（仅在选中了 extraInput: true 的选项时渲染）
 * @param {Object} item 字段配置
 * @param {Object} submitForm 表单数据
 * @param {Array} [resolvedOptions] 已解析的标准化选项列表
 * @returns {JSX.Element|null}
 */
export const renderOptionExtras = (item, submitForm, resolvedOptions) => {
	const rawOptions =
		resolvedOptions ||
		(isFunction(item.options) ? item.options(submitForm) : item.options) ||
		[];
	if (!Array.isArray(rawOptions) || !rawOptions.length) {
		return null;
	}

	const normalized = rawOptions.map(normalizeOption);
	const currentVal = submitForm?.[item.key];
	const activeExtras = normalized.filter(op => {
		if (!isObject(op) || !op.extraInput) {
			return false;
		}
		if (Array.isArray(currentVal)) {
			return currentVal.includes(op.value);
		}
		return currentVal === op.value;
	});

	const extraKey = `${item.key}__extra`;
	const activeKeys = new Set(activeExtras.map(opt => String(opt.value)));

	// 清理已取消选中的选项残留补充文本；未输入时不主动创建空对象
	if (!item.readonly && submitForm?.[extraKey] && typeof submitForm[extraKey] === "object") {
		Object.keys(submitForm[extraKey]).forEach(k => {
			if (!activeKeys.has(k)) {
				delete submitForm[extraKey][k];
			}
		});
		if (!Object.keys(submitForm[extraKey]).length) {
			delete submitForm[extraKey];
		}
	}

	if (!activeExtras.length) {
		return null;
	}

	const extraMap = submitForm?.[extraKey] || {};

	return (
		<div class="newbie-form__option-extras" style={{ marginTop: "8px", display: "flex", flexDirection: "column", gap: "8px" }}>
			{activeExtras.map(opt => {
				const optKey = String(opt.value);
				const currentText = extraMap[optKey] ?? "";
				if (item.readonly) {
					return (
						<div key={optKey} style={{ fontSize: "13px", opacity: 0.85 }}>
							<span>「{opt.label}」: </span>
							<span>{currentText || "—"}</span>
						</div>
					);
				}

				const onUpdate = val => {
					if (!submitForm[extraKey] || typeof submitForm[extraKey] !== "object") {
						submitForm[extraKey] = {};
					}
					submitForm[extraKey][optKey] = val;
				};

				return (
					<div key={optKey} style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
						<span style={{ fontSize: "12px", opacity: 0.75 }}>{opt.label}</span>
						{opt.extraInputType === "textarea" ? (
							<Input.TextArea
								value={currentText}
								rows={2}
								placeholder={useT("form.option-extra-placeholder")}
								onUpdate:value={onUpdate}
							/>
						) : (
							<Input
								value={currentText}
								placeholder={useT("form.option-extra-placeholder")}
								onUpdate:value={onUpdate}
							/>
						)}
					</div>
				);
			})}
		</div>
	);
};
