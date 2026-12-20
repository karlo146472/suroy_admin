import { ArrowLeft, Download, FileUp } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { DataTable, FormField, PageHeader, StatusBadge, type BadgeTone, type Column } from '../components/ui'
import {
  destinationImportHeaders, destinationImportReport, maxImportRows, maxImportSizeMb,
  prepareDestinationImport, type ImportRow,
} from '../lib/destinationImport'
import { createDestination, fetchCategoryNames, fetchDestinationNames } from '../lib/destinations'

const rowStatus: Record<ImportRow['status'], { label: string; tone: BadgeTone }> = {
  ready: { label: 'Ready', tone: 'info' },
  invalid: { label: 'Invalid', tone: 'error' },
  failed: { label: 'Save failed', tone: 'error' },
  imported: { label: 'Imported', tone: 'success' },
}

const columns: Column<ImportRow>[] = [
  { key: 'row', header: 'Row' },
  { key: 'name', header: 'Destination' },
  { key: 'status', header: 'Status', render: (row) => <StatusBadge tone={rowStatus[row.status].tone}>{rowStatus[row.status].label}</StatusBadge> },
  {
    key: 'problems',
    header: 'Details',
    render: (row) => 'problems' in row ? (
      <ul className="import-row-problems">{row.problems.map((problem, index) => <li key={index}>{problem}</li>)}</ul>
    ) : null,
  },
]

const nameKey = (name: string) => name.trim().toLowerCase()

function downloadCsv(name: string, data: string) {
  const url = URL.createObjectURL(new Blob(['\uFEFF', data], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function saveErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message
  const code = (error as { code?: string } | null)?.code
  if (code === '42501') return 'Save was denied. Sign in again with an Admin account.'
  if (code === '23505') return 'A destination with this name already exists.'
  if (code === '23503') return 'A linked record no longer exists. Check the category and try again.'
  return 'Save could not be confirmed. Check Destinations before retrying this row.'
}

export default function ImportDestinations() {
  const [rows, setRows] = useState<ImportRow[]>([])
  const [fileName, setFileName] = useState('')
  const [fileError, setFileError] = useState('')
  const [stage, setStage] = useState<'idle' | 'checking' | 'saving'>('idle')
  const working = useRef(false)
  const ready = rows.filter((row) => row.status === 'ready')
  const invalid = rows.filter((row) => row.status === 'invalid').length
  const failed = rows.filter((row) => row.status === 'failed').length
  const imported = rows.filter((row) => row.status === 'imported').length

  async function selectFile(file: File) {
    if (working.current) return
    working.current = true
    setStage('checking')
    setFileName(file.name)
    setRows([])
    setFileError('')
    try {
      const [categories, names] = await Promise.all([fetchCategoryNames(), fetchDestinationNames()])
      setRows(await prepareDestinationImport(file, categories, names))
    } catch (error) {
      setFileError(error instanceof Error ? error.message : 'Could not load destinations and categories. Try choosing the file again.')
    } finally {
      working.current = false
      setStage('idle')
    }
  }

  async function importReadyRows() {
    if (working.current || !ready.length) return
    working.current = true
    setStage('saving')
    setFileError('')
    try {
      const currentNames = new Set((await fetchDestinationNames()).map(nameKey))
      for (const row of ready) {
        const key = nameKey(row.name)
        let result: ImportRow
        if (currentNames.has(key)) {
          result = { row: row.row, name: row.name, status: 'failed', problems: ['A destination with this name already exists.'] }
        } else {
          try {
            await createDestination(row.destination, null)
            currentNames.add(key)
            result = { row: row.row, name: row.name, status: 'imported' }
          } catch (error) {
            result = { row: row.row, name: row.name, status: 'failed', problems: [saveErrorMessage(error)] }
          }
        }
        setRows((current) => current.map((entry) => entry.row === result.row ? result : entry))
      }
    } catch {
      setFileError('Could not recheck existing destinations. Try the import again.')
    } finally {
      working.current = false
      setStage('idle')
    }
  }

  return (
    <>
      <PageHeader
        title="Import Destinations"
        description="Review a CSV or Excel workbook before saving its destinations."
        actions={
          <Link to="/destinations" className="btn">
            <ArrowLeft size={16} /> Back to Destinations
          </Link>
        }
      />
      <section className="form-card destination-import" aria-label="Destination spreadsheet">
        <div className="form-stack">
          <div>
            <button
              type="button"
              className="btn"
              onClick={() => downloadCsv('suroy-destinations-template.csv', destinationImportHeaders.join(',') + '\r\n')}
            >
              <Download size={16} /> Download CSV Template
            </button>
          </div>
          <FormField label="Destination file" hint={'CSV or .xlsx, up to ' + maxImportSizeMb + ' MB and ' + maxImportRows + ' destinations. Excel uses the first worksheet.'}>
            {(field) => (
              <input
                {...field}
                className="input"
                type="file"
                accept=".csv,.xlsx"
                disabled={stage !== 'idle'}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0]
                  event.currentTarget.value = ''
                  if (file) void selectFile(file)
                }}
              />
            )}
          </FormField>
          <details>
            <summary>Column and cell formats</summary>
            <ul>
              <li>Required columns are <code>name</code>, <code>category</code>, <code>description</code>, <code>barangay</code>, <code>latitude</code>, <code>longitude</code>, and <code>operating_hours</code>.</li>
              <li>Fill in <code>entrance_fee</code> for categories other than Stay. Enter <code>0</code> for free admission.</li>
              <li>Use a category from Suroy and coordinates within Santo Tomas. Format phone numbers as text in Excel to keep leading zeroes.</li>
              <li>Separate activities and facilities with <code>|</code>, as in <code>Hiking|Camping</code>. Use <code>Standard</code> or <code>Featured</code> for status and a direct image link for <code>image_url</code>.</li>
              <li>For expenses, enter a JSON array in one cell, such as <code>{'[{"type":"Guide","amount":300,"charge_basis":"per_group","description":"Guide fee"}]'}</code>. Leave optional columns blank when unused.</li>
            </ul>
          </details>
          {fileName && <p><strong>{fileName}</strong></p>}
          {fileError && <p className="notice notice--error" role="alert">{fileError}</p>}
          {stage === 'checking' && <p role="status">Checking spreadsheet rows…</p>}
        </div>
      </section>

      {rows.length > 0 && (
        <section className="form-card destination-import" aria-label="Import results">
          <h2 className="form-card__title">Import Results</h2>
          <p role="status">{ready.length} ready · {invalid} invalid · {imported} imported · {failed} failed</p>
          <div className="form-actions">
            <button type="button" className="btn" onClick={() => downloadCsv('suroy-destination-import-report.csv', destinationImportReport(rows))}>
              <Download size={16} /> Download Report
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={!ready.length || stage !== 'idle'}
              onClick={() => void importReadyRows()}
            >
              <FileUp size={16} /> {stage === 'saving' ? 'Importing…' : 'Import ' + ready.length + ' valid ' + (ready.length === 1 ? 'row' : 'rows')}
            </button>
          </div>
          <DataTable label="Destination import rows" columns={columns} rows={rows} getRowKey={(row) => row.row} />
        </section>
      )}
    </>
  )
}
