// @vitest-environment jsdom
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { PgDialect } from 'drizzle-orm/pg-core'
import * as adminVideoSort from '#/lib/admin-video-sort.ts'
import {
  ADMIN_VIDEO_SORT_FIELDS,
  DEFAULT_ADMIN_VIDEO_SORT,
  defaultDirectionForSort,
  nextAdminVideoSort,
  parseAdminVideoSort,
  toAdminVideoSortSearchParams,
} from '#/lib/admin-video-sort.ts'
import type {
  AdminVideoSort,
  AdminVideoSortField,
  SortDirection,
} from '#/lib/admin-video-sort.ts'
import {
  VIDEO_STATUS_LABELS,
  VIDEO_STATUS_OPTIONS,
  VISIBILITY_LABELS,
  videoStatusLabel,
} from '#/lib/admin-labels.ts'
import { buildAdminVideoOrderBy } from '#/server/admin/video-list.ts'
import { ResponsiveTable } from '#/components/admin/ResponsiveTable.tsx'
import type { AdminColumn } from '#/components/admin/ResponsiveTable.tsx'

afterEach(cleanup)

describe('admin-video-sort konstansok és alapértelmezett irányok', () => {
  it('tartalmazza mind a 8 rendezhető oszlopot és nem exportál használatlan címketérképet', () => {
    expect(ADMIN_VIDEO_SORT_FIELDS).toEqual([
      'title',
      'status',
      'visibility',
      'event',
      'recordedAt',
      'publishedAt',
      'views',
      'updated',
    ])
    expect(DEFAULT_ADMIN_VIDEO_SORT).toEqual({ field: 'updated', dir: 'desc' })
    expect('ADMIN_VIDEO_SORT_LABELS' in adminVideoSort).toBe(false)
  })

  it('szöveges/kategória mezőkhöz asc, dátum/szám mezőkhöz desc alapirányt ad', () => {
    const ascFields: Array<AdminVideoSortField> = [
      'title',
      'status',
      'visibility',
      'event',
    ]
    const descFields: Array<AdminVideoSortField> = [
      'recordedAt',
      'publishedAt',
      'views',
      'updated',
    ]

    for (const field of ascFields) {
      expect(defaultDirectionForSort(field)).toBe('asc')
    }
    for (const field of descFields) {
      expect(defaultDirectionForSort(field)).toBe('desc')
    }
  })
})

describe('parseAdminVideoSort', () => {
  it('üres vagy ismeretlen sort paraméternél az alapértelmezettre esik vissza', () => {
    const invalidInputs = [
      {},
      { sort: undefined, dir: undefined },
      { sort: '' },
      { sort: 'unknown' },
      { sort: 123 },
      { sort: null },
      { sort: 'invalid', dir: 'asc' },
    ]

    for (const raw of invalidInputs) {
      expect(parseAdminVideoSort(raw)).toEqual({
        field: 'updated',
        dir: 'desc',
      })
    }
  })

  it('mind a 8 mezőt elfogadja, és hiányzó dir esetén a mező alapértelmezett irányát használja', () => {
    for (const field of ADMIN_VIDEO_SORT_FIELDS) {
      expect(parseAdminVideoSort({ sort: field })).toEqual({
        field,
        dir: defaultDirectionForSort(field),
      })
    }
  })

  it('érvénytelen dir érték esetén a mező alapértelmezett irányára esik vissza', () => {
    for (const invalidDir of [undefined, '', 'up', 'down', 'ASC', 1, null]) {
      expect(parseAdminVideoSort({ sort: 'title', dir: invalidDir })).toEqual({
        field: 'title',
        dir: 'asc',
      })
      expect(parseAdminVideoSort({ sort: 'views', dir: invalidDir })).toEqual({
        field: 'views',
        dir: 'desc',
      })
    }
  })

  it('megőrzi a megadott asc és desc irányt minden mezőnél', () => {
    const dirs: Array<SortDirection> = ['asc', 'desc']
    for (const field of ADMIN_VIDEO_SORT_FIELDS) {
      for (const dir of dirs) {
        expect(parseAdminVideoSort({ sort: field, dir })).toEqual({
          field,
          dir,
        })
      }
    }
  })
})

