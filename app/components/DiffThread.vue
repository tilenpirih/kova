<script setup lang="ts">
import type { IssueComment } from '#shared/types/issues'
import { mdiCheckCircleOutline, mdiChevronDown, mdiDeleteOutline, mdiFileReplaceOutline, mdiPencilBoxOutline } from '@mdi/js'

// Comments on one line of a pull request's or commit's diff, drawn under that line by CodeView (CommitDiff mounts it there), and
// the box for a new one. A ```suggestion block shows as the change it proposes, with a button to commit it; a
// resolved thread folds to one line. Getters, not values: it's mounted once and follows the page's data as it changes.
const props = defineProps<{
  comments: () => IssueComment[]
  composing: () => boolean
  canComment: boolean
  /** May mark it resolved, and apply suggestions (push to the head branch). */
  canResolve: () => boolean
  canApply: () => boolean
  headSha: () => string | null
  /**
   * The text now, on the new side, of the lines from `from` to the thread's line (without it: the new comment's own,
   * one line or several): what a suggestion starts from, and what it replaces.
   */
  lineText: (from?: number) => string | null
  /** A new comment on several lines: which ("10–14"; the thread sits under the last). */
  lines?: () => string | undefined
  /** Saves a new comment, on its own or pending in a review; the text stays if that fails. */
  submit: (body: string, pending: boolean) => Promise<unknown> | void
  /** Comments may wait in a review (pull requests); whether the viewer has one going. */
  review: boolean
  reviewing: () => boolean
}>()
const emit = defineEmits<{ reply: [], cancel: [], resolve: [resolved: boolean], apply: [comment: number], remove: [comment: number] }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

const text = ref('')
const busy = ref(false)
async function send(pending = false) {
  busy.value = true
  await props.submit(text.value, pending)
  busy.value = false
}
// The page clears `composing` when it saved: start empty again.
watch(props.composing, now => {
  if (!now) {
    text.value = ''
    busy.value = false
  }
})
function suggest() {
  text.value = `${text.value ? `${text.value.trimEnd()}\n\n` : ''}\`\`\`suggestion\n${props.lineText() ?? ''}\n\`\`\`\n`
}

const resolvedBy = computed(() => props.comments()[0]?.resolvedBy)
const open = ref(false)
const outdated = (c: IssueComment) => !!c.commitSha && !!props.headSha() && c.commitSha !== props.headSha()
</script>

