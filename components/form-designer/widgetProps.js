import { cloneDeep, isFunction, isPlainObject } from "lodash-es";

const isValidNumber = val => typeof val === "number" && !Number.isNaN(val);

const getByPath = (obj, path) => {
	if (!obj || !path) {
		return undefined;
	}
	const parts = String(path).split(".");
	let cur = obj;
	for (const part of parts) {
		if (cur == null || typeof cur !== "object") {
			return undefined;
		}
		cur = cur[part];
	}
	return cur;
};

const setByPath = (obj, path, value) => {
	if (!obj || !path) {
		return;
	}
	const parts = String(path).split(".");
	let cur = obj;
	for (let i = 0; i < parts.length - 1; i += 1) {
		const part = parts[i];
		if (!cur[part] || typeof cur[part] !== "object") {
			cur[part] = {};
		}
		cur = cur[part];
	}
	cur[parts[parts.length - 1]] = value;
};

const deleteByPath = (obj, path) => {
	if (!obj || !path) {
		return;
	}
	const parts = String(path).split(".");
	let cur = obj;
	for (let i = 0; i < parts.length - 1; i += 1) {
		const part = parts[i];
		if (!cur[part] || typeof cur[part] !== "object") {
			return;
		}
		cur = cur[part];
	}
	delete cur[parts[parts.length - 1]];
};

const matchExtensionType = (types, widget, mode) => {
	if (!types || types === "*") {
		return true;
	}
	if (isFunction(types)) {
		return Boolean(types(widget, mode));
	}
	if (Array.isArray(types)) {
		return types.includes("*") || types.includes(widget?.type);
	}
	return types === widget?.type;
};

/**
 * 规范化动态属性扩展配置
 * @param {Array|Function} extensions
 * @param {Object} widget
 * @param {{ mode?: string }} [context]
 * @returns {Array<Object>}
 */
const normalizePropExtensions = (extensions, widget, context = {}) => {
	if (!extensions || !widget) {
		return [];
	}
	const mode = context.mode ?? null;
	const rawList = isFunction(extensions) ? [extensions] : Array.isArray(extensions) ? extensions : [extensions];
	const resolved = [];

	rawList.forEach(entry => {
		if (!entry) {
			return;
		}
		let item = entry;
		if (isFunction(entry)) {
			item = entry(widget, context);
		} else if (isFunction(entry.resolver)) {
			item = entry.resolver(widget, context);
		}
		if (!item) {
			return;
		}
		if (Array.isArray(item)) {
			if (item.length) {
				resolved.push({
					types: "*",
					position: "end",
					fields: item,
				});
			}
			return;
		}
		if (isPlainObject(item)) {
			if (!matchExtensionType(item.types, widget, mode)) {
				return;
			}
			const fields = isFunction(item.fields) ? item.fields(widget, context) : item.fields;
			if (!Array.isArray(fields) && !isFunction(item.fromItem) && !isFunction(item.toItem)) {
				return;
			}
			resolved.push({
				...item,
				fields: Array.isArray(fields) ? fields : [],
			});
		}
	});

	return resolved;
};

/**
 * 将扩展字段按 position/target 合并到基础属性列表，同名 key 后者覆盖前者
 * @param {Array<Object>} baseProps
 * @param {Array<Object>} normalizedExtensions
 * @returns {Array<Object>}
 */
const mergePropFields = (baseProps, normalizedExtensions) => {
	const result = [...baseProps];

	const upsertOrInsert = (field, position, target) => {
		const cloned = cloneDeep(field);
		const existingIndex = result.findIndex(item => item.key && item.key === cloned.key);

		const canMoveToTarget =
			target &&
			target !== cloned.key &&
			(position === "before" || position === "after") &&
			result.some(item => item.key === target);

		if (canMoveToTarget) {
			if (existingIndex !== -1) {
				result.splice(existingIndex, 1);
			}
			const targetIndex = result.findIndex(item => item.key === target);
			const insertIndex = position === "before" ? targetIndex : targetIndex + 1;
			result.splice(insertIndex, 0, cloned);
			return;
		}

		if (existingIndex !== -1) {
			result[existingIndex] = cloned;
			return;
		}
		result.push(cloned);
	};

	normalizedExtensions.forEach(ext => {
		const { position = "end", target, fields = [] } = ext;
		if (position === "before" && target) {
			fields.forEach(field => upsertOrInsert(field, "before", target));
		} else if (position === "after" && target) {
			// 倒序插入以保持 fields 顺序，同时兼容不支持 Array#toReversed 的旧浏览器
			for (let i = fields.length - 1; i >= 0; i -= 1) {
				upsertOrInsert(fields[i], "after", target);
			}
		} else {
			fields.forEach(field => upsertOrInsert(field, "end"));
		}
	});

	return result;
};

