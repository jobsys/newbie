import { computed, defineComponent, reactive, ref, watch } from "vue";
import { Progress, Result, Steps, message } from "antdv-next";
import { cloneDeep, isArray, isFunction } from "lodash-es";
import NewbieButton from "../button/NewbieButton.jsx";
import NewbieForm from "../form/NewbieForm.jsx";
import { normalizeFormConfig } from "../form/utils/normalize-form-config.js";
import { useFetch, useProcessStatusSuccess } from "../../hooks/index.js";
import { useLocale } from "../../hooks/i18n.js";
import { useMergedProps } from "../../hooks/useMergedProps.js";
import { genPixel } from "../../utils/style.js";
import { surveyDefaults } from "./config.js";
import "./index.less";

/**
 * 按题目的 `break` 属性将题目列表拆分为章节，不修改调用方传入的题目对象
 *
 * @param {Array} questions 题目列表
 * @param {Object} [options]
 * @param {boolean} [options.showQuestionNumber=false] 是否自动为题目标题添加全局 1-based 序号
 * @return {Array<{ title: string, items: Array }>}
 */
export function splitQuestionsIntoChapters(questions, options = {}) {
	if (!isArray(questions) || !questions.length) {
		return [];
	}

	const showQuestionNumber = Boolean(options?.showQuestionNumber);
	const chapters = [];
	let current = { title: "", items: [] };

	questions.forEach((item, index) => {
		const hasBreak = Boolean(item.break);
		if (hasBreak && (current.items.length > 0 || index > 0)) {
			if (current.items.length > 0) {
				chapters.push(current);
			}
			current = {
				title: typeof item.break === "string" ? item.break : "",
				items: [],
			};
		} else if (hasBreak && index === 0 && typeof item.break === "string") {
			current.title = item.break;
		}

		const { break: _ignored, ...cleanItem } = item;
		const normalizedItem =
			showQuestionNumber && cleanItem.title
				? { ...cleanItem, title: `${index + 1}. ${cleanItem.title}` }
				: cleanItem;
		current.items.push(normalizedItem);
	});

	if (current.items.length > 0) {
		chapters.push(current);
	}

	return chapters;
}

/**
 * 解析起始章节索引（传入 1-based 章节号，0 表示从第 1 章开始）
 *
 * @param {number} startChapter
 * @param {number} chapterCount
 * @return {number}
 */
export function resolveStartChapterIndex(startChapter, chapterCount) {
	if (chapterCount <= 0 || !startChapter || startChapter <= 0) {
		return 0;
	}
	return Math.max(0, Math.min(startChapter - 1, chapterCount - 1));
}

/**
 * 收集章节包含的字段 key
 */
function getChapterKeys(chapter) {
	const keys = new Set();
	for (const item of chapter?.items || []) {
		if (item.type === "combiner" && isArray(item.children)) {
			for (const child of item.children) {
				if (child.key) keys.add(child.key);
				if (isArray(child.rangeKeys)) {
					child.rangeKeys.forEach(rk => rk && keys.add(rk));
				}
			}
		} else {
			if (item.key) keys.add(item.key);
			if (isArray(item.rangeKeys)) {
				item.rangeKeys.forEach(rk => rk && keys.add(rk));
			}
		}
	}
	return keys;
}

/**
 * 收集当前章节所需读取的数据（包含条件逻辑引用的关联字段）
 */
function pickChapterData(source, chapter, logicRules = []) {
	const keys = getChapterKeys(chapter);
	for (const rule of logicRules) {
		for (const cond of rule.conditions || []) {
			if (cond.field) {
				keys.add(cond.field);
			}
		}
	}
	const result = {};
	for (const key of keys) {
		if (Object.prototype.hasOwnProperty.call(source, key)) {
			result[key] = cloneDeep(source[key]);
		}
	}
	return result;
}

/**
 * 仅提取属于当前章节题目的答案，避免跨章节或逻辑辅助字段污染章节提交载荷
 */
function pickChapterAnswers(source, chapter) {
	const keys = getChapterKeys(chapter);
	const result = {};
	if (!source || typeof source !== "object") {
		return result;
	}
	for (const key of keys) {
		if (Object.prototype.hasOwnProperty.call(source, key)) {
			result[key] = cloneDeep(source[key]);
		}
	}
	return result;
}

