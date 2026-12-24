import assert from 'node:assert/strict'
import { it } from 'node:test'
import { chatBody } from '../server/utils/chat.ts'

const repository = { full_name: 'acme/site' }
const sender = { login: 'ann' }

it('chat messages: Slack and Discord links, merged pull requests, pushes with commits', () => {
  const pull = { action: 'closed', repository, sender, pull_request: { number: 3, title: 'Dark <mode>', html_url: 'https://x/acme/site/pull/3', merged: true } }
  assert.deepEqual(JSON.parse(chatBody('slack', 'pull_request', pull)), { text: '[acme/site] ann merged pull request <https://x/acme/site/pull/3|#3 Dark &lt;mode&gt;>' })
  assert.deepEqual(JSON.parse(chatBody('discord', 'pull_request', pull)), { content: '[acme/site] ann merged pull request [#3 Dark <mode>](https://x/acme/site/pull/3)', allowed_mentions: { parse: [] } })
  const push = { ref: 'refs/heads/main', compare: 'https://x/c', repository, sender, commits: [{ id: 'abcdef1234', message: 'Fix it\n\nlong', url: 'https://x/commit/abcdef1234' }] }
  assert.equal(JSON.parse(chatBody('discord', 'push', push)).content, '[acme/site] ann pushed 1 commit to [main](https://x/c)\n[abcdef1](https://x/commit/abcdef1234) Fix it')
  assert.equal(JSON.parse(chatBody('discord', 'push', { ...push, commits: [], created: true })).content, '[acme/site] ann created branch [main](https://x/c)')
  assert.equal(JSON.parse(chatBody('discord', 'push', { ...push, commits: [] })).content, '[acme/site] ann pushed to [main](https://x/c)')
  const tag = { ...push, ref: 'refs/tags/v1' }
  assert.equal(JSON.parse(chatBody('discord', 'push', tag)).content, '[acme/site] ann pushed tag [v1](https://x/c)')
  const comment = { repository, sender, issue: { number: 1, title: 'A', html_url: 'https://x/1' }, comment: { body: 'hey <!channel> & all' } }
  assert.equal(JSON.parse(chatBody('slack', 'issue_comment', comment)).text, '[acme/site] ann commented on <https://x/1|#1 A>: hey &lt;!channel&gt; &amp; all')
  const release = { repository, sender, release: { name: 'One <b>', tag_name: 'v1', html_url: 'https://x/r' } }
  assert.equal(JSON.parse(chatBody('slack', 'release', release)).text, '[acme/site] ann published <https://x/r|One &lt;b&gt;>')
  const ci = { repository, sender, workflow_run: { name: 'CI', run_number: 7, conclusion: 'failure', head_branch: 'main', display_title: 'Fix it', html_url: 'https://x/7' } }
  assert.equal(JSON.parse(chatBody('discord', 'workflow_run', ci)).content, '[acme/site] [CI #7](https://x/7) failed on main: Fix it')
  assert.equal(JSON.parse(chatBody('slack', 'ping', { repository })).text, '[acme/site] Webhook connected (ping)')
})