<template>
  <div class="diff-thread font-body">
    <button v-if="resolvedBy && !open" type="button" class="resolved-bar flex items-center gap-2 w-full px-3 py-2 text-body-small text-medium-emphasis" @click="open = true">
      <v-icon :icon="mdiCheckCircleOutline" color="success" size="16" />

      <i18n-t tag="span" scope="global" keypath="Resolved by {name} · {count} comment | Resolved by {name} · {count} comments" :plural="comments().length">
        <template #name>
          <b>{{ resolvedBy }}</b>
        </template>
        <template #count>
          {{ comments().length }}
        </template>
      </i18n-t>
      <v-spacer />
      <v-icon :icon="mdiChevronDown" size="16" />
    </button>
    <template v-else>
      <div v-for="c in comments()" :key="c.id" class="flex flex-col gap-1 px-3 py-2 hairline-b">
        <div class="flex items-center gap-2 text-body-small">
          <user-avatar v-if="c.author" :name="c.author" :size="20" />
          <b>{{ c.author ?? tg('Someone') }}</b>
          <span class="text-medium-emphasis" :title="fullDate(c.createdAt)">{{ timeAgo(c.createdAt) }}</span>
          <span v-if="c.startLine" class="text-medium-emphasis">{{ t('lines {startLine}–{line}', { startLine: c.startLine, line: c.line }) }}</span>
          <v-chip v-if="outdated(c)" size="x-small" variant="outlined" :text="t('Outdated')" />
          <v-chip v-if="c.pending" size="x-small" color="warning" variant="tonal" :text="t('Pending')" :title="t('Only you see it until you submit your review')" />
          <v-spacer />
          <v-btn v-if="c.canEdit" :icon="mdiDeleteOutline" size="x-small" variant="text" :aria-label="t('Delete comment')" @click="emit('remove', c.id)" />
        </div>
        <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
        <div v-highlight class="markdown-body text-body-medium" v-html="c.html" />
        <div v-if="suggestionOf(c.source)" class="suggestion rounded-lg overflow-hidden hairline">
          <div class="flex items-center gap-2 px-3 py-1 text-label-medium bg-surface-container">
            <v-icon :icon="mdiFileReplaceOutline" size="16" />
            {{ t('Suggested change') }}
            <v-spacer />
            <v-btn
              v-if="canApply() && c.side === 'additions'" size="x-small" variant="tonal" color="primary" :disabled="outdated(c)"
              :title="outdated(c) ? t('The branch changed since: it may not fit any more') : t('Commit this change to the branch')"
              :text="t('Apply')" @click="emit('apply', c.id)"
            />
          </div>
          <template v-if="c.side === 'additions' && lineText(c.startLine ?? c.line ?? undefined) !== null && !outdated(c)">
            <pre v-for="(l, i) in lineText(c.startLine ?? c.line ?? undefined)!.split('\n')" :key="`-${i}`" class="line removed">{{ l }}</pre>
          </template>
          <pre v-for="(l, i) in suggestionOf(c.source)" :key="i" class="line added">{{ l }}</pre>
          <div v-if="!suggestionOf(c.source)!.length" class="px-3 py-1 text-body-small text-medium-emphasis">
            {{ t('Delete this line.') }}
          </div>
        </div>
      </div>
      <div v-if="composing()" class="flex flex-col gap-2 p-3">
        <v-textarea
          v-model="text" :placeholder="lines?.() ? t('Comment on lines {lines} (markdown)', { lines: lines!() }) : t('Comment on this line (markdown)')" rows="3" auto-grow hide-details autofocus density="compact"
          @keydown.ctrl.enter="text.trim() && send(reviewing())" @keydown.meta.enter="text.trim() && send(reviewing())"
        />
        <div class="flex items-center gap-2">
          <v-btn
            v-if="lineText() !== null" :prepend-icon="mdiPencilBoxOutline" variant="text" size="small" :text="t('Suggest a change')"
            :title="t('Propose new text for this line; the author can apply it with one click')" @click="suggest"
          />
          <v-spacer />
          <v-btn variant="text" size="small" :text="tg('Cancel')" @click="emit('cancel')" />
          <template v-if="review">
            <v-btn
              :variant="reviewing() ? 'outlined' : 'flat'" :color="reviewing() ? undefined : 'primary'" size="small" :disabled="busy || !text.trim()"
              :text="t('Add single comment')" @click="send(false)"
            />
            <v-btn
              :variant="reviewing() ? 'flat' : 'outlined'" :color="reviewing() ? 'primary' : undefined" size="small" :loading="busy" :disabled="!text.trim()"
              :text="reviewing() ? t('Add to review') : t('Start a review')" :title="t('Kept until you submit your review, then sent at once')" @click="send(true)"
            />
          </template>
          <v-btn v-else color="primary" size="small" :loading="busy" :disabled="!text.trim()" :text="t('Comment')" @click="send(false)" />
        </div>
      </div>
      <div v-else-if="comments().length" class="flex items-center gap-1 px-3 py-1">
        <v-btn v-if="canComment" variant="text" size="small" :text="t('Reply')" @click="emit('reply')" />
        <v-spacer />
        <v-btn v-if="resolvedBy" variant="text" size="small" :text="t('Fold')" @click="open = false" />
        <v-btn
          v-if="canResolve()" variant="text" size="small" :prepend-icon="resolvedBy ? undefined : mdiCheckCircleOutline"
          :text="resolvedBy ? t('Unresolve') : t('Resolve')" @click="emit('resolve', !resolvedBy); open = false"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.resolved-bar {
  background: none;
  border: 0;
  cursor: pointer;
  text-align: left;
  color: inherit;
}
.resolved-bar:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}
/* The suggestion's own block shows the change instead. */
.markdown-body :deep(pre:has(code.language-suggestion)) {
  display: none;
}
.suggestion .line {
  margin: 0;
  padding: 0 0.75rem 0 1.75rem;
  position: relative;
  font: 0.8125rem/1.6 var(--v-font-code);
  white-space: pre-wrap;
  word-break: break-all;
}
.suggestion .line::before {
  position: absolute;
  left: 0.75rem;
}
.suggestion .removed {
  background: rgba(var(--v-theme-error), 0.12);
}
.suggestion .removed::before {
  content: '-';
}
.suggestion .added {
  background: rgba(var(--v-theme-success), 0.12);
}
.suggestion .added::before {
  content: '+';
}
</style>