/**
 * 将 widget 的参数转换成属性页面的配置项
 * @param widget
 * @param {string|null} [mode] 表单模式，默认为编辑模式
 * @param {Array|Function} [extensions] 动态属性扩展
 */
const widgetToProps = (widget, mode = null, extensions = []) => {
	if (!widget) {
		return [];
	}

	let props = [
		{
			title: "字段标识",
			key: "key",
			type: "input",
			readonly: true,
			help: "字段唯一标识，用于公式引用和逻辑规则",
		},
		{
			title: "标题",
			key: "title",
			required: true,
			type: "textarea",
		},
		{
			title: "必填",
			key: "required",
			type: "switch",
			defaultValue: false,
		},
		{
			title: "备注/提示",
			key: "help",
		},
		{
			title: "添加分页栏",
			type: "switch",
			key: "break",
			defaultValue: false,
		},
		{
			title: "占用行数",
			key: "rowSpan",
			type: "number",
			defaultValue: 1,
			defaultProps: {
				min: 1,
				max: 5,
			},
			help: "多列布局下该字段占用的行数（如上传组件可占两行），单列布局下无效",
		},
	];

	const isRangeDateOrTime =
		(widget.type === "date" || widget.type === "time") &&
		widget.props?.defaultProps?.type === "range";

	if (
		["input", "select", "textarea"].includes(widget.type) ||
		((widget.type === "date" || widget.type === "time") && !isRangeDateOrTime)
	) {
		props = props.concat([
			{
				title: "输入框提示",
				key: "placeholder",
			},
		]);
	}

	if (["input", "textarea"].includes(widget.type)) {
		props = props.concat([
			{
				title: "最大字数限制",
				key: "maxLength",
				type: "number",
				defaultProps: {
					min: 0,
					placeholder: "不限",
				},
			},
			{
				title: "显示字数统计",
				key: "showCount",
				type: "switch",
				defaultValue: false,
			},
		]);
	}

	if (widget.type === "input") {
		props = props.concat([
			{
				title: "允许清空",
				key: "allowClear",
				type: "switch",
				defaultValue: false,
			},
			{
				title: "默认值",
				key: "defaultValue",
				type: "input",
			},
		]);
	}

	if (widget.type === "textarea") {
		props = props.concat([
			{
				title: "默认行数",
				key: "rows",
				type: "number",
				defaultValue: 3,
				defaultProps: {
					min: 1,
					max: 20,
				},
			},
			{
				title: "默认值",
				key: "defaultValue",
				type: "input",
			},
		]);
	}

	if (widget.type === "number") {
		props = props.concat([
			{
				title: "最小值",
				key: "min",
				type: "number",
			},
			{
				title: "最大值",
				key: "max",
				type: "number",
			},
			{
				title: "步长",
				key: "step",
				type: "number",
				defaultProps: {
					min: 0,
				},
			},
			{
				title: "小数精度",
				key: "precision",
				type: "number",
				defaultProps: {
					min: 0,
					max: 10,
				},
			},
			{
				title: "默认值",
				key: "defaultValue",
				type: "number",
			},
		]);
	}

	if (widget.type === "switch") {
		props = props.concat([
			{
				title: "默认值",
				key: "defaultValue",
				type: "switch",
				defaultValue: false,
			},
		]);
	}

	if (widget.type === "date" || widget.type === "time") {
		props = props.concat([
			{
				title: "显示格式",
				key: "format",
				type: "input",
				defaultProps: {
					placeholder: widget.type === "date" ? "YYYY-MM-DD" : "HH:mm:ss",
				},
			},
		]);
		if (widget.type === "date") {
			props = props.concat([
				{
					title: "显示时间选择",
					key: "showTime",
					type: "switch",
					defaultValue: false,
				},
			]);
		}
	}

	if (widget.type === "select") {
		props = props.concat([
			{
				title: "支持多选",
				key: "multiple",
				type: "switch",
				defaultValue: false,
			},
			{
				title: "允许清空",
				key: "allowClear",
				type: "switch",
				defaultValue: true,
			},
		]);
	}

	if (widget.type === "computed") {
		props = props.concat([
			{
				title: "小数位数",
				key: "decimal",
				type: "number",
				defaultValue: 2,
				defaultProps: {
					min: 0,
					max: 6,
				},
			},
			{
				title: "前缀",
				key: "prefix",
				type: "input",
			},
			{
				title: "后缀",
				key: "suffix",
				type: "input",
			},
		]);
	}

	if (["matrix-radio", "matrix-checkbox", "matrix-scale"].includes(widget.type)) {
		props = props.concat([
			{
				title: "行标题",
				key: "rows",
				type: "slot",
			},
		]);
	}

	if (
		[
			"radio",
			"checkbox",
			"select",
			"matrix-radio",
			"matrix-checkbox",
			"matrix-scale",
			"rate-radio",
			"rate-checkbox",
		].includes(widget.type)
	) {
		props = props.concat([
			{
				title: "选项",
				key: "options",
				type: "slot",
			},
		]);
	}

	if ("matrix-scale" === widget.type) {
		props = props.concat([
			{
				title: "量表等级",
				type: "number",
				key: "level",
				defaultProps: {
					min: 1,
					max: 10,
				},
				defaultValue: 5,
			},
		]);
	}

	if ("rate" === widget.type) {
		props = props.concat([
			{
				title: "星星总数",
				type: "number",
				key: "count",
				defaultProps: {
					min: 1,
					max: 10,
				},
				defaultValue: 5,
			},
			{
				title: "是否允许半选",
				type: "switch",
				key: "allowHalf",
				defaultValue: false,
			},
		]);
	}

	if ("uploader" === widget.type) {
		props = props.concat([
			{
				title: "最大上传数",
				key: "maxNum",
				type: "number",
				defaultValue: 1,
				defaultProps: {
					min: 1,
					max: 9,
				},
			},
			{
				title: "文件权限",
				key: "privacy",
				type: "radio",
				options: [
					{ label: "公开", value: "public" },
					{ label: "隐私", value: "private" },
				],
				help: "公开：如新闻图片，通知文件等对所有人可见；隐私：如个人照片，私密文件等会进行访问限制",
				defaultValue: "public",
			},
		]);
	}

	if (mode && mode === "quiz") {
		props = props.concat([
			{
				title: "分值",
				key: "quiz_score",
				type: "number",
				required: true,
				defaultValue: 1,
			},
		]);
		const quizOptions = Array.isArray(widget.props?.options)
			? widget.props.options.map((option, index) => String.fromCharCode(65 + index))
			: [];
		if (!widget.type || widget.type === "input") {
			props = props.concat([
				{
					break: true,
					title: "正确答案",
					key: "__quiz_answer",
				},
			]);
		} else if (widget.type === "radio") {
			props = props.concat([
				{
					break: true,
					title: "正确答案",
					key: "__quiz_answer",
					type: "select",
					options: quizOptions,
				},
			]);
		} else if (widget.type === "checkbox") {
			props = props.concat([
				{
					break: true,
					title: "正确答案",
					key: "__quiz_answer",
					type: "select",
					options: quizOptions,
					defaultProps: {
						mode: "multiple",
					},
				},
			]);
		}

		props = props.concat([
			{
				title: "解析",
				key: "__quiz_analysis",
				type: "textarea",
			},
		]);
	}

	const normalizedExtensions = normalizePropExtensions(extensions, widget, { mode });
	if (normalizedExtensions.length) {
		props = mergePropFields(props, normalizedExtensions);
	}

	return props;
};

