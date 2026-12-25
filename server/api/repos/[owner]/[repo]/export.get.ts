import type { Exported } from '../../../../utils/exports'
import { Readable } from 'node:stream'
import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: ['Repositories'],
    summary: 'Everything but the code: a line of JSON for each label, milestone, issue, pull request, comment, time entry and release',
    parameters: [
      { in: 'path', name: 'owner', required: true, schema: { type: 'string' } },
      { in: 'path', name: 'repo', required: true, schema: { type: 'string' } },
      { in: 'query', name: 'only', description: 'One kind of line: label, milestone, column, issue (pull requests too), comment, time or release', schema: { type: 'string' } },
    ],
  },
})

const query = z.object({ only: z.enum(EXPORTED).optional() })

/** What you can see of a repo's tracker as a file, one JSON object a line; a migration to another Kova reads it too. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, access } = await openRepo(event)
  const { only } = await getValidatedQuery(event, query.parse)
  const types: readonly Exported[] = only ? [only] : EXPORTED
  const { origin } = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true })
  const about = {
    format: 1,
    // Addresses in the text that start with a / (pictures) are this site's.
    site: origin,
    owner: repo.owner,
    name: repo.name,
    description: repo.description,
    private: !!repo.private,
    topics: topicList(repo.topics),
    exportedAt: now(),
  }
  setHeaders(event, {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${repo.name}-${about.exportedAt.slice(0, 10)}.jsonl`)}`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  return sendStreamed(event, Readable.from(exportLines({ repoId: repo.id, user, writer: hasAccess(access, 'write') }, about, types)))
})
