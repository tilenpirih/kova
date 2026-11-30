defineRouteMeta({
  openAPI: {
    tags: [
      'Site',
    ],
    summary: 'Health and version',
    description: '200 while the database and git answer, with the version. No sign-in needed.',
    $global: {
      components: {
        securitySchemes: {
          token: {
            type: 'http',
            scheme: 'bearer',
            description: 'A personal access token (Settings → Tokens). `token <t>` and Basic with the token as password work too.',
          },
        },
      },
    },
  },
})

/** For a container's health check and uptime monitors: the database answers and git runs. */
export default defineEventHandler(async () => {
  one('SELECT 1')
  await git('.', ['--version'])
  return { ok: true, version: useRuntimeConfig().public.version }
})
