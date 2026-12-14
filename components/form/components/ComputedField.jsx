import {Input} from "antdv-next";
import {calcFormula} from "../utils/formula-engine";
import {isFunction} from "lodash-es";
import {placeholder} from "../utils.js";

/**
 * 计算字段渲染器
 * 根据公式实时计算并显示结果，支持格式化（小数精度、前后缀）
 */
const render = (item, submitForm) => {
	const { formula } = item;
	const isEmpty = !formula || !formula.trim();
	let displayText = "",
		hasError = false;
	let inputSlot = {};
	const prefixVal = item.defaultProps?.prefix ?? item.prefix;
	const suffixVal = item.defaultProps?.suffix ?? item.suffix;
	if (prefixVal) {
		inputSlot.prefix = () => (isFunction(prefixVal) ? prefixVal() : prefixVal);
	}
	if (suffixVal) {
		inputSlot.suffix = () => (isFunction(suffixVal) ? suffixVal() : suffixVal);
	}
	if (item.defaultProps) {
		if (item.defaultProps.prepend) {
			inputSlot.addonBefore = () => {
				return isFunction(item.defaultProps.prepend)
					? item.defaultProps.prepend()
					: item.defaultProps.prepend;
			};
		}
		if (item.defaultProps.append) {
			inputSlot.addonAfter = () => {
				return isFunction(item.defaultProps.append)
					? item.defaultProps.append()
					: item.defaultProps.append;
			};
		}
	}

	if (isEmpty) {
		displayText = "暂未设置计算公式";
	} else {
		const result = calcFormula(formula, submitForm);
		if (result && typeof result === "object" && result.error) {
			displayText = result.error;
			hasError = true;
		} else {
			if (result === "" || result === null || result === undefined) {
				displayText = "—";
			} else if (
				typeof result === "number" &&
				Number.isFinite(result) &&
				typeof item.decimal === "number" &&
				item.decimal >= 0
			) {
				displayText = result.toFixed(item.decimal);
			} else {
				displayText = String(result);
			}
			hasError = false;
		}
	}
	return (
		<Input
			value={displayText}
			placeholder={placeholder(item)}
			style={{ ...item.style }}
			status={hasError ? "error" : ""}
			class={{ readonly: true, ...item.class }}
			{...item.defaultProps}
		>
			{{ ...inputSlot, ...item.defaultSlots }}
		</Input>
	);
};

export default render;
