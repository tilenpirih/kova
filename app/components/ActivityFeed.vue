<script setup lang="ts">
import type { ActivityItem } from '#shared/types/site'
import { mdiAlertCircleOutline, mdiCheckCircleOutline, mdiCommentOutline, mdiPackageVariantClosed, mdiSourceBranch, mdiSourceCommit, mdiSourceMerge, mdiSourcePull, mdiSync, mdiTagOutline } from '@mdi/js'

// What happened, newest first: pushes with their commits, issues and pull requests opened, closed and merged,
// comments and reviews with the start of their text, releases. From /api/activity (your watched repos) or
// /api/activity?user=<name> (what someone did); more on demand.
const props = defineProps<{ user?: string }>()

const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

const dates = useDates()
const query = computed(() => props.user ? { user: props.user } : {})
const { data: first, status } = await useFetch<ActivityItem[]>('/api/activity', { query, default: () => [] })
const more = ref<ActivityItem[]>([])
const done = ref(false)
watch(first, () => {
  more.value = []
  done.value = false
})
const items = computed(() => [...first.value, ...more.value])
const loading = ref(false)
async function loadMore() {
  loading.value = true
  const next = await $fetch<ActivityItem[]>('/api/activity', { query: { ...query.value, before: items.value.at(-1)?.id } }).catch(() => [])
  more.value.push(...next)
  done.value = next.length < 30
  loading.value = false
}

