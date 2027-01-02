export default function RecordImportPreview({ preview, columns }) {
  if (!preview) return null;
  return <div className="licensure-import-help" role="status">
    <p>{preview.rows} rows checked. {preview.issues.length
      ? `${preview.issues.length} rows need review. Correct the file and preview it again.`
      : 'Review the sample, then confirm the import.'}</p>
    {preview.issues.length > 0 && <details open>
      <summary>Rows to review</summary>
      <ul className="record-import-issues">{preview.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
    </details>}
    {preview.sample.length > 0 && <div className="scorecard-table-wrap" role="region" aria-label="Import preview" tabIndex={0}>
      <table className="scorecard-table">
        <caption>Preview of up to {preview.sample.length} validated rows</caption>
        <thead><tr><th scope="col">Row</th>{columns.map(([key, label]) => <th key={key} scope="col">{label}</th>)}</tr></thead>
        <tbody>{preview.sample.map((row) => <tr key={row.row}><td>{row.row}</td>
          {columns.map(([key]) => <td key={key}>{row[key] || '—'}</td>)}
        </tr>)}</tbody>
      </table>
    </div>}
  </div>;
}
