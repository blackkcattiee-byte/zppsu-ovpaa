import { useEffect, useRef, useState } from 'react';
import useConfirmAction from './ConfirmAction.jsx';
import PortalIcon from './PortalIcon.jsx';
import RecordImportPreview from './RecordImportPreview.jsx';
import SortHeading from './SortHeading.jsx';
import { FacultyProfileDialog } from './Workspace.jsx';

export const FACULTY_OVERVIEW_LABELS = {
  regular: 'Regular faculty', visiting: 'Visiting lecturers', bachelors: 'Bachelor’s', masters: 'Master’s',
  doctorate: 'Doctoral', post_doctorate: 'Postdoctoral',
};

const education = [['bachelors', 'Bachelor’s'], ['masters', 'Master’s'], ['doctorate', 'Doctoral'],
  ['post_doctorate', 'Postdoctoral'], ['other', 'Other']];
const employment = [['regular', 'Regular'], ['visiting', 'Visiting lecturer']];
const accreditationStatus = [['unverified', 'Unverified'], ['current', 'Current'], ['candidate', 'Under review'], ['expired', 'Expired'], ['planned', 'Planned']];
const accreditationTones = { current: 'met', candidate: 'review', expired: 'attention', planned: 'pending' };
const studyFields = [['studying_masters', 'Master’s'], ['studying_doctorate', 'Doctoral'], ['studying_post_doctorate', 'Postdoctoral']];
const facultyTemplate = 'employee_no,full_name,academic_year,department_id,program_id,campus_id,appointment_type,academic_rank,application_date,degree_level,degree_name,field_of_study,institution,year_completed,graduation_date,additional_qualifications,studying_masters,studying_doctorate,studying_post_doctorate';
const pageSize = 15;

const facultyFields = [
  ['full_name', 'Full name', 'text', true], ['employee_no', 'University number', 'text', true], ['academic_year', 'Academic year', 'text', true],
  ['department_id', 'Department', 'departments', true], ['program_id', 'Academic program', 'programs'],
  ['campus_id', 'Campus', 'campuses'], ['appointment_type', 'Employment status', employment, true],
  ['academic_rank', 'Academic rank', 'text'], ['application_date', 'Date of application', 'date'],
  ['degree_name', 'Degree name', 'text'], ['degree_level', 'Degree level', education],
  ['field_of_study', 'Field of study', 'text'], ['institution', 'Institution', 'text'], ['year_completed', 'Year completed', 'number'], ['graduation_date', 'Graduation date', 'date'],
  ['additional_qualifications', 'Additional qualifications', 'textarea'],
];
const accreditationFields = [
  ['program_id', 'Academic program', 'programs', true], ['campus_id', 'Campus', 'campuses', true],
  ['accreditation_year', 'Accreditation year', 'number', true], ['accreditation_level', 'Accreditation level', 'text', true],
  ['accrediting_body', 'Accrediting body', 'text'], ['status', 'Recorded status', accreditationStatus, true],
  ['valid_from', 'Valid from', 'date'], ['valid_until', 'Valid until', 'date'],
  ['evidence_url', 'Evidence link', 'url'], ['notes', 'Notes', 'textarea'],
];

const facultyColumns = [['full_name', 'Faculty member'], ['academic_year', 'Academic year'], ['department', 'Department'],
  ['assignments', 'Roster assignments'], ['appointment_type', 'Employment status'], ['academic_rank', 'Rank'],
  ['attainment_levels', 'Education'], ['studies', 'Graduate studies']];
const accreditationColumns = [['program', 'Program'], ['accreditation_year', 'Year'], ['department', 'Department'],
  ['campus', 'Campus'], ['major', 'Major'], ['accrediting_body', 'Accrediting body'], ['accreditation_level', 'Level'], ['effective_status', 'Status'],
  ['valid_from', 'Valid from'], ['valid_until', 'Valid until'], ['document_name', 'Evidence']];

