interface Preview { title: string, description?: string | null, /** Whose picture goes with it. */ of?: string | null }

/**
 * What a chat shows of a link to this page (Open Graph): its title, a line about it, whose it is. Read by programs that
 * run no scripts, so only the server writes it. A page inside another (an issue in its repository) says its own.
 */
export function usePreview(preview: () => Preview | undefined) {
  if (!import.meta.server)
    return
  const site = useSite()
  const { origin } = useRequestURL({ xForwardedHost: true, xForwardedProto: true })
  const { data: avatars } = useNuxtData<Record<string, string>>('avatars')
  const about = () => preview()?.description?.trim() || undefined
  useSeoMeta({
    ogSiteName: () => site.value.name,
    ogType: 'website',
    ogTitle: () => preview()?.title,
    description: about,
    ogDescription: about,
    ogImage: () => {
      const { of } = preview() ?? {}
      return of && avatars.value?.[of] ? `${origin}/avatars/${of}?v=${avatars.value[of]}` : undefined
    },
    twitterCard: 'summary',
  })
}
