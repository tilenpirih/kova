<script setup lang="ts">
import { mdiEyedropper } from '@mdi/js'

// Vuetify's VColorPicker in hex mode: saturation and brightness on the canvas, hue on a slider, the browser's eye
// dropper where it has one, the hex code to type, and swatches (columns of colours) to pick from.
defineProps<{ swatches?: string[][] }>()
const model = defineModel<string>({ required: true })

const hsv = reactive({ h: 0, s: 0, v: 0 })
watch(model, hex => {
  if (hex.toLowerCase() !== toHex(hsv))
    Object.assign(hsv, fromHex(hex))
}, { immediate: true })
const update = () => model.value = toHex(hsv)

function fromHex(hex: string) {
  const n = Number.parseInt(hex.slice(1, 7), 16) || 0
  const [r, g, b] = [n >> 16 & 255, n >> 8 & 255, n & 255].map(c => c / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  const h = !d ? 0 : max === r ? (g - b) / d % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max }
}
function toHex({ h, s, v }: { h: number, s: number, v: number }) {
  const f = (n: number) => {
    const k = (n + h / 60) % 6
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, '0')
  }
  return `#${f(5)}${f(3)}${f(1)}`
}

function drag(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement
  if (e.type === 'pointerdown')
    el.setPointerCapture(e.pointerId)
  else if (!el.hasPointerCapture(e.pointerId))
    return
  const box = el.getBoundingClientRect()
  hsv.s = Math.min(Math.max((e.clientX - box.left) / box.width, 0), 1)
  hsv.v = 1 - Math.min(Math.max((e.clientY - box.top) / box.height, 0), 1)
  update()
}

const dropper = import.meta.client && 'EyeDropper' in window
async function pickFromScreen() {
  const { sRGBHex } = await new (window as any).EyeDropper().open().catch(() => ({}))
  if (sRGBHex)
    model.value = sRGBHex
}
function typed(e: Event) {
  const text = (e.target as HTMLInputElement).value.trim()
  if (/^#?[\da-f]{6}$/i.test(text))
    model.value = `#${text.replace('#', '').toLowerCase()}`
}
</script>

<template>
  <div class="color-picker">
    <div class="color-picker__canvas" :style="{ '--hue': hsv.h }" @pointerdown="drag" @pointermove="drag">
      <div class="color-picker__dot" :style="{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }" />
    </div>
    <div class="color-picker__controls">
      <div class="color-picker__preview">
        <app-btn v-if="dropper" :icon="mdiEyedropper" variant="text" density="comfortable" :aria-label="t('Pick a colour from the screen')" class="mr-3" @click="pickFromScreen" />
        <div class="color-picker__swatch" :style="{ background: model }" />
        <input v-model.number="hsv.h" type="range" min="0" max="359" class="color-picker__hue" :aria-label="t('Hue')" @input="update">
      </div>
      <label class="color-picker__edit">
        <input :value="model" spellcheck="false" @change="typed">
        <span>{{ t('HEX') }}</span>
      </label>
    </div>
    <div v-if="swatches" class="color-picker__swatches">
      <div v-for="(column, i) in swatches" :key="i" class="color-picker__column">
        <button
          v-for="color in column" :key="color" type="button" class="color-picker__color" :style="{ background: color }"
          :aria-label="color" @click="model = color"
        />
      </div>
    </div>
  </div>
</template>

<style>
@layer components {
  .color-picker {
    display: flex;
    flex-direction: column;
    align-self: flex-start;
    width: 300px;
    border-radius: 4px;
    background: rgb(var(--v-theme-surface));
    contain: content;
  }
  .color-picker__canvas {
    position: relative;
    height: 150px;
    overflow: hidden;
    background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(var(--hue) 100% 50%));
    touch-action: none;
    cursor: crosshair;
  }
  .color-picker__dot {
    position: absolute;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    box-shadow:
      0 0 0 1.5px #fff,
      inset 0 0 1px 1.5px rgb(0 0 0 / 0.3);
    transform: translate(-50%, -50%);
    pointer-events: none;
  }
  .color-picker__controls {
    display: flex;
    flex-direction: column;
    padding: 16px;
  }
  .color-picker__preview {
    display: flex;
    align-items: center;
  }
  .color-picker__swatch {
    flex: none;
    width: 30px;
    height: 30px;
    margin-inline-end: 24px;
    border-radius: 50%;
  }
  .color-picker__hue {
    flex: 1;
    height: 12px;
    margin: 0 8px 0 0;
    border-radius: 6px;
    background: linear-gradient(
      to right,
      #f00 0%,
      #ff0 16.66%,
      #0f0 33.33%,
      #0ff 50%,
      #00f 66.66%,
      #f0f 83.33%,
      #f00 100%
    );
    appearance: none;
  }
  .color-picker__hue::-webkit-slider-thumb {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.4);
    appearance: none;
  }
  .color-picker__hue::-moz-range-thumb {
    width: 20px;
    height: 20px;
    border: 0;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.4);
  }
  .color-picker__edit {
    display: flex;
    flex-direction: column;
    align-items: center;
    margin-top: 24px;
  }
  .color-picker__edit input {
    width: 100%;
    height: 32px;
    margin: 0 0 8px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    outline: none;
    background: color-mix(in srgb, rgb(var(--v-theme-surface-variant)) 20%, transparent);
    color: rgb(var(--v-theme-on-surface));
    font: inherit;
    text-align: center;
  }
  .color-picker__edit span {
    font-size: 0.75rem;
  }
  .color-picker__swatches {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    padding: 8px;
  }
  .color-picker__column {
    display: flex;
    flex-direction: column;
    margin-bottom: 10px;
  }
  .color-picker__color {
    width: 45px;
    height: 18px;
    margin: 2px 4px;
    padding: 0;
    border: 0;
    border-radius: 2px;
    cursor: pointer;
  }
  .color-picker__color:focus-visible {
    outline: 2px solid;
    outline-offset: 1px;
  }
}
</style>
