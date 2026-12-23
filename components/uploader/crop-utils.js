import { useT } from "../../hooks";

const MIME_TO_EXT = {
	"image/jpeg": ".jpg",
	"image/jpg": ".jpg",
	"image/png": ".png",
	"image/webp": ".webp",
	"image/bmp": ".bmp",
};

/**
 * 获取默认预设比例列表
 *
 * @returns {Array<{ label: string, value: number | null }>}
 */
export function getDefaultAspectRatios() {
	return [
		{ label: useT("uploader.crop-free"), value: null },
		{ label: "1:1", value: 1 },
		{ label: "4:3", value: 4 / 3 },
		{ label: "16:9", value: 16 / 9 },
	];
}

/**
 * 判断文件是否为可裁剪的位图图片（跳过 GIF 动图、SVG 和非图片文件）
 *
 * @param {File|Blob} file
 * @returns {boolean}
 */
export function isCroppableImage(file) {
	if (!file || typeof file.type !== "string") {
		return false;
	}
	if (!file.type.startsWith("image/")) {
		return false;
	}
	return file.type !== "image/gif" && file.type !== "image/svg+xml";
}

/**
 * 归一化裁剪配置（合并全局默认配置与实例 crop prop）
 *
 * @param {boolean|Object} cropProp
 * @param {Object} [globalCropConfig]
 * @returns {Object|null} 返回 null 表示关闭裁剪
 */
export function normalizeCropConfig(cropProp, globalCropConfig = {}) {
	if (!cropProp) {
		return null;
	}

	const instanceConfig = typeof cropProp === "object" ? cropProp : {};
	const merged = {
		...(globalCropConfig && typeof globalCropConfig === "object" ? globalCropConfig : {}),
		...instanceConfig,
	};

	const shape = merged.shape === "round" ? "round" : "rect";
	const hasExplicitAspectRatio = Object.prototype.hasOwnProperty.call(instanceConfig, "aspectRatio")
		? instanceConfig.aspectRatio !== undefined
		: Boolean(globalCropConfig && globalCropConfig.aspectRatio !== undefined);

	let aspectRatio = merged.aspectRatio;
	if (shape === "round" && !hasExplicitAspectRatio && !(aspectRatio > 0)) {
		aspectRatio = 1;
	}

	let aspectRatios;
	if (Array.isArray(merged.aspectRatios)) {
		aspectRatios = merged.aspectRatios;
		if (!hasExplicitAspectRatio && aspectRatio === undefined && aspectRatios.length > 0) {
			aspectRatio = aspectRatios[0].value ?? null;
		}
	} else if (merged.aspectRatios === true) {
		aspectRatios = getDefaultAspectRatios();
	} else if (merged.aspectRatios === false) {
		aspectRatios = [];
	} else if (typeof aspectRatio === "number" && aspectRatio > 0) {
		// 显式指定了固定比例时默认隐藏预设切换栏
		aspectRatios = [];
	} else {
		// 自由裁剪模式默认展示预设比例切换栏
		aspectRatios = getDefaultAspectRatios();
	}

	return {
		...merged,
		shape,
		aspectRatio: typeof aspectRatio === "number" && aspectRatio > 0 ? aspectRatio : null,
		aspectRatios,
		quality: typeof merged.quality === "number" ? merged.quality : 0.92,
		outputType: merged.outputType || "",
		rotatable: merged.rotatable !== false,
		zoomable: merged.zoomable !== false,
		skipable: Boolean(merged.skipable),
		modalWidth: merged.modalWidth ?? 640,
		cropperOptions: merged.cropperOptions || {},
	};
}

/**
 * 根据目标输出 MIME 类型解析新的文件名（必要时替换扩展名）
 *
 * @param {string} originalName
 * @param {string} [outputType]
 * @returns {string}
 */
export function resolveOutputFileName(originalName, outputType) {
	const name = originalName || "image";
	const targetExt = outputType ? MIME_TO_EXT[outputType.toLowerCase()] : "";
	if (!targetExt) {
		return name;
	}

	const lastDot = name.lastIndexOf(".");
	if (lastDot <= 0) {
		return `${name}${targetExt}`;
	}

	const currentExt = name.slice(lastDot).toLowerCase();
	if (currentExt === targetExt || (targetExt === ".jpg" && currentExt === ".jpeg")) {
		return name;
	}

	return `${name.slice(0, lastDot)}${targetExt}`;
}

/**
 * 将裁剪后的 Blob 包装为 File，并保留原文件的 uid 以兼容 Upload 状态追踪
 *
 * @param {Blob} blob
 * @param {File} originalFile
 * @param {string} [outputType]
 * @returns {File}
 */
export function buildCroppedFile(blob, originalFile, outputType) {
	const finalType = outputType || blob.type || originalFile?.type || "image/png";
	const finalName = resolveOutputFileName(originalFile?.name, outputType ? finalType : "");
	const croppedFile = new File([blob], finalName, {
		type: finalType,
		lastModified: Date.now(),
	});

	if (originalFile && originalFile.uid !== undefined) {
		croppedFile.uid = originalFile.uid;
	}

	return croppedFile;
}
