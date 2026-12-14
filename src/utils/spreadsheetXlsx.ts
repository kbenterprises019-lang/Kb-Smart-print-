import JSZip from 'jszip';

function escapeXml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function colIndexToLetter(index: number): string {
  let col = '';
  let n = index + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

function colLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

/**
 * Exports a 2D array of strings/numbers to a standard Microsoft Excel (.xlsx) Blob
 * with full English & Kannada UTF-8 Unicode support.
 */
export async function exportRowsToXlsx(rows: Array<Array<string | number>>, sheetName = 'Sheet1'): Promise<Blob> {
  const zip = new JSZip();
  const safeSheetName = sheetName.replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Sheet1';

  const sheetRowsXml = rows
    .map((row, rIdx) => {
      const cellsXml = row
        .map((cell, cIdx) => {
          const ref = `${colIndexToLetter(cIdx)}${rIdx + 1}`;
          if (typeof cell === 'number' && Number.isFinite(cell)) {
            return `<c r="${ref}"><v>${cell}</v></c>`;
          }
          const text = String(cell ?? '');
          const asNum = text.trim() !== '' && /^-?\d+(\.\d+)?$/.test(text.trim()) ? Number(text) : NaN;
          if (Number.isFinite(asNum)) {
            return `<c r="${ref}"><v>${asNum}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rIdx + 1}">${cellsXml}</row>`;
    })
    .join('');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${escapeXml(safeSheetName)}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheetRowsXml}</sheetData>
</worksheet>`
  );

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function exportRowsToCsv(rows: Array<Array<string | number>>): Blob {
  const csv = rows
    .map((row) =>
      row
        .map((cell) => {
          const s = String(cell ?? '');
          if (/[",\r\n]/.test(s)) {
            return `"${s.replace(/"/g, '""')}"`;
          }
          return s;
        })
        .join(',')
    )
    .join('\r\n');
  return new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
}

export function parseCsvText(text: string): string[][] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.length > 0);
  return lines.slice(0, 100).map((line) => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        result.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current);
    return result;
  });
}

/**
 * Safely reads rows from an uploaded .xlsx or .csv file using JSZip + DOMParser.
 */
export async function readSpreadsheetFile(file: File): Promise<{
  rows: string[][];
  sheetCount: number;
}> {
  if (file.name.toLowerCase().endsWith('.csv')) {
    const text = await file.text();
    return { rows: parseCsvText(text), sheetCount: 1 };
  }

  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const sharedStrings: string[] = [];
  const ssFile = zip.file('xl/sharedStrings.xml');
  if (ssFile) {
    const ssXml = await ssFile.async('text');
    const siBlocks = ssXml.match(/<si>[\s\S]*?<\/si>/g) || [];
    for (const block of siBlocks) {
      const parts = Array.from(block.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)).map((m) =>
        unescapeXml(m[1])
      );
      sharedStrings.push(parts.join(''));
    }
  }

  const sheetFiles = Object.keys(zip.files)
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
    .sort();

  const firstSheet = sheetFiles[0] ? zip.file(sheetFiles[0]) : null;
  if (!firstSheet) {
    return { rows: [['Spreadsheet loaded']], sheetCount: 1 };
  }

  const xml = await firstSheet.async('text');
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'application/xml');
  const rowNodes = Array.from(doc.getElementsByTagName('row')).slice(0, 80);

  const parsedRows: string[][] = [];
  let maxCols = 1;

  for (const rowNode of rowNodes) {
    const rowArr: string[] = [];
    const cellNodes = Array.from(rowNode.getElementsByTagName('c'));
    for (const cell of cellNodes) {
      const ref = cell.getAttribute('r') || '';
      const colMatch = ref.match(/^([A-Z]+)/);
      const colIdx = colMatch ? colLettersToIndex(colMatch[1]) : rowArr.length;
      const type = cell.getAttribute('t');
      let val = '';

      if (type === 's') {
        const idx = Number(cell.getElementsByTagName('v')[0]?.textContent || '-1');
        val = idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : '';
      } else if (type === 'inlineStr') {
        val = cell.getElementsByTagName('t')[0]?.textContent || '';
      } else {
        val = cell.getElementsByTagName('v')[0]?.textContent || '';
      }

      rowArr[colIdx] = val;
      if (colIdx + 1 > maxCols) maxCols = colIdx + 1;
    }
    parsedRows.push(rowArr);
  }

  const normalized = parsedRows.map((r) => {
    const copy = Array.from({ length: Math.min(maxCols, 20) }, (_, i) => r[i] ?? '');
    return copy;
  });

  return {
    rows: normalized.length > 0 ? normalized : [['']],
    sheetCount: Math.max(1, sheetFiles.length),
  };
}
