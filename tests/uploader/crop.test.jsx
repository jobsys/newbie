import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { Upload } from "antdv-next";

const cropperInstances = [];
const mockSetAspectRatio = vi.fn();
const mockRotate = vi.fn();
const mockZoom = vi.fn();
const mockReset = vi.fn();
const mockDestroy = vi.fn();
const mockGetCroppedCanvas = vi.fn();

vi.mock("cropperjs", () => {
	return {
		default: class MockCropper {
			constructor(el, options) {
				this.el = el;
				this.options = options;
				cropperInstances.push(this);
			}
			setAspectRatio = mockSetAspectRatio;
			rotate = mockRotate;
			zoom = mockZoom;
			reset = mockReset;
			destroy = mockDestroy;
			getCroppedCanvas = mockGetCroppedCanvas;
		},
	};
});

import {
	buildCroppedFile,
	isCroppableImage,
	normalizeCropConfig,
	resolveOutputFileName,
} from "../../components/uploader/crop-utils.js";
import NewbieUploader from "../../components/uploader/NewbieUploader.jsx";
import NewbieForm from "../../components/form/NewbieForm.jsx";

const NEWBIE_CONFIG = Symbol.for("jobsys-newbie.config");

const createFile = (name, type = "image/png", size = 1024, uid = undefined) => {
	const file = new File([new Uint8Array(size)], name, { type });
	if (uid !== undefined) {
		file.uid = uid;
	}
	return file;
};

const findModalButton = label =>
	Array.from(document.body.querySelectorAll(".newbie-crop-modal button")).find(
		btn => btn.textContent.replace(/\s+/g, "") === label
	);

describe("crop-utils", () => {
	it("isCroppableImage 过滤非图片、GIF 与 SVG", () => {
		expect(isCroppableImage(createFile("a.png", "image/png"))).toBe(true);
		expect(isCroppableImage(createFile("a.jpg", "image/jpeg"))).toBe(true);
		expect(isCroppableImage(createFile("a.webp", "image/webp"))).toBe(true);
		expect(isCroppableImage(createFile("a.bmp", "image/bmp"))).toBe(true);

		expect(isCroppableImage(createFile("a.gif", "image/gif"))).toBe(false);
		expect(isCroppableImage(createFile("a.svg", "image/svg+xml"))).toBe(false);
		expect(isCroppableImage(createFile("a.pdf", "application/pdf"))).toBe(false);
		expect(isCroppableImage(null)).toBe(false);
	});

	it("normalizeCropConfig 处理 false / true / 固定比例 / 圆形 / 预设切换 / 全局配置", () => {
		expect(normalizeCropConfig(false)).toBeNull();
		expect(normalizeCropConfig(null)).toBeNull();

		const freeCfg = normalizeCropConfig(true);
		expect(freeCfg.aspectRatio).toBeNull();
		expect(freeCfg.aspectRatios.length).toBeGreaterThanOrEqual(4);
		expect(freeCfg.shape).toBe("rect");

		const fixedCfg = normalizeCropConfig({ aspectRatio: 16 / 9 });
		expect(fixedCfg.aspectRatio).toBeCloseTo(16 / 9);
		expect(fixedCfg.aspectRatios).toEqual([]);

		const roundCfg = normalizeCropConfig({ shape: "round" });
		expect(roundCfg.shape).toBe("round");
		expect(roundCfg.aspectRatio).toBe(1);
		expect(roundCfg.aspectRatios).toEqual([]);

		const customPresets = [
			{ label: "Banner", value: 2 },
			{ label: "自由", value: null },
		];
		const presetCfg = normalizeCropConfig({ aspectRatios: customPresets });
		expect(presetCfg.aspectRatios).toEqual(customPresets);
		expect(presetCfg.aspectRatio).toBe(2);

		const hiddenPresetsCfg = normalizeCropConfig({ aspectRatios: false });
		expect(hiddenPresetsCfg.aspectRatios).toEqual([]);

		const mergedGlobal = normalizeCropConfig(
			{ outputWidth: 500 },
			{ quality: 0.8, modalWidth: 720 }
		);
		expect(mergedGlobal.quality).toBe(0.8);
		expect(mergedGlobal.modalWidth).toBe(720);
		expect(mergedGlobal.outputWidth).toBe(500);

		const globalRatioPreserved = normalizeCropConfig(true, {
			aspectRatio: 16 / 9,
			shape: "round",
		});
		expect(globalRatioPreserved.aspectRatio).toBeCloseTo(16 / 9);
		expect(globalRatioPreserved.shape).toBe("round");
	});

	it("resolveOutputFileName 根据 outputType 替换后缀", () => {
		expect(resolveOutputFileName("photo.png", "image/jpeg")).toBe("photo.jpg");
		expect(resolveOutputFileName("photo.jpeg", "image/jpeg")).toBe("photo.jpeg");
		expect(resolveOutputFileName("photo.jpg", "image/webp")).toBe("photo.webp");
		expect(resolveOutputFileName("avatar", "image/png")).toBe("avatar.png");
		expect(resolveOutputFileName("photo.png", "")).toBe("photo.png");
	});

	it("buildCroppedFile 包装 File 并保留 uid", () => {
		const original = createFile("origin.png", "image/png", 100, "uid-123");
		const blob = new Blob(["cropped-data"], { type: "image/jpeg" });
		const result = buildCroppedFile(blob, original, "image/jpeg");

		expect(result).toBeInstanceOf(File);
		expect(result.name).toBe("origin.jpg");
		expect(result.type).toBe("image/jpeg");
		expect(result.uid).toBe("uid-123");
	});
});

