import Papa from 'papaparse'
import { emptyDestinationForm, formatExpensePax, recordFromValues, validateDestination, type ExpenseValues } from './destinationForm'

export const maxImportRows = 500
export const maxImportSizeMb = 5

export const destinationImportHeaders = [
  'name', 'category', 'description', 'barangay', 'latitude', 'longitude', 'entrance_fee',
  'operating_hours', 'contact_information', 'activities', 'facilities', 'status', 'expenses', 'image_url',
] as const

type Header = (typeof destinationImportHeaders)[number]
type DestinationInput = ReturnType<typeof recordFromValues>

const requiredHeaders: Header[] = [
  'name', 'category', 'description', 'barangay', 'latitude', 'longitude', 'operating_hours',
]
const headerAliases = new Map<string, Header>([
  ['destination_name', 'name'], ['category_name', 'category'], ['opening_hours', 'operating_hours'],
  ['contact', 'contact_information'], ['featured', 'status'],
])

type SheetRow = { row: number; cells: unknown[]; errors: string[] }

export type ImportRow =
  | { row: number; name: string; status: 'ready'; destination: DestinationInput }
  | { row: number; name: string; status: 'invalid' | 'failed'; problems: string[] }
  | { row: number; name: string; status: 'imported' }

const text = (value: unknown) => value === null || value === undefined ? '' : String(value).trim()
const nameKey = (name: string) => name.trim().toLowerCase()

function readCsv(source: string): SheetRow[] {
  const csv = source.replace(/^\uFEFF/, '')
  const rows: SheetRow[] = []
  let row = 1
  let offset = 0
  Papa.parse<string[]>(csv, {
    step(result) {
      rows.push({
        row,
        cells: result.data,
        errors: result.errors.filter((error) => error.code !== 'UndetectableDelimiter').map((error) => error.message),
      })
      const end = result.meta.cursor
      row += csv.slice(offset, end).match(/\r\n|\r|\n/g)?.length ?? 0
      offset = end
    },
  })
  return rows
}

async function readSpreadsheet(file: File): Promise<SheetRow[]> {
  if (!file.size || file.size > maxImportSizeMb * 1024 * 1024) {
    throw new Error('Choose a nonempty file up to ' + maxImportSizeMb + ' MB.')
  }
  if (/\.csv$/i.test(file.name)) return readCsv(await file.text())
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import('read-excel-file/browser')
    try {
      const rows = await readSheet(file)
      return rows.map((cells, index) => ({ row: index + 1, cells, errors: [] }))
    } catch {
      throw new Error('Could not read the Excel workbook. Save it as an .xlsx file with a header row on the first worksheet.')
    }
  }
  throw new Error('Choose a CSV or Excel .xlsx file.')
}

function readHeaders(row: SheetRow) {
  if (row.errors.length) throw new Error('Header row ' + row.row + ': ' + row.errors.join(' '))
  const headings = new Map<Header, number>()
  const allowed = new Set<string>(destinationImportHeaders)
  for (const [index, cell] of row.cells.entries()) {
    const normalized = text(cell).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
    if (!normalized) continue
    const key = headerAliases.get(normalized) ?? normalized as Header
    if (!allowed.has(key)) throw new Error('Unknown column "' + text(cell) + '". Use the column names in the template.')
    if (headings.has(key)) throw new Error('The "' + key + '" column appears more than once.')
    headings.set(key, index)
  }

  const missing = requiredHeaders.filter((heading) => !headings.has(heading))
  if (missing.length) throw new Error('Missing required columns: ' + missing.join(', ') + '.')
  return headings
}

