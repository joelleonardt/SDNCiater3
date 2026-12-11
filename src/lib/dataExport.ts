import { downloadBlob } from './pdfGenerator'

export type ExportCell = string | number | boolean | null | undefined

/**
 * Normalisasi nama file agar aman di semua sistem operasi.
 */
export function sanitizeFilename(base: string): string {
  const cleaned = base
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return cleaned || 'ekspor-data'
}

function neutralizeFormulaPrefix(text: string): string {
  if (/^[=+\-@\t\r]/.test(text)) {
    return `'${text}`
  }
  return text
}

function escapeCsvCell(value: ExportCell): string {
  if (value == null) return ''
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  const safeText = neutralizeFormulaPrefix(String(value))
  if (/[",\n\r]/.test(safeText)) {
    return `"${safeText.replace(/"/g, '""')}"`
  }
  return safeText
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function sanitizeSheetName(name: string): string {
  const cleaned = name
    .replace(/[:\\/?*[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return (cleaned || 'Data').slice(0, 31)
}

/**
 * Bangun konten CSV ber-encoding UTF-8 BOM (agar langsung terbaca rapi di Excel).
 */
export function buildCsvContent(
  headers: string[],
  rows: ExportCell[][],
  metadataRows: ExportCell[][] = []
): string {
  const lines: string[] = []
  for (const metaRow of metadataRows) {
    lines.push(metaRow.map(escapeCsvCell).join(','))
  }
  if (metadataRows.length > 0) {
    lines.push('')
  }
  lines.push(headers.map(escapeCsvCell).join(','))
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','))
  }
  return `\uFEFF${lines.join('\r\n')}`
}

function buildExcelXmlCell(value: ExportCell, styleId?: string): string {
  const styleAttr = styleId ? ` ss:StyleID="${styleId}"` : ''
  if (value == null || value === '') {
    return `<Cell${styleAttr}><Data ss:Type="String"></Data></Cell>`
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<Cell${styleAttr}><Data ss:Type="Number">${value}</Data></Cell>`
  }
  const safeText = neutralizeFormulaPrefix(String(value))
  return `<Cell${styleAttr}><Data ss:Type="String">${escapeXml(safeText)}</Data></Cell>`
}

/**
 * Bangun dokumen Excel SpreadsheetML 2003 (.xls) yang mendukung banyak kolom,
 * tipe angka vs teks, serta formatting judul/header tanpa library eksternal.
 */
export function buildExcelXml(
  sheetName: string,
  headers: string[],
  rows: ExportCell[][],
  options: {
    title?: string
    subtitle?: string
    metadataRows?: ExportCell[][]
  } = {}
): string {
  const safeSheet = escapeXml(sanitizeSheetName(sheetName))
  const xmlRows: string[] = []

  if (options.title) {
    xmlRows.push(`<Row>${buildExcelXmlCell(options.title, 'sTitle')}</Row>`)
  }
  if (options.subtitle) {
    xmlRows.push(`<Row>${buildExcelXmlCell(options.subtitle, 'sSubtitle')}</Row>`)
  }
  if (options.metadataRows && options.metadataRows.length > 0) {
    for (const metaRow of options.metadataRows) {
      xmlRows.push(`<Row>${metaRow.map((c) => buildExcelXmlCell(c)).join('')}</Row>`)
    }
  }
  if (options.title || options.subtitle || (options.metadataRows && options.metadataRows.length > 0)) {
    xmlRows.push('<Row></Row>')
  }

  xmlRows.push(`<Row>${headers.map((h) => buildExcelXmlCell(h, 'sHeader')).join('')}</Row>`)
  for (const row of rows) {
    xmlRows.push(`<Row>${row.map((cell) => buildExcelXmlCell(cell)).join('')}</Row>`)
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Default" ss:Name="Normal">
      <Alignment ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11"/>
    </Style>
    <Style ss:ID="sTitle">
      <Font ss:FontName="Calibri" ss:Size="13" ss:Bold="1"/>
    </Style>
    <Style ss:ID="sSubtitle">
      <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#4B5563"/>
    </Style>
    <Style ss:ID="sHeader">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#1F2937"/>
      <Interior ss:Color="#F3F4F6" ss:Pattern="Solid"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/>
      </Borders>
    </Style>
  </Styles>
  <Worksheet ss:Name="${safeSheet}">
    <Table>
      ${xmlRows.join('\n      ')}
    </Table>
  </Worksheet>
</Workbook>`
}

/**
 * Unduh data sebagai file CSV (.csv).
 */
export function exportToCsv(
  filename: string,
  headers: string[],
  rows: ExportCell[][],
  metadataRows: ExportCell[][] = []
): void {
  const csv = buildCsvContent(headers, rows, metadataRows)
  const finalName = filename.toLowerCase().endsWith('.csv') ? filename : `${filename}.csv`
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  downloadBlob(blob, finalName)
}

/**
 * Unduh data sebagai file Microsoft Excel (.xls).
 */
export function exportToExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: ExportCell[][],
  options: {
    title?: string
    subtitle?: string
    metadataRows?: ExportCell[][]
  } = {}
): void {
  const xml = buildExcelXml(sheetName, headers, rows, options)
  const finalName = filename.toLowerCase().endsWith('.xls') ? filename : `${filename}.xls`
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' })
  downloadBlob(blob, finalName)
}
