<script setup lang="ts">
import type { Shortcut } from '~/composables/useShortcuts'

// The site's one-key shortcuts and "?", which lists them. Letters alone get in the way of some people (speech input),
// so they can be turned off there; kept in this browser.
const emit = defineEmits<{ search: [] }>()
const route = useRoute()
const user = useUser()
const open = ref(false)
const enabled = useLocalStorage('kova-shortcuts', true)

const repo = computed(() => route.params.repo ? { owner: String(route.params.owner), name: String(route.params.repo) } : undefined)

/** The page's list (issues, files, commits …) one row on or back; Enter follows the link that has the focus. */
function step(by: 1 | -1) {
  const rows = [...document.querySelectorAll<HTMLElement>('main :is(a.row-link, a[data-row])')].filter(el => el.offsetParent)
  const at = rows.indexOf(document.activeElement as HTMLElement)
  const next = rows[at === -1 ? (by === 1 ? 0 : rows.length - 1) : at + by]
  next?.focus()
  next?.scrollIntoView({ block: 'nearest' })
}
function focusSearch() {
  const field = [...document.querySelectorAll<HTMLInputElement>('main [data-search] input')].find(el => el.offsetParent)
  if (field)
    field.select()
  else
    emit('search')
}

const groups = computed(() => {
  const at = (...parts: string[]) => () => navigateTo(repoPath(repo.value!.owner, repo.value!.name, ...parts))
  const inRepo: Shortcut[] = repo.value
    ? [
        { keys: 'g c', title: t('Code'), run: at() },
        { keys: 'g i', title: t('Issues'), run: at('issues') },
        { keys: 'g p', title: t('Pull requests'), run: at('pulls') },
        { keys: 'g b', title: t('Board'), run: at('board') },
        { keys: 'g m', title: t('Commits'), run: at('commits') },
        { keys: 'g a', title: t('Actions'), run: at('actions') },
        { keys: 'g w', title: t('Wiki'), run: at('wiki') },
        ...(user.value ? [{ keys: 'c', title: t('New issue'), run: at('issues', 'new') }] : []),
      ]
    : []
  const site: Shortcut[] = [
    { keys: '/', title: t('Search this page'), run: focusSearch },
    { keys: 'j', title: t('Next in the list'), run: () => step(1) },
    { keys: 'k', title: t('Previous in the list'), run: () => step(-1) },
    { keys: 'g h', title: t('Home'), run: () => navigateTo('/') },
    { keys: 'g e', title: t('Explore'), run: () => navigateTo('/explore') },
    ...(user.value
      ? [
          { keys: 'g n', title: t('Notifications'), run: () => navigateTo('/notifications') },
          { keys: 'g y', title: t('Your issues'), run: () => navigateTo('/issues') },
          { keys: 'g t', title: t('Time tracking'), run: () => navigateTo('/time') },
        ]
      : []),
  ]
  return [{ title: t('Anywhere'), shortcuts: site }, ...(inRepo.length ? [{ title: t('In this repository'), shortcuts: inRepo }] : [])]
})
const help: Shortcut = { keys: '?', title: t('Keyboard shortcuts'), run: () => open.value = true }
// "?" stays, to turn the rest back on.
useShortcuts(() => [help, ...(enabled.value ? groups.value.flatMap(g => g.shortcuts) : [])], () => true)
defineExpose({ show: () => open.value = true })
</script>

<template>
  <v-dialog v-model="open" max-width="720" scrollable>
    <v-card :title="t('Keyboard shortcuts')">
      <v-card-text>
        <div class="grid sm:grid-cols-2 gap-x-10 gap-y-6" :class="{ 'opacity-60': !enabled }">
          <section v-for="g in groups" :key="g.title">
            <h3 class="text-title-small mb-1">
              {{ g.title }}
            </h3>
            <dl class="m-0">
              <div v-for="s in g.shortcuts" :key="s.keys" class="flex items-center justify-between gap-4 py-1.5 hairline-b">
                <dt class="text-body-medium">
                  {{ s.title }}
                </dt>
                <dd class="m-0 flex gap-1">
                  <v-kbd v-for="k in s.keys.split(' ')" :key="k">
                    {{ k }}
                  </v-kbd>
                </dd>
              </div>
            </dl>
          </section>
          <div class="flex items-center justify-between gap-4 sm:col-span-2 -mt-3 py-1.5">
            <span class="text-body-medium">{{ t('Go to a file, repository, person or setting') }}</span>
            <v-hotkey keys="cmd+k" />
          </div>
        </div>
      </v-card-text>
      <v-card-actions class="px-6">
        <v-switch v-model="enabled" :label="t('Use the single keys')" density="compact" color="primary" hide-details />
        <v-spacer />
        <v-btn :text="t('Close')" @click="open = false" />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