describe("NewbieUploader 裁剪集成", () => {
	let origCreateObjectURL;
	let origRevokeObjectURL;

	beforeEach(() => {
		cropperInstances.length = 0;
		vi.clearAllMocks();

		origCreateObjectURL = URL.createObjectURL;
		origRevokeObjectURL = URL.revokeObjectURL;
		URL.createObjectURL = vi.fn(() => "blob:mock-preview");
		URL.revokeObjectURL = vi.fn();

		mockGetCroppedCanvas.mockReturnValue({
			toBlob: (cb, type) => {
				cb(new Blob(["cropped"], { type: type || "image/png" }));
			},
		});
	});

	afterEach(() => {
		URL.createObjectURL = origCreateObjectURL;
		URL.revokeObjectURL = origRevokeObjectURL;
		document.body.innerHTML = "";
	});

	it("确认裁剪后返回裁剪后的 File 并保留 uid", async () => {
		const wrapper = mount(NewbieUploader, {
			attachTo: document.body,
			props: {
				type: "picture-card",
				crop: true,
			},
		});

		const uploadCmp = wrapper.findComponent(Upload);
		const rawFile = createFile("demo.png", "image/png", 1024, "u-1");
		const beforeUploadPromise = uploadCmp.props("beforeUpload")(rawFile, [rawFile]);
		await flushPromises();
		await nextTick();

		// 触发 img onLoad 初始化 Cropper
		const img = document.body.querySelector(".newbie-crop-stage img");
		expect(img).not.toBeNull();
		img.dispatchEvent(new Event("load"));
		await vi.waitFor(() => {
			expect(cropperInstances.length).toBe(1);
		});
		await flushPromises();
		await nextTick();
		expect(cropperInstances[0].options.aspectRatio).toBeNaN();

		// 点击确认按钮
		const confirmBtn = findModalButton("确定");
		expect(confirmBtn).toBeTruthy();
		confirmBtn.click();

		const result = await beforeUploadPromise;
		expect(result).toBeInstanceOf(File);
		expect(result.name).toBe("demo.png");
		expect(result.uid).toBe("u-1");
		expect(result.size).toBe(7); // "cropped"

		wrapper.unmount();
	});

	it("取消裁剪返回 Upload.LIST_IGNORE", async () => {
		const wrapper = mount(NewbieUploader, {
			attachTo: document.body,
			props: {
				type: "picture-card",
				crop: { aspectRatio: 1 },
			},
		});

		const uploadCmp = wrapper.findComponent(Upload);
		const rawFile = createFile("avatar.png", "image/png", 1024, "u-2");
		const beforeUploadPromise = uploadCmp.props("beforeUpload")(rawFile, [rawFile]);
		await flushPromises();
		await nextTick();

		const cancelBtn = findModalButton("取消");
		expect(cancelBtn).toBeTruthy();
		cancelBtn.click();

		const result = await beforeUploadPromise;
		expect(result).toBe(Upload.LIST_IGNORE);

		wrapper.unmount();
	});

	it("点击预设比例按钮调用 setAspectRatio", async () => {
		const wrapper = mount(NewbieUploader, {
			attachTo: document.body,
			props: {
				type: "picture-card",
				crop: {
					aspectRatios: [
						{ label: "自由", value: null },
						{ label: "16:9", value: 16 / 9 },
						{ label: "1:1", value: 1 },
					],
				},
			},
		});

		const uploadCmp = wrapper.findComponent(Upload);
		const rawFile = createFile("banner.png", "image/png", 1024, "u-3");
		const beforeUploadPromise = uploadCmp.props("beforeUpload")(rawFile, [rawFile]);
		await flushPromises();
		await nextTick();

		const img = document.body.querySelector(".newbie-crop-stage img");
		img.dispatchEvent(new Event("load"));
		await flushPromises();
		await nextTick();

		const ratioBtn169 = Array.from(document.body.querySelectorAll(".newbie-crop-ratios button")).find(
			btn => btn.textContent.trim() === "16:9"
		);
		expect(ratioBtn169).toBeTruthy();
		ratioBtn169.click();
		await nextTick();

		expect(mockSetAspectRatio).toHaveBeenCalledWith(16 / 9);

		// 结束队列
		const cancelBtn = findModalButton("取消");
		cancelBtn.click();
		await beforeUploadPromise;

		wrapper.unmount();
	});

	it("GIF / SVG / PDF 自动跳过裁剪", async () => {
		const wrapper = mount(NewbieUploader, {
			attachTo: document.body,
			props: {
				crop: true,
			},
		});

		const uploadCmp = wrapper.findComponent(Upload);
		const files = [
			createFile("anim.gif", "image/gif"),
			createFile("vec.svg", "image/svg+xml"),
			createFile("doc.pdf", "application/pdf"),
		];
		const results = await Promise.all(
			files.map(file => uploadCmp.props("beforeUpload")(file, [file]))
		);
		expect(results).toEqual([true, true, true]);
		expect(cropperInstances.length).toBe(0);

		wrapper.unmount();
	});

	it("多选图片时按队列顺序逐张弹出裁剪框", async () => {
		const wrapper = mount(NewbieUploader, {
			attachTo: document.body,
			props: {
				type: "picture-card",
				maxNum: 3,
				multiple: true,
				crop: true,
			},
		});

		const uploadCmp = wrapper.findComponent(Upload);
		const file1 = createFile("one.png", "image/png", 1024, "q-1");
		const file2 = createFile("two.png", "image/png", 1024, "q-2");

		const p1 = uploadCmp.props("beforeUpload")(file1, [file1, file2]);
		const p2 = uploadCmp.props("beforeUpload")(file2, [file1, file2]);
		await flushPromises();
		await nextTick();

		expect(document.body.querySelector(".ant-modal-title")?.textContent).toContain("1/2");

		let img = document.body.querySelector(".newbie-crop-stage img");
		img.dispatchEvent(new Event("load"));
		await flushPromises();
		await nextTick();

		let confirmBtn = findModalButton("确定");
		confirmBtn.click();
		const res1 = await p1;
		expect(res1.uid).toBe("q-1");

		await flushPromises();
		await nextTick();

		expect(document.body.querySelector(".ant-modal-title")?.textContent).toContain("2/2");

		img = document.body.querySelector(".newbie-crop-stage img");
		img.dispatchEvent(new Event("load"));
		await flushPromises();
		await nextTick();

		confirmBtn = findModalButton("确定");
		confirmBtn.click();
		const res2 = await p2;
		expect(res2.uid).toBe("q-2");

		wrapper.unmount();
	});

	it("NewbieForm 通过 defaultProps.crop 自动透传给 NewbieUploader", async () => {
		const wrapper = mount(NewbieForm, {
			props: {
				form: [
					{
						key: "avatar",
						title: "头像",
						type: "uploader",
						defaultProps: {
							type: "picture-card",
							crop: { aspectRatio: 1, shape: "round" },
						},
					},
				],
			},
			global: {
				provide: {
					[NEWBIE_CONFIG]: {
						uploader: { defaultFileItem: { path: "path", url: "url", name: "name" } },
					},
				},
			},
		});
		await flushPromises();

		const uploader = wrapper.findComponent(NewbieUploader);
		expect(uploader.exists()).toBe(true);
		expect(uploader.props("crop")).toEqual({ aspectRatio: 1, shape: "round" });

		wrapper.unmount();
	});

	it("异步 customBeforeUpload 并发选图时仍严格遵守 maxNum", async () => {
		let releaseFirst;
		const firstGate = new Promise(resolve => {
			releaseFirst = resolve;
		});
		const customBeforeUpload = vi.fn(file =>
			file.uid === "a-1" ? firstGate.then(() => true) : Promise.resolve(true)
		);

		const wrapper = mount(NewbieUploader, {
			attachTo: document.body,
			props: {
				maxNum: 1,
				multiple: true,
				crop: false,
				uploadProps: { beforeUpload: customBeforeUpload },
			},
		});

		const uploadCmp = wrapper.findComponent(Upload);
		const file1 = createFile("first.png", "image/png", 1024, "a-1");
		const file2 = createFile("second.png", "image/png", 1024, "a-2");

		const p1 = uploadCmp.props("beforeUpload")(file1, [file1, file2]);
		const p2 = uploadCmp.props("beforeUpload")(file2, [file1, file2]);

		expect(await p2).toBe(Upload.LIST_IGNORE);
		expect(customBeforeUpload).toHaveBeenCalledTimes(1);

		releaseFirst();
		expect(await p1).toBe(true);

		wrapper.unmount();
	});
});
