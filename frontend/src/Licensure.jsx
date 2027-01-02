import { useEffect, useRef, useState } from 'react';
import useConfirmAction from './ConfirmAction.jsx';
import PortalIcon from './PortalIcon.jsx';
import SortHeading from './SortHeading.jsx';
import LicensureProfile from './LicensureProfile.jsx';

import RecordImportPreview from './RecordImportPreview.jsx';

const formatNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const statuses = { passed: 'Passed', failed: 'Failed', pending: 'Pending', absent: 'Absent (historical)' };
const degreeLevels = { doctorate: 'Doctorate', masters: 'Master’s', baccalaureate: 'Baccalaureate',
  associate: 'Associate', diploma: 'Diploma', trade: 'Trade' };
const importHeaders = {
  students: 'student_id,full_name,graduation_year',
  takers: 'student_id,examinee_number,full_name,graduation_year,classification,result,percentile',
  passers: 'examinee_number,student_id',
};
const activityTypes = {
  licensure_student: 'Annual student record',
  licensure_attempt: 'Examination record',
  licensure_import: 'File import',
  board_exam_record: 'Historical examination record',
};

export function passingRate({ passing_rate: rate, provisional }) {
  return rate == null ? 'N/A' : `${formatNumber.format(rate)}%${provisional ? ' (provisional)' : ''}`;
}

function Table({ label, columns, children, empty, onSort, sort }) {
  return <div className="scorecard-table-wrap" role="region" aria-label={label} tabIndex={0}>
    <table className="scorecard-table licensure-table">
      <thead><tr>{columns.map((column) => {
        const [name, key] = Array.isArray(column) ? column : [column];
        const direction = sort?.sort === key ? (sort?.direction === 'desc' ? 'descending' : 'ascending') : undefined;
        return key ? <SortHeading key={name} label={name} direction={direction} onSort={() => onSort(key)} />
          : <th key={name} scope="col">{name}</th>;
      })}</tr></thead>
      <tbody>{empty ? <tr><td colSpan={columns.length}><div className="managed-empty" role="status">{empty}</div></td></tr> : children}</tbody>
    </table>
  </div>;
}

export function LicensureMetrics({ performance }) {
  const totals = performance?.overall;
  const metrics = [
    ['Taker attempts', 'takers', 'board-exams', 'gold'], ['Unique students', 'unique_students', 'faculty', 'lavender'],
    ['Passers', 'passed', 'check', 'green'],
    ['Failed', 'failed', 'board-exams', 'blush'], ['Pending', 'pending', 'audit', 'lavender'],
    ['Passing percentage', 'passing_rate', 'reports', 'gold'],
  ];
  return <div className="summary-grid licensure-metrics">
    {metrics.map(([label, key, icon, color]) => <article className="summary-card" key={key}>
      <div className="summary-top"><span>{label}</span><span className={`summary-icon ${color}`}><PortalIcon name={icon} /></span></div>
      <strong>{totals ? (key === 'passing_rate' && totals.passing_rate === null ? 'N/A'
        : `${formatNumber.format(totals[key])}${key === 'passing_rate' ? '%' : ''}`) : '—'}</strong>
      {key === 'passing_rate' && totals?.provisional && <small>Provisional while results are pending</small>}
    </article>)}
  </div>;
}

export function LicensureActivity({ rows, onOpen }) {
  return <section className="scorecard-panel performance-panel">
    <div className="panel-heading"><h2>Licensure activity</h2>
      {onOpen && <button type="button" className="panel-link" onClick={onOpen}>View activity history <span aria-hidden="true">→</span></button>}
    </div>
    <Table label="Licensure activity" columns={['Date and time', 'Account', 'Action', 'Record']}
      empty={!rows?.length && 'No recorded activity.'}>
      {rows?.map((row) => <tr key={row.id}>
        <td><time dateTime={row.created_at}>{new Date(row.created_at).toLocaleString()}</time></td>
        <td>{row.display_name || 'Account unavailable'}</td>
        <td className="licensure-action">{row.action}</td>
        <td>{activityTypes[row.entity]}{row.affected_rows
          ? ` · ${row.affected_rows} ${row.import_mode === 'students' ? 'student' : row.import_mode === 'passers' ? 'passer' : 'taker'} rows`
          : row.entity_id && ` #${row.entity_id}`}</td>
      </tr>)}
    </Table>
  </section>;
}

export function LicensureTrend({ rows = [], onOpen }) {
  const chartRows = rows.filter((row) => row.exam_year != null && row.passing_rate != null);
  return <section className="scorecard-panel performance-panel">
    <div className="panel-heading"><h2>Annual passing percentages</h2>
      {onOpen && <button type="button" className="panel-link" onClick={onOpen}>Open licensure reports <span aria-hidden="true">→</span></button>}
    </div>
    {chartRows.length ? <ul className="licensure-trend" aria-label="Annual passing percentages">
      {(onOpen ? chartRows.slice(-6) : chartRows).map((row) => <li key={row.exam_year}>
        <span>{row.exam_year}</span>
        <span className="progress-track" aria-hidden="true"><span className={row.provisional ? 'provisional' : ''} style={{ width: `${row.passing_rate}%` }} /></span>
        <strong>{passingRate(row)}</strong>
      </li>)}
    </ul> : <div className="managed-empty">No passing percentages are available for these filters.</div>}
  </section>;
}

