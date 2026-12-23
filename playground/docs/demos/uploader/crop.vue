<template>
	<Space orientation="vertical" :size="20" style="width: 100%">
		<div>
			<div class="demo-label">自由裁剪（含默认预设比例切换：自由 / 1:1 / 4:3 / 16:9）</div>
			<NewbieUploader
				v-model:value="freeImage"
				type="picture-card"
				accept="image/*"
				action="#"
				:crop="true"
				:upload-props="{ customRequest: mockUpload }"
			/>
		</div>

		<div>
			<div class="demo-label">头像裁剪（固定 1:1 圆形遮罩，输出 400px 宽）</div>
			<NewbieUploader
				v-model:value="avatar"
				type="picture-card"
				accept="image/*"
				action="#"
				:crop="{ aspectRatio: 1, shape: 'round', outputWidth: 400 }"
				:upload-props="{ customRequest: mockUpload }"
			/>
		</div>

		<div>
			<div class="demo-label">自定义预设比例切换（多选时按队列逐张裁剪）</div>
			<NewbieUploader
				v-model:value="gallery"
				type="picture-card"
				accept="image/*"
				action="#"
				:max-num="4"
				:multiple="true"
				:crop="{
					aspectRatios: [
						{ label: '封面 16:9', value: 16 / 9 },
						{ label: '海报 3:4', value: 3 / 4 },
						{ label: '方形 1:1', value: 1 },
						{ label: '自由', value: null },
					],
					skipable: true,
				}"
				:upload-props="{ customRequest: mockUpload }"
			/>
		</div>
	</Space>
</template>

<script setup>
import { ref } from "vue";
import { Space } from "antdv-next";
import { NewbieUploader } from "../../../../components/index.js";

const freeImage = ref(null);
const avatar = ref(null);
const gallery = ref([]);

const mockUpload = ({ file: rawFile, onProgress, onSuccess }) => {
	let percent = 0;
	const timer = window.setInterval(() => {
		percent += 25;
		onProgress({ percent });
		if (percent >= 100) {
			window.clearInterval(timer);
			const url = URL.createObjectURL(rawFile);
			onSuccess({
				status: 0,
				result: {
					id: Date.now() + Math.random(),
					name: rawFile.name,
					url,
					path: rawFile.name,
					thumbUrl: url,
				},
			});
		}
	}, 150);
	return {
		abort() {
			window.clearInterval(timer);
		},
	};
};
</script>

<style scoped>
.demo-label {
	margin-bottom: 8px;
	color: var(--newbie-color-text-secondary, rgba(0, 0, 0, 0.65));
	font-size: 13px;
}
</style>
