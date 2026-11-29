import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { NewbieForm } from "../../components/form";
import { NewbieProvider } from "../../components/provider";
import {
	NewbieSurvey,
	resolveStartChapterIndex,
	splitQuestionsIntoChapters,
	surveyDefaults,
} from "../../components/survey";
import { getFetchInstance, setFetchInstance } from "../../hooks/network.js";

const wrappers = [];
const track = wrapper => {
	wrappers.push(wrapper);
	return wrapper;
};

afterEach(() => {
	wrappers.forEach(w => w.unmount());
	wrappers.length = 0;
	document.body.innerHTML = "";
	vi.restoreAllMocks();
});

describe("Matrix form items in NewbieForm", () => {
	it("renders matrix-radio, matrix-scale (with top-level level), and matrix-checkbox and validates required rows", async () => {
		const formRef = ref(null);
		const items = [
			{
				key: "mr",
				title: "矩阵单选",
				type: "matrix-radio",
				required: true,
				rows: ["项目A", "项目B"],
				options: ["差", "良", "优"],
			},
			{
				key: "ms",
				title: "矩阵量表",
				type: "matrix-scale",
				required: true,
				rows: ["清晰度"],
				level: 6,
			},
			{
				key: "mc",
				title: "矩阵多选",
				type: "matrix-checkbox",
				required: true,
				rows: ["渠道"],
				options: ["线上", "线下"],
			},
		];

		const wrapper = track(
			mount({
				setup() {
					return () => (
						<NewbieForm
							ref={formRef}
							cardWrapper={false}
							hideButtons={true}
							form={items}
						/>
					);
				},
			})
		);

		await nextTick();
		expect(wrapper.findAll(".ant-table").length).toBe(3);
		expect(wrapper.text()).toContain("项目A");
		expect(wrapper.text()).toContain("项目B");
		expect(wrapper.text()).toContain("6");

		// Missing required rows -> validate should reject
		let rejected = false;
		try {
			await formRef.value.validate();
		} catch {
			rejected = true;
		}
		expect(rejected).toBe(true);

		formRef.value.setForm({
			mr: { 项目A: "优", 项目B: "良" },
			ms: { 清晰度: 4 },
			mc: { 渠道: ["线上", "线下"] },
		});
		await nextTick();

		await expect(formRef.value.validate()).resolves.toBeDefined();
	});
});

describe("NewbieSurvey helpers", () => {
	it("splits questions into chapters on break without mutating input items", () => {
		const input = [
			{ key: "q1", title: "Q1", break: "第一章" },
			{ key: "q2", title: "Q2" },
			{ key: "q3", title: "Q3", break: "第二章" },
			{ key: "q4", title: "Q4", break: true },
		];
		const chapters = splitQuestionsIntoChapters(input);

		expect(chapters).toHaveLength(3);
		expect(chapters[0].title).toBe("第一章");
		expect(chapters[0].items.map(i => i.key)).toEqual(["q1", "q2"]);
		expect(chapters[1].title).toBe("第二章");
		expect(chapters[1].items.map(i => i.key)).toEqual(["q3"]);
		expect(chapters[2].title).toBe("");
		expect(chapters[2].items.map(i => i.key)).toEqual(["q4"]);

		// Does not mutate caller objects
		expect(input[0].break).toBe("第一章");
		expect(chapters[0].items[0]).not.toHaveProperty("break");
	});

	it("adds global 1-based question numbers across chapters when showQuestionNumber is true", () => {
		const chapters = splitQuestionsIntoChapters(
			[
				{ key: "q1", title: "Q1", break: "第一章" },
				{ key: "q2", title: "Q2" },
				{ key: "q3", title: "Q3", break: "第二章" },
				{ key: "plain", type: "html", defaultValue: "<p>hint</p>" },
			],
			{ showQuestionNumber: true }
		);

		expect(chapters[0].items.map(i => i.title)).toEqual(["1. Q1", "2. Q2"]);
		expect(chapters[1].items.map(i => i.title)).toEqual(["3. Q3", undefined]);
	});

	it("resolves 1-based startChapter index safely", () => {
		expect(resolveStartChapterIndex(0, 3)).toBe(0);
		expect(resolveStartChapterIndex(-1, 3)).toBe(0);
		expect(resolveStartChapterIndex(2, 3)).toBe(1);
		expect(resolveStartChapterIndex(99, 3)).toBe(2);
		expect(resolveStartChapterIndex(2, 0)).toBe(0);
	});
});

