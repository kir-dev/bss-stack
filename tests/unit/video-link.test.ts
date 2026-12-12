import { describe, expect, it } from 'vitest'
import { matchCrew, parseVideoLink } from '#/lib/video-link.ts'

const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString('base64url')

describe('parseVideoLink', () => {
  it('ékezetes adatokat is visszafejt', () => {
    const data = encode({
      title: 'Gólyabál – őszi összefoglaló',
      recordedAt: '2026-11-20',
      crew: { Operatőr: ['jgipsz', 'kminta'], Vágó: ['jgipsz'] },
    })
    expect(parseVideoLink(data)).toEqual({
      title: 'Gólyabál – őszi összefoglaló',
      recordedAt: '2026-11-20',
      crew: [
        { position: 'Operatőr', username: 'jgipsz' },
        { position: 'Operatőr', username: 'kminta' },
        { position: 'Vágó', username: 'jgipsz' },
      ],
    })
  })

  it('a hiányzó vagy sérült hivatkozást figyelmen kívül hagyja', () => {
    const data = encode({ title: 'Gólyabál', recordedAt: null, crew: {} })
    for (const broken of [
      undefined,
      '',
      '%%%',
      data.slice(0, -6),
      Buffer.from('{"title":"Gólyabál"}', 'latin1').toString('base64url'),
      encode(null),
      encode('x'),
      encode([1]),
    ]) {
      expect(parseVideoLink(broken)).toBeNull()
    }
  })

  it('a hibás típusú mezőt hiányzónak veszi', () => {
    expect(
      parseVideoLink(
        encode({
          title: 5,
          recordedAt: 'tegnap',
          crew: { Operatőr: 'jgipsz', Vágó: ['kminta', 3] },
        }),
      ),
    ).toEqual({
      title: '',
      recordedAt: null,
      crew: [{ position: 'Vágó', username: 'kminta' }],
    })
    expect(parseVideoLink(encode({ title: 'Gólyabál', crew: null }))).toEqual({
      title: 'Gólyabál',
      recordedAt: null,
      crew: [],
    })
  })
})

describe('matchCrew', () => {
  const roles = [
    { id: 'r-op', name: 'Operatőr' },
    { id: 'r-vago', name: 'Vágó' },
  ]
  const members = [
    { sub: 's-1', username: 'jgipsz' },
    { sub: 's-2', username: null },
  ]
  const match = (...crew: Array<[position: string, username: string]>) =>
    matchCrew(
      crew.map(([position, username]) => ({ position, username })),
      roles,
      members,
    )

  it('kis- és nagybetűtől, szóközöktől függetlenül párosít', () => {
    expect(match(['  operatőr ', 'jgipsz'], ['Vágó', 'jgipsz'])).toEqual({
      assignments: [
        { roleId: 'r-op', memberSub: 's-1' },
        { roleId: 'r-vago', memberSub: 's-1' },
      ],
      unmatched: [],
    })
  })

  it('ugyanazt a tagot ugyanabban a szerepben egyszer veszi fel', () => {
    expect(
      match(['Operatőr', 'jgipsz'], ['operatőr', 'jgipsz']).assignments,
    ).toEqual([{ roleId: 'r-op', memberSub: 's-1' }])
  })

  it('az ismeretlen tagot és szerepet felsorolja', () => {
    expect(
      match(
        ['Operatőr', 'kminta'],
        ['Fénytechnikus', 'jgipsz'],
        ['constructor', 'jgipsz'],
        ['Operatőr', 'null'],
      ),
    ).toEqual({
      assignments: [],
      unmatched: [
        'kminta (Operatőr)',
        'jgipsz (Fénytechnikus)',
        'jgipsz (constructor)',
        'null (Operatőr)',
      ],
    })
  })
})
