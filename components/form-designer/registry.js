import { shallowRef } from "vue";

/**
 * 表单设计器全局扩展注册表（模块级单例）。
 * 多应用实例或同进程 SSR 场景会共享此注册表；建议注册时显式传入 `id`，便于去重覆盖与按需注销。
 */
const propExtensionsRef = shallowRef([]);
const optionExtensionsRef = shallowRef([]);
const widgetGroupsRef = shallowRef([]);

let seed = 0;

function ensureId(item, prefix) {
	if (item && item.id) {
		return item.id;
	}
	seed += 1;
	return `${prefix}-${seed}`;
}

function registerItem(targetRef, item, prefix) {
	if (!item) {
		return null;
	}
	const isFn = typeof item === "function";
	const id = isFn ? item.id || ensureId(null, prefix) : ensureId(item, prefix);
	const wrapped = isFn ? { id, resolver: item } : { ...item, id };
	const list = targetRef.value.filter(entry => entry.id !== id);
	targetRef.value = [...list, wrapped];
	return id;
}

function unregisterItem(targetRef, id) {
	if (!id) {
		return;
	}
	targetRef.value = targetRef.value.filter(entry => entry.id !== id);
}

/**
 * 注册全局表单设计器属性扩展
 * @param {Object|Function} extension
 * @returns {string|null}
 */
export function registerFormDesignerPropExtension(extension) {
	return registerItem(propExtensionsRef, extension, "prop-ext");
}

/**
 * 注销全局表单设计器属性扩展
 * @param {string} id
 */
export function unregisterFormDesignerPropExtension(id) {
	unregisterItem(propExtensionsRef, id);
}

/**
 * 注册全局表单设计器选项扩展
 * @param {Object|Function} extension
 * @returns {string|null}
 */
export function registerFormDesignerOptionExtension(extension) {
	return registerItem(optionExtensionsRef, extension, "opt-ext");
}

/**
 * 注销全局表单设计器选项扩展
 * @param {string} id
 */
export function unregisterFormDesignerOptionExtension(id) {
	unregisterItem(optionExtensionsRef, id);
}

/**
 * 注册全局表单设计器组件分组
 * @param {Object} group
 * @returns {string|null}
 */
export function registerFormDesignerWidgets(group) {
	return registerItem(widgetGroupsRef, group, "widget-group");
}

/**
 * 注销全局表单设计器组件分组
 * @param {string} id
 */
export function unregisterFormDesignerWidgets(id) {
	unregisterItem(widgetGroupsRef, id);
}

export function getRegisteredPropExtensions() {
	return propExtensionsRef.value;
}

export function getRegisteredOptionExtensions() {
	return optionExtensionsRef.value;
}

export function getRegisteredWidgetGroups() {
	return widgetGroupsRef.value;
}

export function clearFormDesignerRegistry() {
	propExtensionsRef.value = [];
	optionExtensionsRef.value = [];
	widgetGroupsRef.value = [];
}
