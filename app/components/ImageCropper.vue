<script setup lang="ts">
import type { CropperResult } from 'vue-advanced-cropper'
import { CircleStencil, Cropper, RectangleStencil } from 'vue-advanced-cropper'
import 'vue-advanced-cropper/dist/style.css'

// Used as <lazy-image-cropper v-if="file">: the cropper's code loads only when someone picks a picture.
// Cut to a square and shrunk to 256 px here, so the upload is a few KB and the server needs no image library.
// `logo`: the square may reach past the picture, so a wide logo fits whole with clear space around it.
const props = defineProps<{ file: File, title: string, logo?: boolean, loading?: boolean }>()

const emit = defineEmits<{ save: [picture: Blob], cancel: [] }>()

const src = useObjectUrl(() => props.file)
const cropper = useTemplateRef<{ getResult: () => CropperResult }>('cropper')

// WebP keeps a logo's transparency; Safari can't write it and gives PNG, which the server takes too.
function save() {
  cropper.value?.getResult().canvas?.toBlob(blob => blob && emit('save', blob), 'image/webp', 0.9)
}
</script>

<template>
  <app-dialog :model-value="true" max-width="480" @update:model-value="emit('cancel')">
    <app-card :title="title">
      <!-- Not <cropper>: eslint doesn't count a kebab-case tag as using the import, and --fix would delete it. -->
      <component
        :is="Cropper"
        ref="cropper"
        :src="src"
        :stencil-component="logo ? RectangleStencil : CircleStencil"
        :stencil-props="{ aspectRatio: 1 }"
        :canvas="{ width: 256, height: 256 }"
        :image-restriction="logo ? 'none' : 'stencil'"
        class="h-80" :class="logo ? 'bg-surface-container-high' : 'bg-black'"
      />
      <div class="card-actions">
        <div class="flex-grow-1" />
        <app-btn slim variant="text" :text="t('Cancel')" @click="emit('cancel')" />
        <app-btn slim color="primary" variant="flat" :loading="loading" :text="t('Save')" @click="save" />
      </div>
    </app-card>
  </app-dialog>
</template>