const options = (rows = []) => rows.map(({ id, name }) => [id, name]);
const yearLabel = (year, faculty) => faculty ? `AY ${String(year).replace('-', '–')}` : String(year);

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Select({ label, value = '', onChange, choices, empty = 'Select…', required = false }) {
  return <label><span>{label}</span><select value={value ?? ''} required={required} onChange={(event) => onChange(event.target.value)}>
    <option value="">{empty}</option>
    {choices.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
  </select></label>;
}

function Evidence({ row, endpoint }) {
  let link;
  try {
    if (row.evidence_url && ['http:', 'https:'].includes(new URL(row.evidence_url).protocol)) link = row.evidence_url;
  } catch {
    link = null;
  }
  return <div className="accreditation-evidence">{row.documents?.map(({ id, name }) =>
    <a key={id} href={`${endpoint}?id=${id}`}>{name}</a>)}
    {link && <a href={link} target="_blank" rel="noreferrer">Open evidence link</a>}
    {!row.documents?.length && !link && '—'}
  </div>;
}

function display(row, key) {
  if (key === 'assignments') return (row.assignments || []).map(({ campus, program, major }) =>
    [program, campus, major].filter(Boolean).join(' · ')).join(' / ') || row.program || '—';
  if (key === 'appointment_type') return Object.fromEntries(employment)[row[key]] || '—';
  if (key === 'effective_status' || key === 'status') return Object.fromEntries(accreditationStatus)[row[key]] || '—';
  if (key === 'academic_year') return row[key] ? yearLabel(row[key], true) : 'Year unassigned';
  if (key === 'attainment_levels') return (row[key] || '').split(',').filter(Boolean).map((level) => Object.fromEntries(education)[level]).join(' · ') || '—';
  if (key === 'studies') {
    const active = studyFields.filter(([field]) => Number(row[field]) === 1).map(([, label]) => label);
    const incomplete = studyFields.some(([field]) => row[field] == null);
    return active.length ? active.join(' · ') + (incomplete ? ' (incomplete)' : '') : incomplete ? 'Not recorded' : 'None in progress';
  }
  return row[key] || '—';
}

function matchingRosterAssignments(row, filters) {
  return (row.assignments || []).filter((item) => (!filters.campus_id || String(item.campus_id) === filters.campus_id)
    && (!filters.program_id || [item.program_id, item.major_id].some((id) => String(id) === filters.program_id)));
}

function RosterAssignments({ row, filters }) {
  const assignments = matchingRosterAssignments(row, filters);
  if (!assignments.length) return [row.program, row.campus].filter(Boolean).join(' · ') || '—';
  return <ul className="faculty-roster-list">{assignments.map(({ campus, program, major, campus_id, program_id }) =>
    <li key={campus_id + ':' + program_id}><strong>{program}</strong><small>{[campus, major].filter(Boolean).join(' · ')}</small></li>)}</ul>;
}

function AssignmentFields({ assignments, change, lookups }) {
  const catalog = lookups.catalog_choices || [];
  function update(index, values) {
    change(assignments.map((assignment, position) => position === index ? { ...assignment, ...values } : assignment));
  }
  return <fieldset className="faculty-roster-fields">
    <legend>Roster assignments</legend>
    {assignments.map((assignment, index) => {
      const campusChoices = catalog.filter((item) => String(item.campus_id) === String(assignment.campus_id));
      const offered = [...new Map(campusChoices.map((item) => [item.program_id, item.program])).entries()];
      const majors = campusChoices.filter((item) => item.major_name && String(item.program_id) === String(assignment.program_id));
      return <div className="faculty-roster-assignment" key={index}>
        <Select label="Campus" value={assignment.campus_id} choices={options(lookups.campuses)} required
          onChange={(value) => update(index, { campus_id: value, program_id: '', major_id: '' })} />
        <Select label="Academic program" value={assignment.program_id} choices={offered} required
          onChange={(value) => update(index, { program_id: value, major_id: '' })} />
        {majors.length > 0 && <Select label="Assigned major" value={assignment.major_id} empty="Program-wide assignment"
          choices={majors.map((item) => [item.choice_program_id, item.major_name])}
          onChange={(value) => update(index, { major_id: value })} />}
        <button type="button" className="outline-button" onClick={() => change(assignments.filter((_, position) => position !== index))}>Remove assignment</button>
      </div>;
    })}
    <button type="button" className="outline-button" onClick={() => change([...assignments, { campus_id: '', program_id: '', major_id: '' }])}
      disabled={assignments.length >= 100}>Add assignment</button>
  </fieldset>;
}

function Editor({ action, faculty, year, years, lookups, saving, close, submit, confirm }) {
  const { mode, row } = action;
  const fields = faculty ? facultyFields.filter(([key]) => !['program_id', 'campus_id'].includes(key)) : accreditationFields;
  const [form, setForm] = useState(() => ({
    ...(faculty ? { academic_year: year, appointment_type: 'regular', assignments: [] }
      : { accreditation_year: year, status: 'unverified', accreditation_level: 'Unverified' }),
    ...(row || {}),
    ...(faculty && row ? {
      additional_qualifications: row.qualification_details,
      ...Object.fromEntries(studyFields.map(([key]) => [key, row[key] == null ? null : Number(row[key]) === 1])),
    } : {}),
    source_year: year || years[0] || '',
  }));
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  function change(key, value) {
    setForm((current) => ({ ...current, [key]: value,
      ...(faculty && key === 'department_id' ? { program_id: '' } : {}),
      ...(!faculty && key === 'program_id' ? { campus_id: '' } : {}),
    }));
  }
  const poster = lookups.catalog_choices || [];
  const programIds = new Set(poster.flatMap((choice) => [String(choice.program_id), String(choice.choice_program_id)]));
  const programs = (lookups?.programs || []).filter((program) => programIds.has(String(program.id)) || String(row?.program_id) === String(program.id));
  const allowedCampuses = new Set(poster.filter((choice) =>
    [choice.program_id, choice.choice_program_id].some((id) => String(id) === String(form.program_id))).map((choice) => String(choice.campus_id)));
  const campuses = (lookups?.campuses || []).filter((campus) => faculty || allowedCampuses.has(String(campus.id))
    || String(row?.campus_id) === String(campus.id) && String(row?.program_id) === String(form.program_id));
  const choices = { ...lookups, programs, campuses };
  const title = mode === 'import' ? 'Import faculty records' : mode === 'carry' ? 'Carry faculty forward'
    : `${row ? 'Edit' : 'Add'} ${faculty ? 'faculty' : 'accreditation'} record`;
  async function save(event) {
    event.preventDefault();
    if (mode === 'import') {
      if (!preview) setPreview(await submit({ action: 'import', preview: true }, file));
      else if (!preview.issues.length) await submit({ action: 'import' }, file);
      return;
    }
    if (mode === 'carry') {
      if (await confirm({ title: 'Carry faculty forward?', description: `Copy faculty from ${form.source_year} into ${form.target_year}.`, action: 'Copy faculty' })) {
        await submit({ action: 'carry', source_year: form.source_year, target_year: form.target_year });
      }
      return;
    }
    if (row && !await confirm({ title: 'Save changes?', description: `Update the record for ${row.full_name || row.program}.`, action: 'Save changes' })) return;
    const payload = Object.fromEntries(fields.filter(([key]) => Object.hasOwn(form, key)).map(([key]) => [key, form[key]]));
    if (faculty) {
      payload.assignments = form.assignments;
      for (const [key] of studyFields) if (Object.hasOwn(form, key)) payload[key] = form[key];
      if (row && payload.additional_qualifications === row.qualification_details && !payload.degree_name) delete payload.additional_qualifications;
    }
    if (row) Object.assign(payload, { id: row.id, version: row.version });
    await submit(payload, file);
  }
  const catalog = ['departments', 'programs', 'campuses'];
  return <form className="workspace-form" onSubmit={save}>
    <div className="workspace-form-heading"><strong>{title}</strong></div>
    <fieldset className="workspace-fields" disabled={saving}>
      {mode === 'import' ? <>
        <div className="licensure-import-help">
          <p>Use a CSV or the first worksheet of an Excel .xlsx file, up to 2 MB and 2,000 rows. Store university numbers as text.</p>
          <p>Include the university number, name, academic year, department ID, and employment status for each row.</p>
          <div className="licensure-actions">
            <button type="button" className="outline-button" onClick={() => download(new Blob([`${facultyTemplate}\r\n`]), 'faculty-import-template.csv')}>Download CSV template</button>
            <button type="button" className="outline-button" onClick={() => {
              const csv = ['Catalog,ID,Name', ...catalog.flatMap((key) => (lookups[key] || []).map(({ id, name }) =>
                `${key},${id},"${name.replaceAll('"', '""')}"`))].join('\r\n');
              download(new Blob([csv]), 'faculty-catalog-ids.csv');
            }}>Download catalog IDs</button>
          </div>
        </div>
        <label>Faculty spreadsheet<input type="file" accept=".csv,.xlsx" required onChange={(event) => {
          setFile(event.target.files[0] || null);
          setPreview(null);
        }} /></label>
        <RecordImportPreview preview={preview} columns={[['employee_no', 'University number'], ['full_name', 'Faculty member'], ['academic_year', 'Academic year']]} />
      </> : mode === 'carry' ? <>
        <Select label="Source academic year" value={form.source_year} onChange={(value) => change('source_year', value)}
          choices={years.map((value) => [value, yearLabel(value, true)])} required />
        <label>Target academic year<input required placeholder="YYYY-YYYY" value={form.target_year ?? ''}
          onChange={(event) => change('target_year', event.target.value)} /></label>
      </> : <>
        {fields.map(([key, label, type, needed]) => {
          const required = needed && !(key === 'employee_no' && row && !row.employee_no);
          const selectOptions = Array.isArray(type) ? type : catalog.includes(type) ? options(choices[type]) : null;
          if (selectOptions) return <Select key={key} label={label} value={form[key]} choices={selectOptions} required={required}
            onChange={(value) => change(key, value)} />;
          return <label key={key}>{label}{required ? ' *' : ''}
            {type === 'textarea' ? <textarea rows="3" value={form[key] ?? ''} onChange={(event) => change(key, event.target.value)}
              placeholder={key === 'additional_qualifications' ? 'Degree level | degree name | field | institution | year or graduation date' : undefined} />
              : <input type={type} required={required} value={form[key] ?? ''} onChange={(event) => change(key, event.target.value)}
                readOnly={Boolean(row?.[key] && !row.legacy_year_duplicate && !row[`${key}_inferred`]
                  && ['academic_year', 'accreditation_year'].includes(key))}
                placeholder={key === 'academic_year' ? 'YYYY-YYYY' : undefined} min={type === 'number' ? 1900 : undefined}
                max={type === 'number' ? 2200 : undefined} />}
          </label>;
        })}
        {faculty && <AssignmentFields assignments={form.assignments} change={(value) => change('assignments', value)} lookups={lookups} />}
        {faculty ? <fieldset className="faculty-study-fields">
          <legend>Graduate studies in progress</legend>
          <div className="faculty-study-options">{studyFields.map(([key, label]) => <Select key={key} label={label}
            value={form[key] == null ? '' : String(form[key])} onChange={(value) => change(key, value === '' ? null : value === 'true')}
            choices={[[true, 'In progress'], [false, 'Not in progress']]} empty="Not recorded" />)}</div>
        </fieldset> : <label>Supporting PDFs (up to 5 MB total)<input type="file" multiple accept=".pdf,application/pdf"
          onChange={(event) => setFile(event.target.files.length ? [...event.target.files] : null)} />
          {row?.document_name && <small>On file: {row.document_name}</small>}</label>}
      </>}
      <div className="workspace-form-actions">
        <button className="submit-button" type="submit" disabled={Boolean(preview?.issues.length)}>{saving ? 'Working…'
          : mode === 'import' ? (preview ? 'Confirm import' : 'Preview import') : mode === 'carry' ? 'Carry forward' : 'Save record'}</button>
        <button className="outline-button" type="button" onClick={close}>Cancel</button>
      </div>
    </fieldset>
  </form>;
}

function countBy(rows, value) {
  const counts = new Map();
  for (const row of rows) {
    const label = value(row);
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
}

function Breakdown({ title, rows, chart = false }) {
  const largest = Math.max(1, ...rows.map(([, value]) => value));
  return <section className="scorecard-panel annual-breakdown">
    <div className="panel-heading"><h3>{title}</h3></div>
    {rows.length ? <ul className={chart ? 'licensure-trend' : 'licensure-trend annual-count-list'}>{rows.map(([label, count]) => <li key={label}>
      <span>{label}</span>
      {chart && <span className="progress-track" aria-hidden="true"><span style={{ width: `${100 * count / largest}%` }} /></span>}
      <strong>{count.toLocaleString()}</strong>
    </li>)}</ul> : <div className="managed-empty">No records in this view.</div>}
  </section>;
}

function AnnualStatistics({ faculty, rows, filters }) {
  const latestFirst = [...rows].sort((a, b) => String(b.academic_year || '').localeCompare(String(a.academic_year || ''))
    || String(b.updated_at || '').localeCompare(String(a.updated_at || '')) || Number(b.id) - Number(a.id));
  const uniqueFaculty = [...new Map(latestFirst.reverse().map((row) => [row.faculty_key, row])).values()];
  const programs = new Set(rows.map(({ program_id }) => program_id));
  const current = rows.filter(({ effective_status }) => effective_status === 'current');
  const currentPrograms = new Set(current.map(({ program_id }) => program_id));
  const offerings = new Map();
  for (const row of rows) {
    const key = `${row.program_id}:${row.campus_id}`;
    if (!offerings.has(key) || (row.effective_status === 'current' && offerings.get(key).effective_status !== 'current')) {
      offerings.set(key, row);
    }
  }
  const latestOfferings = [...offerings.values()];
  const programsPerLevel = [...new Map(latestOfferings.filter(({ effective_status }) => effective_status === 'current')
    .map((row) => [JSON.stringify([row.program_id, row.accreditation_level]), row])).values()];
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = rows.filter(({ status, valid_from }) => valid_from > today || status === 'planned' && (!valid_from || valid_from >= today))
    .filter(({ valid_until }) => !valid_until || valid_until >= today);
  const annualField = faculty ? 'academic_year' : 'accreditation_year';
  const years = [...new Set(rows.map((row) => row[annualField]).filter(Boolean))].sort().reverse();
  const comparison = years.map((year) => [yearLabel(year, faculty), new Set(rows
    .filter((row) => row[annualField] === year && (faculty || row.current_at_year_end))
    .map((row) => faculty ? row.faculty_key : row.program_id)).size]);
  const stats = faculty ? [['Faculty members', uniqueFaculty.length], ['Annual records', rows.length],
    ...education.slice(0, 3).map(([level, label]) => [label, uniqueFaculty.filter(({ attainment_levels }) => attainment_levels.split(',').includes(level)).length])]
    : [['Programs in view', programs.size], ['Accredited programs', currentPrograms.size],
      ['Programs without current accreditation', programs.size - currentPrograms.size], ['Upcoming schedules', upcoming.length]];
  return <>
    <div className="summary-grid">{stats.map(([label, value]) => <article className="summary-card" key={label}>
      <div className="summary-top"><span>{label}</span></div><strong>{value.toLocaleString()}</strong>
    </article>)}</div>
    <details className="annual-statistics">
      <summary>View distributions and year comparisons</summary>
      <div className="annual-breakdowns">
        <Breakdown title={faculty ? 'Faculty by academic year' : 'Accredited programs by record year'} rows={comparison} chart />
        {faculty ? <>
          <Breakdown title="Faculty by department" rows={countBy(uniqueFaculty, ({ department }) => department)} />
          <Breakdown title="Faculty by program" rows={countBy(uniqueFaculty.flatMap((row) => {
            const assignments = matchingRosterAssignments(row, filters);
            return assignments.length ? [...new Set(assignments.map(({ program }) => program))] : [row.program];
          }), (program) => program || 'Program unspecified')} />
          <Breakdown title="Employment status" rows={countBy(uniqueFaculty, (row) => display(row, 'appointment_type'))} />
        </> : <>
          <Breakdown title="Accredited programs by level" rows={countBy(programsPerLevel, ({ accreditation_level }) => accreditation_level)} />
          <Breakdown title="Accreditation status by offering" rows={countBy(latestOfferings, (row) => display(row, 'effective_status'))} />
          <Breakdown title="Upcoming accreditation schedules" rows={countBy(upcoming, ({ valid_from, program }) => `${valid_from || 'Date to be set'} · ${program}`)} />
          <Breakdown title="Accreditation expirations" rows={countBy(current.filter(({ valid_until }) => valid_until), ({ valid_until }) => valid_until)} />
        </>}
      </div>
    </details>
  </>;
}

export default function AnnualRecords({ endpoint, documentEndpoint, dataset, reports = false, canEdit = false,
  selectedYear = '', department = '', overview = '', recordRevision, onBack }) {
  const [confirm, confirmation] = useConfirmAction();
  const detailHeading = useRef(null);
  const detailTrigger = useRef(null);
  const faculty = dataset === 'faculty';
  const title = faculty ? 'Faculty Records' : 'Program Accreditation';
  const heading = reports ? `${title} Report` : faculty ? 'Appointments and qualifications' : 'Accreditation by program and campus';
  const path = `${endpoint}?section=${reports ? `reports&dataset=${dataset}` : dataset}`;
  const [filters, setFilters] = useState(() => ({
    year: selectedYear, department_id: department, overview, snapshot: overview ? '1' : '',
    study: faculty && new URLSearchParams(window.location.search).get('study') === 'missing' ? 'missing' : '',
  }));
  const [state, setState] = useState({ data: null, query: '', error: '' });
  const [reload, setReload] = useState(0);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState({ key: '', direction: 1 });
  const [selected, setSelected] = useState(null);
  const [action, setAction] = useState(null);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();
  const { data, error } = state;
  const loading = state.query !== query || (!data && !error);
  const lookups = data?.lookups || {};
  const records = data?.items || [];
  const year = filters.year || '';
  const years = [...new Set([...(data?.years || []).map(String), ...(year ? [year] : [])])]
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`${path}&${query}`, { credentials: 'include', signal: controller.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load records.');
        if (!controller.signal.aborted) setState({ query, data: result, error: '' });
      } catch (reason) {
        if (!controller.signal.aborted) setState({ query, data: null, error: reason.message });
      }
    }, 150);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [path, query, recordRevision, reload]);

  useEffect(() => {
    if (selected != null) detailHeading.current?.focus();
  }, [selected]);

  function filter(updates) {
    setFilters((current) => ({ ...current, ...updates }));
    setPage(1);
  }
  function open(mode, row = null) {
    setNotice(null);
    setAction({ mode, row });
  }
  async function submit(payload, file) {
    setSaving(true);
    setNotice(null);
    try {
      let body = JSON.stringify(payload);
      let headers = { 'Content-Type': 'application/json' };
      if (file) {
        body = new FormData();
        if (payload.action === 'import') body.set('file', file);
        else for (const document of file) body.append('documents[]', document);
        body.set('payload', JSON.stringify(payload));
        headers = { 'X-Workspace-Upload': '1' };
      }
      const response = await fetch(path, { method: 'POST', credentials: 'include', headers, body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save this record.');
      if (payload.preview) return result;
      setAction(null);
      setNotice({ text: payload.action === 'delete' ? 'Record deleted.'
        : payload.action === 'carry' ? `${result.rows} faculty records carried forward.`
          : payload.action === 'import' ? `${result.rows} faculty records imported.` : 'Record saved.' });
      setReload((value) => value + 1);
      return null;
    } catch (reason) {
      setNotice({ error: true, text: reason.message });
      return null;
    } finally { setSaving(false); }
  }
  async function exportCsv() {
    try {
      const response = await fetch(`${path}&${query}&export=csv`, { credentials: 'include' });
      if (!response.ok) throw new Error((await response.json()).error || 'Could not export records.');
      download(await response.blob(), `${dataset}-records.csv`);
    } catch (reason) {
      setNotice({ error: true, text: reason.message });
    }
  }
  const programs = (lookups.programs || []).filter(({ id, department_id: departmentId }) =>
    (!filters.department_id || String(departmentId) === filters.department_id)
    && (!filters.campus_id || (lookups.program_campuses || []).some((item) =>
      String(item.campus_id) === filters.campus_id && String(item.program_id) === String(id))));
  const columns = faculty ? facultyColumns : accreditationColumns;
  const sorted = sort.key ? [...records].sort((a, b) => sort.direction * String(display(a, sort.key))
    .localeCompare(String(display(b, sort.key)), undefined, { numeric: true })) : records;
  const maxPage = Math.max(1, Math.ceil(records.length / pageSize));
  const activePage = Math.min(page, maxPage);
  const visible = sorted.slice((activePage - 1) * pageSize, activePage * pageSize);
  const current = records.find(({ id }) => id === selected);
  const levelChoices = (data?.levels || []).map((level) => [level, level]);
  return <div className="module-placeholder workspace-page annual-records" aria-busy={loading}>
    {confirmation}
    <header className="workspace-intro">
      <span className="workspace-intro-icon"><PortalIcon name={dataset} /></span>
      <div><h2>{FACULTY_OVERVIEW_LABELS[overview] || heading}</h2>
        <p>{faculty ? 'Search annual faculty profiles by academic year, department, or degree level.'
          : 'Review accreditation levels, validity dates, and supporting evidence.'}</p></div>
    </header>
    {overview && <button type="button" className="outline-button" onClick={onBack}>← Back to dashboard</button>}
    <div className="faculty-tools">
      <Select label={faculty ? 'Academic year' : 'Accreditation year'} value={year} onChange={(value) => filter({ year: value })}
        choices={years.map((value) => [value, yearLabel(value, faculty)])}
        empty="All years" />
      <label className="faculty-search"><span>Search {faculty ? 'faculty' : 'accreditation'}</span>
        <input type="search" maxLength={180} value={filters.q ?? ''} onChange={(event) => filter({ q: event.target.value })} /></label>
      <Select label="Department" value={filters.department_id} onChange={(value) => filter({ department_id: value, program_id: '' })}
        choices={options(lookups.departments)} empty="All departments" />
      <Select label="Campus" value={filters.campus_id} onChange={(value) => filter({ campus_id: value, program_id: '' })}
        choices={options(lookups.campuses)} empty="All campuses" />
      <Select label="Academic program" value={filters.program_id} onChange={(value) => filter({ program_id: value })}
        choices={options(programs)} empty="All programs" />
      {faculty ? <>
        <Select label="Educational attainment" value={filters.education} onChange={(value) => filter({ education: value })}
          choices={education} empty="All education levels" />
        <Select label="Employment status" value={filters.appointment_type} onChange={(value) => filter({ appointment_type: value })}
          choices={employment} empty="All employment statuses" />
        <Select label="Graduate studies" value={filters.study} onChange={(value) => filter({ study: value })}
          choices={[[ 'missing', 'Incomplete study status' ], ...studyFields.map(([key, label]) => [key, `${label} in progress`])]} empty="All study statuses" />
      </> : <>
        <Select label="Accreditation level" value={filters.accreditation_level} onChange={(value) => filter({ accreditation_level: value })}
          choices={levelChoices} empty="All levels" />
        <Select label="Accreditation status" value={filters.effective_status} onChange={(value) => filter({ effective_status: value })}
          choices={accreditationStatus} empty="All statuses" />
      </>}
      <button type="button" className="outline-button" onClick={() => { setFilters({ overview, snapshot: overview ? '1' : '' }); setPage(1); }}>Clear filters</button>
    </div>
    <div className="licensure-actions">
      {canEdit && <>
        <button className="submit-button" type="button" disabled={!data || saving} onClick={() => open('save')}>Add {faculty ? 'faculty' : 'accreditation'} record</button>
        {faculty && <>
          <button className="outline-button" type="button" disabled={!data || saving} onClick={() => open('import')}>Import faculty</button>
          <button className="outline-button" type="button" disabled={!years.length || saving} onClick={() => open('carry')}>Carry faculty forward</button>
        </>}
      </>}
      <button className="outline-button" type="button" disabled={!data || loading} onClick={exportCsv}>Export {faculty ? 'faculty' : 'accreditation'} (CSV)</button>
    </div>
    {action && <Editor key={`${action.mode}:${action.row?.id || ''}`} action={action} faculty={faculty} year={year}
      years={years} lookups={lookups} saving={saving} close={() => setAction(null)} submit={submit} confirm={confirm} />}
    {notice && <p className={notice.error ? 'dashboard-error' : 'scorecard-message'} role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
    {loading ? <div className="managed-empty" role="status">Loading records…</div> : error
      ? <div className="dashboard-error load-error" role="alert">{error}
        <button className="outline-button" type="button" onClick={() => setReload((value) => value + 1)}>Try again</button></div> : <>
        <AnnualStatistics faculty={faculty} rows={records.filter(({ legacy_year_duplicate }) => !legacy_year_duplicate)} filters={filters} />
        <section className="managed-scorecards workspace-table">
          <div className="managed-heading"><strong>{year ? yearLabel(year, faculty) : faculty ? 'All Faculty Records' : 'All Program Accreditation Records'}</strong>
            <span>{records.length.toLocaleString()} records</span></div>
          {!visible.length ? <div className="managed-empty" role="status">No records match these filters.</div> :
            <div className="scorecard-table-wrap" role="region" aria-label={title} tabIndex={0}>
              <table className="scorecard-table faculty-directory-table">
                <thead><tr>{columns.map(([key, label]) => <SortHeading key={key} label={label} direction={sort.key === key
                  ? sort.direction === 1 ? 'ascending' : 'descending' : undefined} onSort={() => {
                    setSort({ key, direction: sort.key === key ? -sort.direction : 1 });
                    setPage(1);
                  }} />)}{canEdit && <th scope="col">Actions</th>}</tr></thead>
                <tbody>{visible.map((row) => <tr key={row.id}>{columns.map(([key]) => <td key={key}>
                  {key === 'full_name' || key === 'program' && !faculty
                    ? <><button type="button" className="faculty-profile-button" aria-haspopup={faculty ? 'dialog' : undefined} onClick={(event) => {
                      detailTrigger.current = event.currentTarget;
                      if (selected === row.id) detailHeading.current?.focus();
                      else setSelected(row.id);
                    }}>{display(row, key)}</button>
                      {faculty && <small className="faculty-entry-number">University # {display(row, 'employee_no')}</small>}
                      {(row.academic_year_inferred || row.accreditation_year_inferred)
                        && <small className="faculty-entry-number">Inferred year · review</small>}
                      {row.legacy_year_duplicate && <small className="faculty-entry-number">Historical duplicate · review</small>}</>
                    : key === 'assignments' ? <RosterAssignments row={row} filters={filters} />
                    : key === 'document_name' ? <Evidence row={row} endpoint={documentEndpoint} />
                      : key === 'effective_status' ? <span className={`kpi-status ${accreditationTones[row[key]] || 'pending'}`}>{display(row, key)}</span>
                        : display(row, key)}
                </td>)}{canEdit && <td><div className="record-actions">
                  <button type="button" className="outline-button icon-button" disabled={saving} onClick={() => open('save', row)}
                    aria-label={`Edit record for ${row.full_name || row.program}`} title="Edit record"><PortalIcon name="edit" /></button>
                  <button type="button" className="outline-button icon-button danger-action" disabled={saving}
                    aria-label={`Delete record for ${row.full_name || row.program}`} title="Delete record" onClick={async () => {
                      if (await confirm({ title: 'Delete record?', description: `Remove the record for ${row.full_name || row.program} from active records and reports.`,
                        action: 'Delete record', danger: true })) await submit({ action: 'delete', id: row.id, version: row.version });
                    }}><PortalIcon name="delete" /></button>
                </div></td>}</tr>)}</tbody>
              </table>
            </div>}
        </section>
        {maxPage > 1 && <nav className="licensure-actions" aria-label="Record pages">
          <button type="button" className="outline-button" disabled={activePage === 1} onClick={() => setPage(activePage - 1)}>Previous</button>
          <span>Page {activePage} of {maxPage}</span>
          <button type="button" className="outline-button" disabled={activePage === maxPage} onClick={() => setPage(activePage + 1)}>Next</button>
        </nav>}
        {current && faculty && <FacultyProfileDialog faculty={current} isIqa={canEdit} onClose={() => { setSelected(null); requestAnimationFrame(() => detailTrigger.current?.focus()); }}
          onEdit={(row) => { setSelected(null); open('save', row); }} onPhotoUploaded={() => setReload((value) => value + 1)} />}
        {current && !faculty && <article className="faculty-detail">
          <div className="faculty-detail-heading"><h3 ref={detailHeading} tabIndex={-1}>{current.full_name || current.program}</h3>
            <button type="button" className="outline-button" onClick={() => { setSelected(null); detailTrigger.current?.focus(); }}>Close details</button></div>
          <dl>{[...columns, ['status', 'Recorded status'], ['notes', 'Notes']]
            .filter(([key]) => !['program', 'document_name'].includes(key))
            .map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{display(current, key)}</dd></div>)}</dl>
        </article>}
      </>}
  </div>;
}
