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
  const tag = { ...push, ref: 'refs/tags/v1' }
  assert.equal(JSON.parse(chatBody('discord', 'push', tag)).content, '[acme/site] ann pushed tag [v1](https://x/c)')
  const comment = { repository, sender, issue: { number: 1, title: 'A', html_url: 'https://x/1' }, comment: { body: 'hey <!channel> & all' } }
  assert.equal(JSON.parse(chatBody('slack', 'issue_comment', comment)).text, '[acme/site] ann commented on <https://x/1|#1 A>: hey &lt;!channel&gt; &amp; all')
  assert.equal(JSON.parse(chatBody('slack', 'ping', { repository })).text, '[acme/site] Webhook connected (ping)')
})
