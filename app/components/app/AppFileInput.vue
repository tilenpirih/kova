<script setup lang="ts">
// Vuetify's VFileInput (multiple, chips): the field opens the browser's file picker (its native input lies over it,
// transparent), the picked files show as chips, and the clear button empties it.
defineOptions({ inheritAttrs: false })
defineProps<{ label?: string, hint?: string, persistentHint?: boolean, prependInnerIcon?: string, multiple?: boolean, chips?: boolean }>()
const model = defineModel<File[]>({ default: () => [] })
const id = `input-${useId()}`
const input = ref<HTMLInputElement>()
function pick(e: Event) {
  model.value = [...(e.target as HTMLInputElement).files ?? []]
}
function clear() {
  model.value = []
  if (input.value)
    input.value.value = ''
}
</script>

<template>
  <app-field
    v-bind="$attrs" :id :label :hint :persistent-hint :prepend-inner-icon :dirty="model.length > 0" clearable class="file-input"
    @click:clear="clear"
  >
    <template #default="{ describedby }">
      <div class="field__input">
        <template v-if="chips">
          <app-chip v-for="file in model" :key="file.name" size="small" :text="file.name" />
        </template>
        <span v-else>{{ model.map(f => f.name).join(', ') }}</span>
        <input :id ref="input" type="file" :multiple :aria-describedby="describedby" @change="pick">
      </div>
    </template>
  </app-field>
</template>

<style>
@layer components {
  .file-input .field__input {
    flex-wrap: wrap;
    gap: 4px;
  }
  .file-input input[type='file'] {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    cursor: pointer;
  }
  .file-input .field__clearable {
    position: relative;
    z-index: 1;
  }
}
</style>