describe("NewbieSurvey component", () => {
	it("every surveyDefaults key has default: undefined on NewbieSurvey.props (F-031)", () => {
		for (const key of Object.keys(surveyDefaults)) {
			expect(NewbieSurvey.props[key], `missing prop ${key}`).toBeDefined();
			expect(
				NewbieSurvey.props[key].default,
				`${key} must default to undefined for NewbieProvider`
			).toBeUndefined();
		}
	});

	it("walks through intro -> chapters -> validation gate -> prev preserves answers -> submit -> finished and respects NewbieProvider", async () => {
		const onStart = vi.fn();
		const onStepChange = vi.fn();
		const onSuccess = vi.fn();

		const wrapper = track(
			mount({
				setup() {
					return () => (
						<NewbieProvider
							config={{
								survey: {
									startButtonText: "立即开始",
									nextButtonText: "下一步自定义",
									finishTitle: "问卷已完成",
								},
							}}
						>
							<NewbieSurvey
								title="满意度调查"
								description="说明文字"
								showIntro={true}
								nextButtonText="继续填写"
								questions={[
									{ key: "name", title: "姓名", required: true, break: "基本信息" },
									{
										key: "score",
										title: "评分",
										type: "matrix-scale",
										rows: ["体验"],
										level: 3,
										break: "体验评价",
									},
								]}
								onStart={onStart}
								onStep-change={onStepChange}
								onSuccess={onSuccess}
							/>
						</NewbieProvider>
					);
				},
			})
		);

		// Intro phase uses Provider startButtonText
		expect(wrapper.text()).toContain("立即开始");
		await wrapper.find(".newbie-survey__intro-action button").trigger("click");
		await nextTick();
		expect(onStart).toHaveBeenCalledTimes(1);

		// Chapter 1 uses instance prop override nextButtonText
		expect(wrapper.text()).toContain("第 1 / 2 页");
		expect(wrapper.text()).toContain("基本信息");
		expect(wrapper.text()).toContain("继续填写");

		// Click next without filling required 'name' -> stays on chapter 1
		await wrapper.find(".newbie-survey__actions button").trigger("click");
		await flushPromises();
		expect(wrapper.text()).toContain("第 1 / 2 页");

		// Fill 'name' and advance to chapter 2
		await wrapper.find("input").setValue("张三");
		await nextTick();
		await wrapper.find(".newbie-survey__actions button").trigger("click");
		await flushPromises();
		expect(wrapper.text()).toContain("第 2 / 2 页");
		expect(wrapper.text()).toContain("体验评价");
		expect(onStepChange).toHaveBeenCalledTimes(1);

		// Go back to chapter 1 via prev -> preserves '张三'
		await wrapper.find(".newbie-survey__actions button").trigger("click");
		await nextTick();
		expect(wrapper.text()).toContain("第 1 / 2 页");
		expect(wrapper.find("input").element.value).toBe("张三");

		// Advance back to chapter 2 and submit
		await wrapper.find(".newbie-survey__actions button").trigger("click");
		await flushPromises();
		const actionBtns = wrapper.findAll(".newbie-survey__actions button");
		await actionBtns[actionBtns.length - 1].trigger("click");
		await flushPromises();

		expect(onSuccess).toHaveBeenCalledTimes(1);
		expect(onSuccess.mock.calls[0][0].name).toBe("张三");
		expect(wrapper.text()).toContain("问卷已完成");
	});

	it("wraps submitted payload with string or numeric 0 slug", async () => {
		const onSubmit = vi.fn();
		const onSuccess = vi.fn();

		const wrapper = track(
			mount({
				setup() {
					return () => (
						<NewbieSurvey
							slug="survey-001"
							showQuestionNumber={true}
							questions={[{ key: "name", title: "姓名", required: true }]}
							onSubmit={onSubmit}
							onSuccess={onSuccess}
						/>
					);
				},
			})
		);

		await nextTick();
		expect(wrapper.text()).toContain("1. 姓名");

		await wrapper.find("input").setValue("李四");
		await nextTick();
		await wrapper.find(".newbie-survey__actions button").trigger("click");
		await flushPromises();

		expect(onSubmit).toHaveBeenCalledWith({
			slug: "survey-001",
			answers: { name: "李四" },
		});
		expect(onSuccess).toHaveBeenCalledWith({
			slug: "survey-001",
			answers: { name: "李四" },
		});

		const zeroSlugSuccess = vi.fn();
		const zeroWrapper = track(
			mount({
				setup() {
					return () => (
						<NewbieSurvey
							slug={0}
							questions={[{ key: "name", title: "姓名", defaultValue: "王五" }]}
							onSuccess={zeroSlugSuccess}
						/>
					);
				},
			})
		);

		await nextTick();
		await zeroWrapper.find(".newbie-survey__actions button").trigger("click");
		await flushPromises();
		expect(zeroSlugSuccess).toHaveBeenCalledWith({
			slug: 0,
			answers: { name: "王五" },
		});
	});

	it("starts from startChapter (1-based) including after clicking start on intro", async () => {
		const wrapper = track(
			mount({
				setup() {
					return () => (
						<NewbieSurvey
							title="续填问卷"
							showIntro={true}
							startChapter={2}
							questions={[
								{ key: "q1", title: "第一题", break: "第一章" },
								{ key: "q2", title: "第二题", break: "第二章" },
								{ key: "q3", title: "第三题", break: "第三章" },
							]}
						/>
					);
				},
			})
		);

		await wrapper.find(".newbie-survey__intro-action button").trigger("click");
		await nextTick();
		expect(wrapper.text()).toContain("第 2 / 3 页");
		expect(wrapper.find(".newbie-survey__chapter-title").text()).toBe("第二章");
	});

	it("supports submitMode='chapter' without leaking prior chapter keys and blocks advance on beforeSubmit=false", async () => {
		const onChapterSubmit = vi.fn();
		const onChapterSuccess = vi.fn();
		const onSuccess = vi.fn();
		const beforeSubmit = vi
			.fn()
			.mockReturnValueOnce(false)
			.mockImplementation(payload => payload);

		const wrapper = track(
			mount({
				setup() {
					return () => (
						<NewbieSurvey
							slug={42}
							submitMode="chapter"
							beforeSubmit={beforeSubmit}
							questions={[
								{ key: "q1", title: "第一题", break: "第一章" },
								{ key: "q2", title: "第二题", break: "第二章" },
							]}
							onChapter-submit={onChapterSubmit}
							onChapter-success={onChapterSuccess}
							onSuccess={onSuccess}
						/>
					);
				},
			})
		);

		await nextTick();
		await wrapper.find("input").setValue("答案1");
		await nextTick();

		// First click blocked by beforeSubmit returning false
		await wrapper.find(".newbie-survey__actions button").trigger("click");
		await flushPromises();
		expect(wrapper.text()).toContain("第 1 / 2 页");
		expect(onChapterSubmit).not.toHaveBeenCalled();

		// Second click proceeds to chapter 2
		await wrapper.find(".newbie-survey__actions button").trigger("click");
		await flushPromises();
		expect(onChapterSubmit).toHaveBeenCalledWith({
			chapterIndex: 0,
			payload: { slug: 42, answers: { q1: "答案1" } },
		});
		expect(onChapterSuccess).toHaveBeenCalledWith({
			chapterIndex: 0,
			response: { slug: 42, answers: { q1: "答案1" } },
		});
		expect(wrapper.text()).toContain("第 2 / 2 页");

		// Fill chapter 2 and submit -> only q2 in chapter payload
		await wrapper.find("input").setValue("答案2");
		await nextTick();
		const actionBtns = wrapper.findAll(".newbie-survey__actions button");
		await actionBtns[actionBtns.length - 1].trigger("click");
		await flushPromises();

		expect(onSuccess).toHaveBeenCalledWith({
			slug: 42,
			answers: { q2: "答案2" },
		});
	});

	it("submits via submitUrl in final and chapter modes and handles errors", async () => {
		const originalInstance = getFetchInstance();
		const post = vi
			.fn()
			.mockResolvedValueOnce({ status: "SUCCESS", result: { saved: "ch1" } })
			.mockRejectedValueOnce(new Error("network"))
			.mockResolvedValueOnce({ status: "SUCCESS", result: { saved: "final" } });
		setFetchInstance({ post });

		try {
			const onChapterSuccess = vi.fn();
			const onSuccess = vi.fn();
			const wrapper = track(
				mount({
					setup() {
						return () => (
							<NewbieSurvey
								submitUrl="/api/survey/submit"
								submitMode="chapter"
								questions={[
									{ key: "q1", title: "第一题", break: "第一章" },
									{ key: "q2", title: "第二题", break: "第二章" },
								]}
								onChapter-success={onChapterSuccess}
								onSuccess={onSuccess}
							/>
						);
					},
				})
			);

			await nextTick();
			await wrapper.find("input").setValue("A1");
			await nextTick();
			await wrapper.find(".newbie-survey__actions button").trigger("click");
			await flushPromises();

			expect(post).toHaveBeenNthCalledWith(1, "/api/survey/submit", { q1: "A1" }, {});
			expect(onChapterSuccess).toHaveBeenCalledWith({
				chapterIndex: 0,
				response: { status: "SUCCESS", result: { saved: "ch1" } },
			});
			expect(wrapper.text()).toContain("第 2 / 2 页");

			// Submit chapter 2 fails first (stays on answering), then succeeds
			await wrapper.find("input").setValue("A2");
			await nextTick();
			const actionBtns = wrapper.findAll(".newbie-survey__actions button");
			await actionBtns[actionBtns.length - 1].trigger("click");
			await flushPromises();
			expect(onSuccess).not.toHaveBeenCalled();
			expect(wrapper.text()).toContain("第 2 / 2 页");

			await actionBtns[actionBtns.length - 1].trigger("click");
			await flushPromises();
			expect(onSuccess).toHaveBeenCalledWith({ status: "SUCCESS", result: { saved: "final" } });
			expect(wrapper.text()).toContain("提交成功");
		} finally {
			setFetchInstance(originalInstance);
		}
	});

	it("renders finish button by default, supports showFinishButton=false, custom slots, reset, getAnswers, readonly navigation, and logic config", async () => {
		const onFinish = vi.fn();
		const surveyRef = ref(null);

		const wrapper = track(
			mount({
				setup() {
					return () => (
						<NewbieSurvey
							ref={surveyRef}
							questions={{
								fields: [
									{ key: "mode", title: "模式", defaultValue: "detail" },
									{ key: "note", title: "补充", required: true },
								],
								logic: {
									rules: [
										{
											targetField: "note",
											action: "show",
											logicGate: "and",
											conditions: [
												{ field: "mode", operator: "equals", value: "detail" },
											],
										},
									],
								},
							}}
							onFinish={onFinish}
						/>
					);
				},
			})
		);

		await nextTick();
		expect(surveyRef.value.getAnswers()).toEqual({ mode: "detail", note: "" });

		// note is visible and required -> blocked until filled
		await wrapper.find(".newbie-survey__actions button").trigger("click");
		await flushPromises();
		expect(wrapper.find(".newbie-survey--finished").exists()).toBe(false);

		const inputs = wrapper.findAll("input");
		await inputs[1].setValue("详情内容");
		await nextTick();
		expect(surveyRef.value.getAnswers()).toEqual({ mode: "detail", note: "详情内容" });

		await wrapper.find(".newbie-survey__actions button").trigger("click");
		await flushPromises();

		const finishBtn = wrapper.find(".newbie-survey__finish-action button");
		expect(finishBtn.exists()).toBe(true);
		expect(finishBtn.text().replace(/\s+/g, "")).toContain("完成");
		await finishBtn.trigger("click");
		expect(onFinish).toHaveBeenCalledTimes(1);

		// Reset returns to answering and clears answers
		surveyRef.value.reset();
		await nextTick();
		expect(wrapper.find(".newbie-survey--finished").exists()).toBe(false);
		expect(surveyRef.value.getAnswers().note).toBe("");

		// showFinishButton=false hides finish button
		const hiddenWrapper = track(
			mount({
				setup() {
					return () => (
						<NewbieSurvey
							showFinishButton={false}
							questions={[{ key: "q1", title: "第一题" }]}
						/>
					);
				},
			})
		);
		await nextTick();
		await hiddenWrapper.find(".newbie-survey__actions button").trigger("click");
		await flushPromises();
		expect(hiddenWrapper.find(".newbie-survey__finish-action").exists()).toBe(false);

		// Custom #intro and #finish slots + readonly multi-chapter navigation without submit button
		const customWrapper = track(
			mount({
				setup() {
					return () => (
						<NewbieSurvey
							showIntro={true}
							readonly={true}
							data={{ q1: "A", q2: "B" }}
							questions={[
								{ key: "q1", title: "第一题", break: "章一" },
								{ key: "q2", title: "第二题", break: "章二" },
							]}
						>
							{{
								intro: () => <div class="custom-intro">自定义开场</div>,
								finish: () => <div class="custom-finish">自定义结束</div>,
							}}
						</NewbieSurvey>
					);
				},
			})
		);

		expect(customWrapper.find(".custom-intro").exists()).toBe(true);
		await customWrapper.find(".newbie-survey__intro-action button").trigger("click");
		await nextTick();
		expect(customWrapper.text()).toContain("第 1 / 2 页");
		expect(customWrapper.text()).toContain("下一页");

		await customWrapper.find(".newbie-survey__actions button").trigger("click");
		await nextTick();
		expect(customWrapper.text()).toContain("第 2 / 2 页");
		expect(customWrapper.text()).not.toContain("提交问卷");
	});
});
