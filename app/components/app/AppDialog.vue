<script setup lang="ts">
import { DialogContent, DialogRoot } from '@vuetify/v0'

// Vuetify's VDialog: vuetify0's Dialog, a native modal <dialog> (focus kept inside, Escape and a click on the scrim
// close it), its contents rendered from the first time it opens. The page under it stops scrolling (layers.css), its
// scrollbar's room kept so nothing moves.
// DialogRoot renders no element: a class given to <app-dialog> goes on the <dialog>.
defineOptions({ inheritAttrs: false })
const props = defineProps<{ maxWidth?: string | number }>()
const open = defineModel<boolean>({ default: false })
const rendered = ref(open.value)
const content = useTemplateRef<{ $el: HTMLDialogElement }>('content')
watch(open, async now => {
  if (!now)
    return
  rendered.value = true
  const root = document.documentElement
  root.style.scrollbarGutter = innerWidth > root.clientWidth ? 'stable' : ''
  // The browser focuses the first field it finds (on a phone its keyboard comes up); Vuetify focused the dialog
  // itself, unless a field asks for autofocus.
  await nextTick()
  const dialog = content.value?.$el
  if (dialog && !dialog.querySelector('[autofocus]'))
    dialog.focus()
})
const style = computed(() => ({ maxWidth: unit(props.maxWidth) }))
</script>

<template>
  <dialog-root v-model="open">
    <dialog-content v-if="rendered" ref="content" class="dialog" tabindex="-1" :style v-bind="$attrs">
      <slot />
    </dialog-content>
  </dialog-root>
</template>

<style>
@layer components {
  .dialog {
    width: calc(100% - 48px);
    max-width: calc(100% - 48px);
    max-height: calc(100% - 48px);
    margin: auto;
    padding: 0;
    overflow: visible;
    border: 0;
    background: transparent;
    color: inherit;
    outline: none;
    opacity: 0;
    transform: scale(0.9);
    transition:
      opacity 125ms cubic-bezier(0.4, 0, 1, 1),
      transform 125ms cubic-bezier(0.4, 0, 1, 1),
      overlay 125ms allow-discrete,
      display 125ms allow-discrete;
  }
  .dialog[open] {
    display: flex;
    flex-direction: column;
    min-height: 0;
    opacity: 1;
    transform: none;
    transition-duration: 225ms;
    transition-timing-function: cubic-bezier(0, 0, 0.2, 1);
  }
  @starting-style {
    .dialog[open] {
      opacity: 0;
      transform: scale(0.9);
    }
  }
  .dialog::backdrop {
    background: rgb(0 0 0 / 0);
    transition:
      background 225ms cubic-bezier(0.4, 0, 0.2, 1),
      overlay 225ms allow-discrete,
      display 225ms allow-discrete;
  }
  .dialog[open]::backdrop {
    background: rgb(0 0 0 / 0.32);
  }
  @starting-style {
    .dialog[open]::backdrop {
      background: rgb(0 0 0 / 0);
    }
  }
  html:has(.dialog[open]) {
    overflow: hidden;
  }

  .dialog > .card,
  .dialog > form > .card {
    display: flex;
    flex: 1 1 100%;
    flex-direction: column;
    overflow-y: auto;
    border-radius: 4px;
    box-shadow:
      0 4px 4px 0 rgba(var(--v-shadow-color), 0.3),
      0 8px 12px 6px rgba(var(--v-shadow-color), 0.15);
  }
  .dialog > .card > .card-item {
    padding: 16px 24px;
  }
  .dialog > .card > .card-text {
    padding: 16px 24px 24px;
    font-size: inherit;
    letter-spacing: 0.03125em;
    line-height: inherit;
  }
  .dialog > .card > .card-item + .card-text {
    padding-top: 0;
  }
  .dialog > .card > .card-actions {
    justify-content: flex-end;
  }
}
</style>
