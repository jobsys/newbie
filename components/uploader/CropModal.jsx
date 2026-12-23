import { computed, defineComponent, onBeforeUnmount, ref, watch } from "vue";
import { Button, message, Modal, Space, Tooltip } from "antdv-next";
import {
	ReloadOutlined,
	RotateLeftOutlined,
	RotateRightOutlined,
	ZoomInOutlined,
	ZoomOutOutlined,
} from "@antdv-next/icons";
import { useT } from "../../hooks";
import { buildCroppedFile } from "./crop-utils.js";

let cropperLoader = null;
const loadCropper = () => {
	if (!cropperLoader) {
		cropperLoader = Promise.all([
			import("cropperjs"),
			import("cropperjs/dist/cropper.css"),
		])
			.then(([mod]) => mod.default || mod)
			.catch(err => {
				cropperLoader = null;
				throw err;
			});
	}
	return cropperLoader;
};

const isSameRatio = (a, b) => {
	const na = typeof a === "number" && a > 0 ? a : null;
	const nb = typeof b === "number" && b > 0 ? b : null;
	if (na === null && nb === null) {
		return true;
	}
	if (na === null || nb === null) {
		return false;
	}
	return Math.abs(na - nb) < 1e-4;
};

export default defineComponent({
	name: "NewbieCropModal",
	props: {
		open: { type: Boolean, default: false },
		file: { type: Object, default: null },
		config: { type: Object, default: () => ({}) },
		queueIndex: { type: Number, default: 1 },
		queueTotal: { type: Number, default: 1 },
	},
	emits: ["confirm", "cancel", "skip"],

	setup(props, { emit }) {
		const imgRef = ref(null);
		const imageUrl = ref("");
		const activeRatio = ref(null);
		const confirming = ref(false);
		const cropperReady = ref(false);

		let cropperInstance = null;
		let initSeq = 0;

		const destroyCropper = () => {
			initSeq += 1;
			cropperReady.value = false;
			if (cropperInstance) {
				cropperInstance.destroy();
				cropperInstance = null;
			}
		};

		const revokeObjectUrl = () => {
			if (imageUrl.value) {
				URL.revokeObjectURL(imageUrl.value);
				imageUrl.value = "";
			}
		};

		const initCropper = async () => {
			destroyCropper();
			if (!imgRef.value || !props.open) {
				return;
			}
			const seq = initSeq;
			try {
				const Cropper = await loadCropper();
				if (seq !== initSeq || !props.open || !imgRef.value) {
					return;
				}
				const cfg = props.config || {};
				cropperInstance = new Cropper(imgRef.value, {
					viewMode: 1,
					dragMode: "move",
					autoCropArea: 0.85,
					responsive: true,
					background: true,
					rotatable: cfg.rotatable !== false,
					zoomable: cfg.zoomable !== false,
					...cfg.cropperOptions,
					aspectRatio: activeRatio.value && activeRatio.value > 0 ? activeRatio.value : NaN,
				});
				cropperReady.value = true;
			} catch {
				if (seq === initSeq) {
					cropperReady.value = false;
					message.error(useT("uploader.crop-failed"));
				}
			}
		};

		watch(
			[() => props.open, () => props.file],
			([open, file]) => {
				destroyCropper();
				revokeObjectUrl();
				confirming.value = false;

				if (open && file) {
					const ratio = props.config?.aspectRatio;
					activeRatio.value = typeof ratio === "number" && ratio > 0 ? ratio : null;
					imageUrl.value = URL.createObjectURL(file);
				}
			},
			{ immediate: true }
		);

		onBeforeUnmount(() => {
			destroyCropper();
			revokeObjectUrl();
		});

		const modalTitle = computed(() => {
			if (props.config?.modalTitle) {
				return props.config.modalTitle;
			}
			if (props.queueTotal > 1) {
				return useT("uploader.crop-title-progress", {
					current: props.queueIndex,
					total: props.queueTotal,
				});
			}
			return useT("uploader.crop-title");
		});

		const presetRatios = computed(() => {
			const list = props.config?.aspectRatios;
			return Array.isArray(list) ? list : [];
		});

		const handleSelectRatio = value => {
			const normalized = typeof value === "number" && value > 0 ? value : null;
			activeRatio.value = normalized;
			if (cropperInstance) {
				cropperInstance.setAspectRatio(normalized ?? NaN);
			}
		};

		const handleRotate = degree => {
			cropperInstance?.rotate(degree);
		};

		const handleZoom = delta => {
			cropperInstance?.zoom(delta);
		};

		const handleReset = () => {
			if (!cropperInstance) {
				return;
			}
			cropperInstance.reset();
			cropperInstance.setAspectRatio(activeRatio.value ?? NaN);
		};

		const handleCancel = () => {
			emit("cancel");
		};

		const handleSkip = () => {
			emit("skip");
		};

		const handleConfirm = () => {
			if (!cropperInstance || confirming.value) {
				return;
			}

			confirming.value = true;
			const cfg = props.config || {};
			const mimeType = cfg.outputType || props.file?.type || "image/png";
			const canvasOptions = {};

			if (cfg.outputWidth) {
				canvasOptions.width = cfg.outputWidth;
			}
			if (cfg.outputHeight) {
				canvasOptions.height = cfg.outputHeight;
			}
			if (cfg.maxWidth) {
				canvasOptions.maxWidth = cfg.maxWidth;
			}
			if (cfg.maxHeight) {
				canvasOptions.maxHeight = cfg.maxHeight;
			}
			if (mimeType === "image/jpeg") {
				canvasOptions.fillColor = "#fff";
			}

			try {
				const canvas = cropperInstance.getCroppedCanvas(canvasOptions);
				if (!canvas) {
					confirming.value = false;
					message.error(useT("uploader.crop-failed"));
					return;
				}

				canvas.toBlob(
					blob => {
						confirming.value = false;
						if (!blob) {
							message.error(useT("uploader.crop-failed"));
							return;
						}
						const croppedFile = buildCroppedFile(blob, props.file, cfg.outputType);
						emit("confirm", croppedFile);
					},
					mimeType,
					cfg.quality ?? 0.92
				);
			} catch {
				confirming.value = false;
				message.error(useT("uploader.crop-failed"));
			}
		};

		const renderFooter = () => (
			<Space>
				<Button onClick={handleCancel}>{useT("common.cancel")}</Button>
				{props.config?.skipable ? (
					<Button onClick={handleSkip}>{useT("uploader.crop-skip")}</Button>
				) : null}
				<Button
					type="primary"
					loading={confirming.value}
					disabled={!cropperReady.value}
					onClick={handleConfirm}
				>
					{useT("common.confirm")}
				</Button>
			</Space>
		);

		return () => {
			const cfg = props.config || {};
			const isRound = cfg.shape === "round";

			return (
				<Modal
					wrapClassName="newbie-crop-modal"
					open={props.open}
					title={modalTitle.value}
					width={cfg.modalWidth ?? 640}
					maskClosable={false}
					destroyOnHidden
					onCancel={handleCancel}
					footer={renderFooter()}
				>
					<div class={`newbie-crop-stage ${isRound ? "is-round" : ""}`}>
						{imageUrl.value ? (
							<img ref={imgRef} src={imageUrl.value} alt="crop preview" onLoad={initCropper} />
						) : null}
					</div>

					<div class="newbie-crop-toolbar">
						<div class="newbie-crop-ratios">
							{presetRatios.value.length > 0 ? (
								<Space size={[6, 6]} wrap>
									{presetRatios.value.map((ratio, idx) => (
										<Button
											key={`${ratio.label}-${idx}`}
											size="small"
											type={isSameRatio(activeRatio.value, ratio.value) ? "primary" : "default"}
											onClick={() => handleSelectRatio(ratio.value)}
										>
											{ratio.label}
										</Button>
									))}
								</Space>
							) : null}
						</div>

						<Space size={4} class="newbie-crop-actions">
							{cfg.rotatable !== false ? (
								<>
									<Tooltip title={useT("uploader.crop-rotate-left")}>
										<Button
											size="small"
											disabled={!cropperReady.value}
											icon={<RotateLeftOutlined />}
											aria-label={useT("uploader.crop-rotate-left")}
											onClick={() => handleRotate(-90)}
										/>
									</Tooltip>
									<Tooltip title={useT("uploader.crop-rotate-right")}>
										<Button
											size="small"
											disabled={!cropperReady.value}
											icon={<RotateRightOutlined />}
											aria-label={useT("uploader.crop-rotate-right")}
											onClick={() => handleRotate(90)}
										/>
									</Tooltip>
								</>
							) : null}
							{cfg.zoomable !== false ? (
								<>
									<Tooltip title={useT("uploader.crop-zoom-in")}>
										<Button
											size="small"
											disabled={!cropperReady.value}
											icon={<ZoomInOutlined />}
											aria-label={useT("uploader.crop-zoom-in")}
											onClick={() => handleZoom(0.1)}
										/>
									</Tooltip>
									<Tooltip title={useT("uploader.crop-zoom-out")}>
										<Button
											size="small"
											disabled={!cropperReady.value}
											icon={<ZoomOutOutlined />}
											aria-label={useT("uploader.crop-zoom-out")}
											onClick={() => handleZoom(-0.1)}
										/>
									</Tooltip>
								</>
							) : null}
							<Tooltip title={useT("uploader.crop-reset")}>
								<Button
									size="small"
									disabled={!cropperReady.value}
									icon={<ReloadOutlined />}
									aria-label={useT("uploader.crop-reset")}
									onClick={handleReset}
								/>
							</Tooltip>
						</Space>
					</div>
				</Modal>
			);
		};
	},
});