/**
 * 将表单项的属性渲染在属性面板中
 * @param formItem
 * @param {string|null} [mode] 表单模式，默认为编辑模式
 * @param {Array|Function} [extensions] 动态属性扩展
 * @return {{}}
 */
const formItemToProps = (formItem, mode = null, extensions = []) => {
	if (!formItem) {
		return {};
	}
	const formItemProps = formItem.props || {};
	const props = {};

	["key", "title", "required", "help", "break", "rowSpan"].forEach(prop => {
		props[prop] = formItemProps[prop];
	});

	if (mode && mode === "quiz") {
		props.quiz_score = formItemProps.quiz_score;
		props.__quiz_answer = formItemProps.__quiz_answer;
		props.__quiz_analysis = formItemProps.__quiz_analysis;
	}

	if (["radio", "checkbox", "select", "rate-radio", "rate-checkbox"].includes(formItem.type)) {
		props.options = formItemProps.options;
	}

	if (["input", "select", "textarea", "date", "time"].includes(formItem.type)) {
		props.placeholder = formItemProps.placeholder;
	}

	if (["input", "textarea"].includes(formItem.type)) {
		props.maxLength = formItemProps.maxLength ?? formItemProps.defaultProps?.maxlength;
		props.showCount = Boolean(formItemProps.defaultProps?.showCount);
	}

	if (formItem.type === "input") {
		props.allowClear = Boolean(formItemProps.defaultProps?.allowClear);
		props.defaultValue = formItemProps.defaultValue;
	}

	if (formItem.type === "textarea") {
		props.rows = formItemProps.defaultProps?.rows ?? 3;
		props.defaultValue = formItemProps.defaultValue;
	}

	if (formItem.type === "number") {
		props.min = formItemProps.defaultProps?.min;
		props.max = formItemProps.defaultProps?.max;
		props.step = formItemProps.defaultProps?.step;
		props.precision = formItemProps.defaultProps?.precision;
		props.defaultValue = formItemProps.defaultValue;
	}

	if (formItem.type === "switch") {
		props.defaultValue = Boolean(formItemProps.defaultValue);
	}

	if (formItem.type === "date" || formItem.type === "time") {
		props.format = formItemProps.defaultProps?.format;
		if (formItem.type === "date") {
			props.showTime = Boolean(formItemProps.defaultProps?.showTime);
		}
	}

	if (formItem.type === "select") {
		props.multiple = formItemProps.defaultProps?.mode === "multiple";
		props.allowClear = formItemProps.defaultProps?.allowClear ?? true;
	}

	if ("rate" === formItem.type) {
		props.count = formItemProps.defaultProps?.count;
		props.allowHalf = formItemProps.defaultProps?.allowHalf;
	}

	if ("computed" === formItem.type) {
		props.formula = formItemProps.formula;
		props.decimal = formItemProps.decimal !== undefined ? formItemProps.decimal : 2;
		props.prefix = formItemProps.prefix || "";
		props.suffix = formItemProps.suffix || "";
	}

	if ("matrix-scale" === formItem.type) {
		props.level = formItemProps.defaultProps?.level;
	}

	if ("uploader" === formItem.type) {
		props.maxNum = formItemProps.defaultProps?.maxNum || 1;
		props.privacy = formItemProps.defaultProps?.extraData?.type || "private";
	}

	const normalizedExtensions = normalizePropExtensions(extensions, formItem, { mode });
	normalizedExtensions.forEach(ext => {
		if (isFunction(ext.fromItem)) {
			Object.assign(props, ext.fromItem(formItemProps, formItem) || {});
			return;
		}
		(ext.fields || []).forEach(field => {
			if (!field?.key) {
				return;
			}
			const path = field.propPath || field.key;
			const val = getByPath(formItemProps, path);
			if (val !== undefined) {
				props[field.key] = val;
			} else if (field.defaultValue !== undefined && props[field.key] === undefined) {
				props[field.key] = field.defaultValue;
			}
		});
	});

	return props;
};

