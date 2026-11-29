// No Nitro auto-imports in this file: test/chat.test.ts runs it with plain node.

/**
 * A chat message for an event, for Slack's incoming webhooks ({ text }, which Mattermost and Rocket.Chat take too) or
 * Discord's ({ content }): one line saying what happened, with a link, and a push's first commits.
 */
export function chatBody(format: 'slack' | 'discord', event: string, p: Record<string, any>) {
  const repo = p.repository?.full_name ?? ''
  const who = p.sender?.login ?? 'Someone'
  const link = (text: string, url: string) => format === 'slack' ? `<${url}|${text.replace(/[<>|]/g, '')}>` : `[${text.replace(/[[\]]/g, '')}](${url})`
  const item = (thing: { number: number, title: string, html_url: string }) => link(`#${thing.number} ${thing.title}`, thing.html_url)
  let text = `[${repo}] `
  if (event === 'push') {
    const branch = String(p.ref).replace(/^refs\/(?:heads|tags)\//, '')
    const commits = (p.commits ?? []) as { id: string, message: string, url: string }[]
    text += p.deleted
      ? `${who} deleted ${branch}`
      : `${who} pushed ${commits.length} ${commits.length === 1 ? 'commit' : 'commits'} to ${link(branch, p.compare)}`
    text += commits.slice(-5).map(c => `\n${link(c.id.slice(0, 7), c.url)} ${c.message.split('\n')[0]}`).join('')
  }
  else if (event === 'issues') {
    text += `${who} ${p.action} issue ${item(p.issue)}`
  }
  else if (event === 'pull_request') {
    text += `${who} ${p.action === 'closed' && p.pull_request.merged ? 'merged' : p.action} pull request ${item(p.pull_request)}`
  }
  else if (event === 'issue_comment') {
    const quote = String(p.comment.body).replace(/\s+/g, ' ').slice(0, 200)
    text += `${who} commented on ${item(p.issue)}: ${quote}`
  }
  else {
    text += `Webhook connected (${event})`
  }
  return JSON.stringify(format === 'slack' ? { text } : { content: text.slice(0, 2000) })
}
