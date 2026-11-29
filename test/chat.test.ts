import assert from 'node:assert/strict'
import { it } from 'node:test'
import { chatBody } from '../server/utils/chat.ts'

const repository = { full_name: 'acme/site' }
const sender = { login: 'ann' }

it('chat messages: Slack and Discord links, merged pull requests, pushes with commits', () => {
  const pull = { action: 'closed', repository, sender, pull_request: { number: 3, title: 'Dark <mode>', html_url: 'https://x/acme/site/pull/3', merged: true } }
  assert.deepEqual(JSON.parse(chatBody('slack', 'pull_request', pull)), { text: '[acme/site] ann merged pull request <https://x/acme/site/pull/3|#3 Dark mode>' })
  assert.deepEqual(JSON.parse(chatBody('discord', 'pull_request', pull)), { content: '[acme/site] ann merged pull request [#3 Dark <mode>](https://x/acme/site/pull/3)' })
  const push = { ref: 'refs/heads/main', compare: 'https://x/c', repository, sender, commits: [{ id: 'abcdef1234', message: 'Fix it\n\nlong', url: 'https://x/commit/abcdef1234' }] }
  assert.equal(JSON.parse(chatBody('discord', 'push', push)).content, '[acme/site] ann pushed 1 commit to [main](https://x/c)\n[abcdef1](https://x/commit/abcdef1234) Fix it')
  assert.equal(JSON.parse(chatBody('slack', 'ping', { repository })).text, '[acme/site] Webhook connected (ping)')
})