function PerformanceTable({ title, rows, annual = false, program = false }) {
  const columns = [annual ? 'Examination year' : 'Group', ...(program ? ['Department'] : []),
    'Taker attempts', 'Unique students', 'Passers', 'Failed', 'Pending', 'Passing percentage', ...(annual ? ['Year-to-year change'] : [])];
  return <section className="scorecard-panel performance-panel">
    <div className="panel-heading"><h2>{title}</h2></div>
    <Table label={title} columns={columns} empty={!rows.length && 'No records match these filters.'}>
      {rows.map((row) => <tr key={`${row.department || ''}:${row.label}`}>
        <td><strong>{row.label}</strong></td>{program && <td>{row.department}</td>}
        {['takers', 'unique_students', 'passed', 'failed', 'pending'].map((key) => <td key={key}>{formatNumber.format(row[key])}</td>)}
        <td>{passingRate(row)}</td>
        {annual && <td>{row.change_pp == null ? '—' : `${row.change_pp > 0 ? '+' : ''}${formatNumber.format(row.change_pp)} pp${row.change_provisional ? ' (provisional)' : ''}`}</td>}
      </tr>)}
    </Table>
  </section>;
}

function Select({ label, value = '', onChange, options, empty = 'Select', required = false, disabled = false }) {
  return <label><span>{label}</span><select value={value} onChange={(event) => onChange(event.target.value)} required={required} disabled={disabled}>
    <option value="">{empty}</option>
    {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
  </select></label>;
}

function CatalogFields({ values, change, lookups, required = false, readOnly = false, showCampus = true }) {
  const catalog = lookups?.catalog_choices || [];
  const campus = String(values.campus_id ?? '');
  const scoped = catalog.filter((item) => !campus || String(item.campus_id) === campus);
  const list = scoped.filter((item) => (!required || item.exam_source)
    && (!values.department_id || String(item.department_id) === String(values.department_id)));
  const selected = list.find((item) => String(item.choice_program_id) === String(values.program_id));
  const parentId = values.catalog_program_id || selected?.program_id || values.program_id || '';
  const parent = list.filter((item) => String(item.program_id) === String(parentId));
  const programs = [...new Map(list.map((item) => [item.program_id, item.program])).entries()];
  const eligible = new Set(scoped.filter((item) => !required || item.exam_source).map((item) => String(item.department_id)));
  const departments = (lookups?.departments || []).filter((item) => eligible.has(String(item.id)));
  return <>
    {showCampus && <Select label="Campus" value={campus} onChange={(value) => change({ campus_id: value, department_id: '', program_id: '', catalog_program_id: '' })}
      options={(lookups?.campuses || []).map(({ id, name }) => [id, name])}
      empty={required ? 'Select campus' : 'All campuses'} required={required} disabled={readOnly} />}
    <Select label="Department" value={values.department_id} onChange={(value) => change({ department_id: value, program_id: '', catalog_program_id: '' })}
      options={departments.map((item) => [item.id, item.name])} empty="All departments" disabled={readOnly || required && !campus} />
    <Select label="Academic program" value={required ? parentId : values.program_id} onChange={(value) => {
      const choice = list.find((item) => String(item.program_id) === value);
      change(required
        ? { department_id: choice?.department_id ?? '', catalog_program_id: value, program_id: choice?.major_name ? '' : value }
        : { program_id: value });
    }} options={programs} empty={required ? 'Select program' : 'All programs'} required={required}
      disabled={readOnly || required && !campus} />
    {required && campus && !scoped.some((item) => item.exam_source)
      && <p className="field-hint">No verified licensure exams are listed for this campus.</p>}
    {required && parent.some((item) => item.major_name) && <Select label="Major" value={values.program_id}
      onChange={(value) => change({ program_id: value, catalog_program_id: parentId })}
      options={parent.map((item) => [item.choice_program_id, item.major_name])} required disabled={readOnly} />}
  </>;
}

function LicensureFilters({ view, drafts, setDrafts, lookups, apply, clear, passersOnly }) {
  const change = (values) => setDrafts((current) => ({ ...current, ...values }));
  const schedules = (view === 'students' ? lookups?.schedules : lookups?.exam_periods) ?? [];
  const batches = [...new Set([1, 2, ...schedules.filter((row) => row.exam_batch && (!drafts.exam_year || String(row.exam_year ?? 'unknown') === drafts.exam_year)).map((row) => Number(row.exam_batch))])].sort((a, b) => a - b);
  const years = [...new Set([...schedules.map((row) => row.exam_year), drafts.exam_year].filter((year) => year && year !== 'unknown').map(String))]
    .sort((left, right) => Number(right) - Number(left));
  const scheduleOptions = [...new Set(schedules
    .filter((row) => (!drafts.exam_year || String(row.exam_year ?? 'unknown') === drafts.exam_year)
      && (!drafts.batch || String(row.exam_batch) === String(drafts.batch)))
    .map((row) => row.schedule).filter(Boolean))].sort();
  const academicYears = [...new Set([...(lookups?.academic_years ?? []), drafts.academic_year].filter(Boolean))].sort().reverse();
  return <form className="faculty-tools licensure-filters" onSubmit={(event) => { event.preventDefault(); apply(); }}>
    <CatalogFields values={drafts} change={change} lookups={lookups} showCampus={view !== 'students'} />
    {view !== 'catalog' && <>
      <Select label="Academic year" value={drafts.academic_year} onChange={(value) => change({ academic_year: value })}
        options={academicYears.map((year) => [year, year])} empty="All academic years" />
      {view !== 'attempts' && <Select label="Examination year" value={drafts.exam_year} onChange={(value) => change({ exam_year: value, schedule: '', batch: '' })}
        options={[...years.map((year) => [year, year]), ...(drafts.exam_year === 'unknown' || schedules.some((row) => row.exam_year == null) ? [['unknown', 'Year unspecified']] : [])]} empty="All examination years" />}
      <Select label="Date or schedule" value={drafts.schedule} onChange={(value) => change({ schedule: value })}
        options={scheduleOptions.map((schedule) => [schedule, schedule])} empty="All schedules" />
    </>}
    {['performance', 'schedules'].includes(view) && <Select label="Examination batch" value={drafts.batch}
      onChange={(value) => change({ batch: value, schedule: '' })} options={batches.map((batch) => [batch, batchLabel(batch)])} empty="All batches" />}
    {!passersOnly && ['attempts', 'performance'].includes(view) && <Select label="Result" value={drafts.result} onChange={(value) => change({ result: value })}
      options={Object.entries(statuses)} empty="All results" />}
    {['attempts', 'students'].includes(view) && <label className="licensure-search"><span>{view === 'attempts' ? 'Name, student ID, or examinee number' : 'Student ID or name'}</span><input type="search" maxLength={180}
      value={drafts.q ?? ''} onChange={(event) => change({ q: event.target.value })} /></label>}
    <div className="licensure-actions"><button className="submit-button" type="submit">Apply filters</button>
      <button className="outline-button" type="button" onClick={clear}>Clear filters</button></div>
  </form>;
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const batchLabel = (batch) => ({ 1: '1st Batch', 2: '2nd Batch', 3: '3rd Batch' }[batch] || `Batch ${batch}`);

function Editor({ action, lookups, defaults, close, save, saving, confirm }) {
  const { mode, importing, row } = action;
  const student = mode === 'students';
  const taker = mode === 'takers';
  const passer = mode === 'passers';
  const finalize = mode === 'finalize';
  const title = importing ? `Import ${mode}` : row ? `Edit ${student ? 'annual student record' : 'examination record'}`
    : student ? 'Add annual student record' : taker ? 'Add examination taker' : finalize ? 'Finalize official results' : 'Record examination passer';
  const [values, setValues] = useState(() => ({
    department_id: defaults.department_id ?? '',
    program_id: defaults.program_id ?? '',
    academic_year: defaults.academic_year ?? '',
    [student ? 'planned_exam_year' : 'exam_year']: defaults.exam_year === 'unknown' ? '' : defaults.exam_year ?? '',
    [student ? 'planned_schedule' : 'schedule']: defaults.schedule ?? '',
    exam_batch: defaults.batch || '',
    classification: 'first_time', result: 'pending',
    ...(row ?? {}),
    ...(row && taker ? { classification: Number(row.first_time) ? 'first_time' : 'repeater' } : {}),
  }));
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const change = (updates) => {
    setPreview(null);
    setValues((current) => ({ ...current, ...updates }));
  };
  const scheduleOptions = [...new Set((lookups?.exam_periods || [])
    .filter((period) => String(period.exam_year) === String(values.exam_year)
      && String(period.program_id) === String(values.program_id) && String(period.campus_id) === String(values.campus_id))
    .map(({ schedule }) => schedule))];
  const exam = lookups?.catalog_choices?.find((choice) => String(choice.campus_id) === String(values.campus_id)
    && String(choice.choice_program_id) === String(values.program_id));
  function field(name, label, { required = false, type = 'text', maxLength, placeholder, readOnly = false, min = 1900, max = 2200 } = {}) {
    return <label><span>{label}</span><input type={type} value={values[name] ?? ''} placeholder={placeholder} maxLength={maxLength}
      min={type === 'number' ? min : undefined} max={type === 'number' ? max : undefined}
      onChange={(event) => change({ [name]: event.target.value })} required={required} readOnly={readOnly} /></label>;
  }
  return <form className="workspace-form licensure-editor" onSubmit={async (event) => {
    event.preventDefault();
    if (row && !await confirm({ title: 'Save changes?', description: `Update the record for ${row.full_name}.`, action: 'Save changes' })) return;
    if (finalize && !await confirm({ title: 'Finalize official results?',
      description: 'Mark the remaining verified pending takers for this schedule as Failed.', action: 'Finalize results' })) return;
    if (importing && !preview) setPreview(await save(mode, values, file, true));
    else await save(mode, values, file);
  }}>
    <div className="workspace-form-heading"><strong>{title}</strong></div>
    {importing && <div className="licensure-import-help">
      <p>Choose a UTF-8 CSV or Excel .xlsx file up to 2 MB and 2,000 rows. Use the first worksheet and store IDs and examinee numbers as text to preserve leading zeros.</p>
      {taker && <p>Use <strong>first_time</strong> or <strong>repeater</strong> for classification. Results can be pending, passed, or failed. Blank results are pending.</p>}
      {passer && <p>Each examinee number must match a taker in the selected program, year, and schedule. Student ID is optional.</p>}
      <button className="outline-button" type="button" onClick={() => download(
        new Blob([`${importHeaders[mode]}\r\n`], { type: 'text/csv;charset=utf-8' }), `licensure-${mode}-template.csv`
      )}>Download CSV template</button>
    </div>}
    {taker && row && <p className="licensure-import-help">Edit student details in Student Records.</p>}
    <fieldset className="workspace-fields" disabled={saving}>
      <CatalogFields values={values} change={(updates) => change({ ...updates, ...(passer || finalize ? { schedule: '' } : {}) })}
        lookups={lookups} required />
      {!passer && !finalize && field('academic_year', 'Academic year', { required: student, maxLength: 20, placeholder: '2025-2026', readOnly: Boolean(taker && row) })}
      {field(student ? 'planned_exam_year' : 'exam_year', student ? 'Planned examination year' : 'Examination year',
        { required: !student && (!row || row.exam_year != null), type: 'number' })}
      {passer || finalize ? <Select label="Examination schedule" value={values.schedule ?? ''} onChange={(value) => change({ schedule: value })}
        options={scheduleOptions.map((schedule) => [schedule, schedule])} required />
        : field(student ? 'planned_schedule' : 'schedule', 'Examination schedule',
          { required: taker && !values.exam_date, maxLength: 120, placeholder: 'YYYY-MM-DD or schedule label' })}
      {!importing && !finalize && field('student_number', 'Student ID', { required: student && (!row || row.student_number != null), maxLength: 80, readOnly: Boolean(taker && row) })}
      {!importing && (taker || passer) && field('examinee_number', 'Official examinee number', { required: passer || values.result !== 'absent', maxLength: 80 })}
      {!importing && !passer && !finalize && field('full_name', 'Full name', { required: student || !values.student_number?.trim(), maxLength: 180, readOnly: Boolean(taker && row) })}
      {!importing && !passer && !finalize && field('graduation_year', 'Year of graduation', { type: 'number', readOnly: Boolean(taker && row) })}
      {taker && <>
        <label><span>Examination name</span><input readOnly value={exam?.exam_name ?? ''} /></label>
        {field('exam_date', 'Examination date', { type: 'date', required: !row && !/^\d{4}-\d{1,2}-\d{1,2}$/.test(values.schedule || '') })}
        <label><span>Examination batch number</span><input type="number" min="1" max="32767" required={!row}
          value={values.exam_batch ?? ''} onChange={(event) => change({ exam_batch: event.target.value })} /></label>
        {!importing && <>
          {field('student_email', 'Student email', { type: 'email', maxLength: 254 })}
          {field('enrollment_year', 'Year enrolled', { type: 'number' })}
          {field('attempt_count', 'Total examination attempts', { type: 'number', min: 1, max: 99 })}
          <Select label="Taker classification" value={values.classification} onChange={(value) => change({ classification: value })}
            options={[[ 'first_time', 'First-time taker' ], [ 'repeater', 'Repeater' ]]} required />
          <Select label="Examination result" value={values.result} onChange={(value) => change({ result: value })}
            options={Object.entries(statuses).filter(([key]) => key !== 'absent' || row?.result === 'absent')} required />
          <label><span>Score (%)</span><input type="number" min="0" max="100" step=".01" value={values.percentile ?? ''}
            onChange={(event) => change({ percentile: event.target.value })} /></label>
        </>}
      </>}
      {finalize && <label className="decision-review-check">
        <input type="checkbox" required checked={Boolean(values.confirmed)} onChange={(event) => change({ confirmed: event.target.checked })} />
        I verified that the official results for this schedule are complete.
      </label>}
      {importing && <label><span>Spreadsheet file</span><input type="file" accept=".xlsx,.csv" required
        onChange={(event) => { setFile(event.target.files[0] ?? null); setPreview(null); }} /></label>}
      {importing && <RecordImportPreview preview={preview} columns={[
        ['student_number', 'Student ID'], ...(!student ? [['examinee_number', 'Examinee number']] : []),
        ...(!passer ? [['full_name', 'Full name']] : []),
      ]} />}
      <div className="licensure-actions"><button className="submit-button" type="submit" disabled={saving || Boolean(preview?.issues.length)}>
        {saving ? 'Working…' : importing ? (preview ? 'Confirm import' : 'Preview import') : finalize ? 'Finalize results' : 'Save record'}
      </button><button className="outline-button" type="button" onClick={close}>Cancel</button></div>
    </fieldset>
  </form>;
}

function RecordTable({ view, rows, edit, openProfile, changeArchive, sort, onSort }) {
  const students = view === 'students';
  const columns = [['Student', 'name'], ...(!students ? [['Examinee number', 'examinee_number'], 'Classification', ['Result', 'result'], 'Score (%)'] : []),
    ['Department and program', 'program'], ['Academic year', 'academic_year'], ['Graduation year', 'graduation_year'],
    students ? 'Planned examination' : ['Examination year and schedule', 'exam_year'],
    ...(students ? [] : ['Date added', ['Last updated', 'updated_at']]), ...(edit || changeArchive ? ['Actions'] : [])];
  return <Table label={students ? 'Annual student records' : 'Examination records'} columns={columns}
    onSort={onSort} sort={sort}
    empty={!rows.length && 'No records match these filters.'}>
    {rows.map((row) => <tr key={row.id}>
      <td>{students ? <strong>{row.full_name}</strong> : <button className="faculty-name-trigger" type="button" aria-haspopup="dialog" aria-label={`View examination profile for ${row.full_name}`} onClick={(event) => openProfile(row, event.currentTarget)}>{row.full_name}</button>}<small>{row.student_number || 'Student ID unavailable'}</small></td>
      {!students && <>
        <td>{row.examinee_number || (row.examinee_number_missing ? 'Needs verification' : '—')}</td>
        <td>{row.result === 'absent' ? '—' : Number(row.first_time) ? 'First-time taker' : 'Repeater'}</td>
        <td><span className={`kpi-status ${row.result === 'passed' ? 'met' : row.result === 'failed' ? 'attention' : row.result === 'pending' ? 'review' : 'pending'}`}>{statuses[row.result]}</span></td>
        <td className="numeric-cell">{row.percentile ?? '—'}</td>
      </>}
      <td>{row.program_name || row.program}{row.major_name && <small>{row.major_name}</small>}
        <small>{row.department}{row.campus ? ` · ${row.campus}` : ''}</small></td>
      <td>{row.academic_year}</td><td>{row.graduation_year || '—'}</td>
      <td>{(students ? row.planned_exam_year : row.exam_year) || '—'}<small>{students ? row.planned_schedule : row.schedule}</small>
        {!students && row.exam_date && row.exam_date !== row.schedule && <small>{row.exam_date}</small>}
        {row.exam_batch && <small>{batchLabel(row.exam_batch)}</small>}
        {row.exam_name && <small>{row.exam_name}</small>}</td>
      {!students && <><td>{row.created_at ? new Date(row.created_at).toLocaleDateString() : '—'}</td>
        <td>{row.updated_at ? new Date(row.updated_at).toLocaleDateString() : '—'}</td></>}
      {(edit || changeArchive) && <td><div className="record-actions">
        {edit && <button className="outline-button icon-button" type="button" onClick={() => edit(row)} aria-label={`Edit ${row.full_name}`} title="Edit record"><PortalIcon name="edit" /></button>}
        {changeArchive && <button className={`outline-button icon-button${row.archived_at ? '' : ' danger-action'}`} type="button" onClick={(event) => changeArchive(row, event.currentTarget)}
          aria-label={`${row.archived_at ? 'Restore' : 'Archive'} examination record for ${row.full_name}`} title={row.archived_at ? "Restore record" : "Archive record"}>
          <PortalIcon name={row.archived_at ? "licensure-activity" : "delete"} />
        </button>}
      </div></td>}
    </tr>)}
  </Table>;
}

function scheduleScope(row, filters = {}) {
  return {
    academic_year: filters.academic_year || '',
    department_id: String(row.department_id),
    program_id: String(row.program_id),
    campus_id: row.campus_id == null ? '' : String(row.campus_id),
    exam_year: String(row.exam_year ?? 'unknown'),
    schedule: row.schedule,
    batch: filters.batch || '',
  };
}

function ScheduleTable({ rows, open, pendingOnly = false }) {
  return <Table label={pendingOnly ? 'Examination lists with pending results' : 'Examination lists'}
    columns={['Academic program', 'Examination period', 'Takers', 'Passers', 'Failed', 'Pending', 'Actions']}
    empty={!rows.length && (pendingOnly ? 'No examination lists have pending results.' : 'No examination lists match these filters.')}>
    {rows.map((row) => <tr key={[row.program_id, row.campus_id, row.exam_year, row.schedule].join(':')}>
      <td><strong>{row.program}</strong><small>{[row.department, row.campus].filter(Boolean).join(' · ')}</small></td>
      <td>{row.exam_year ?? 'Year unspecified'}<small>{row.schedule}</small></td>
      {['takers', 'passed', 'failed', 'pending'].map((key) => <td key={key}>{formatNumber.format(row[key])}</td>)}
      <td><button type="button" className="outline-button" onClick={() => open(row)}
        aria-label={'Open ' + row.program + ' ' + (row.exam_year ?? 'year unspecified') + ' ' + row.schedule}>
        {pendingOnly ? 'Review results' : 'Open list'}
      </button></td>
    </tr>)}
  </Table>;
}

function ManagementActions({ open, onNavigate, disabled }) {
  return <div className="licensure-management-actions">
    <section className="scorecard-panel performance-panel">
      <div className="panel-heading"><h2>Annual student records</h2></div>
      <div className="licensure-actions">
        <button className="submit-button" type="button" disabled={disabled} onClick={() => open('students')}>Add student</button>
        <button className="outline-button" type="button" disabled={disabled} onClick={() => open('students', true)}>Import students</button>
        <button className="panel-link" type="button" onClick={() => onNavigate('students')}>Open student records</button>
        <button className="panel-link" type="button" onClick={() => onNavigate('licensure-catalog')}>Departments and programs</button>
      </div>
    </section>
    <section className="scorecard-panel performance-panel">
      <div className="panel-heading"><h2>Board examination records</h2></div>
      <div className="licensure-actions">
        <button className="submit-button" type="button" disabled={disabled} onClick={() => open('takers')}>Add taker</button>
        <button className="outline-button" type="button" disabled={disabled} onClick={() => open('passers')}>Record passer</button>
        <button className="panel-link" type="button" onClick={() => onNavigate('board-exams')}>Open examination lists</button>
      </div>
    </section>
  </div>;
}

function ManagementSummary({ operations, lookups, onOpen }) {
  const totals = [
    ['Annual student records', operations.annual_records, 'students', 'gold'],
    ['Examination takers', operations.exam.takers, 'board-exams', 'blush'],
    ['Pending examination results', operations.exam.pending, 'audit', 'lavender'],
    ['Board examination programs', lookups.programs.filter((program) => Number(program.board_exam)).length, 'programs', 'green'],
  ];
  return <>
    <div className="summary-grid licensure-metrics">
      {totals.map(([name, count, icon, color]) => <article className="summary-card" key={name}>
        <div className="summary-top"><span>{name}</span><span className={'summary-icon ' + color}><PortalIcon name={icon} /></span></div>
        <strong>{formatNumber.format(count)}</strong>
      </article>)}
    </div>
    <section className="scorecard-panel performance-panel">
      <div className="panel-heading"><h2>Examination lists with pending results</h2></div>
      <ScheduleTable rows={operations.pending_schedules} open={onOpen} pendingOnly />
    </section>
  </>;
}

function ArchiveDialog({ row, busy, notice, close, submit }) {
  const ref = useRef(null);
  const verb = row.archived_at ? 'Restore' : 'Archive';
  useEffect(() => {
    const modal = ref.current;
    modal.showModal();
    return () => modal.close();
  }, []);

  return <dialog ref={ref} className="licensure-profile-modal" aria-labelledby="licensure-archive-heading"
    onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}>
    <div className="licensure-profile-content">
      <h2 id="licensure-archive-heading">{verb} examination outcome</h2>
      <p><strong>{row.full_name}</strong> · {row.program} · {row.schedule}</p>
      <p>{row.archived_at ? 'Restoring includes this outcome in the examination list and performance totals.'
        : 'Archiving removes this outcome from the active list and performance totals. LEMU can review or restore it from Archived outcomes.'}</p>
      {notice?.error && <p className="dashboard-error" role="alert">{notice.text}</p>}
      <div className="licensure-actions">
        <button className="outline-button" type="button" disabled={busy} onClick={close}>Cancel</button>
        <button className="submit-button" type="button" disabled={busy} onClick={submit}>{busy ? 'Saving…' : verb + ' outcome'}</button>
      </div>
    </div>
  </dialog>;
}

export default function Licensure({ endpoint, view, canEdit, initialFilters = {}, onNavigate, recordRevision }) {
  const [confirm, confirmation] = useConfirmAction();
  const outcomeTrigger = useRef(null);
  const managedExams = canEdit && view === 'attempts';
  const [examTab, setExamTab] = useState('outcomes');
  const [listFilters, setListFilters] = useState({});
  const viewingLists = managedExams && examTab === 'lists';
  const archived = managedExams && examTab === 'archived';
  const passersOnly = view === 'attempts' && examTab === 'passers';
  const effectiveView = viewingLists ? 'schedules' : view;
  const [filters, setFilters] = useState(initialFilters);
  const [drafts, setDrafts] = useState(initialFilters);
  const [state, setState] = useState({ data: null, query: '', error: '' });
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState(null);
  const [profile, setProfile] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const criteria = new URLSearchParams({ view: effectiveView });
  if (archived) criteria.set('archive', 'archived');
  for (const [name, value] of Object.entries(filters)) if (value) criteria.set(name, value);
  if (passersOnly) criteria.set('result', 'passed');
  const query = `${criteria}&page=${page}`;
  const { data } = state;
  const current = state.query === query;
  const ready = current && !state.error && !!data;
  const loading = !current || !data && !state.error;

  useEffect(() => {
    let request;
    let disposed = false;
    async function load() {
      request?.abort();
      const next = new AbortController();
      request = next;
      try {
        const response = await fetch(`${endpoint}?${query}`, { credentials: 'include', signal: next.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load licensure records.');
        if (!disposed && !next.signal.aborted) setState({ data, query, error: '' });
      } catch (error) {
        if (!disposed && !next.signal.aborted) setState((previous) => ({ ...previous, query, error: error.message }));
      }
    }
    load();
    return () => {
      disposed = true;
      request?.abort();
    };
  }, [endpoint, query, revision, recordRevision]);

  function open(mode, importing = false, row = null) {
    setNotice(null);
    setEditor({ mode, importing, row });
  }

  async function save(mode, values, file, preview = false) {
    setSaving(true);
    setNotice(null);
    try {
      const headers = file ? { 'X-Licensure-Import': '1' } : { 'Content-Type': 'application/json' };
      let body;
      if (file) {
        body = new FormData();
        for (const [key, value] of Object.entries({ ...values, mode, preview: preview ? '1' : '0' })) if (value != null) body.set(key, value);
        body.set('file', file);
      } else {
        body = JSON.stringify({ ...values, mode });
      }
      const response = await fetch(endpoint, { method: 'POST', credentials: 'include', headers, body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save the record.');
      if (preview) return result;
      setEditor(null);
      setNotice({ text: file ? `Imported ${result.rows} ${result.rows === 1 ? 'row' : 'rows'}.`
        : mode === 'delete' ? 'Examination record deleted.'
          : mode === 'finalize' ? `Updated ${result.rows} pending results to Failed.` : 'Record saved.' });
      setRevision((current) => current + 1);
    } catch (error) {
      setNotice({ error: true, text: error.message });
      return null;
    } finally {
      setSaving(false);
    }
  }

  function closeOutcomeDialog() {
    setArchiveTarget(null);
    setProfile(null);
    setNotice(null);
    requestAnimationFrame(() => outcomeTrigger.current?.focus());
  }

  async function updateArchive() {
    setSaving(true);
    setNotice(null);
    try {
      const archiving = !archiveTarget.archived_at;
      const response = await fetch(endpoint, { method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: archiving ? 'archive' : 'restore', id: archiveTarget.id, version: archiveTarget.version }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not update the examination outcome.');
      setArchiveTarget(null);
      setNotice({ text: archiving ? 'Outcome archived.' : 'Outcome restored.' });
      setPage(1);
      setRevision((current) => current + 1);
    } catch (error) {
      setNotice({ error: true, text: error.message });
    } finally {
      setSaving(false);
    }
  }

  async function exportCsv() {
    setNotice(null);
    try {
      const response = await fetch(`${endpoint}?${criteria}&export=csv`, { credentials: 'include' });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Could not export the report.');
      }
      download(await response.blob(), view === 'performance' ? 'licensure-performance.csv' : 'licensure-examination-records.csv');
    } catch (error) {
      setNotice({ error: true, text: error.message });
    }
  }

  function apply(next) {
    setFilters(next);
    setDrafts(next);
    setPage(1);
  }

  function changeExamTab(next) {
    if (next === examTab) return;
    if (viewingLists) setListFilters(filters);
    setExamTab(next);
    setEditor(null);
    setNotice(null);
    apply(next === 'lists' ? listFilters : filters);
  }

  function openSchedule(row) {
    setListFilters(filters);
    setExamTab('outcomes');
    setEditor(null);
    setNotice(null);
    apply(scheduleScope(row, filters));
  }

  const items = data?.items ?? [];
  const performance = data?.performance;
  const lookups = data?.lookups;
  const records = effectiveView === 'students' || effectiveView === 'attempts';
  const home = view === 'operations';
  const periods = lookups?.exam_periods || [];
  const years = [...new Set([filters.exam_year, ...periods.map((row) => String(row.exam_year ?? 'unknown'))].filter(Boolean))]
    .sort((a, b) => Number(b === 'unknown' ? 0 : b) - Number(a === 'unknown' ? 0 : a));
  const batches = [...new Set([1, 2, ...periods.filter((row) => row.exam_batch && (!filters.exam_year
    || String(row.exam_year ?? 'unknown') === filters.exam_year)).map((row) => Number(row.exam_batch)),
    ...(filters.batch ? [Number(filters.batch)] : [])])].sort((a, b) => a - b);
  function changePeriod(year, batch = '') { apply({ ...drafts, exam_year: year, batch, schedule: '' }); }
  function sortRecords(sort) { apply({ ...filters, sort, direction: filters.sort === sort && filters.direction !== 'desc' ? 'desc' : 'asc' }); }
  return <div className="dashboard-content licensure-workspace" aria-busy={loading}>
    {confirmation}
    {home && <>
      <div className="overview-heading"><div><h2>LEMU dashboard</h2>
        <p>Maintain student rosters and board examination outcomes across academic programs.</p></div></div>
      <ManagementActions open={open} onNavigate={onNavigate} disabled={!lookups || saving} />
    </>}
    {view === 'attempts' && <nav className="licensure-actions licensure-tabs" aria-label="Examination records views">
      {[
        ...(managedExams ? [['lists', 'Examination lists']] : []), ['outcomes', 'Student outcomes'], ['passers', 'Passers'],
        ...(managedExams ? [['archived', 'Archived outcomes']] : []),
      ].map(([id, label]) => <button key={id} className="outline-button" type="button" aria-current={examTab === id ? 'page' : undefined}
        disabled={saving} onClick={() => changeExamTab(id)}>{label}</button>)}
    </nav>}
    {effectiveView === 'attempts' && <div className="faculty-tools record-year-tools">
      <Select label="Examination year" value={filters.exam_year ?? ''} onChange={(year) => changePeriod(year)}
        options={years.map((year) => [year, year === 'unknown' ? 'Year unspecified' : year])} empty="All Records" />
      <div className="licensure-actions" role="group" aria-label="Examination batch">
        {[['', 'All Students'], ...batches.map((batch) => [String(batch), batchLabel(batch)])].map(([batch, label]) =>
          <button key={batch} type="button" className={(filters.batch ?? '') === batch ? 'submit-button' : 'outline-button'}
            aria-pressed={(filters.batch ?? '') === batch} onClick={() => changePeriod(filters.exam_year ?? '', batch)}>{label}</button>)}
      </div>
    </div>}
    {view !== 'activity' && !home && <LicensureFilters view={effectiveView} drafts={drafts} setDrafts={setDrafts} lookups={lookups}
      apply={() => apply(drafts)} clear={() => apply({})} passersOnly={passersOnly} />}
    <div className="licensure-actions">
      {canEdit && view === 'students' && <><button className="submit-button" type="button" disabled={!lookups} onClick={() => open('students')}>Add student</button>
        <button className="outline-button" type="button" disabled={!lookups} onClick={() => open('students', true)}>Import students</button></>}
      {managedExams && !archived && <><button className="submit-button" type="button" disabled={!lookups} onClick={() => open('takers')}>Add taker</button>
        <button className="outline-button" type="button" disabled={!lookups} onClick={() => open('passers')}>Record passer</button>
        <button className="outline-button" type="button" disabled={!lookups} onClick={() => open('takers', true)}>Import takers</button>
        <button className="outline-button" type="button" disabled={!lookups} onClick={() => open('passers', true)}>Import passers</button>
        <button className="outline-button" type="button" disabled={!lookups} onClick={() => open('finalize')}>Finalize official results</button></>}
      {['performance', 'attempts'].includes(effectiveView) && !archived && <button className="outline-button" type="button" disabled={!ready} onClick={exportCsv}>
        {view === 'performance' ? 'Export performance report (CSV)' : 'Export examination records (CSV)'}
      </button>}
      {!canEdit && view === 'performance' && <button className="outline-button" type="button" onClick={() => onNavigate('ai-support')}>Open decision support</button>}
    </div>
    {notice && !archiveTarget && <div className={notice.error ? 'dashboard-error' : 'scorecard-message'} role={notice.error ? 'alert' : 'status'}>{notice.text}</div>}
    {editor && <Editor key={`${editor.mode}:${editor.importing}:${editor.row?.id ?? ''}`} action={editor} lookups={lookups}
      defaults={filters} close={() => { setEditor(null); setNotice(null); }} save={save} saving={saving} confirm={confirm} />}
    {loading && <div className="managed-empty" role="status">Loading licensure records…</div>}
    {current && state.error && <div className="dashboard-error load-error" role="alert">{state.error}
      <button className="outline-button" type="button" onClick={() => setRevision((current) => current + 1)}>Try again</button></div>}
    {ready && home && <>
      <ManagementSummary operations={data.operations} lookups={lookups}
        onOpen={(row) => onNavigate('board-exams', false, { ...scheduleScope(row), result: 'pending' })} />
      <LicensureActivity rows={data.activity} onOpen={() => onNavigate('licensure-activity')} />
    </>}
    {ready && viewingLists && <section className="scorecard-panel performance-panel">
      <div className="panel-heading"><h2>Examination lists by program and schedule</h2></div>
      <ScheduleTable rows={items} open={openSchedule} />
    </section>}
    {ready && view === 'performance' && <>
      <LicensureMetrics performance={performance} />
      <LicensureTrend rows={performance.annual} />
        <PerformanceTable title="Annual performance comparison" rows={performance.annual} annual />
        <PerformanceTable title="Performance by examination batch" rows={performance.batch} />
        <PerformanceTable title="Department performance" rows={performance.department} />
        <PerformanceTable title="Academic program performance" rows={performance.program} program />
        <PerformanceTable title="Performance by taker classification" rows={performance.classification} />
        <PerformanceTable title="Campus performance" rows={performance.campus} />
        <PerformanceTable title="Program performance by campus" rows={performance.program_campus} program />
      <LicensureActivity rows={data.activity} onOpen={() => onNavigate('licensure-activity')} />
    </>}
    {ready && effectiveView === 'attempts' && <LicensureMetrics performance={performance} />}
    {ready && records && <section className="scorecard-panel performance-panel">
      <div className="panel-heading"><h2>{view === 'students' ? 'Annual student records' : archived ? 'Archived examination outcomes'
        : passersOnly ? 'Examination passers' : 'Examination takers and outcomes'}</h2>{effectiveView === 'attempts' && <span className="record-count">{formatNumber.format(performance.overall.records)} records</span>}</div>
      <RecordTable view={view} rows={items} sort={filters} onSort={sortRecords} openProfile={(row, trigger) => { outcomeTrigger.current = trigger; setProfile(row); }}
        changeArchive={managedExams ? (row, trigger) => { outcomeTrigger.current = trigger; setNotice(null); setArchiveTarget(row); } : null}
        edit={canEdit && !archived ? (row) => open(view === 'students' ? 'students' : 'takers', false, row) : null} />
    </section>}
    {archiveTarget && <ArchiveDialog row={archiveTarget} busy={saving} notice={notice}
      close={closeOutcomeDialog} submit={updateArchive} />}
    {profile && <LicensureProfile recordRevision={recordRevision} endpoint={endpoint} row={profile} canEdit={canEdit && !profile.archived_at}
      onEditStudent={(row) => { setProfile(null); open('students', false, { ...row, id: row.student_id, version: row.student_version }); }}
      onEditOutcome={(row) => { setProfile(null); open('takers', false, row); }}
      onClose={closeOutcomeDialog} onSaved={() => setRevision((current) => current + 1)} />}
    {ready && view === 'activity' && <LicensureActivity rows={items} />}
    {ready && view === 'catalog' && <section className="scorecard-panel performance-panel">
      <div className="panel-heading"><h2>Campus and program catalog</h2><p>S.Y. 2025–2026</p></div>
      <Table label="Campus and program catalog" columns={['Campus', 'Academic program', 'Degree level', 'Major', 'Verified examination']}>
        {lookups.catalog_choices.filter((choice) => (!filters.campus_id || String(choice.campus_id) === filters.campus_id)
          && (!filters.department_id || String(choice.department_id) === filters.department_id)
          && (!filters.program_id || String(choice.program_id) === filters.program_id))
          .map((choice) => <tr key={choice.campus_id + ':' + choice.choice_program_id}>
          <td>{choice.campus}</td><td>{choice.program}</td><td>{degreeLevels[choice.degree_level] ?? choice.degree_level}</td><td>{choice.major_name || '—'}</td>
          <td>{choice.exam_source ? <a href={choice.exam_source} target="_blank" rel="noreferrer">{choice.exam_name}</a> : '—'}</td>
        </tr>)}
      </Table>
    </section>}
    {ready && (records || viewingLists || view === 'activity') && (data.has_more || page > 1) && <nav className="licensure-actions" aria-label="Record pages">
      <button className="outline-button" type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span>Page {page}</span><button className="outline-button" type="button" disabled={!data.has_more} onClick={() => setPage(page + 1)}>Next</button>
    </nav>}
  </div>;
}
