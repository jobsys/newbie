import {find, isFunction} from "lodash-es";
import {computed, nextTick, ref, Transition, withModifiers} from "vue";
import {Dropdown, Menu, MenuItem, TypographyText} from "antdv-next";
import {DownOutlined} from "@antdv-next/icons";
import * as Fields from "./index";
import {OnClickOutside} from "@vueuse/components";
import {animate} from "animejs";
import {useT} from "../../../hooks/index.js";

/**
 *
 * @param {SearchItemConfig} item
 * @param {Object} queryForm
 * @param itemState
 * @param {Object} context
 * @return {JSX.Element}
 */
const render = (item, queryForm, itemState, context) => {
	const { searchProvider, props, slots } = context;

	const panelRef = ref(null);

	let field = {};

	if (item.customRender) {
		field = item.customRender({ item, queryForm, context });
	} else {
		switch (item.type) {
			case "number":
				field = Fields.createNumber(item, queryForm, context);
				break;
			case "select":
				field = Fields.createSelect(item, queryForm, context);
				break;
			case "textarea":
				field = Fields.createTextarea(item, queryForm, context);
				break;
			case "date":
				field = Fields.createDate(item, queryForm, context);
				break;
			case "cascade":
				field = Fields.createCascader(item, queryForm, context);
				break;
			case "switch":
				field = Fields.createSwitch(item, queryForm, context);
				break;
			default:
				field = Fields.createInput(item, queryForm, context);
				break;
		}
	}
	if (slots[item.key]) {
		field.Component = slots[item.key]({ item, queryForm, context });
	}

	const isCustom = Boolean(item.customRender || slots[item.key]);
	const { conditions = [], Component, displayValue = "", onComponentOpen = null, collectItem } = field;

	// collectItem 由渲染函数提供，存放在搜索项状态上，保持配置对象为纯数据
	const collect = collectItem || item.collectItem;
	if (collect) {
		itemState.collectItem = collect;
	}

	// Get hidden state from itemState
	const isHidden = computed(() => itemState.hidden === true);

	/**
	 * 选择条件
	 * @param index
	 */
	const onSelectCondition = index => {
		queryForm[item.key].condition = conditions[index].value;
	};

	/**
	 * 关闭面板
	 */
	const onClosePanel = () => {
		if (!itemState.showPanel) {
			return;
		}
		itemState.showPanel = false;
	};

	/**
	 * 打开面板
	 *
	 * onComponentOpen 一般为组件的 focus 事件
	 */
	const onOpenPanel = () => {
		itemState.showPanel = true;
		nextTick(() => {
			if (onComponentOpen) {
				onComponentOpen();
			}
		});
	};

	const animations = {
		onEnter: (el, done) => {
			const inputContainer = el.querySelector(".newbie-search-input-container");
			const condition = el.querySelector(".newbie-search-condition");

			if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
				[inputContainer, condition].forEach(node => {
					if (!node) return;
					node.style.opacity = "1";
					node.style.transform = "translateY(0)";
				});
				done();
				return;
			}

			if (inputContainer) {
				animate(inputContainer, {
					opacity: [0, 1],
					translateY: [4, 0],
					duration: 140,
					ease: "out(3)",
				});
			}
			if (condition) {
				animate(condition, {
					opacity: [0, 1],
					translateY: [4, 0],
					duration: 140,
					delay: 20,
					ease: "out(3)",
				});
			}
			done();
		},
	};

	const conditionText = computed(
		() =>
			find(conditions, { value: queryForm[item.key].condition })?.label ||
			useT("search.equal")
	);

	const conditionMaskText = computed(
		() =>
			find(conditions, { value: queryForm[item.key].condition })?.label ||
			useT("search.equal")
	);

	// 为空 / 不为空不消耗值，mask 里不要再残留上一次输入的内容
	const maskValue = computed(() => {
		const condition = queryForm[item.key].condition;
		if (condition === "null" || condition === "notNull") return null;
		return displayValue?.value;
	});

	return (
		<OnClickOutside key={item.key} onTrigger={onClosePanel}>
			<div
				class={`newbie-search-item ${isHidden.value ? "hidden" : ""} ${searchProvider.maskClass || ""}`}
			>
				<div class={"newbie-search-mask"} onClick={onOpenPanel}>
					<div class={"newbie-search-mask-title"}>
						<span class={"newbie-search-mask-title-text"}>{item.title}</span>
						{queryForm[item.key].condition !== "equal" ? (
							<span class={"newbie-search-mask-condition"}>
								{conditionMaskText.value}
							</span>
						) : null}
					</div>
					<div class={"newbie-search-mask-content"}>
						<div class={"newbie-search-mask-value"}>{maskValue.value}</div>
					</div>
				</div>
				<Transition css={false} onEnter={animations.onEnter}>
					{itemState.showPanel ? (
						<div
							class={`newbie-search-popup-panel${isCustom ? " is-custom" : ""}`}
							ref={panelRef}
						>
							<div class={"newbie-search-condition"}>
								<span class={"newbie-search-condition-title"}>
									{useT("common.search")}{" "}
									<TypographyText code={true}>
										{{ default: () => item.title }}
									</TypographyText>
								</span>
								{props.disableConditions || item.disableConditions ? null : (
									<Dropdown
										trigger={["click"]}
										getPopupContainer={() => panelRef.value}
									>
										{{
											default: () => (
												// 用 span 而不是 a：a 会继承链接色，换主题后仍是固定蓝色
												<span
													class={"newbie-search-condition-dropdown-link"}
													onClick={withModifiers(() => {}, ["prevent"])}
												>
													{conditionText.value}{" "}
													<DownOutlined></DownOutlined>
												</span>
											),
											popupRender: () => (
												<Menu>
													{{
														default: () =>
															conditions.map((condition, index) => (
																<MenuItem key={condition.value}>
																	{{
																		default: () => (
																			<span
																				class={
																					condition.value === queryForm[item.key].condition
																						? "newbie-search-condition-option is-active"
																						: "newbie-search-condition-option"
																				}
																				onClick={() =>
																					onSelectCondition(
																						index
																					)
																				}
																			>
																				{condition.label}
																			</span>
																		),
																	}}
																</MenuItem>
															)),
													}}
												</Menu>
											),
										}}
									</Dropdown>
								)}
							</div>
							<div class={"newbie-search-input-container"}>
								{isFunction(Component) ? Component() : Component}
							</div>
						</div>
					) : null}
				</Transition>
			</div>
		</OnClickOutside>
	);
};

export default render;