const ZERO = /^0+$/
function look(a: ActivityItem) {
  const ref = String(a.data.ref ?? '').replace(/^refs\/(?:heads|tags)\//, '')
  const tag = String(a.data.ref ?? '').startsWith('refs/tags/')
  switch (a.kind) {
    case 'push': {
      if (a.data.deleted)
        return { icon: mdiSourceBranch, text: tag ? t('deleted tag {ref}', { ref }) : t('deleted branch {ref}', { ref }) }
      if (tag)
        return { icon: mdiTagOutline, text: t('pushed tag {ref}', { ref }) }
      const count = a.data.count as number
      // No one: a pull mirror fetched it.
      const pushed = a.actor
        ? t('pushed {count} commit to {ref} | pushed {count} commits to {ref}', { count, ref }, count)
        : t('fetched {count} commit to {ref} | fetched {count} commits to {ref}', { count, ref }, count)
      return { icon: mdiSourceCommit, text: count ? pushed : ZERO.test(a.data.before) ? t('created branch {ref}', { ref }) : t('pushed to {ref}', { ref }) }
    }
    case 'issue_opened': return { icon: mdiAlertCircleOutline, color: 'success', text: t('opened issue') }
    case 'issue_closed': return { icon: mdiCheckCircleOutline, color: 'tertiary', text: t('closed issue') }
    case 'issue_reopened': return { icon: mdiAlertCircleOutline, color: 'success', text: t('reopened issue') }
    case 'pull_opened': return { icon: mdiSourcePull, color: 'success', text: t('opened pull request') }
    case 'pull_merged': return { icon: mdiSourceMerge, color: 'tertiary', text: t('merged pull request') }
    case 'pull_closed': return { icon: mdiSourcePull, color: 'error', text: t('closed pull request') }
    case 'pull_reopened': return { icon: mdiSourcePull, color: 'success', text: t('reopened pull request') }
    case 'comment': return { icon: mdiCommentOutline, text: t('commented on') }
    case 'commit_comment': return { icon: mdiCommentOutline, text: t('commented on commit') }
    case 'review': return { icon: mdiCommentOutline, color: a.data.review === 'approved' ? 'success' : 'error', text: a.data.review === 'approved' ? t('approved') : t('asked for changes on') }
    case 'release': return { icon: mdiPackageVariantClosed, color: 'primary', text: t('released {title}', { title: a.data.title || a.data.tag }) }
    default: return { icon: mdiSourceCommit, text: a.kind }
  }
}
const issueLink = (a: ActivityItem) => repoPath(a.owner, a.repo, a.issue!.pull ? 'pull' : 'issues', String(a.issue!.number))
</script>

<template>
  <div>
    <v-card v-if="items.length" variant="outlined" class="border-outline-variant">
      <div v-for="a in items" :key="a.id" class="flex gap-3 px-4 py-3 hairline-b">
        <div class="relative shrink-0 h-8">
          <user-avatar v-if="a.actor" :name="a.actor" :size="32" />
          <v-avatar v-else size="32" color="surface-container-highest">
            <v-icon :icon="mdiSync" size="18" />
          </v-avatar>
          <v-icon :icon="look(a).icon" :color="look(a).color" size="16" class="kind-icon" />
        </div>
        <div class="flex flex-col gap-1 min-w-0 flex-1">
          <div class="text-body-medium">
            <nuxt-link v-if="a.actor" :to="`/${a.actor}`" class="font-600 text-on-surface no-underline hover:underline">{{ a.actor }}</nuxt-link>
            <b v-else>{{ a.kind === 'push' ? t('The mirror') : tg('Someone') }}</b>
            {{ look(a).text }}
            <nuxt-link v-if="a.issue" :to="issueLink(a)" class="text-on-surface font-500 no-underline hover:underline">{{ a.issue.title }} <span class="text-medium-emphasis">#{{ a.issue.number }}</span></nuxt-link>
            <nuxt-link v-if="a.kind === 'commit_comment'" :to="repoPath(a.owner, a.repo, 'commit', a.data.sha)" class="font-code text-primary no-underline hover:underline">{{ a.data.sha.slice(0, 7) }}</nuxt-link>
            <template v-if="a.kind === 'release'">
              (<nuxt-link :to="repoPath(a.owner, a.repo, 'releases')" class="text-primary no-underline hover:underline">{{ a.data.tag }}</nuxt-link>)
            </template>

            <i18n-t tag="span" scope="global" keypath="in {repo}">
              <template #repo>
                <nuxt-link :to="repoPath(a.owner, a.repo)" class="text-primary no-underline hover:underline">{{ a.owner }}/{{ a.repo }}</nuxt-link>
              </template>
            </i18n-t>
            <span class="text-body-small text-medium-emphasis whitespace-nowrap" :title="dates.datetime(a.createdAt)"> · {{ dates.ago(a.createdAt) }}</span>
          </div>
          <div v-if="a.kind === 'push' && a.data.commits?.length" class="flex flex-col gap-0.5">
            <div v-for="c in a.data.commits.slice(0, 3)" :key="c.sha" class="flex items-baseline gap-2 text-body-small min-w-0">
              <nuxt-link :to="repoPath(a.owner, a.repo, 'commit', c.sha)" class="font-code text-primary no-underline shrink-0">{{ c.sha.slice(0, 7) }}</nuxt-link>
              <span class="truncate text-medium-emphasis">{{ c.message }}</span>
            </div>
            <nuxt-link
              v-if="a.data.count > 3" :to="repoPath(a.owner, a.repo, 'commits', a.data.after)"
              class="text-body-small text-medium-emphasis no-underline hover:underline"
            >
              {{ t('and {count} more', { count: a.data.count - 3 }) }}
            </nuxt-link>
          </div>
          <p v-if="a.excerpt" class="excerpt text-body-small text-medium-emphasis m-0">
            {{ a.excerpt }}
          </p>
        </div>
      </div>
      <div v-if="!done && items.length >= 30" class="flex justify-center p-2">
        <v-btn variant="text" :loading="loading" :text="t('Show older')" @click="loadMore" />
      </div>
    </v-card>
    <v-empty-state
      v-else-if="status !== 'pending'" :icon="mdiSourceCommit" :headline="user ? t('No activity yet') : t('Nothing new in your repositories')"
      :text="user ? t('Pushes, issues and comments they make in repositories you can see show up here.') : t('Pushes, issues, pull requests and comments in repositories you watch show up here. Watch one with the eye next to its star.')"
    />
  </div>
</template>

<style scoped>
.kind-icon {
  position: absolute;
  right: -6px;
  bottom: -6px;
  border-radius: 50%;
  background: rgb(var(--v-theme-surface));
  padding: 1px;
  box-sizing: content-box;
}
.excerpt {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  border-left: 3px solid rgba(var(--v-border-color), var(--v-border-opacity));
  padding-left: 0.5rem;
}
</style>

<i18n lang="json">
{
  "en": {
    "No activity yet": "No activity yet",
    "Nothing new in your repositories": "Nothing new in your repositories",
    "Pushes, issues and comments they make in repositories you can see show up here.": "Pushes, issues and comments they make in repositories you can see show up here.",
    "Pushes, issues, pull requests and comments in repositories you watch show up here. Watch one with the eye next to its star.": "Pushes, issues, pull requests and comments in repositories you watch show up here. Watch one with the eye next to its star.",
    "Show older": "Show older",
    "The mirror": "The mirror",
    "and {count} more": "and {count} more",
    "approved": "approved",
    "asked for changes on": "asked for changes on",
    "closed issue": "closed issue",
    "closed pull request": "closed pull request",
    "commented on": "commented on",
    "commented on commit": "commented on commit",
    "created branch {ref}": "created branch {ref}",
    "deleted branch {ref}": "deleted branch {ref}",
    "deleted tag {ref}": "deleted tag {ref}",
    "fetched {count} commit to {ref} | fetched {count} commits to {ref}": "fetched {count} commit to {ref} | fetched {count} commits to {ref}",
    "merged pull request": "merged pull request",
    "opened issue": "opened issue",
    "opened pull request": "opened pull request",
    "pushed tag {ref}": "pushed tag {ref}",
    "pushed to {ref}": "pushed to {ref}",
    "pushed {count} commit to {ref} | pushed {count} commits to {ref}": "pushed {count} commit to {ref} | pushed {count} commits to {ref}",
    "released {title}": "released {title}",
    "reopened issue": "reopened issue",
    "reopened pull request": "reopened pull request"
  },
  "sl": {
    "No activity yet": "Še ni dejavnosti",
    "Nothing new in your repositories": "V vaših repozitorijih ni nič novega",
    "Pushes, issues and comments they make in repositories you can see show up here.": "Tukaj se prikažejo potiski, zadeve in komentarji, ki jih ustvarijo v repozitorijih, ki jih vidite.",
    "Pushes, issues, pull requests and comments in repositories you watch show up here. Watch one with the eye next to its star.": "Tukaj se prikažejo potiski, zadeve, zahteve za združitev in komentarji v repozitorijih, ki jih spremljate. Repozitorij spremljajte z očesom ob njegovi zvezdici.",
    "Show older": "Pokaži starejše",
    "The mirror": "Zrcalo",
    "and {count} more": "in še {count}",
    "approved": "je odobril/-a",
    "asked for changes on": "je zahteval/-a spremembe v",
    "closed issue": "je zaprl/-a zadevo",
    "closed pull request": "je zaprl/-a zahtevo za združitev",
    "commented on": "je komentiral/-a",
    "commented on commit": "je komentiral/-a commit",
    "created branch {ref}": "je ustvaril/-a vejo {ref}",
    "deleted branch {ref}": "je izbrisal/-a vejo {ref}",
    "deleted tag {ref}": "je izbrisal/-a značko {ref}",
    "fetched {count} commit to {ref} | fetched {count} commits to {ref}": "je pridobilo {count} commit v {ref} | je pridobilo {count} commita v {ref} | je pridobilo {count} commite v {ref} | je pridobilo {count} commitov v {ref}",
    "merged pull request": "je združil/-a zahtevo za združitev",
    "opened issue": "je odprl/-a zadevo",
    "opened pull request": "je odprl/-a zahtevo za združitev",
    "pushed tag {ref}": "je potisnil/-a značko {ref}",
    "pushed to {ref}": "je potisnil/-a v {ref}",
    "pushed {count} commit to {ref} | pushed {count} commits to {ref}": "je potisnil/-a {count} commit v {ref} | je potisnil/-a {count} commita v {ref} | je potisnil/-a {count} commite v {ref} | je potisnil/-a {count} commitov v {ref}",
    "released {title}": "je izdal/-a {title}",
    "reopened issue": "je znova odprl/-a zadevo",
    "reopened pull request": "je znova odprl/-a zahtevo za združitev"
  }
}
</i18n>
