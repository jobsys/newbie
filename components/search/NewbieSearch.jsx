import {computed, defineComponent, nextTick, onMounted, onUnmounted, reactive, ref, watch,} from "vue";

import createSearchItem from "./components/SearchItem.jsx";

import "./index.less";
import {searchDefaults} from "./config.js";
import {useNewbieConfig} from "../../hooks/useMergedProps.js";
import {Button, Modal, Segmented, Space, Tag, Tooltip} from "antdv-next";
import {
	cloneDeep,
	concat,
	find,
	isArray,
	isBoolean,
	isFunction,
	isNull,
	isNumber,
	isPlainObject,
	isString,
	isUndefined,
	orderBy,
} from "lodash-es";
import {createExpand, createSortable} from "./components";
import {
	ClearOutlined,
	DownOutlined,
	FallOutlined,
	HistoryOutlined,
	OrderedListOutlined,
	RiseOutlined,
	SearchOutlined,
} from "@antdv-next/icons";
import {usePersistenceScope, useT} from "../../hooks";
import dayjs from "dayjs";
import {normalizeConditionValue, normalizeOptions} from "./utils.js";
import {
	applySearchSnapshot,
	createSearchSnapshot,
	isEmptySearchSnapshot,
	isSearchSnapshot,
	readSearchSort,
	SEARCH_STATE_KEY,
} from "./persistence.js";

/**
 * 搜索组件
 * @version 1.0.0
 */

const STATUS_ITEM_TYPE = "segmented";
const STATUS_MIN_SPAN = 1;
const STATUS_DEFAULT_ALL_VALUE = "";

const isStatusItem = column => column?.type === STATUS_ITEM_TYPE;

// filterableColumns 允许传函数；统一在这里取值，避免各处重复判断
const resolveColumns = columns => (isFunction(columns) ? columns() : columns) || [];

const toCount = value => {
	if (isNumber(value)) return Number.isFinite(value) ? value : undefined;
	if (isString(value) && value.trim() !== "") {
		const count = Number(value);
		return Number.isFinite(count) ? count : undefined;
	}
	return undefined;
};

const normalizeStatusCounts = (result, allValue) => {
	const counts = {};
	const put = (value, count) => {
		if (isNull(value) || isUndefined(value)) return;
		const normalized = toCount(count);
		if (isUndefined(normalized)) return;
		counts[value] = normalized;
	};

	if (isArray(result)) {
		result.forEach(item => put(item?.value, item?.count));
		return counts;
	}
	if (!isPlainObject(result)) return counts;

	if (isPlainObject(result.counts)) {
		Object.keys(result.counts).forEach(key => put(key, result.counts[key]));
		put(allValue, result.total);
	} else {
		put(allValue, result.total);
		Object.keys(result).forEach(key => {
			if (key !== "total") put(key, result[key]);
		});
	}

	return counts;
};

const getStatusKey = (config, index = 0) =>
	config?.key || (index === 0 ? "status" : `status_${index}`);

const resolveStatusDefault = item => {
	const { config, options } = item;
	let value = config.defaultValue;
	if (isFunction(value)) {
		value = value();
	}

	const matched = options.find(option => option.value === value);
	return matched ? matched.value : options[0]?.value;
};

const renderStatusLabel = (config, option) => {
	const labelRender = config?.labelRender;
	if (isFunction(labelRender)) return labelRender(option);

	const count = toCount(option?.count);

	return (
		<span class={"newbie-search-status-label"}>
			<span class={"newbie-search-status-text"}>{option?.label}</span>
			{isUndefined(count) ? null : (
				<span class={"newbie-search-status-count"}>{count}</span>
			)}
		</span>
	);
};