<i18n lang="json">
{
  "en": {
    "Add single comment": "Add single comment",
    "Add to review": "Add to review",
    "Apply": "Apply",
    "Comment": "Comment",
    "Comment on lines {lines} (markdown)": "Comment on lines {lines} (markdown)",
    "Comment on this line (markdown)": "Comment on this line (markdown)",
    "Commit this change to the branch": "Commit this change to the branch",
    "Delete comment": "Delete comment",
    "Delete this line.": "Delete this line.",
    "Fold": "Fold",
    "Kept until you submit your review, then sent at once": "Kept until you submit your review, then sent at once",
    "Only you see it until you submit your review": "Only you see it until you submit your review",
    "Outdated": "Outdated",
    "Pending": "Pending",
    "Propose new text for this line; the author can apply it with one click": "Propose new text for this line; the author can apply it with one click",
    "Reply": "Reply",
    "Resolve": "Resolve",
    "Start a review": "Start a review",
    "Suggest a change": "Suggest a change",
    "Suggested change": "Suggested change",
    "The branch changed since: it may not fit any more": "The branch changed since: it may not fit any more",
    "Unresolve": "Unresolve",
    "lines {startLine}–{line}": "lines {startLine}–{line}"
  },
  "sl": {
    "Add single comment": "Dodaj posamezen komentar",
    "Add to review": "Dodaj v pregled",
    "Apply": "Uveljavi",
    "Comment": "Komentiraj",
    "Comment on lines {lines} (markdown)": "Komentar k vrsticam {lines} (markdown)",
    "Comment on this line (markdown)": "Komentar k tej vrstici (markdown)",
    "Commit this change to the branch": "Shrani to spremembo v vejo",
    "Delete comment": "Izbriši komentar",
    "Delete this line.": "Izbriši to vrstico.",
    "Fold": "Zloži",
    "Kept until you submit your review, then sent at once": "Shranjeno, dokler ne oddate pregleda, nato poslano naenkrat",
    "Only you see it until you submit your review": "Vidite ga samo vi, dokler ne oddate pregleda",
    "Outdated": "Zastarelo",
    "Pending": "Na čakanju",
    "Propose new text for this line; the author can apply it with one click": "Predlagajte novo besedilo za to vrstico; avtor ga lahko uveljavi z enim klikom",
    "Reply": "Odgovori",
    "Resolve": "Razreši",
    "Start a review": "Začni pregled",
    "Suggest a change": "Predlagaj spremembo",
    "Suggested change": "Predlagana sprememba",
    "The branch changed since: it may not fit any more": "Veja se je medtem spremenila: morda ne ustreza več",
    "Unresolve": "Ponovno odpri",
    "lines {startLine}–{line}": "vrstice {startLine}–{line}"
  }
}
</i18n>
