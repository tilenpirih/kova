/**
 * How a browser searches the site from its address bar (OpenSearch): once added, its name, Tab and what to look for go
 * to Explore. No more than 16 letters of its name, as browsers have it.
 */
export default defineEventHandler(event => {
  const { name, logo, version } = event.context.site
  const url = siteUrl()
  setHeader(event, 'Content-Type', 'application/opensearchdescription+xml; charset=utf-8')
  return `<?xml version="1.0" encoding="utf-8"?>
<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">
  <ShortName>${xml([...name].slice(0, 16).join(''))}</ShortName>
  <Description>${xml(t('Repositories, organizations and people on {name}', { name }))}</Description>
  <InputEncoding>UTF-8</InputEncoding>
  <Image type="${LOGO_TYPES[logo] ?? 'image/svg+xml'}">${xml(`${url}/site/logo?v=${version}`)}</Image>
  <Url type="text/html" method="get" template="${xml(`${url}/explore?q={searchTerms}`)}"/>
</OpenSearchDescription>
`
})