describe('nextAdminVideoSort', () => {
  it('az aktív mezőre kattintva átfordítja az irányt asc és desc között', () => {
    expect(
      nextAdminVideoSort({ field: 'updated', dir: 'desc' }, 'updated'),
    ).toEqual({ field: 'updated', dir: 'asc' })

    expect(
      nextAdminVideoSort({ field: 'updated', dir: 'asc' }, 'updated'),
    ).toEqual({ field: 'updated', dir: 'desc' })

    expect(nextAdminVideoSort({ field: 'title', dir: 'asc' }, 'title')).toEqual(
      { field: 'title', dir: 'desc' },
    )

    expect(
      nextAdminVideoSort({ field: 'title', dir: 'desc' }, 'title'),
    ).toEqual({ field: 'title', dir: 'asc' })
  })

  it('másik mezőre kattintva arra vált a mező alapértelmezett irányával', () => {
    const currentDesc: AdminVideoSort = { field: 'updated', dir: 'desc' }
    const currentAsc: AdminVideoSort = { field: 'title', dir: 'asc' }

    for (const field of ADMIN_VIDEO_SORT_FIELDS) {
      if (field !== currentDesc.field) {
        expect(nextAdminVideoSort(currentDesc, field)).toEqual({
          field,
          dir: defaultDirectionForSort(field),
        })
      }
      if (field !== currentAsc.field) {
        expect(nextAdminVideoSort(currentAsc, field)).toEqual({
          field,
          dir: defaultDirectionForSort(field),
        })
      }
    }
  })
})

describe('toAdminVideoSortSearchParams', () => {
  it('az alapértelmezett rendezésnél undefined paramétereket ad vissza', () => {
    expect(
      toAdminVideoSortSearchParams({ field: 'updated', dir: 'desc' }),
    ).toEqual({ sort: undefined, dir: undefined })
  })

  it('nem alapértelmezett rendezésnél megtartja a sort és dir paramétereket', () => {
    expect(
      toAdminVideoSortSearchParams({ field: 'updated', dir: 'asc' }),
    ).toEqual({ sort: 'updated', dir: 'asc' })

    expect(
      toAdminVideoSortSearchParams({ field: 'title', dir: 'asc' }),
    ).toEqual({ sort: 'title', dir: 'asc' })

    expect(
      toAdminVideoSortSearchParams({ field: 'views', dir: 'desc' }),
    ).toEqual({ sort: 'views', dir: 'desc' })
  })
})

describe('VIDEO_STATUS_OPTIONS és videoStatusLabel', () => {
  it('nem tartalmazza a trash státuszt, de tartalmazza a draft, published, archived opciókat', () => {
    const values = VIDEO_STATUS_OPTIONS.map((option) => option.value)
    expect(values).not.toContain('trash')
    expect(values).toContain('draft')
    expect(values).toContain('published')
    expect(values).toContain('archived')
  })

  it('a videoStatusLabel továbbra is Lomtár címkét ad a trash státuszra', () => {
    expect(videoStatusLabel('trash')).toBe('Lomtár')
  })
})

describe('buildAdminVideoOrderBy SQL generálás', () => {
  const dialect = new PgDialect()

  function compileOrderBy(field: AdminVideoSortField, dir: SortDirection) {
    const clauses = buildAdminVideoOrderBy({ field, dir })
    return clauses.map((clause) => dialect.sqlToQuery(clause))
  }

  it('magyar ICU kollációt (hu-x-icu) használ a cím és esemény rendezéshez', () => {
    const titleAsc = compileOrderBy('title', 'asc')
      .map((q) => q.sql)
      .join(', ')
    expect(titleAsc).toContain('collate "hu-x-icu"')

    const eventDesc = compileOrderBy('event', 'desc')
      .map((q) => q.sql)
      .join(', ')
    expect(eventDesc).toContain('collate "hu-x-icu"')
    expect(eventDesc.toLowerCase()).toContain('nulls last')
  })

  it('a status és visibility CASE kifejezéseket az admin-labels térképekből építi fel', () => {
    const statusQuery = compileOrderBy('status', 'asc')[0]
    expect(statusQuery.sql).toContain('collate "hu-x-icu"')
    for (const [statusKey, statusLabel] of Object.entries(
      VIDEO_STATUS_LABELS,
    )) {
      expect(statusQuery.params).toContain(statusKey)
      expect(statusQuery.params).toContain(statusLabel)
    }

    const visibilityQuery = compileOrderBy('visibility', 'asc')[0]
    expect(visibilityQuery.sql).toContain('collate "hu-x-icu"')
    for (const [visKey, [, visLabel]] of Object.entries(VISIBILITY_LABELS)) {
      expect(visibilityQuery.params).toContain(visKey)
      expect(visibilityQuery.params).toContain(visLabel)
    }
  })

  it('minden mezőnél id desc másodlagos rendezéssel zár', () => {
    for (const field of ADMIN_VIDEO_SORT_FIELDS) {
      for (const dir of ['asc', 'desc'] as const) {
        const compiled = compileOrderBy(field, dir)
        const last = compiled.at(-1)?.sql.toLowerCase() ?? ''
        expect(last).toContain('"id"')
        expect(last).toContain('desc')
      }
    }
  })
})