export default defineComponent({
	name: "NewbieSearch",
	props: {
		/**
		 * @typedef {Object} SearchItemConfig 搜索项
		 * @property {string} key 搜索项的 key
		 * @property {string} title 搜索项的标题
		 * @property {string} type 搜索项的类型
		 * @property {number} sortOrder 排序，数字越大越靠前，默认为0
		 * @property {boolean|Object} [expandable] 搜索项是否展开
		 * @property {Array|Function} [options] 搜索项的选项
		 * @property {Object} [inputProps] 搜索项的输入框属性
		 * @property {boolean} [disableConditions] 是否禁用搜索条件
		 * @property {Array} [conditions] 搜索项的条件，可选项为不同类型的内置条件
		 * @property {*} [defaultValue] 默认搜索值
		 * @property {*} [defaultCondition] 默认搜索条件
		 * @property {Function} [customRender] 自定义渲染搜索项， 接收 { item, queryForm, context } 作为参数，返回一个对象，包含 conditions, Component, displayValue, onComponentOpen 四个属性
		 * @property {Function} [collectItem] 收集搜索项的内容]
		 * */

		/**
		 * 搜索项的配置, 详见 [SearchItemConfig](#searchitemconfig-配置)
		 */
		filterableColumns: { type: [Array, Function], default: () => [] },

		/**
		 * 可排序的搜索项
		 */
		sortableColumns: { type: [Array, Function], default: () => [] },

		/**
		 * 是否禁用搜索条件
		 */
		disableConditions: { type: Boolean, default: false },

		/**
		 * 是否在搜索条件变化时自动搜索
		 */
		autoQuery: { type: Boolean, default: false },

		/**
		 * 搜索项的间距
		 */
		gutter: { type: [String, Number], default: 16 },

		/**
		 * 持久化配置
		 * - boolean / string：开启持久化，字符串作为 key
		 * - { key?, storage?: 'memory'|'local', restore?: 'auto'|'manual' }
		 *   不传 key 时以当前路由为 key；restore 控制冷数据是自动恢复还是交给恢复入口
		 */
		persistence: { type: [Boolean, String, Object], default: false },

		/**
		 * 状态分段筛选（支持单个配置或配置数组）
		 * - 直接使用：传入 { key, options, span, ... } 或其数组
		 * - 表格列：给 isOnlyForQuery 列的 filterable 设置 type: 'segmented'，由内部自动识别（支持多个）
		 * - options 支持 { label, value, count }，count 可由 counts / countRequest 异步补全
		 * - 与状态 key 相同的普通搜索项会被忽略，避免重复渲染
		 * @type {StatusFilterConfig|StatusFilterConfig[]|undefined}
		 */
		statusFilter: { type: [Object, Array], default: undefined },
	},
	emits: [
		/**
		 * 点击搜索
		 * @property queryForm {Object} 搜索栏的值
		 */
		"search",
	],
	setup(props, { expose, emit, slots }) {
		const searchConfig = useNewbieConfig("search", searchDefaults);

		/********** 持久化配置 **********/

		const { store: persist, restore: restorePolicy } = usePersistenceScope(
			"search",
			() => props.persistence
		);

		/********** 状态 **********/

		const state = reactive({
			queryForm: {}, // 搜索表单
			sortForm: { selectedKeys: [], targetKeys: [] }, // 排序表单

			columnKey: {}, // 自定义列
			searchKey: {}, // 自定义搜索框
			searchLabels: [], // 搜索项展示

			fieldColumns: [], //表单搜索项
			expandColumns: [], //展开搜索项
			sortColumns: [], //可排序搜索项

			openSortable: false, //是否打开排序设置
			isFormExpanded: false, //是否已经展开
			overflowCount: 0, //折叠时隐藏的搜索项数量

			statusCounts: {}, //状态分段的计数（按字段 key 存放，来自 countRequest）
			statusCountsLoading: {}, //状态计数是否正在加载（按字段 key 存放）
		});

		const formWrapperRef = ref();
		const statusGroupRef = ref(null);
		const statusRefs = new Map();
		const statusTrackRefs = new Map();

		const setStatusRef = (key, el) => {
			if (el) statusRefs.set(key, el);
			else statusRefs.delete(key);
		};

		const setStatusTrackRef = (key, el) => {
			if (el) statusTrackRefs.set(key, el);
			else statusTrackRefs.delete(key);
		};

		/********** 自适应列布局 **********/

		// 单个搜索项的最小宽度，用于计算一行能放下几列
		const MIN_ITEM_WIDTH = 220;

		// 操作区（更多/清除/排序/搜索）在首行占用的列数
		const ACTION_COLUMNS = 2;

		const columnCount = ref(4);
		const topRowFieldCount = ref(0);
		const statusOperationSameRow = ref(true);

		const gapSize = computed(() => {
			if (typeof props.gutter === "number") return `${props.gutter}px`;
			const gap = String(props.gutter ?? "").trim();
			if (/^\d+(\.\d+)?$/.test(gap)) return `${gap}px`;
			return gap || "0px";
		});

		const queryStyle = computed(() => ({
			gridTemplateColumns: `repeat(${columnCount.value}, minmax(0, 1fr))`,
			columnGap: gapSize.value,
		}));

		// 宽屏时操作区放在首行右侧；有状态栏时至少给搜索项留一列，否则操作区落到下方
		const operationStyle = computed(() => {
			const columns = columnCount.value;
			if (operationSameRow.value) {
				return {
					gridRow: 1,
					gridColumn: `${columns - ACTION_COLUMNS + 1} / -1`,
					justifySelf: "end",
					alignSelf: "end",
				};
			}
			return {
				gridColumn: "1 / -1",
				justifySelf: "end",
			};
		});

		/********** 状态分段筛选 **********/

		// 显式 statusFilter 优先，再补充 filterableColumns 中未重复 key 的 type: 'segmented' 项
		const statusConfigs = computed(() => {
			const explicit = isArray(props.statusFilter)
				? props.statusFilter.filter(Boolean)
				: props.statusFilter
					? [props.statusFilter]
					: [];

			const fromColumns = resolveColumns(props.filterableColumns).filter(isStatusItem);
			const result = [];
			const seenKeys = new Set();

			[...explicit, ...fromColumns].forEach(config => {
				const key = getStatusKey(config, result.length);
				if (seenKeys.has(key)) return;
				seenKeys.add(key);
				result.push(config);
			});

			return result;
		});

		const statusKeySet = computed(
			() => new Set(statusConfigs.value.map((config, index) => getStatusKey(config, index)))
		);

		// 优先级：countRequest 返回值 > statusFilter.counts > option.count
		const pickCount = (key, config, value) => {
			const candidates = [state.statusCounts?.[key]?.[value], config?.counts?.[value]];
			for (const candidate of candidates) {
				const count = toCount(candidate);
				if (!isUndefined(count)) return count;
			}
			return undefined;
		};

		const statusHovers = reactive({});
		const statusAutoSpans = reactive({});

		const getStatusHover = key => {
			if (!statusHovers[key]) {
				statusHovers[key] = reactive({
					left: 0,
					top: 0,
					width: 0,
					height: 0,
					visible: false,
					animated: false,
				});
			}
			return statusHovers[key];
		};

		const statusItems = computed(() =>
			statusConfigs.value
				.map((config, index) => {
					const key = getStatusKey(config, index);
					const allValue = isUndefined(config.allValue)
						? STATUS_DEFAULT_ALL_VALUE
						: config.allValue;
					const options = normalizeOptions(config.options).map(option => {
						const value =
							isNull(option.value) || isUndefined(option.value)
								? allValue
								: option.value;
						const count = pickCount(key, config, value) ?? toCount(option.count);

						return { ...option, value, count };
					});

					if (!options.length) return null;

					const configured = Number(config.span);
					const requested = Number.isFinite(configured)
						? Math.max(STATUS_MIN_SPAN, Math.floor(configured))
						: (statusAutoSpans[key] ?? STATUS_MIN_SPAN);

					return {
						key,
						config,
						allValue,
						shape: config.inputProps?.shape || "round",
						options,
						span: Math.min(requested, columnCount.value),
					};
				})
				.filter(Boolean)
		);

		const getStatusValue = key => {
			const value = state.queryForm[key]?.value;
			return isArray(value) ? value[0] : value;
		};

		const showStatusHoverForTarget = (key, target) => {
			const wrap = statusTrackRefs.get(key);
			if (!wrap || typeof Element === "undefined" || !(target instanceof Element)) return;
			const item = target.closest(".ant-segmented-item:not(.ant-segmented-item-disabled)");
			if (!item || !wrap.contains(item)) return;

			const wrapBox = wrap.getBoundingClientRect();
			const itemBox = item.getBoundingClientRect();
			const left = itemBox.left - wrapBox.left;
			const top = itemBox.top - wrapBox.top;
			const hover = getStatusHover(key);

			if (!hover.visible) {
				hover.animated = false;
				hover.left = left;
				hover.top = top;
				hover.width = itemBox.width;
				hover.height = itemBox.height;
				hover.visible = true;
				return;
			}

			hover.animated = true;
			hover.left = left;
			hover.top = top;
			hover.width = itemBox.width;
			hover.height = itemBox.height;
		};

		const hideStatusHover = key => {
			if (statusHovers[key]) statusHovers[key].visible = false;
		};

		const onStatusPointerOver = (key, event) => {
			if (event.pointerType === "touch") return;
			showStatusHoverForTarget(key, event.target);
		};

		const onStatusFocusIn = (key, event) => {
			showStatusHoverForTarget(key, event.target);
		};

		const onStatusFocusOut = (key, event) => {
			if (event.relatedTarget && statusTrackRefs.get(key)?.contains(event.relatedTarget)) return;
			hideStatusHover(key);
		};

		// 状态栏未配置 span 时按内容宽度折算成整列：宁可多占一整列，也不让后面的
		// 搜索项从半列处开始，破坏网格的列对齐
		const measureStatusSpans = () => {
			const wrapper = formWrapperRef.value;
			if (!wrapper) return;

			const containerWidth = wrapper.getBoundingClientRect?.().width || 0;
			if (containerWidth <= 0) return;

			const gap = parseFloat(props.gutter) || 0;
			const columns = Math.max(1, columnCount.value);
			const columnWidth = (containerWidth - (columns - 1) * gap) / columns;

			statusItems.value.forEach(({ key }) => {
				const root = statusRefs.get(key);
				if (!root) return;

				const segmented =
					root.querySelector(".newbie-search-status-track") ||
					root.querySelector(".ant-segmented");
				const width =
					segmented?.getBoundingClientRect?.().width || segmented?.scrollWidth || 0;
				if (width <= 0) return;

				const span = Math.min(
					columns,
					Math.max(
						STATUS_MIN_SPAN,
						Math.ceil((width + gap) / Math.max(1, columnWidth + gap))
					)
				);

				if (span !== statusAutoSpans[key]) statusAutoSpans[key] = span;
			});
		};

		// 统计状态栏占用的行数与末行已占列数，兼容多组 segmented 换行场景
		const statusLayout = computed(() => {
			if (!statusItems.value.length) return { rowCount: 0, lastRowUsed: 0 };

			const columns = Math.max(1, columnCount.value);
			let rowCount = 1;
			let lastRowUsed = 0;

			statusItems.value.forEach(item => {
				const span = Math.min(item.span, columns);
				if (lastRowUsed > 0 && lastRowUsed + span > columns) {
					rowCount += 1;
					lastRowUsed = span;
				} else {
					lastRowUsed += span;
				}
			});

			return { rowCount, lastRowUsed };
		});

		// 操作区留在首行的前提：无状态栏时看列数，有状态栏时按实测/列宽结果
		const operationSameRow = computed(() => {
			if (!statusItems.value.length) return columnCount.value > ACTION_COLUMNS;
			return statusOperationSameRow.value;
		});

		//带有 between 的搜索项则初始化为 [null, null]
		const betweenKeys = new Set(["number", "date"]);

		//可以多选的的搜索项则初始化为 []
		const arrayKeys = new Set(["select", "cascade"]);

		const searchState = {}; // 用于记录各个搜索项的状态

		/********** 自动搜索（F-016） **********/

		const AUTO_QUERY_DELAY = 300;

		let autoQueryTimer = null;
		// 初始化 / 程序化赋值期间不触发自动搜索，避免默认值和持久化恢复造成重复查询
		let autoQueryReady = false;
		let suppressAutoQuery = false;

		const clearAutoQueryTimer = () => {
			if (autoQueryTimer) {
				clearTimeout(autoQueryTimer);
				autoQueryTimer = null;
			}
		};

		const scheduleAutoQuery = () => {
			clearAutoQueryTimer();
			autoQueryTimer = setTimeout(() => {
				autoQueryTimer = null;
				if (!props.autoQuery) return;
				onSearch();
			}, AUTO_QUERY_DELAY);
		};

		/********** 状态计数 **********/

		const countMetaByKey = new Map();

		const getCountMeta = key => {
			if (!countMetaByKey.has(key)) {
				countMetaByKey.set(key, {
					requestId: 0,
					abortController: null,
					lastSignature: null,
				});
			}
			return countMetaByKey.get(key);
		};

		const cleanupRemovedStatusCounts = activeKeys => {
			for (const [key, meta] of countMetaByKey.entries()) {
				if (activeKeys.has(key)) continue;
				meta.requestId += 1;
				meta.abortController?.abort();
				countMetaByKey.delete(key);
			}
			Object.keys(state.statusCounts).forEach(key => {
				if (!activeKeys.has(key)) delete state.statusCounts[key];
			});
			Object.keys(state.statusCountsLoading).forEach(key => {
				if (!activeKeys.has(key)) delete state.statusCountsLoading[key];
			});
			Object.keys(statusAutoSpans).forEach(key => {
				if (!activeKeys.has(key)) delete statusAutoSpans[key];
			});
		};

		const stableStringify = value => {
			if (isArray(value)) return `[${value.map(item => stableStringify(item)).join(",")}]`;
			if (isPlainObject(value)) {
				return `{${Object.keys(value)
					.toSorted()
					.map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
					.join(",")}}`;
			}
			return JSON.stringify(value) ?? "null";
		};

		async function requestStatusCountsForItem(item, query, force = false) {
			const { key, config, allValue, options } = item;
			if (!isFunction(config.countRequest) || !options.length) {
				return null;
			}

			const baseQuery = { ...query };
			delete baseQuery[key];

			// 自身状态不参与自身计数：只切换自己时签名不变，不重复请求；其他分段变化会触发重算
			const meta = getCountMeta(key);
			const signature = stableStringify(baseQuery);
			if (!force && signature === meta.lastSignature) return null;

			meta.lastSignature = signature;

			meta.abortController?.abort();
			const controller = typeof AbortController === "undefined" ? null : new AbortController();
			meta.abortController = controller;

			const requestId = ++meta.requestId;
			state.statusCountsLoading[key] = true;

			try {
				const result = await config.countRequest({
					query: baseQuery,
					queryForm: state.queryForm,
					statusKey: key,
					allValue,
					options,
					signal: controller?.signal,
				});

				if (requestId !== meta.requestId) return null;

				state.statusCounts[key] = normalizeStatusCounts(result, allValue);
				return state.statusCounts[key];
			} catch (error) {
				if (requestId !== meta.requestId) return null;

				// 失败不保留签名，下一次搜索可以重试
				meta.lastSignature = null;
				if (isFunction(config.onCountError)) {
					config.onCountError(error);
				} else {
					console.error("[NewbieSearch] statusFilter.countRequest 执行失败", error);
				}
				return null;
			} finally {
				if (requestId === meta.requestId) {
					state.statusCountsLoading[key] = false;
					meta.abortController = null;
				}
			}
		}

		async function requestStatusCounts(query, force = false) {
			const targets = statusItems.value.filter(item => isFunction(item.config.countRequest));
			if (!targets.length) return null;

			await Promise.all(
				targets.map(item => requestStatusCountsForItem(item, query, force))
			);

			if (statusItems.value.length === 1) {
				return state.statusCounts[statusItems.value[0].key] ?? null;
			}
			return { ...state.statusCounts };
		}

		function refreshStatusCounts(force = true) {
			if (!statusItems.value.some(item => isFunction(item.config.countRequest))) {
				return Promise.resolve(null);
			}

			return requestStatusCounts(collectQueryForm(false), force);
		}

		/********** 条件值规整（F-050） **********/

		const conditionWatcherStops = [];

		const stopConditionWatchers = () => {
			while (conditionWatcherStops.length) {
				conditionWatcherStops.pop()();
			}
		};

		/**
		 * 为每个搜索项注册一次条件监听；搜索项列表变化时重建，组件卸载时停止
		 */
		const setupConditionWatchers = () => {
			stopConditionWatchers();
			concat(state.fieldColumns, state.expandColumns).forEach(item => {
				const stop = watch(
					() => state.queryForm[item.key]?.condition,
					() => normalizeConditionValue(item, state.queryForm)
				);
				conditionWatcherStops.push(stop);
			});
		};

		onUnmounted(() => {
			stopConditionWatchers();
			clearAutoQueryTimer();
			clearOverflowTimer();
			resizeObserver?.disconnect();
			if (overflowFrame !== null) cancelAnimationFrame(overflowFrame);

			for (const meta of countMetaByKey.values()) {
				meta.requestId += 1;
				meta.abortController?.abort();
			}
			countMetaByKey.clear();
		});

		/**
		 * 初始化搜索
		 */
		const init = () => {
			const form = {};
			const expandColumns = [];
			const fieldColumns = [];
			const sortColumns = [];
			const defaultSortKeys = [];
			const activeStatusKeys = statusKeySet.value;

			// 字段切换或移除时清理已失效状态栏的计数与请求状态
			cleanupRemovedStatusCounts(activeStatusKeys);

			// 内存层始终恢复；只有 restore=auto 时才自动套用 localStorage 冷数据
			const snapshot = persist.value
				? restorePolicy.value === "auto"
					? persist.value.read(SEARCH_STATE_KEY, null)
					: persist.value.readHot(SEARCH_STATE_KEY, null)
				: null;
			const persistedSort = readSearchSort(snapshot);

			resolveColumns(props.filterableColumns).forEach(column => {
				const item = cloneDeep(column);

				// 状态分段不进入普通搜索项网格：显式配置优先，否则由 segmented 列提供
				if (activeStatusKeys.size && (isStatusItem(item) || activeStatusKeys.has(item.key))) {
					return;
				}

				if (isUndefined(item.sortOrder)) {
					item.sortOrder = 0;
				}

				if (!searchState[item.key]) {
					searchState[item.key] = reactive({
						showPanel: false,
					});
				}

				item.type = item.type || "input";
				let value = "",
					condition = "equal";
				//如果是展开显示的，那么默认值为空字符串
				//如果展开为多选，那么默认值为 []
				if (item.expandable) {
					value = [];
				} else if (betweenKeys.has(item.type)) {
					value = [null, null];
				} else if (arrayKeys.has(item.type)) {
					value = [];
				}

				//默认值处理
				if (!isUndefined(item.defaultValue)) {
					if (isFunction(item.defaultValue)) {
						value = item.defaultValue();
					} else {
						value = item.defaultValue;
					}
				}

				//默认搜索条件
				if (item.conditions && item.conditions.length === 1) {
					condition = item.conditions[0];
				} else if (item.defaultCondition) {
					if (isFunction(item.defaultCondition)) {
						condition = item.defaultCondition();
					} else {
						condition = item.defaultCondition;
					}
				}

				if (item.expandable) {
					if (!item.options) {
						console.error(`expandable 为 true 时，必须提供 options 属性`);
						return;
					}
					item.type = "select";

					expandColumns.push(item);
				} else {
					if (isUndefined(searchState[item.key].hidden)) {
						searchState[item.key].hidden = false;
					}
					fieldColumns.push(item);
				}

				if (item.type === "date") {
					if (isArray(value)) {
						value = value.map(v => (isString(v) ? dayjs(new Date(v)) : v));
					} else if (isString(value)) {
						value = dayjs(new Date(value));
					}
				}

				if (item.type === "switch") {
					value = isBoolean(value) ? (value ? "checked" : "unchecked") : undefined;
				}

				form[item.key] = {
					value,
					type: item.type,
					condition,
				};
			});

			resolveColumns(props.sortableColumns).forEach(column => {
				const item = cloneDeep(column);

				if (!isUndefined(persistedSort[column.key])) {
					defaultSortKeys.push(column.key);
					item.direction = persistedSort[column.key];
				} else if (column.direction === "asc" || column.direction === "desc") {
					defaultSortKeys.push(column.key);
				}
				sortColumns.push(item);
			});

			// 状态分段先写默认值，再由快照覆盖；快照里的旧值会在下面校验
			statusItems.value.forEach(item => {
				form[item.key] = {
					value: resolveStatusDefault(item),
					type: STATUS_ITEM_TYPE,
					condition: item.config.condition || item.config.defaultCondition || "equal",
				};
			});

			// 快照保存的是表单态，直接覆盖默认值与条件，不再按类型猜测值结构
			applySearchSnapshot(snapshot, form);

			// 选项可能已经变化（或旧版本存的是数组），非法值回落到默认项
			statusItems.value.forEach(item => {
				const field = form[item.key];
				if (!field) return;

				const rawValue = isArray(field.value) ? field.value[0] : field.value;
				const matched = item.options.find(option => option.value === rawValue);

				field.value = matched ? matched.value : resolveStatusDefault(item);
				field.type = STATUS_ITEM_TYPE;
				field.condition = item.config.condition || item.config.defaultCondition || "equal";
			});

			state.queryForm = form;
			state.sortColumns = orderBy(sortColumns, ["sortOrder"], ["desc"]);
			state.fieldColumns = orderBy(fieldColumns, ["sortOrder"], ["desc"]);
			state.expandColumns = orderBy(expandColumns, ["sortOrder"], ["desc"]);
			state.sortForm.targetKeys = defaultSortKeys;

			setupConditionWatchers();
		};

		watch(
			() => [props.filterableColumns, props.sortableColumns],
			() => {
				autoQueryReady = false;
				init();
				nextTick(() => {
					updateOverflow();
					autoQueryReady = true;
				});
			},
			{ immediate: true }
		);

		// 状态配置增减、或 key / 默认值 / 条件变化时重建表单；仅计数变化不触发
		watch(
			() =>
				statusConfigs.value
					.map((config, index) =>
						JSON.stringify([
							getStatusKey(config, index),
							isFunction(config?.defaultValue) ? undefined : config?.defaultValue,
							config?.condition,
						])
					)
					.join("|"),
			() => {
				autoQueryReady = false;
				init();
				nextTick(() => {
					updateOverflow();
					autoQueryReady = true;
					refreshStatusCounts();
				});
			}
		);

		// span 变化（配置调整或容器列数变化）后重新计算折叠
		watch(
			() => statusItems.value.map(item => `${item.key}:${item.span}`).join("|"),
			() => nextTick(() => scheduleOverflowUpdate())
		);

		// 选项文案或计数变化会改变状态栏宽度，重新折算占用的整列数与首行排布
		watch(
			() =>
				statusItems.value
					.map(
						item =>
							`${item.key}:${item.options
								.map(option => `${option.label}:${option.count ?? ""}`)
								.join(",")}`
					)
					.join("|"),
			() =>
				nextTick(() => {
					measureStatusSpans();
					scheduleOverflowUpdate();
				})
		);

		const onSearch = () => {
			state.openSortable = false;
			showRestore.value = false;

			const payload = { newbieQuery: getQueryForm(), newbieSort: getSortForm() };
			// 只持久化"最后一次真正执行的查询"，读取函数不再产生写入副作用
			persist.value?.write(
				SEARCH_STATE_KEY,
				createSearchSnapshot(state.queryForm, payload.newbieSort)
			);
			emit("search", payload);

			// 各自的状态不参与各自计数，requestStatusCounts 内部会剔除对应 key 再比较签名
			requestStatusCounts(payload.newbieQuery, false);
		};

		const onStatusChange = (item, value) => {
			const field = state.queryForm[item.key];
			if (!field) return;

			field.value = value;

			// 点击状态即搜索；关闭后回退到 autoQuery / 手动搜索
			if (item.config.immediate === false) return;

			suppressAutoQuery = true;
			clearAutoQueryTimer();
			onSearch();
			nextTick(() => {
				suppressAutoQuery = false;
			});
		};

		// 条件变化后节流触发自动搜索（F-016）
		watch(
			() => state.queryForm,
			() => {
				if (!autoQueryReady || suppressAutoQuery || !props.autoQuery) return;
				scheduleAutoQuery();
			},
			{ deep: true }
		);

		const onClear = () => {
			persist.value?.clear([SEARCH_STATE_KEY]);
			showRestore.value = false;
			init();
		};

		const firstRowCount = ref(2);
		const overflowPhase = ref("collapsed");
		const OVERFLOW_TRANSITION_MS = 260;
		let overflowTimer = null;

		const clearOverflowTimer = () => {
			if (overflowTimer) {
				clearTimeout(overflowTimer);
				overflowTimer = null;
			}
		};

		const finishOverflowTransition = () => {
			clearOverflowTimer();
			overflowPhase.value = state.isFormExpanded ? "expanded" : "collapsed";
		};

		const onOverflowTransitionEnd = event => {
			if (event.target !== event.currentTarget || event.propertyName !== "grid-template-rows") {
				return;
			}
			finishOverflowTransition();
		};

		const setFormExpanded = expanded => {
			if (state.isFormExpanded === expanded) return;
			clearOverflowTimer();
			state.isFormExpanded = expanded;

			if (!expanded) {
				state.fieldColumns.forEach((item, index) => {
					if (index >= firstRowCount.value && searchState[item.key]?.showPanel) {
						searchState[item.key].showPanel = false;
					}
				});
			}

			const reducedMotion =
				typeof window !== "undefined" &&
				window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

			if (reducedMotion) {
				overflowPhase.value = expanded ? "expanded" : "collapsed";
			} else {
				overflowPhase.value = "animating";
				overflowTimer = setTimeout(finishOverflowTransition, OVERFLOW_TRANSITION_MS + 60);
			}

			nextTick(() => updateOverflow());
		};

		const onToggleMore = () => setFormExpanded(!state.isFormExpanded);

		const onSearchClick = () => {
			if (state.isFormExpanded) {
				setFormExpanded(false);
			}
			onSearch();
		};

		/********** 折叠逻辑（基于容器宽度测量） **********/

		const updateOverflow = () => {
			if (!formWrapperRef.value) return;
			const container = formWrapperRef.value;
			const gap = parseFloat(props.gutter) || 0;

			const containerWidth = container.getBoundingClientRect().width;
			// 按容器宽度计算可容纳的列数；容器尚未完成布局时保留上一次结果
			if (containerWidth > 0) {
				columnCount.value = Math.max(
					1,
					Math.floor((containerWidth + gap) / (MIN_ITEM_WIDTH + gap))
				);
			}

			// 折叠时只显示首行：无状态栏走纯网格，有状态栏优先把分段组、适配的搜索项和操作区放同一首行
			let nextFirstRowCount;
			if (!statusItems.value.length) {
				topRowFieldCount.value = 0;
				nextFirstRowCount =
					columnCount.value <= ACTION_COLUMNS
						? columnCount.value
						: columnCount.value - ACTION_COLUMNS;
			} else {
				const statusGroupWidth = statusGroupRef.value?.getBoundingClientRect?.().width || 0;
				const measuredOpWidth =
					container.querySelector(".newbie-search-operation")?.getBoundingClientRect?.()
						.width || 0;

				if (containerWidth > 0 && statusGroupWidth > 0) {
					const toggleWidth =
						container.querySelector(".newbie-search-toggle")?.getBoundingClientRect?.()
							.width || 0;
					const hasToggleNow = state.overflowCount > 0 || state.isFormExpanded;
					// 把操作区拆成“不含展开按钮”和“含展开按钮”两种固定宽度，消除按钮显隐引发的来回抖动
					const baseOpWidth =
						measuredOpWidth > 0
							? Math.max(
									0,
									measuredOpWidth -
										(hasToggleNow && toggleWidth > 0 ? toggleWidth + 8 : 0)
								)
							: 160;
					const withToggleOpWidth =
						baseOpWidth + (toggleWidth > 0 ? toggleWidth + 8 : 116);

					const remainingWithoutToggle =
						containerWidth - statusGroupWidth - baseOpWidth - gap * 2;
					const fitAllWithoutToggle =
						remainingWithoutToggle >= MIN_ITEM_WIDTH
							? Math.floor((remainingWithoutToggle + gap) / (MIN_ITEM_WIDTH + gap))
							: 0;

					if (
						state.fieldColumns.length > 0 &&
						fitAllWithoutToggle >= state.fieldColumns.length
					) {
						statusOperationSameRow.value = true;
						topRowFieldCount.value = state.fieldColumns.length;
						nextFirstRowCount = state.fieldColumns.length;
					} else {
						const needsToggleOnFallbackRow =
							state.fieldColumns.length > columnCount.value;
						const rowOpWidth = needsToggleOnFallbackRow
							? withToggleOpWidth
							: baseOpWidth;
						const canFitOp = statusGroupWidth + gap + rowOpWidth <= containerWidth;
						statusOperationSameRow.value = canFitOp;

						if (canFitOp) {
							const remainingWithToggle =
								containerWidth - statusGroupWidth - withToggleOpWidth - gap * 2;
							const fitCount =
								remainingWithToggle >= MIN_ITEM_WIDTH
									? Math.floor(
											(remainingWithToggle + gap) / (MIN_ITEM_WIDTH + gap)
										)
									: 0;
							topRowFieldCount.value = fitCount;
							nextFirstRowCount = fitCount > 0 ? fitCount : columnCount.value;
						} else {
							topRowFieldCount.value = 0;
							nextFirstRowCount = columnCount.value;
						}
					}
				} else {
					const canFitOp =
						columnCount.value > ACTION_COLUMNS &&
						statusLayout.value.rowCount === 1 &&
						statusLayout.value.lastRowUsed + ACTION_COLUMNS <= columnCount.value;
					statusOperationSameRow.value = canFitOp;

					if (canFitOp) {
						const available =
							columnCount.value - ACTION_COLUMNS - statusLayout.value.lastRowUsed;
						topRowFieldCount.value = available > 0 ? available : 0;
						nextFirstRowCount = available > 0 ? available : columnCount.value;
					} else {
						topRowFieldCount.value = 0;
						nextFirstRowCount = columnCount.value;
					}
				}
			}

			firstRowCount.value = nextFirstRowCount;

			if (nextFirstRowCount >= state.fieldColumns.length && state.isFormExpanded) {
				state.isFormExpanded = false;
				clearOverflowTimer();
				overflowPhase.value = "collapsed";
			}

			// 有状态栏时首行可能被状态栏 + 操作区占满，此时搜索项从下一行开始显示整行
			const visibleCount = state.isFormExpanded
				? state.fieldColumns.length
				: nextFirstRowCount;
			state.overflowCount = Math.max(0, state.fieldColumns.length - visibleCount);

			// 逐条设置 item 的 hidden 状态
			// 注意：如果某个 item 的面板正在显示中，则不隐藏它，避免下拉面板被裁剪
			state.fieldColumns.forEach((item, index) => {
				const shouldHide = index >= visibleCount;
				// 如果面板正在显示，强制保持可见
				if (shouldHide && searchState[item.key]?.showPanel) {
					searchState[item.key].hidden = false;
				} else {
					searchState[item.key].hidden = shouldHide;
				}
			});

			measureStatusSpans();
		};

		let resizeObserver = null;
		let overflowFrame = null;

		// 合并多次测量请求，避免在 ResizeObserver 回调里同步改动布局造成循环告警
		const scheduleOverflowUpdate = () => {
			if (overflowFrame !== null) return;
			overflowFrame = requestAnimationFrame(() => {
				overflowFrame = null;
				updateOverflow();
			});
		};

		watch(
			() => props.gutter,
			() => nextTick(() => scheduleOverflowUpdate())
		);

		onMounted(() => {
			const store = persist.value;
			if (store && restorePolicy.value === "auto") {
				// 自动恢复：init() 已把快照写回 queryForm，这里只负责触发首次查询
				emit("search", {
					persistence: true,
					...getSearch(),
				});
			} else if (store) {
				// 手动恢复：内存已有本次会话的状态时不提示；空快照也不值得给一个恢复入口
				const coldSnapshot = store.readCold(SEARCH_STATE_KEY, null);
				showRestore.value =
					!store.hasHot(SEARCH_STATE_KEY) &&
					!isEmptySearchSnapshot(coldSnapshot);
				emit("search", {
					persistence: true,
					...getSearch(),
				});
			} else if (props.persistence) {
				// 异常兜底：persistence prop 已配置但实例不可用（理论上不应进入此分支）
				// 发出空搜索确保 Table 能获取初始数据
				emit("search", {
					persistence: true,
					newbieQuery: {},
					newbieSort: {},
				});
			}
			// 初始测量：同步一次，避免后台标签页暂停 rAF 时搜不出折叠状态
			updateOverflow();
			scheduleOverflowUpdate();

			// 容器宽度变化时重新计算列数（仅监听宽度变化，避免高度变动引发抖动循环）
			if (typeof ResizeObserver !== "undefined" && formWrapperRef.value) {
				let lastObservedWidth = Math.round(
					formWrapperRef.value.getBoundingClientRect().width
				);
				resizeObserver = new ResizeObserver(entries => {
					const nextWidth = Math.round(entries[0]?.contentRect?.width ?? 0);
					if (nextWidth === lastObservedWidth) return;
					lastObservedWidth = nextWidth;
					scheduleOverflowUpdate();
				});
				resizeObserver.observe(formWrapperRef.value);
			}

			// 初始计数：与列表首屏并行获取，不阻塞状态栏渲染
			refreshStatusCounts(false);
		});

		/********** exposes **********/

		const getSortForm = () => {
			const form = {};

			state.sortForm.targetKeys.forEach(key => {
				const item = find(state.sortColumns, { key });
				form[key] = item.direction;
				const sortLabelIdx = state.searchLabels.length;
				state.searchLabels.push(
					<Tag
						color={"green"}
						closable
						onClose={e => {
							e?.preventDefault?.();
							const sidx = state.sortForm.targetKeys.indexOf(key);
							if (sidx > -1) state.sortForm.targetKeys.splice(sidx, 1);
							state.searchLabels[sortLabelIdx] = null;
						}}
					>
						{() => [
							<span style={{ marginRight: "2px" }}>{item.title}</span>,
							item.direction === "asc" ? <RiseOutlined /> : <FallOutlined />,
						]}
					</Tag>
				);
			});

			return form;
		};

		/**
		 * 获取表单实时数据
		 * @return {*}
		 */
		const collectQueryForm = (withLabels = true) => {
			const form = {};
			if (withLabels) state.searchLabels = [];

			concat(state.fieldColumns, state.expandColumns).forEach(item => {
				const collectItem = searchState[item.key]?.collectItem;
				let { value, searchLabel } = collectItem
					? collectItem({ queryForm: state.queryForm, item })
					: {};
				const { condition, type } = state.queryForm[item.key];

				if (
					(Array.isArray(value) && value.length > 0) ||
					(!Array.isArray(value) &&
						value !== null &&
						value !== undefined &&
						value !== "") ||
					condition === "null" ||
					condition === "notNull"
				) {
					// 按字段类型索引的格式化函数映射，例如 { date: value => ... }
					const formatter = searchConfig.value?.valueFormatter?.[item.type];
					if (formatter && isFunction(formatter)) {
						value = isArray(value) ? value.map(v => formatter(v)) : formatter(value);
					}
					form[item.key] = { condition, type, value };
					if (!withLabels) return;
					const labelIdx = state.searchLabels.length;
					state.searchLabels.push(
						searchLabel ? (
							<Tag
								class={"newbie-search-label-tag"}
								closable
								onClose={e => {
									e?.preventDefault?.();
									if (state.queryForm[item.key]) {
										const t = state.queryForm[item.key].type || item.type;
										if (betweenKeys.has(t)) {
											state.queryForm[item.key].value = [null, null];
										} else if (arrayKeys.has(t)) {
											state.queryForm[item.key].value = [];
										} else if (t === "switch") {
											state.queryForm[item.key].value = undefined;
										} else {
											state.queryForm[item.key].value = "";
										}
									}
									state.searchLabels[labelIdx] = null;
								}}
							>
								{searchLabel}
							</Tag>
						) : null
					);
				}
			});

			// 状态分段：选中“全部”时不参与查询，其余按等值条件输出
			statusItems.value.forEach(item => {
				const field = state.queryForm[item.key];
				const value = isArray(field?.value) ? field.value[0] : field?.value;

				if (
					!isNull(value) &&
					!isUndefined(value) &&
					value !== "" &&
					value !== item.allValue
				) {
					form[item.key] = {
						condition:
							item.config.condition || item.config.defaultCondition || "equal",
						type: item.config.queryType || "select",
						value,
					};
				}
			});

			return form;
		};

		const getQueryForm = () => collectQueryForm(true);

		/**
		 * 设置搜索项的值
		 * @param {Object} fields
		 */
		const setQueryForm = fields => {
			// 程序化赋值不触发自动搜索，等下一个 tick 恢复
			suppressAutoQuery = true;
			Object.keys(fields).forEach(key => {
				if (state.queryForm[key]) {
					state.queryForm[key].value = fields[key];
				} else {
					state.queryForm[key] = {
						value: fields[key],
					};
				}
			});
			nextTick(() => {
				suppressAutoQuery = false;
			});
		};

		/**
		 * 获取可直接提交给后端的搜索参数，始终返回 { newbieQuery, newbieSort }
		 * @return {{newbieQuery: Object, newbieSort: Object}}
		 */
		const getSearch = () => {
			state.searchLabels = [];

			return {
				newbieQuery: getQueryForm(),
				newbieSort: getSortForm(),
			};
		};

		expose({ getQueryForm, setQueryForm, getSortForm, getSearch, refreshStatusCounts });

		/********** 冷恢复逻辑（localStorage 模式） **********/

		const showRestore = ref(false);

		const onApplyRestore = () => {
			const store = persist.value;
			if (!store) return;

			const snapshot = store.readCold(SEARCH_STATE_KEY, null);
			if (!isSearchSnapshot(snapshot) || !applySearchSnapshot(snapshot, state.queryForm)) {
				showRestore.value = false;
				return;
			}

			// 恢复过程由末尾的 onSearch 统一查询并持久化，避免自动搜索重复触发
			suppressAutoQuery = true;

			// 应用冷排序数据到 sortForm
			const persistedSort = readSearchSort(snapshot);
			const sortTargetKeys = [];
			Object.keys(persistedSort).forEach(key => {
				const sortItem = find(state.sortColumns, { key });
				if (!sortItem) return;
				sortItem.direction = persistedSort[key];
				sortTargetKeys.push(key);
			});
			state.sortForm.targetKeys = sortTargetKeys;

			showRestore.value = false;
			onSearch();
			nextTick(() => {
				suppressAutoQuery = false;
			});
		};

		/********** render **********/

		const topRowFieldColumns = computed(() => {
			if (!statusItems.value.length || topRowFieldCount.value <= 0) return [];
			return state.fieldColumns.slice(0, topRowFieldCount.value);
		});

		const primaryFieldColumns = computed(() => {
			const topCount = topRowFieldColumns.value.length;
			return state.fieldColumns.filter(
				(item, index) =>
					index >= topCount &&
					(index < firstRowCount.value ||
						(!state.isFormExpanded && searchState[item.key]?.showPanel))
			);
		});

		const overflowFieldColumns = computed(() =>
			state.fieldColumns.filter(
				(item, index) =>
					index >= firstRowCount.value &&
					!(!state.isFormExpanded && searchState[item.key]?.showPanel)
			)
		);

		const renderSearchElems = items => {
			return items.map(item =>
				createSearchItem(item, state.queryForm, searchState[item.key], {
					props,
					slots,
					searchProvider: searchConfig.value,
				})
			);
		};

		const statusElems = () => {
			if (!statusItems.value.length) return null;

			return statusItems.value.map(item => {
				const { key, config, shape, options } = item;
				const isRound = shape === "round";
				const hover = getStatusHover(key);
				const isLoading = Boolean(state.statusCountsLoading[key]);

				return (
					<div
						key={key}
						data-status-key={key}
						class={`newbie-search-status${isLoading ? " is-loading" : ""}`}
						ref={el => setStatusRef(key, el)}
						role={"group"}
						aria-label={config.title}
					>
						<div
							ref={el => setStatusTrackRef(key, el)}
							class={`newbie-search-status-track${isRound ? " is-round" : ""}`}
							onPointerover={event => onStatusPointerOver(key, event)}
							onPointerleave={() => hideStatusHover(key)}
							onFocusin={event => onStatusFocusIn(key, event)}
							onFocusout={event => onStatusFocusOut(key, event)}
						>
							<div
								aria-hidden={"true"}
								class={`newbie-search-status-hover${isRound ? " is-round" : ""}${hover.visible ? " is-visible" : ""}${hover.animated ? " is-animated" : ""}`}
								style={{
									width: `${hover.width}px`,
									height: `${hover.height}px`,
									transform: `translate3d(${hover.left}px, ${hover.top}px, 0)`,
								}}
							/>
							<Segmented
								shape={shape}
								{...config.inputProps}
								value={getStatusValue(key)}
								options={options}
								onChange={value => onStatusChange(item, value)}
								labelRender={option => renderStatusLabel(config, option)}
							/>
						</div>
					</div>
				);
			});
		};

		const expandElems = () =>
			state.expandColumns.map(item => createExpand(item, state.queryForm, searchState[item.key]));

		const sortableElem = () =>
			state.sortColumns.length ? (
				<Modal
					title={useT("search.sort-setting")}
					v-model:open={state.openSortable}
					width={"800px"}
					okText={useT("common.search")}
					cancelText={useT("common.cancel")}
					onOk={() => onSearch()}
				>
					{() => createSortable(state.sortColumns, state.sortForm)}
				</Modal>
			) : null;

		return () => {
			const toggleLabel = state.isFormExpanded
				? useT("search.collapse-conditions")
				: useT("search.more-conditions");
			const toggleTooltip = useT(
				state.isFormExpanded
					? "search.collapse-more-tooltip"
					: "search.expand-more-tooltip",
				{ count: state.overflowCount }
			);
			const toggleClass = `newbie-search-toggle${state.isFormExpanded ? " is-expanded" : ""}`;
			const toggleCount =
				state.isFormExpanded || state.overflowCount <= 0
					? null
					: state.overflowCount > 99
						? "99+"
						: state.overflowCount;

			const renderOperation = inline => (
				<Space
					class={"newbie-search-operation"}
					style={inline ? undefined : operationStyle.value}
				>
					{() => [
						state.overflowCount > 0 || state.isFormExpanded ? (
							<Tooltip
								title={toggleTooltip}
								classes={{ root: "newbie-search-tooltip" }}
								mouseEnterDelay={0.35}
							>
								{() => (
									<Button
										type={"text"}
										class={toggleClass}
										aria-expanded={state.isFormExpanded}
										onClick={onToggleMore}
									>
										{() => (
											<span class={"newbie-search-toggle-content"}>
												<span class={"newbie-search-toggle-text"}>
													{toggleLabel}
												</span>
												{toggleCount === null ? null : (
													<span class={"newbie-search-toggle-count"}>
														{toggleCount}
													</span>
												)}
												<DownOutlined class={"newbie-search-toggle-icon"} />
											</span>
										)}
									</Button>
								)}
							</Tooltip>
						) : null,
						<Tooltip title={useT("search.clear-all-search-items")}>
							{() => (
								<Button type={"dashed"} icon={<ClearOutlined />} onClick={onClear}>
									{() => (props.sortableColumns.length ? "" : useT("common.clear"))}
								</Button>
							)}
						</Tooltip>,
						props.sortableColumns.length ? (
							<Tooltip title={useT("search.sort-setting")}>
								{() => (
									<Button
										type={
											state.sortForm.targetKeys.length ? "primary" : "default"
										}
										icon={<OrderedListOutlined />}
										onClick={() => (state.openSortable = true)}
									></Button>
								)}
							</Tooltip>
						) : null,
						<Button type={"primary"} icon={<SearchOutlined />} onClick={onSearchClick}>
							{() => useT("common.search")}
						</Button>,
					]}
				</Space>
			);

			const hasStatusRow = statusItems.value.length > 0;

			return (
				<div class={"newbie-search"}>
					<div class={"newbie-search-query"}>
						<div class={"newbie-search-form"}>
							<div
								class={"newbie-search-form-wrapper"}
								ref={formWrapperRef}
								style={queryStyle.value}
							>
								{hasStatusRow ? (
									<div
										class={"newbie-search-top-row"}
										style={{ columnGap: gapSize.value }}
									>
										<div
											class={"newbie-search-status-group"}
											ref={statusGroupRef}
										>
											{statusElems()}
										</div>
										{topRowFieldColumns.value.length ? (
											<div
												class={"newbie-search-top-fields"}
												style={{ gap: gapSize.value }}
											>
												{renderSearchElems(topRowFieldColumns.value)}
											</div>
										) : null}
										{operationSameRow.value ? renderOperation(true) : null}
									</div>
								) : null}
								{renderSearchElems(primaryFieldColumns.value)}
								{overflowFieldColumns.value.length ? (
									<div
										class={`newbie-search-overflow${state.isFormExpanded ? " is-expanded" : ""}${overflowPhase.value === "expanded" ? " is-settled" : ""}${overflowPhase.value === "collapsed" ? " is-collapsed" : ""}`}
										aria-hidden={!state.isFormExpanded}
										onTransitionend={onOverflowTransitionEnd}
									>
										<div class={"newbie-search-overflow-inner"}>
											<div
												class={"newbie-search-overflow-grid"}
												style={queryStyle.value}
											>
												{renderSearchElems(overflowFieldColumns.value)}
											</div>
										</div>
									</div>
								) : null}
								{!hasStatusRow || !operationSameRow.value
									? renderOperation(false)
									: null}
							</div>
						</div>
					</div>
					{state.expandColumns?.length ? (
						<div class={"newbie-search-expand"}>{expandElems()}</div>
					) : null}
					{state.searchLabels?.length || showRestore.value ? (
						<div class={"newbie-search-label"}>
							<Space
								class={"newbie-search-label-content"}
								wrap={true}
								style={{ marginBottom: 0 }}
							>
								{() => [
									showRestore.value ? (
										<Tag
											color={"orange"}
											style={{
												cursor: "pointer",
												borderStyle: "dashed",
											}}
											onClick={onApplyRestore}
										>
											{() => [
												<HistoryOutlined style={{ marginRight: "4px" }} />,
												useT("search.restore-last"),
											]}
										</Tag>
									) : null,
									...state.searchLabels.filter(Boolean),
								]}
							</Space>
						</div>
					) : null}
					{sortableElem()}
				</div>
			);
		};
	},
});
