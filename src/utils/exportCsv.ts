import Papa from 'papaparse';
import { DataRow } from '../types/nexus';

export function downloadCsv(filename: string, rows: DataRow[], columns?: string[]) {
  if (rows.length === 0) return;
  const fields = columns && columns.length > 0 ? columns : Object.keys(rows[0]);
  const csv = Papa.unparse({
    fields,
    data: rows.map((r) => fields.map((f) => r[f] ?? '')),
  });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
