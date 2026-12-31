import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import type { ReactNode } from 'react'
import { EmptyState } from '#/components/PageStates.tsx'

export type AdminColumn<TRow, TSortField extends string = string> =
  | {
      key: TSortField
      header: string
      render: (row: TRow) => ReactNode
      /** The primary (bold) row in card view. */
      primary?: boolean
      sortable: true
    }
  | {
      key: string
      header: string
      render: (row: TRow) => ReactNode
      /** The primary (bold) row in card view. */
      primary?: boolean
      sortable?: false
    }

export function ResponsiveTable<TRow, TSortField extends string = string>({
  columns,
  rows,
  emptyTitle,
  emptyDescription,
  sort,
  onSort,
}: {
  columns: Array<AdminColumn<TRow, TSortField>>
  rows: readonly TRow[]
  emptyTitle: string
  emptyDescription?: string
  sort?: { field: TSortField; dir: 'asc' | 'desc' }
  onSort?: (field: TSortField) => void
}) {
  if (rows.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />
  }

  const sortableColumns = columns.filter(
    (
      column,
    ): column is Extract<AdminColumn<TRow, TSortField>, { sortable: true }> =>
      column.sortable === true,
  )

  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-(--nav-border-b) text-xs text-(--bss-text-secondary)">
              {columns.map((column) => {
                if (column.sortable && onSort !== undefined) {
                  const isActive = sort?.field === column.key
                  const ariaSort = isActive
                    ? sort.dir === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                  return (
                    <th
                      key={column.key}
                      scope="col"
                      aria-sort={ariaSort}
                      className="px-2 py-2"
                    >
                      <button
                        type="button"
                        onClick={() => onSort(column.key)}
                        className="inline-flex cursor-pointer items-center gap-1 text-left font-bold hover:text-(--orange)"
                      >
                        {column.header}
                        {isActive ? (
                          sort.dir === 'asc' ? (
                            <ArrowUp
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <ArrowDown
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                          )
                        ) : (
                          <ArrowUpDown
                            className="h-3.5 w-3.5 shrink-0 opacity-40"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </th>
                  )
                }

                return (
                  <th key={column.key} scope="col" className="px-2 py-2">
                    {column.header}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr
                key={index}
                className="border-b border-(--nav-border-b)/50 align-top"
              >
                {columns.map((column) => (
                  <td key={column.key} className="px-2 py-2">
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-3 md:hidden">
        {onSort !== undefined &&
          sortableColumns.length > 0 &&
          sort !== undefined && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-1 flex-col gap-1 text-xs text-(--bss-text-secondary)">
                Rendezés
                <select
                  value={sort.field}
                  onChange={(event) => {
                    const selected = sortableColumns.find(
                      (column) => column.key === event.target.value,
                    )
                    if (selected !== undefined) {
                      onSort(selected.key)
                    }
                  }}
                  className="h-9 rounded border border-(--nav-border-b) bg-(--nav-search-bg) px-2 text-sm text-(--bss-text) outline-none"
                >
                  {sortableColumns.map((column) => (
                    <option key={column.key} value={column.key}>
                      {column.header}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => onSort(sort.field)}
                aria-label={
                  sort.dir === 'asc'
                    ? 'Rendezés iránya: növekvő, váltás csökkenőre'
                    : 'Rendezés iránya: csökkenő, váltás növekvőre'
                }
                className="h-9 shrink-0 rounded border border-(--nav-border-b) px-3 text-sm text-(--bss-text) hover:border-(--orange) hover:text-(--orange)"
              >
                {sort.dir === 'asc' ? '↑ Növekvő' : '↓ Csökkenő'}
              </button>
            </div>
          )}
        {rows.map((row, index) => (
          <div
            key={index}
            className="rounded border border-(--nav-border-b) p-3"
          >
            {columns.map((column) => (
              <div key={column.key} className="py-0.5 text-sm">
                <span className="mr-2 text-xs text-(--bss-text-secondary)">
                  {column.header}:
                </span>
                <span className={column.primary ? 'font-bold' : undefined}>
                  {column.render(row)}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  )
}