/**
 * 将属性面板的属性配置在表单项中渲染
 * @param props
 * @param formItem
 * @param {string|null} [mode] 表单模式，默认为编辑模式
 * @param {Array|Function} [extensions] 动态属性扩展
 */
const propsToFormItem = (props, formItem, mode = null, extensions = []) => {
	if (!formItem || !props) {
		return;
	}
	const formItemProps = formItem.props;
	["title", "required", "help", "break", "rowSpan"].forEach(prop => {
		formItemProps[prop] = props[prop];
	});

	if (mode && mode === "quiz") {
		formItemProps.quiz_score = props.quiz_score;
		formItemProps.__quiz_answer = props.__quiz_answer;
		formItemProps.__quiz_analysis = props.__quiz_analysis;
	}

	if (["radio", "checkbox", "select", "rate-radio", "rate-checkbox"].includes(formItem.type)) {
		formItemProps.options = props.options;
	}

	if (["input", "select", "textarea", "date", "time"].includes(formItem.type)) {
		formItemProps.placeholder = props.placeholder;
	}

	if (["input", "textarea"].includes(formItem.type)) {
		if (!formItemProps.defaultProps) {
			formItemProps.defaultProps = {};
		}
		if (isValidNumber(props.maxLength) && props.maxLength > 0) {
			formItemProps.maxLength = props.maxLength;
			formItemProps.defaultProps.maxlength = props.maxLength;
		} else {
			delete formItemProps.maxLength;
			delete formItemProps.defaultProps.maxlength;
		}
		if (props.showCount) {
			formItemProps.defaultProps.showCount = true;
		} else {
			delete formItemProps.defaultProps.showCount;
		}
	}

	if (formItem.type === "input") {
		if (!formItemProps.defaultProps) {
			formItemProps.defaultProps = {};
		}
		if (props.allowClear) {
			formItemProps.defaultProps.allowClear = true;
		} else {
			delete formItemProps.defaultProps.allowClear;
		}
		if (props.defaultValue !== undefined && props.defaultValue !== "") {
			formItemProps.defaultValue = props.defaultValue;
		} else {
			delete formItemProps.defaultValue;
		}
	}

	if (formItem.type === "textarea") {
		if (!formItemProps.defaultProps) {
			formItemProps.defaultProps = {};
		}
		if (isValidNumber(props.rows) && props.rows > 0) {
			formItemProps.defaultProps.rows = props.rows;
		} else {
			delete formItemProps.defaultProps.rows;
		}
		if (props.defaultValue !== undefined && props.defaultValue !== "") {
			formItemProps.defaultValue = props.defaultValue;
		} else {
			delete formItemProps.defaultValue;
		}
	}

	if (formItem.type === "number") {
		if (!formItemProps.defaultProps) {
			formItemProps.defaultProps = {};
		}
		["min", "max", "step", "precision"].forEach(numKey => {
			if (isValidNumber(props[numKey])) {
				formItemProps.defaultProps[numKey] = props[numKey];
			} else {
				delete formItemProps.defaultProps[numKey];
			}
		});
		if (isValidNumber(props.defaultValue)) {
			formItemProps.defaultValue = props.defaultValue;
		} else {
			delete formItemProps.defaultValue;
		}
	}

	if (formItem.type === "switch") {
		formItemProps.defaultValue = Boolean(props.defaultValue);
	}

	if (formItem.type === "date" || formItem.type === "time") {
		if (!formItemProps.defaultProps) {
			formItemProps.defaultProps = {};
		}
		if (props.format) {
			formItemProps.defaultProps.format = props.format;
		} else {
			delete formItemProps.defaultProps.format;
		}
		if (formItem.type === "date") {
			if (props.showTime) {
				formItemProps.defaultProps.showTime = true;
			} else {
				delete formItemProps.defaultProps.showTime;
			}
		}
	}

	if (formItem.type === "select") {
		if (!formItemProps.defaultProps) {
			formItemProps.defaultProps = {};
		}
		if (props.multiple) {
			formItemProps.defaultProps.mode = "multiple";
		} else {
			delete formItemProps.defaultProps.mode;
		}
		formItemProps.defaultProps.allowClear = props.allowClear !== false;
	}

	if ("rate" === formItem.type) {
		if (!formItemProps.defaultProps) {
			formItemProps.defaultProps = {};
		}
		formItemProps.defaultProps.count = props.count;
		formItemProps.defaultProps.allowHalf = props.allowHalf;
	}

	if ("computed" === formItem.type) {
		formItemProps.formula = props.formula;
		formItemProps.decimal = props.decimal !== undefined ? props.decimal : 2;
		formItemProps.prefix = props.prefix || "";
		formItemProps.suffix = props.suffix || "";
	}

	if ("matrix-scale" === formItem.type) {
		if (!formItemProps.defaultProps) {
			formItemProps.defaultProps = {};
		}
		formItemProps.defaultProps.level = props.level;
	}

	if ("uploader" === formItem.type) {
		if (!formItemProps.defaultProps) {
			formItemProps.defaultProps = {};
		}

		if (!formItemProps.defaultProps.extraData) {
			formItemProps.defaultProps.extraData = {};
		}

		formItemProps.defaultProps.maxNum = props.maxNum;
		formItemProps.defaultProps.extraData.type = props.privacy;
	}

	const normalizedExtensions = normalizePropExtensions(extensions, formItem, { mode });
	normalizedExtensions.forEach(ext => {
		if (isFunction(ext.toItem)) {
			ext.toItem(props, formItemProps, formItem);
			return;
		}
		(ext.fields || []).forEach(field => {
			if (!field?.key) {
				return;
			}
			const path = field.propPath || field.key;
			if (props[field.key] === undefined) {
				deleteByPath(formItemProps, path);
			} else {
				setByPath(formItemProps, path, props[field.key]);
			}
		});
	});
};

export {
	widgetToProps,
	formItemToProps,
	propsToFormItem,
	normalizePropExtensions,
	mergePropFields,
	getByPath,
	setByPath,
};
