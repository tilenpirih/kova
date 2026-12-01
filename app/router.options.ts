import type { RouterConfig } from 'nuxt/schema'
import type { RouteRecordRaw } from 'vue-router'
import { ownerParam } from '../shared/utils/groups.ts'

// An owner may be a subgroup: in /acme/platform/api/issues it's acme/platform (shared/utils/groups.ts has the rule).
// So every repo page's :owner takes several segments, and the code page starts with tree, blob or blame: a catch-all
// right after the repo would read /acme/platform/api as acme's repo platform. The repo's home is the code page too,
// as an empty child path (an alias would need the same params).
const REPO = '/:owner()/:repo()'
const CODE = 'owner-repo-slug'

const nested = (path: string) => path.startsWith(REPO) ? `/${ownerParam()}/:repo()${path.slice(REPO.length)}` : path

function withGroups(route: RouteRecordRaw): RouteRecordRaw[] {
  const alias = route.alias === undefined ? undefined : [route.alias].flat().map(nested)
  const children = route.children?.flatMap(withGroups)
  const own = { ...route, path: nested(route.path), ...(alias && { alias }), ...(children && { children }) } as RouteRecordRaw
  if (route.name !== CODE)
    return [own]
  return [{ ...own, path: ':kind(tree|blob|blame)/:spec(.*)*' }, { ...own, path: '', name: 'owner-repo-home' }]
}

export default {
  routes: routes => routes.flatMap(withGroups),
} satisfies RouterConfig
