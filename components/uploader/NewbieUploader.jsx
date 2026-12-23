import { computed, defineComponent, onBeforeUnmount, onMounted, reactive, watch } from "vue";
import { Image, ImagePreviewGroup, message, Upload } from "antdv-next";
import {every, isArray, isEqual, map, random} from "lodash-es";
import {uploaderDefaults} from "./config.js";
import {readFileItem, toActualNames} from "./utils.js";
import { isCroppableImage, normalizeCropConfig } from "./crop-utils.js";
import CropModal from "./CropModal.jsx";
import {useNewbieConfig} from "../../hooks/useMergedProps.js";
import {STATUS, useFetch, useT} from "../../hooks";
import Resumable from "resumablejs";
import "./index.less";
import {CloudUploadOutlined} from "@antdv-next/icons";
import NewbieButton from "../button/NewbieButton.jsx";
import {useFormItemChange} from "../../utils/form-item-context.js";

/**
 * 上传组件
 *
 * @version 1.0.0
 *
 */
export default defineComponent({
	name: "NewbieUploader",
	props: {
		value: { type: [Object, Array, String], default: () => ({}) },

		/**
		 * 上传文件字段名
		 */
		name: { type: String, default: "file" },

		/**
		 * 设置上传的请求头部，IE10 以上有效
		 */
		headers: { type: Object, default: () => ({}) },

		/**
		 * 接受上传的文件类型, 详见 [input accept Attribute](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/file#accept)
		 */
		accept: { type: String, default: "" },

		/**
		 * 上传列表的内建样式，支持三种基本样式 text/file, picture 和 picture-card
		 *
		 * @values text|file, picture, picture-card
		 */
		type: { type: String, default: "file" },

		/**
		 * 是否禁用
		 */
		disabled: { type: Boolean, default: false },

		/**
		 * 单个文件大小上限，单位为 MB
		 */
		maxSize: { type: Number, default: 20 },

		/**
		 * 上传文件个数上限
		 */
		maxNum: { type: Number, default: 1 },

		/**
		 * 是否支持多选文件
		 */
		multiple: { type: Boolean, default: false },

		/**
		 * 是否使用分块上传
		 */
		multipart: { type: Boolean, default: false },

		/**
		 * 上传文件的服务器地址
		 */
		action: { type: String, default: "" },

		/**
		 * 上传时的附加参数
		 */
		extraData: { type: Object, default: () => ({}) },

		/**
		 * 上传按钮文本
		 */
		uploadText: { type: String, default: "" },

		/**
		 * 上传盘符标志，可以灵活配合后台使用
		 */
		disk: { type: String, default: "" },

		/**
		 * 自定义预览方法
		 */
		preview: { type: Function, default: null },

		/**
		 * 是否开启图片裁剪；传对象可配置固定比例、预设比例、圆形遮罩、输出尺寸等
		 */
		crop: { type: [Boolean, Object], default: false },

		/**
		 * 原生 [Upload](https://www.antdv-next.com/components/upload-cn#props) 配置
		 */
		uploadProps: { type: Object, default: () => ({}) },
	},
	emits: [
		"update:value",

		/**
		 * 上传成功时触发
		 *
		 * @event success
		 * @param {Array} fileList 文件列表
		 *
		 */
		"success",
	],

	setup(props, { emit }) {
		const { STATE_CODE_SUCCESS } = STATUS;

		const triggerFieldChange = useFormItemChange();

		const uploaderConfig = useNewbieConfig("uploader", uploaderDefaults);
		const defaultFileItem = uploaderConfig.value.defaultFileItem;
		const { url: urlKey, path: pathKey, name: nameKey } = defaultFileItem;

		const state = reactive({
			fileList: [],
			previewVisible: false,
			previewCurrent: 0,
			progress: props.multipart
				? {
						strokeColor: {
							"0%": "#108ee9",
							"100%": "#87d068",
						},
						size: 3,
						format: percent => `${parseFloat(percent.toFixed(2))}%`,
					}
				: null,
		});

		const cropState = reactive({
			open: false,
			file: null,
			config: null,
			queueIndex: 0,
			queueTotal: 0,
		});

		const cropQueue = [];
		let activeCropResolve = null;
		let cropBatchTotal = 0;
		let cropBatchProcessed = 0;
		let inFlightBeforeUpload = 0;

		const LIST_IGNORE = Upload.LIST_IGNORE ?? false;

		const openNextCropTask = () => {
			if (activeCropResolve || cropQueue.length === 0) {
				if (!activeCropResolve && cropQueue.length === 0) {
					cropState.open = false;
					cropState.file = null;
					cropState.config = null;
					cropBatchTotal = 0;
					cropBatchProcessed = 0;
				}
				return;
			}

			const nextTask = cropQueue.shift();
			cropBatchProcessed += 1;
			activeCropResolve = nextTask.resolve;
			cropState.file = nextTask.file;
			cropState.config = nextTask.config;
			cropState.queueIndex = cropBatchProcessed;
			cropState.queueTotal = cropBatchTotal;
			cropState.open = true;
		};

		const settleActiveCrop = result => {
			const resolve = activeCropResolve;
			activeCropResolve = null;
			if (resolve) {
				resolve(result);
			}
			openNextCropTask();
		};

		const enqueueCrop = (file, config) =>
			new Promise(resolve => {
				if (!activeCropResolve && cropQueue.length === 0) {
					cropBatchTotal = 0;
					cropBatchProcessed = 0;
				}
				cropBatchTotal += 1;
				cropQueue.push({ file, config, resolve });
				if (activeCropResolve) {
					cropState.queueTotal = cropBatchTotal;
				}
				openNextCropTask();
			});

		const handleCropConfirm = croppedFile => {
			settleActiveCrop({ action: "confirm", file: croppedFile });
		};

		const handleCropSkip = () => {
			settleActiveCrop({ action: "skip", file: cropState.file });
		};

		const handleCropCancel = () => {
			settleActiveCrop({ action: "cancel", file: null });
		};

		onBeforeUnmount(() => {
			if (activeCropResolve) {
				const resolve = activeCropResolve;
				activeCropResolve = null;
				resolve({ action: "cancel", file: null });
			}
			while (cropQueue.length > 0) {
				const task = cropQueue.shift();
				task.resolve({ action: "cancel", file: null });
			}
		});

		const isSingle = computed(() => !props.maxNum || props.maxNum === 1);

		const isOverflow = computed(() => {
			return state.fileList.length >= props.maxNum;
		});

		const isImage = computed(() => {
			return props.type === "picture-card" || props.type === "picture";
		});

		/**
		 * submit 前处理文件列表
		 * @param list
		 * @returns {{[p: string]: *}[]}
		 */
		const processFileList = list => {
			if (!isArray(list)) {
				list = [list];
			}
			const fileList = list
				.filter(item => item.done || !!item[pathKey] || !!item[nameKey])
				.map(item => ({
					// 写侧统一按“标准名 → 实际名”回写，避免改名后字段丢失
					...toActualNames(readFileItem(item, defaultFileItem), defaultFileItem),
					_type: "file",
					_disk: props.disk,
				}));

			return isSingle.value ? fileList[0] || null : fileList;
		};

		/**
		 * 将文件列表处理成符合文件结构的数组
		 * @param {Array|Object} fileList
		 */
		const prepareFileList = fileList => {
			if (!fileList) {
				return [];
			}
			fileList = isArray(fileList) ? fileList : [fileList];

			state.fileList = fileList
				.filter(item => item[urlKey] || item[nameKey] || item[pathKey])
				.map(item => ({
					uid: random(1, 10000000),
					done: true,
					name: item[nameKey] || useT("form.attachment"),
					url: item[urlKey],
					_type: "file",
					...item,
				}));

			//由于初始值可能不符合文件结构，处理后再次触发更新
			emit("update:value", processFileList(state.fileList));
		};

		onMounted(() => {
			// 控制这个组件的渲染时间
			prepareFileList(props.value);
		});

		watch(
			() => props.value,
			fileList => {
				if (fileList && !isArray(fileList)) {
					fileList = [fileList];
				}
				//如果文件列表相同应该避免重复处理
				if (!isEqual(map(fileList, pathKey).toSorted(), map(state.fileList, pathKey).toSorted())) {
					prepareFileList(fileList);
				}
			}
		);

		const handlePreview = file => {
			let url = file[urlKey];

			if (!url) {
				return;
			}

			url = url.toLowerCase();
			if (
				url.includes(".jpg") ||
				url.includes(".jpeg") ||
				url.includes(".png") ||
				url.includes(".gif") ||
				isImage.value
			) {
				state.previewCurrent = state.fileList.findIndex(item => item.uid === file.uid);
				state.previewVisible = true;
			} else if (props.preview) {
				props.preview(file);
			} else if (uploaderConfig.value.defaultPreview) {
				uploaderConfig.value.defaultPreview(file);
			} else {
				location.href = file[urlKey];
			}
		};

		const submitFile = list => {
			let fileList = processFileList(list);

			emit("update:value", fileList);
			emit("success", fileList);

			triggerFieldChange();
		};

		const handleChange = ({ file, fileList }) => {
			fileList = fileList
				.map(item => {
					if (item.status === "done" && item.response) {
						// 后端返回值用标准名，落库时按映射写成实际名
						const result = readFileItem(item.response.result, defaultFileItem);
						if (result.path) {
							item = {
								...item,
								...toActualNames(result, defaultFileItem),
							};
							item.done = true;
						} else {
							item.isRemoved = true;
						}
					} else if (item.status === "error") {
						item.isRemoved = true;
					}
					return item;
				})
				.filter(item => !item.isRemoved);

			if (file.status === "removed") {
				submitFile(fileList);
			} else if (file.status === "done" && file.response?.status !== STATE_CODE_SUCCESS) {
				message.error(file.response?.result || useT("form.upload-fail"));
			} else if (file.status === "error" && file.error) {
				if (file.error.status === 413) {
					message.error(`${file.error.status}: ${useT("form.upload-size-limit")}`);
				} else {
					message.error(file.error.message || useT("form.upload-fail"));
				}
			} else if (!file.status) {
				let index = -1;
				fileList.forEach((item, i) => {
					if (item.uid === file.uid) {
						index = i;
					}
				});
				if (index >= 0) {
					fileList.splice(index, 1);
				}
			}

			//仅当所有的文件状态都为 “done” 才 submitFile, 主要是在多文件上传时不能仅判断当前文件状态
			if (every(fileList, item => item.done)) {
				submitFile(fileList);
			}

			state.fileList = fileList;
		};

		const restUploadProps = computed(() => {
			const { beforeUpload: _ignored, ...rest } = props.uploadProps || {};
			return rest;
		});

		const handleBeforeUpload = async (file, fileList) => {
			if (state.fileList.length + inFlightBeforeUpload >= props.maxNum) {
				message.error(useT("form.upload-num-max", { num: props.maxNum }));
				return LIST_IGNORE;
			}

			inFlightBeforeUpload += 1;
			try {
				let targetFile = file;
				const customBeforeUpload = props.uploadProps?.beforeUpload;
				if (typeof customBeforeUpload === "function") {
					const customResult = await customBeforeUpload(file, fileList);
					if (customResult === false || customResult === Upload.LIST_IGNORE) {
						return customResult;
					}
					if (customResult instanceof Blob) {
						targetFile = customResult;
					}
				}

				const cropConfig = normalizeCropConfig(props.crop, uploaderConfig.value.crop);
				if (cropConfig && isCroppableImage(targetFile)) {
					const result = await enqueueCrop(targetFile, cropConfig);
					if (result.action === "cancel") {
						return LIST_IGNORE;
					}
					if (result.file) {
						targetFile = result.file;
					}
				}

				if (targetFile.size > props.maxSize * 1024 * 1024) {
					message.error(useT("form.upload-size-max", { size: props.maxSize }));
					return LIST_IGNORE;
				}

				return targetFile !== file ? targetFile : true;
			} finally {
				inFlightBeforeUpload -= 1;
			}
		};

		// 普通上传
		const uploadAction = async ({
			action,
			data,
			file,
			filename,
			headers,
			onError,
			onProgress,
			onSuccess,
			withCredentials,
		}) => {
			console.log("Using uploadAction");
			const formData = new FormData();
			if (data) {
				Object.keys(data).forEach(key => {
					formData.append(key, data[key]);
				});
			}
			formData.append(filename, file);
			if (props.disk) {
				formData.append("_disk", props.disk);
			}

			try {
				let res = await useFetch().post(action, formData, {
					withCredentials,
					headers,
					onUploadProgress: ({ total, loaded }) => {
						onProgress({ percent: parseInt(Math.round((loaded / total) * 100).toFixed(2)) }, file);
					},
				});
				onSuccess(res, file);
			} catch (e) {
				onError(e);
			}

			return {
				abort() {
					console.log("upload progress is aborted.");
				},
			};
		};

		// 分块上传
		const multipartUploadAction = async ({
			action,
			data,
			file,
			headers,
			onError,
			onProgress,
			onSuccess,
		}) => {
			data = data || {};
			if (props.disk) {
				data["_disk"] = props.disk;
			}
			const resumable = new Resumable({
				// Use chunk size that is smaller than your maximum limit due a resumable issue
				// https://github.com/23/resumable.js/issues/51
				chunkSize: 1 * 1024 * 1024,
				//https://github.com/23/resumable.js/issues/559#issuecomment-622429803
				forceChunkSize: false,
				simultaneousUploads: 3,
				testChunks: false,
				throttleProgressCallbacks: 1,
				// Get the url from data-url tag
				target: action,
				query: data,
				headers,
			});

			resumable.on("fileAdded", () => {
				// trigger when file picked
				resumable.upload(); // to actually start uploading.
			});

			resumable.on("fileProgress", uploadFile => {
				onProgress({ percent: uploadFile.progress() * 100 });
			});

			resumable.on("fileSuccess", (uploadFile, uploadMessage) => {
				onSuccess(JSON.parse(uploadMessage), uploadFile);
			});

			resumable.on("fileError", uploadMessage => {
				onError(uploadMessage);
			});

			resumable.addFile(file);
		};

		/********** render **********/

		const uploadBtn = () => {
			if (props.disabled) {
				return null;
			}
			if (isImage.value) {
				if (!isOverflow.value) {
					return [
						<CloudUploadOutlined />,
						<div class="newbie-upload-text">{useT("form.upload")}</div>,
					];
				}

				return null;
			} else if (!isImage.value && !isOverflow.value) {
				return [
					<NewbieButton
						label={props.uploadText || useT("form.upload")}
						type="primary"
						icon={<CloudUploadOutlined />}
					></NewbieButton>,
				];
			}
			return null;
		};

		return () => (
			<div class="newbie-uploader">
				<Upload
					v-model={[state.fileList, "fileList"]}
					class={`newbie-upload ${isImage.value ? "is-image" : ""}`}
					name={props.name}
					listType={props.type}
					disabled={props.disabled}
					accept={props.accept}
					action={props.action || uploaderConfig.value.uploadUrl}
					headers={props.headers}
					data={props.extraData}
					multiple={props.multiple}
					progress={state.progress}
					beforeUpload={handleBeforeUpload}
					customRequest={props.multipart ? multipartUploadAction : uploadAction}
					onPreview={handlePreview}
					onChange={handleChange}
					{...restUploadProps.value}
				>
					{uploadBtn()}
				</Upload>
				<CropModal
					open={cropState.open}
					file={cropState.file}
					config={cropState.config || {}}
					queueIndex={cropState.queueIndex}
					queueTotal={cropState.queueTotal}
					onConfirm={handleCropConfirm}
					onCancel={handleCropCancel}
					onSkip={handleCropSkip}
				/>
				<ImagePreviewGroup
					preview={{
						open: state.previewVisible,
						onOpenChange: vis => (state.previewVisible = vis),
						current: state.previewCurrent,
					}}
				>
					{state.fileList.map(item => (
						<Image style={{ display: "none" }} src={item.url}></Image>
					))}
				</ImagePreviewGroup>
			</div>
		);
	},
});
