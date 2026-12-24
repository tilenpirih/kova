import { git, memo } from './git.ts'

// A repo's license, from the text of its LICENSE file. Plain node: test/license.test.ts.

const TEXTS: [RegExp, string][] = [ // i18n: SPDX's names
  [/Apache License,? Version 2\.0/i, 'Apache-2.0'],
  [/Mozilla Public License,? (?:Version|v\.) ?2\.0/i, 'MPL-2.0'],
  [/Boost Software License.{0,12}Version 1\.0/i, 'BSL-1.0'],
  [/European Union Public Licen[cs]e.{0,12}v\. ?1\.2/i, 'EUPL-1.2'],
  [/Eclipse Public License.{0,6}v ?2\.0/i, 'EPL-2.0'],
  [/Business Source License 1\.1/i, 'BUSL-1.1'],
  [/CC0 1\.0 Universal/i, 'CC0-1.0'],
  [/Attribution-ShareAlike 4\.0 International/i, 'CC-BY-SA-4.0'],
  [/Attribution 4\.0 International/i, 'CC-BY-4.0'],
  [/This is free and unencumbered software released into the public domain/i, 'Unlicense'],
  [/DO WHAT THE FUCK YOU WANT TO PUBLIC LICENSE/i, 'WTFPL'],
  [/This software is provided ['‘]as-is['’], without any express or implied warranty/i, 'Zlib'],
  [/Permission to use, copy, modify, and\/?(?:or)? distribute this software for any purpose with or without fee is hereby granted/i, 'ISC'],
  [/Permission is hereby granted, free of charge, to any person obtaining a copy/i, 'MIT'],
]

/** The SPDX name of a license's text; null for one it doesn't know. */
export function licenseOf(text: string) {
  const words = text.replace(/\s+/g, ' ')
  const spdx = /SPDX-License-Identifier: ([\w.+-]+)/.exec(words)?.[1]
  if (spdx)
    return spdx
  // Its title says which, with the version: further down, the GPL's text names the lesser one, and the AGPL's the GPL.
  const gnu = /GNU (?:(A|L)\w+ )?GENERAL PUBLIC LICENSE Version (\d(?:\.\d)?)/i.exec(words)
  if (gnu)
    return `${gnu[1]?.toUpperCase() ?? ''}GPL-${gnu[2]!.includes('.') ? gnu[2] : `${gnu[2]}.0`}`
  if (/Redistributions of source code must retain/i.test(words))
    return /Neither the name|may not be used to endorse|names? of its contributors/i.test(words) ? 'BSD-3-Clause' : 'BSD-2-Clause' // i18n: SPDX's names
  return TEXTS.find(([pattern]) => pattern.test(words))?.[1] ?? null
}

const licenses = memo<{ path: string, name: string | null } | null>(256)

/** The license file at the top of a commit (a full SHA), and which license it is if that can be told. */
export function repoLicense(dir: string, commit: string) {
  return licenses(`${dir}\0${commit}`, async () => {
    const files = (await git(dir, ['ls-tree', '-z', '--name-only', commit])).split('\0')
    const path = files.find(f => /^(?:licen[cs]e|copying|unlicense)(?:[.-](?:md|txt|rst|mit|apache.*))?$/i.test(f))
    if (!path)
      return null
    const text = await git(dir, ['cat-file', 'blob', `${commit}:${path}`], { maxBuffer: 256 * 1024 }).catch(() => '')
    return { path, name: licenseOf(text) }
  })
}