describe('ResponsiveTable rendezés', () => {
  interface SampleRow {
    id: number
    title: string
    views: number
    note: string
  }

  type SampleSortField = 'title' | 'views'

  const rows: Array<SampleRow> = [
    { id: 1, title: 'Első videó', views: 120, note: 'megjegyzés' },
    { id: 2, title: 'Második videó', views: 45, note: 'másik' },
  ]

  const columns: Array<AdminColumn<SampleRow, SampleSortField>> = [
    {
      key: 'title',
      header: 'Cím',
      primary: true,
      sortable: true,
      render: (row) => row.title,
    },
    {
      key: 'views',
      header: 'Megtekintés',
      sortable: true,
      render: (row) => String(row.views),
    },
    {
      key: 'note',
      header: 'Megjegyzés',
      render: (row) => row.note,
    },
  ]

  it('asztali táblázatban gombokat és helyes aria-sort attribútumot renderel a rendezhető oszlopokhoz', () => {
    const receivedFields: Array<SampleSortField> = []
    const onSort = vi.fn((field: SampleSortField) => {
      receivedFields.push(field)
    })
    const { container, rerender } = render(
      React.createElement(ResponsiveTable<SampleRow, SampleSortField>, {
        columns,
        rows,
        emptyTitle: 'Üres',
        sort: { field: 'title', dir: 'asc' },
        onSort,
      }),
    )

    const headers = Array.from(container.querySelectorAll('thead th'))
    expect(headers).toHaveLength(3)

    const [titleTh, viewsTh, noteTh] = headers

    expect(titleTh.getAttribute('aria-sort')).toBe('ascending')
    expect(viewsTh.getAttribute('aria-sort')).toBe('none')
    expect(noteTh.getAttribute('aria-sort')).toBeNull()

    const titleBtn = titleTh.querySelector('button')
    const viewsBtn = viewsTh.querySelector('button')
    const noteBtn = noteTh.querySelector('button')

    expect(titleBtn).not.toBeNull()
    expect(viewsBtn).not.toBeNull()
    expect(noteBtn).toBeNull()
    expect(noteTh.textContent).toContain('Megjegyzés')

    fireEvent.click(titleBtn!)
    expect(onSort).toHaveBeenNthCalledWith(1, 'title')

    fireEvent.click(viewsBtn!)
    expect(onSort).toHaveBeenNthCalledWith(2, 'views')
    expect(receivedFields).toEqual(['title', 'views'])

    rerender(
      React.createElement(ResponsiveTable<SampleRow, SampleSortField>, {
        columns,
        rows,
        emptyTitle: 'Üres',
        sort: { field: 'views', dir: 'desc' },
        onSort,
      }),
    )

    const updatedHeaders = Array.from(container.querySelectorAll('thead th'))
    expect(updatedHeaders[0].getAttribute('aria-sort')).toBe('none')
    expect(updatedHeaders[1].getAttribute('aria-sort')).toBe('descending')
    expect(updatedHeaders[2].getAttribute('aria-sort')).toBeNull()
  })

  it('mobil rendezés vezérlőket (select és irányváltó gomb) renderel és meghívja az onSort callbacket', () => {
    const onSort = vi.fn((_field: SampleSortField) => {})
    const { container } = render(
      React.createElement(ResponsiveTable<SampleRow, SampleSortField>, {
        columns,
        rows,
        emptyTitle: 'Üres',
        sort: { field: 'title', dir: 'asc' },
        onSort,
      }),
    )

    const select = container.querySelector('select')
    expect(select).not.toBeNull()
    expect(select!.value).toBe('title')

    const optionValues = Array.from(select!.querySelectorAll('option')).map(
      (option) => option.value,
    )
    expect(optionValues).toEqual(['title', 'views'])

    fireEvent.change(select!, { target: { value: 'views' } })
    expect(onSort).toHaveBeenNthCalledWith(1, 'views')

    const mobileButtons = Array.from(
      container.querySelectorAll('button'),
    ).filter((button) => button.closest('table') === null)
    expect(mobileButtons).toHaveLength(1)

    fireEvent.click(mobileButtons[0])
    expect(onSort).toHaveBeenNthCalledWith(2, 'title')
  })

  it('az asztali táblázat konténere overflow-x-auto osztályú, hogy közepes szélességen se lógjon túl az oldalon', () => {
    const { container } = render(
      React.createElement(ResponsiveTable<SampleRow, SampleSortField>, {
        columns,
        rows,
        emptyTitle: 'Üres',
      }),
    )

    const table = container.querySelector('table')
    expect(table?.parentElement?.classList.contains('overflow-x-auto')).toBe(
      true,
    )
  })
})
