import assert from 'node:assert/strict'
import { it } from 'node:test'
import { licenseOf } from '../server/utils/license.ts'

it('licenseOf: the usual ones by their texts, the GNU ones by title and version, others unknown', () => {
  const BSD = 'Redistribution and use in source and binary forms …\n1. Redistributions of source code must retain the above copyright'
  for (const [text, name] of [
    ['MIT License\n\nCopyright (c) 2026 X\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software', 'MIT'],
    ['                                 Apache License\n                           Version 2.0, January 2004', 'Apache-2.0'],
    ['                    GNU GENERAL PUBLIC LICENSE\n                       Version 3, 29 June 2007\n\n … the GNU Lesser General Public License instead of this', 'GPL-3.0'],
    ['GNU GENERAL PUBLIC LICENSE\nVersion 2, June 1991', 'GPL-2.0'],
    ['GNU LESSER GENERAL PUBLIC LICENSE\nVersion 2.1, February 1999', 'LGPL-2.1'],
    ['GNU AFFERO GENERAL PUBLIC LICENSE\nVersion 3, 19 November 2007', 'AGPL-3.0'],
    ['Mozilla Public License Version 2.0\n====', 'MPL-2.0'],
    [`${BSD}\n3. Neither the name of the copyright holder`, 'BSD-3-Clause'],
    [BSD, 'BSD-2-Clause'],
    ['ISC License\n\nPermission to use, copy, modify, and/or distribute this software for any\npurpose with or without fee is hereby granted', 'ISC'],
    ['This is free and unencumbered software released into the public domain.', 'Unlicense'],
    ['SPDX-License-Identifier: EUPL-1.2', 'EUPL-1.2'],
    ['All rights reserved. Ask us.', null],
    ['', null],
  ] as const)
    assert.equal(licenseOf(text), name, text.slice(0, 40))
})
