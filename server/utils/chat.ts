// No Nitro auto-imports in this file: test/chat.test.ts runs it with plain node.
import { excerpt } from '../../shared/utils/excerpt.ts'

/**
 * A chat message for an event, for Slack's incoming webhooks ({ text }, which Mattermost and Rocket.Chat take too) or
 * Discord's ({ content }): one line saying what happened, with a link, and a push's first commits.
 */
export function chatBody(format: 'slack' | 'discord', event: string, p: Record<string, any>) {
  const repo = p.repository?.full_name ?? ''
  const who = p.sender?.login ?? 'Someone'
  // What people wrote can't ping a whole channel: Slack reads <!channel> in unescaped text, Discord is told below.
  const plain = (text: string) => format === 'slack' ? text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') : text
  const link = (text: string, url: string) => format === 'slack' ? `<${url}|${plain(text.replace(/\|/g, ''))}>` : `[${text.replace(/[[\]]/g, '')}](${url})`
  const item = (thing: { number: number, title: string, html_url: string }) => link(`#${thing.number} ${thing.title}`, thing.html_url)
  let text = `[${repo}] `
  if (event === 'push') {
    const tag = String(p.ref).startsWith('refs/tags/')
    const branch = String(p.ref).replace(/^refs\/(?:heads|tags)\//, '')
    const commits = (p.commits ?? []) as { id: string, message: string, url: string }[]
    text += p.deleted
      ? `${who} deleted ${tag ? 'tag ' : ''}${plain(branch)}`
      : tag
        ? `${who} pushed tag ${link(branch, p.compare)}`
        // As the activity feed says it: a branch made at a commit that was here already, or one put back to such.
        : commits.length
          ? `${who} pushed ${commits.length} ${commits.length === 1 ? 'commit' : 'commits'} to ${link(branch, p.compare)}`
          : `${who} ${p.created ? 'created branch' : 'pushed to'} ${link(branch, p.compare)}`
    if (!tag)
      text += commits.slice(-5).map(c => `\n${link(c.id.slice(0, 7), c.url)} ${plain(c.message.split('\n')[0]!)}`).join('')
  }
  else if (event === 'issues') {
    text += `${who} ${p.action} issue ${item(p.issue)}`
  }
  else if (event === 'pull_request') {
    text += `${who} ${p.action === 'closed' && p.pull_request.merged ? 'merged' : p.action} pull request ${item(p.pull_request)}`
  }
  else if (event === 'issue_comment') {
    const quote = excerpt(String(p.comment.body), 200)
    text += `${who} commented on ${item(p.issue)}${quote ? `: ${plain(quote)}` : ''}`
  }
  else if (event === 'release') {
    text += `${who} published ${link(p.release.name || p.release.tag_name, p.release.html_url)}`
  }
  else if (event === 'workflow_run') {
    text += `${link(`${p.workflow_run.name} #${p.workflow_run.run_number}`, p.workflow_run.html_url)} ${p.workflow_run.conclusion === 'failure' ? 'failed' : p.workflow_run.conclusion} on ${plain(p.workflow_run.head_branch)}: ${plain(p.workflow_run.display_title)}`
  }
  else {
    text += `Webhook connected (${event})`
  }
  return JSON.stringify(format === 'slack' ? { text } : { content: text.slice(0, 2000), allowed_mentions: { parse: [] } })
}