/**
 * 问卷调查组件（PC 版）
 *
 * 基于 `NewbieForm` 与 `antdv-next` `Progress` / `Steps` / `Result` 封装的分章节问卷组件，
 * 支持开场页、自动按 `break` 拆章、进度条与步骤导航、章节校验门禁、整卷/逐章提交与结束页。
 */
export default defineComponent({
	name: "NewbieSurvey",
	props: {
		/** 问卷标题 */
		title: { type: String, default: "" },

		/** 问卷说明 / 开场白 */
		description: { type: String, default: "" },

		/** 题目列表、返回题目列表的函数，或 `{ fields, logic }` 配置对象（通过 item.break 拆分为多个章节） */
		questions: { type: [Array, Function, Object], default: () => [] },

		/** 初始答卷数据 */
		data: { type: Object, default: () => ({}) },

		/** 是否显示开场页 */
		showIntro: { type: Boolean, default: false },

		/** 提交后是否显示结束页 */
		showFinish: { type: Boolean, default: true },

		/** 结束页是否显示完成按钮 */
		showFinishButton: { type: Boolean, default: true },

		/** 问卷提交接口 URL（不传时直接触发 submit / success 事件） */
		submitUrl: { type: String, default: "" },

		/** 提交前拦截/转换回调，返回 false 阻止提交，返回对象则替换提交载荷 */
		beforeSubmit: { type: Function, default: null },

		/** 是否只读 */
		readonly: { type: Boolean, default: false },

		/** 是否禁用 */
		disabled: { type: Boolean, default: false },

		/** 透传给章节 NewbieForm 的附加属性 */
		formProps: { type: Object, default: () => ({}) },

		/** 问卷标识（传入后提交载荷自动包装为 `{ slug, answers }`） */
		slug: { type: [Number, String], default: "" },

		/** 起始章节（从 1 开始，如续填上次完成章节；0 表示从第 1 章开始） */
		startChapter: { type: Number, default: 0 },

		/* 以下为支持 NewbieProvider 全局覆盖的配置项（默认值见 config.js） */

		/** 是否显示顶部进度条 */
		showProgress: { type: Boolean, default: undefined },

		/** 是否显示页码指示（第 X / N 页） */
		showStepIndicator: { type: Boolean, default: undefined },

		/** 多章节时是否显示步骤导航条 */
		showSteps: { type: Boolean, default: undefined },

		/** 开场页开始按钮文案 */
		startButtonText: { type: String, default: undefined },

		/** 上一页按钮文案 */
		prevButtonText: { type: String, default: undefined },

		/** 下一页按钮文案 */
		nextButtonText: { type: String, default: undefined },

		/** 提交问卷按钮文案 */
		submitButtonText: { type: String, default: undefined },

		/** 结束页标题 */
		finishTitle: { type: String, default: undefined },

		/** 结束页描述 */
		finishDescription: { type: String, default: undefined },

		/** 提交模式：`"final"` 仅最后一章统一提交，`"chapter"` 每章独立提交 */
		submitMode: { type: String, default: undefined },

		/** 是否自动为题目标题添加全局序号 */
		showQuestionNumber: { type: Boolean, default: undefined },

		/** 结束页完成按钮文案 */
		finishButtonText: { type: String, default: undefined },

		/** 是否使用卡片容器包裹 */
		cardWrapper: { type: Boolean, default: undefined },

		/** 问卷容器最大宽度（数字按 px 处理，空字符串或 0 表示不限制） */
		maxWidth: { type: [Number, String], default: undefined },
	},
	emits: [
		"start",
		"step-change",
		"submit",
		"success",
		"chapter-submit",
		"chapter-success",
		"finish",
	],
	setup(rawProps, { emit, expose, slots }) {
		const props = useMergedProps(rawProps, "survey", surveyDefaults);
		const { t } = useLocale();

		const surveyRef = ref(null);
		const chapterFormRef = ref(null);
		const submitFetcher = reactive({ loading: false });

		const phase = ref(props.showIntro ? "intro" : "answering");
		const currentChapterIndex = ref(0);
		const resetTick = ref(0);
		const answers = reactive(cloneDeep(props.data || {}));
		const chapterData = ref({});

		const resolvedFormConfig = computed(() => {
			const raw = isFunction(props.questions) ? props.questions() : props.questions;
			return normalizeFormConfig(raw);
		});

		const chapters = computed(() =>
			splitQuestionsIntoChapters(resolvedFormConfig.value.fields, {
				showQuestionNumber: props.showQuestionNumber,
			})
		);

		const totalChapters = computed(() => Math.max(1, chapters.value.length));
		const currentChapter = computed(
			() => chapters.value[currentChapterIndex.value] || { title: "", items: [] }
		);

		const refreshChapterData = () => {
			chapterData.value = pickChapterData(
				answers,
				currentChapter.value,
				resolvedFormConfig.value.logic.rules
			);
		};

		watch(
			() => props.data,
			nextVal => {
				Object.assign(answers, cloneDeep(nextVal || {}));
				refreshChapterData();
			},
			{ deep: true }
		);

		watch(
			[() => props.startChapter, () => chapters.value.length],
			([startChapter, chapterCount], prev) => {
				const prevStartChapter = prev ? prev[0] : undefined;
				if (chapterCount <= 0) {
					currentChapterIndex.value = 0;
					refreshChapterData();
					return;
				}
				if (startChapter !== prevStartChapter || currentChapterIndex.value === 0) {
					currentChapterIndex.value = resolveStartChapterIndex(startChapter, chapterCount);
				} else if (currentChapterIndex.value >= chapterCount) {
					currentChapterIndex.value = chapterCount - 1;
				}
				refreshChapterData();
			},
			{ immediate: true }
		);

		const progressPercent = computed(() => {
			if (phase.value === "finished") return 100;
			if (!chapters.value.length) return 0;
			return Math.round(((currentChapterIndex.value + 1) / chapters.value.length) * 100);
		});

		const currentChapterForm = computed(() => {
			const rules = resolvedFormConfig.value.logic.rules;
			if (rules.length) {
				return {
					fields: currentChapter.value.items,
					logic: { rules },
				};
			}
			return currentChapter.value.items;
		});

		const syncChapterAnswers = () => {
			const formVal = chapterFormRef.value?.getFormStandalone?.();
			const chapterAnswers = pickChapterAnswers(formVal, currentChapter.value);
			Object.assign(answers, chapterAnswers);
			return chapterAnswers;
		};

		const validateCurrentChapter = async () => {
			try {
				const valid = await chapterFormRef.value?.validate?.();
				if (valid === false) {
					message.error(t("survey.validate-error"));
					return false;
				}
				return true;
			} catch {
				message.error(t("survey.validate-error"));
				return false;
			}
		};

		const buildSubmitPayload = async sourceAnswers => {
			const hasSlug = props.slug !== "" && props.slug !== null && props.slug !== undefined;
			const base = hasSlug
				? { slug: props.slug, answers: cloneDeep(sourceAnswers) }
				: cloneDeep(sourceAnswers);

			if (isFunction(props.beforeSubmit)) {
				const hooked = await props.beforeSubmit(base);
				if (hooked === false) return null;
				if (hooked && typeof hooked === "object") {
					return hooked;
				}
			}
			return base;
		};

		const scrollIntoViewIfNeeded = () => {
			const el = surveyRef.value;
			if (
				!el ||
				typeof el.getBoundingClientRect !== "function" ||
				typeof el.scrollIntoView !== "function"
			) {
				return;
			}
			const rect = el.getBoundingClientRect();
			if (rect.top < 0) {
				el.scrollIntoView({ behavior: "smooth", block: "start" });
			}
		};

		const start = () => {
			phase.value = "answering";
			currentChapterIndex.value = resolveStartChapterIndex(
				props.startChapter,
				chapters.value.length
			);
			refreshChapterData();
			emit("start");
		};

		const goTo = index => {
			const maxIndex = Math.max(0, chapters.value.length - 1);
			const bounded = Math.max(0, Math.min(index, maxIndex));
			currentChapterIndex.value = bounded;
			refreshChapterData();
			emit("step-change", {
				current: bounded,
				total: chapters.value.length,
				chapter: chapters.value[bounded],
			});
			scrollIntoViewIfNeeded();
		};

		const prev = () => {
			if (!props.readonly) {
				syncChapterAnswers();
			}
			if (currentChapterIndex.value > 0) {
				goTo(currentChapterIndex.value - 1);
			}
		};

		const next = async () => {
			if (props.readonly) {
				if (currentChapterIndex.value < chapters.value.length - 1) {
					goTo(currentChapterIndex.value + 1);
				}
				return;
			}

			const valid = await validateCurrentChapter();
			if (!valid) return;

			const chapterVal = syncChapterAnswers();

			if (props.submitMode === "chapter") {
				const payload = await buildSubmitPayload(chapterVal);
				if (payload === null) return;

				const chapterIndex = currentChapterIndex.value;
				emit("chapter-submit", { chapterIndex, payload });

				if (props.submitUrl) {
					try {
						const res = await useFetch(submitFetcher).post(props.submitUrl, payload);
						useProcessStatusSuccess(res, () => {
							emit("chapter-success", { chapterIndex, response: res });
							if (currentChapterIndex.value < chapters.value.length - 1) {
								goTo(currentChapterIndex.value + 1);
							}
						});
					} catch {
						message.error(t("survey.submit-error"));
					}
				} else {
					emit("chapter-success", { chapterIndex, response: payload });
					if (currentChapterIndex.value < chapters.value.length - 1) {
						goTo(currentChapterIndex.value + 1);
					}
				}
				return;
			}

			if (currentChapterIndex.value < chapters.value.length - 1) {
				goTo(currentChapterIndex.value + 1);
			}
		};

		const submit = async () => {
			const valid = await validateCurrentChapter();
			if (!valid) return;

			const chapterVal = syncChapterAnswers();
			const source = props.submitMode === "chapter" ? chapterVal : answers;
			const payload = await buildSubmitPayload(source);
			if (payload === null) return;

			emit("submit", payload);

			if (props.submitUrl) {
				try {
					const res = await useFetch(submitFetcher).post(props.submitUrl, payload);
					useProcessStatusSuccess(res, () => {
						if (props.showFinish) {
							phase.value = "finished";
						}
						emit("success", res);
					});
				} catch {
					message.error(t("survey.submit-error"));
				}
			} else {
				if (props.showFinish) {
					phase.value = "finished";
				}
				emit("success", payload);
			}
		};

		const onFinish = () => {
			emit("finish");
		};

		const reset = () => {
			for (const k of Object.keys(answers)) {
				delete answers[k];
			}
			Object.assign(answers, cloneDeep(props.data || {}));
			currentChapterIndex.value = resolveStartChapterIndex(
				props.startChapter,
				chapters.value.length
			);
			resetTick.value += 1;
			refreshChapterData();
			phase.value = props.showIntro ? "intro" : "answering";
		};

		const getAnswers = () => {
			if (phase.value === "answering" && chapterFormRef.value) {
				syncChapterAnswers();
			}
			return cloneDeep(answers);
		};

		const onStepClick = index => {
			if (index === currentChapterIndex.value) return;
			if (!props.readonly) {
				if (props.disabled || props.submitMode === "chapter" || index >= currentChapterIndex.value) {
					return;
				}
				syncChapterAnswers();
			}
			goTo(index);
		};

		expose({
			start,
			prev,
			next,
			goTo,
			submit,
			reset,
			getAnswers,
			phase,
			currentChapterIndex,
			totalChapters,
		});

		const containerStyle = computed(() =>
			props.maxWidth ? { maxWidth: genPixel(props.maxWidth) } : undefined
		);

		return () => {
			const isLast = currentChapterIndex.value >= chapters.value.length - 1;
			const rootClass = [
				"newbie-survey",
				props.cardWrapper ? "newbie-survey--card" : "newbie-survey--plain",
			];

			if (phase.value === "intro") {
				return (
					<div ref={surveyRef} class={[...rootClass, "newbie-survey--intro"]} style={containerStyle.value}>
						<div class="newbie-survey__card newbie-survey__intro-card">
							{slots.intro ? (
								slots.intro({ start })
							) : (
								<>
									{props.title && <h2 class="newbie-survey__intro-title">{props.title}</h2>}
									{props.description && (
										<p class="newbie-survey__intro-desc">{props.description}</p>
									)}
								</>
							)}
							<div class="newbie-survey__intro-action">
								<NewbieButton type="primary" size="large" onClick={start}>
									{{ default: () => props.startButtonText || t("survey.start-button") }}
								</NewbieButton>
							</div>
						</div>
					</div>
				);
			}

			if (phase.value === "finished") {
				return (
					<div
						ref={surveyRef}
						class={[...rootClass, "newbie-survey--finished"]}
						style={containerStyle.value}
					>
						<div class="newbie-survey__card newbie-survey__finish-card">
							{slots.finish ? (
								slots.finish({
									reset,
									finish: onFinish,
									answers: cloneDeep(answers),
								})
							) : (
								<Result
									status="success"
									title={props.finishTitle || t("survey.finish-title")}
									subTitle={props.finishDescription || t("survey.finish-description")}
								>
									{{
										extra: () =>
											props.showFinishButton ? (
												<div class="newbie-survey__finish-action">
													<NewbieButton type="primary" onClick={onFinish}>
														{{
															default: () => props.finishButtonText || t("survey.finish-button"),
														}}
													</NewbieButton>
												</div>
											) : null,
									}}
								</Result>
							)}
						</div>
					</div>
				);
			}

			const showMultiSteps = props.showSteps && chapters.value.length > 1;
			const showHeader =
				props.title ||
				props.showProgress ||
				props.showStepIndicator ||
				showMultiSteps ||
				currentChapter.value.title;

			const { formProps: innerFormProps = {}, ...restWrapperFormProps } = props.formProps || {};
			const mergedInnerFormProps = {
				layout: "vertical",
				...(innerFormProps.layout && innerFormProps.layout !== "vertical"
					? {}
					: { labelCol: { span: 24 }, wrapperCol: { span: 24 } }),
				...innerFormProps,
			};

			const forwardedSlots = {};
			Object.keys(slots).forEach(name => {
				if (name !== "intro" && name !== "finish") {
					forwardedSlots[name] = slots[name];
				}
			});

			const showActions = !props.readonly || chapters.value.length > 1;

			return (
				<div ref={surveyRef} class={rootClass} style={containerStyle.value}>
					<div class="newbie-survey__card">
						{showHeader && (
							<div class="newbie-survey__header">
								{(props.title || props.showStepIndicator) && (
									<div class="newbie-survey__header-top">
										{props.title ? (
											<h2 class="newbie-survey__title">{props.title}</h2>
										) : (
											<span />
										)}
										{props.showStepIndicator && (
											<span class="newbie-survey__step">
												{t("survey.step-indicator", {
													current: currentChapterIndex.value + 1,
													total: totalChapters.value,
												})}
											</span>
										)}
									</div>
								)}

								{props.showProgress && (
									<Progress
										class="newbie-survey__progress"
										percent={progressPercent.value}
										showInfo={false}
										size="small"
									/>
								)}

								{showMultiSteps && (
									<Steps
										class="newbie-survey__steps"
										size="small"
										current={currentChapterIndex.value}
										items={chapters.value.map((chapter, index) => ({
											title:
												chapter.title ||
												t("survey.chapter-default", { index: index + 1 }),
											disabled:
												!props.readonly &&
												(props.disabled ||
													props.submitMode === "chapter" ||
													index >= currentChapterIndex.value),
										}))}
										onChange={onStepClick}
									/>
								)}

								{currentChapter.value.title && (
									<div class="newbie-survey__chapter-title">
										{currentChapter.value.title}
									</div>
								)}
							</div>
						)}

						<div class="newbie-survey__body">
							<NewbieForm
								key={`${currentChapterIndex.value}-${resetTick.value}`}
								ref={chapterFormRef}
								cardWrapper={false}
								hideButtons={true}
								form={currentChapterForm.value}
								data={chapterData.value}
								readonly={props.readonly}
								disabled={props.disabled}
								{...restWrapperFormProps}
								formProps={mergedInnerFormProps}
							>
								{forwardedSlots}
							</NewbieForm>
						</div>

						{showActions && (
							<div class="newbie-survey__actions">
								{currentChapterIndex.value > 0 && (
									<NewbieButton type="default" onClick={prev}>
										{{ default: () => props.prevButtonText || t("survey.prev-button") }}
									</NewbieButton>
								)}

								{!isLast ? (
									<NewbieButton
										type="primary"
										fetcher={
											props.submitMode === "chapter" && !props.readonly
												? submitFetcher
												: undefined
										}
										disabled={!props.readonly && props.disabled}
										onClick={next}
									>
										{{ default: () => props.nextButtonText || t("survey.next-button") }}
									</NewbieButton>
								) : (
									!props.readonly && (
										<NewbieButton
											type="primary"
											fetcher={submitFetcher}
											disabled={props.disabled}
											onClick={submit}
										>
											{{
												default: () =>
													props.submitButtonText || t("survey.submit-button"),
											}}
										</NewbieButton>
									)
								)}
							</div>
						)}
					</div>
				</div>
			);
		};
	},
});