function readExpenses(source: string): ExpenseValues[] {
  if (!source) return []
  let entries: unknown
  try {
    entries = JSON.parse(source)
  } catch {
    throw new Error('Expenses must be a JSON array. Check quotes, braces, and commas.')
  }
  if (!Array.isArray(entries)) throw new Error('Expenses must be a JSON array.')

  return entries.map((entry: unknown, index) => {
    const label = 'Expense ' + (index + 1) + ': '
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(label + 'enter a cost object.')
    const cost = entry as Record<string, unknown>
    if (Object.keys(cost).some((key) => !['type', 'amount', 'charge_basis', 'pax_count', 'description'].includes(key))) {
      throw new Error(label + 'use type, amount, charge_basis, pax_count, and description.')
    }
    if (typeof cost.type !== 'string' || !cost.type.trim()) throw new Error(label + 'enter a cost type.')
    const amount = cost.amount
    if (amount != null && typeof amount !== 'number' && typeof amount !== 'string') {
      throw new Error(label + 'enter an amount or null for an unknown cost.')
    }
    const basis = cost.charge_basis
    if (basis != null && basis !== 'per_person' && basis !== 'per_group') {
      throw new Error(label + 'charge_basis must be per_person, per_group, or null.')
    }
    const paxCount = cost.pax_count ?? null
    if (paxCount !== null && (typeof paxCount !== 'number' || !Number.isInteger(paxCount) || paxCount < 1 || paxCount > 2_147_483_647)) {
      throw new Error(label + 'pax_count must be a positive whole number.')
    }
    if (cost.description != null && typeof cost.description !== 'string') {
      throw new Error(label + 'description must be text.')
    }
    const chargeBasis = basis ?? null
    return {
      type: cost.type.trim(),
      amount: text(amount),
      chargeBasis,
      pax: formatExpensePax(paxCount, chargeBasis),
      description: text(cost.description),
    }
  })
}

function readList(source: string) {
  return [...new Set(source.split('|').map((value) => value.trim()).filter(Boolean))]
}

function isImageUrl(value: string) {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
  } catch {
    return false
  }
}

export async function prepareDestinationImport(file: File, categories: string[], existingNames: string[]): Promise<ImportRow[]> {
  const [header, ...rows] = (await readSpreadsheet(file)).filter((row) => row.errors.length || row.cells.some(text))
  if (!header || !rows.length) throw new Error('Include a header row and at least one destination.')
  if (rows.length > maxImportRows) throw new Error('Import up to ' + maxImportRows + ' destinations per file.')
  const headings = readHeaders(header)
  const populatedColumns = new Set(headings.values())
  const acceptedNames = new Map<string, number>()
  const categoryByName = new Map(categories.map((category) => [nameKey(category), category]))

  return rows.map(({ row, cells, errors }): ImportRow => {
    const read = (header: Header) => text(cells[headings.get(header) ?? -1])
    const name = read('name')
    const problems = [...errors]
    const hasUnknownCell = cells.some((value, index) => !populatedColumns.has(index) && text(value))
    if (hasUnknownCell) problems.push('Data appears in a column without a recognized header.')

    const category = read('category')
    const status = read('status').toLowerCase()
    if (status && !['featured', 'standard', 'true', 'false'].includes(status)) {
      problems.push('Status must be Standard or Featured.')
    }
    const imageUrl = read('image_url')
    if (imageUrl && !isImageUrl(imageUrl)) problems.push('Image URL must be an HTTP or HTTPS link without credentials.')

    let expenses: ExpenseValues[] = []
    try {
      expenses = readExpenses(read('expenses'))
    } catch (error) {
      problems.push(error instanceof Error ? error.message : 'Invalid expenses.')
    }

    const values = {
      ...emptyDestinationForm,
      name,
      category: categoryByName.get(nameKey(category)) ?? category,
      description: read('description'),
      barangay: read('barangay'),
      latitude: read('latitude'),
      longitude: read('longitude'),
      entranceFee: read('entrance_fee'),
      operatingHours: read('operating_hours'),
      contact: read('contact_information'),
      activities: readList(read('activities')),
      facilities: readList(read('facilities')),
      status: status === 'featured' || status === 'true' ? 'Featured' as const : 'Standard' as const,
      expenses,
      imageUrl: imageUrl || null,
    }

    problems.push(...new Set(Object.values(validateDestination(values, categories, existingNames))))
    const duplicate = acceptedNames.get(nameKey(name))
    if (duplicate !== undefined) problems.push('Duplicates destination name on row ' + duplicate + '.')
    if (problems.length) return { row, name, status: 'invalid', problems }

    acceptedNames.set(nameKey(name), row)
    return { row, name, status: 'ready', destination: recordFromValues(values) }
  })
}

export function destinationImportReport(rows: ImportRow[]) {
  return Papa.unparse(
    rows.map((row) => ({
      row: row.row,
      name: row.name,
      status: row.status,
      problems: 'problems' in row ? row.problems.join(' ') : '',
    })),
    { escapeFormulae: true },
  )
}
