import { useEffect, useState } from 'react';
import { PROGRAM_CATALOG } from './programCatalog';

const WORKSPACE_API_BASE = import.meta.env.PROD ? '' : (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const WORKSPACE_API = `${WORKSPACE_API_BASE}/api/workspace.php`;
const YEAR_OPTIONS = Array.from({ length: Math.max(1, new Date().getFullYear() - 1999) }, (_, index) => 2000 + index);

export function YearSelect({ selectedYear, onChange }) {
  return <label className="year-filter"><span>Year</span><select aria-label="Filter records by year" value={selectedYear} onChange={(event) => onChange(event.target.value)}><option value="">All years</option>{YEAR_OPTIONS.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>;
}

const MODULES = {
  faculty: {
    title: 'Faculty Directory', description: 'Search and review faculty appointments and academic qualifications.',
    fields: [
      ['full_name','Full name','text',true],['employee_no','University number','text'],['department_id','Department','select',true,'departments'],['program_id','Program','select',false,'programs'],['campus_id','Campus','select',false,'campuses'],
      ['appointment_type','Employment status','select',true,[['regular','Regular'],['visiting','VL']]],['academic_rank','Academic rank','text'],['application_date','Date of application','date'],
      ['degree_name','Highest degree','text'],['degree_level','Degree level','select',false,[['masters','Master’s'],['doctorate','Doctorate'],['post_doctorate','Post doctorate'],['bachelors','Bachelor’s'],['other','Other']]],['field_of_study','Field of study','text'],['institution','Institution','text'],['year_completed','Year completed','number'],
      ['additional_qualifications','Additional qualifications','textarea'],
    ], columns: [['full_name','Faculty member'],['department','Department'],['campus','Campus'],['appointment_type','Appointment'],['academic_rank','Rank'],['qualification_years','Qualification year(s)'],['qualifications','Qualifications']],
  },
  'board-exams': {
    title: 'Board Exam Records', description: 'Record your college’s examinees and their board exam outcomes under an open KPI assignment.',
    fields: [['request_id','KPI assignment','select',true,'requests'],['program_id','Board exam program','select',true,'programs'],['campus_id','Campus','select',true,'campuses'],['student_name','Student name','text',true],['student_number','Student number','text'],['graduation_year','Graduation year','number'],['exam_date','Exam date','date'],['first_time','First-time examinee','select',true,[['true','Yes'],['false','No']]],['result','Result','select',true,[['passed','Passed'],['failed','Failed'],['pending','Pending'],['absent','Absent']]]],
    columns: [['student_name','Student'],['program','Program'],['campus','Campus'],['request_title','KPI assignment'],['graduation_year','Graduation year'],['result','Result']],
  },
  accreditation: {
    title: 'IQA Accreditation', description: 'Track accreditation level, status, validity, and evidence by campus and program.',
    fields: [['program_id','Program','select',true,'programs'],['campus_id','Campus','select',true,'campuses'],['accreditation_level','Accreditation level','text',true],['accrediting_body','Accrediting body','text'],['status','Status','select',true,[['current','Current'],['candidate','Candidate'],['expired','Expired'],['planned','Planned']]],['valid_from','Valid from','date'],['valid_until','Valid until','date'],['evidence_url','Evidence link','url'],['notes','Notes','textarea']],
    columns: [['program','Program'],['campus','Campus'],['accreditation_level','Level'],['status','Status'],['accrediting_body','Accrediting body'],['valid_until','Valid until']],
  },
  assignments: {
    title: 'KPI Assignments', description: 'Send board exam data requests to the responsible college teams.',
    fields: [['title','Request title','text',true],['exam_name','Board exam','text',true],['academic_year','Academic year','text',true],['due_date','Due date','date'],['instructions','Instructions','textarea']],
    columns: [['title','Request'],['exam_name','Board exam'],['academic_year','Academic year'],['due_date','Due date'],['status','Status'],['records_entered','Records entered']],
  },
  users: {
    title: 'User Management', description: 'Create accounts for VPAA, IQA, and college dean and chair roles.',
    fields: [['display_name','Name','text',true],['email','Email','email',true],['password','Temporary password','password',true],['role','Role','select',true,'roles']],
    columns: [['display_name','Name'],['email','Email'],['role','Role'],['active','Active'],['created_at','Created']],
  },
  reports: { title: 'Reports', description: 'Board exam passing rates by program and campus.', columns: [['program','Program'],['campus','Campus'],['total_examinees','Examinees'],['passed','Passed'],['failed','Failed'],['passing_rate','Passing rate']] },
  audit: { title: 'Audit Logs', description: 'Recent account and records activity. The latest 200 events are shown.', columns: [['created_at','Time'],['display_name','Account'],['action','Action'],['entity','Record type'],['entity_id','Record ID'],['details','Details']] },
  'ai-support': { title: 'AI Decision Support', description: 'Review data quality and planning observations generated from current records.' },
};

const optionList = (field, data) => {
  const source = field[4];
  if (Array.isArray(source)) return source;
  if (source === 'roles') return (data.roles || []).map((role) => [role, ({ vpaa: 'VPAA', iqa: 'IQA', cet_dean: 'CET Dean', cet_chair: 'CET Chair', cte_dean: 'CTE Dean', cte_chair: 'CTE Chair' })[role] || role]);
  return (data.lookups?.[source] || []).map((option) => [option.id, option.name]);
};

function fieldOptions(field, data, section, form) {
  const options = optionList(field, data);
  if (section !== 'faculty' || field[0] !== 'program_id') return options;
  if (!form.department_id) return [];
  return options.filter(([id]) => String(data.lookups?.programs?.find((program) => String(program.id) === String(id))?.department_id) === String(form.department_id));
}

function displayValue(value, key) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  if (key === 'appointment_type') return value === 'visiting' ? 'Visiting lecturer' : 'Regular';
  if (key === 'role') return ({ cet_dean: 'CET Dean', cet_chair: 'CET Chair', cte_dean: 'CTE Dean', cte_chair: 'CTE Chair' })[value] || String(value).replaceAll('_',' ');
  if (key === 'active') return value ? 'Active' : 'Inactive';
  if (key === 'passing_rate') return `${value}%`;
  return String(value);
}

export default function Workspace({ section, isCollege = false, isIqa = false, collegeCode = 'CET', selectedYear = '', onYearChange = () => {} }) {
  const config = isIqa && section === 'reports' ? {
    title: 'Program Accreditation Report',
    description: 'Review accreditation level, status, and validity for university programs at each campus.',
    columns: [['program','Program'],['campus','Campus'],['accreditation_level','Level'],['status','Status'],['accrediting_body','Accrediting body'],['valid_until','Valid until']],
  } : MODULES[section];
  const [data, setData] = useState({ items: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [form, setForm] = useState({});
  const [facultySearch, setFacultySearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [programFilter, setProgramFilter] = useState('');
  const [campusFilter, setCampusFilter] = useState('');
  const [shownFaculty, setShownFaculty] = useState(10);
  const [selectedFaculty, setSelectedFaculty] = useState(null);
  const [editingFaculty, setEditingFaculty] = useState(false);

  useEffect(() => {
    let mounted = true;
    setLoading(true); setError('');
    const params = new URLSearchParams({ section });
    if (selectedYear) params.set('year', selectedYear);
    fetch(`${WORKSPACE_API}?${params.toString()}`, { credentials: 'include' })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load this workspace.');
        return result;
      })
      .then((result) => { if (mounted) setData(result); })
      .catch((reason) => { if (mounted) setError(reason.message || 'Could not load this workspace.'); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [section, refresh, selectedYear]);

  if (!config) return null;

  async function save(event) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    try {
      const response = await fetch(`${WORKSPACE_API}?section=${encodeURIComponent(section)}`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save this record.');
      setForm({}); setEditingFaculty(false); setMessage('Record saved successfully.'); setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason.message || 'Could not save this record.');
    } finally { setSaving(false); }
  }

  const items = data.items || [];
  const selectedDepartmentName = data.lookups?.departments?.find((department) => String(department.id) === departmentFilter)?.name;
  const catalogPrograms = selectedDepartmentName
    ? (PROGRAM_CATALOG[selectedDepartmentName] || [])
    : Object.values(PROGRAM_CATALOG).flat();
  const apiPrograms = (data.lookups?.programs || [])
    .filter((program) => !departmentFilter || String(program.department_id) === departmentFilter)
    .map((program) => program.name);
  const facultyFilterPrograms = [...new Set([...catalogPrograms, ...apiPrograms])]
    .sort((left, right) => left.localeCompare(right));
  const facultyFilterCampuses = [...(data.lookups?.campuses || [])]
    .sort((left, right) => left.name.localeCompare(right.name));
  const filteredFaculty = section === 'faculty' ? items.filter((faculty) => {
    const query = facultySearch.trim().toLocaleLowerCase();
    const searchable = [faculty.full_name, faculty.employee_no, faculty.department, faculty.program, faculty.campus, faculty.academic_rank, faculty.qualifications].join(' ').toLocaleLowerCase();
    const departmentMatches = !departmentFilter
      || String(faculty.department_id) === departmentFilter
      || (selectedDepartmentName && String(faculty.department || '').trim().toLocaleLowerCase() === selectedDepartmentName.trim().toLocaleLowerCase());
    return (!query || searchable.includes(query)) && departmentMatches
      && (!programFilter || faculty.program === programFilter)
      && (!campusFilter || String(faculty.campus_id) === campusFilter);
  }) : [];
  const formConfig = editingFaculty ? { ...form, id: selectedFaculty?.id } : form;
  const saveFaculty = async (event) => {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    try {
      const response = await fetch(`${WORKSPACE_API}?section=${encodeURIComponent(section)}`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(formConfig) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Could not save this record.');
      setForm({}); setEditingFaculty(false); if (editingFaculty) setSelectedFaculty(null); setMessage(editingFaculty ? 'Faculty record updated.' : 'Faculty record added.'); setRefresh((value) => value + 1);
    } catch (reason) { setError(reason.message || 'Could not save this record.'); } finally { setSaving(false); }
  };
  const startEdit = (faculty) => {
    setSelectedFaculty(faculty); setEditingFaculty(true);
    setForm({ id: faculty.id, full_name: faculty.full_name || '', employee_no: faculty.employee_no || '', department_id: String(faculty.department_id || ''), program_id: String(faculty.program_id || ''), campus_id: String(faculty.campus_id || ''), appointment_type: faculty.appointment_type || 'regular', academic_rank: faculty.academic_rank || '', application_date: faculty.application_date || '', additional_qualifications: faculty.qualification_details || '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  return <div className="module-placeholder workspace-page">
    <div className="workspace-intro"><span className="panel-kicker">{section === 'board-exams' ? 'BOARD EXAM DATA ENTRY' : isIqa ? 'IQA WORKSPACE' : isCollege ? `${collegeCode} WORKSPACE` : 'VPAA WORKSPACE'}</span><h2>{config.title}</h2><p>{config.description}</p><div className="workspace-record-tools"><span className="record-count">{loading ? 'Loading…' : `${items.length} record${items.length === 1 ? '' : 's'}${selectedYear ? ` for ${selectedYear}` : ''}`}</span>{section !== 'faculty' && <YearSelect selectedYear={selectedYear} onChange={onYearChange} />}</div></div>
    {error && <div className="dashboard-error" role="alert">{error}</div>}
    {config.fields && (section !== 'faculty' || isIqa) && <form className="workspace-form" onSubmit={section === 'faculty' ? saveFaculty : save}><div className="workspace-form-heading"><strong>{editingFaculty ? 'Update faculty record' : 'Add a record'}</strong><span>Fields marked required must be completed.</span></div><div className="workspace-fields">
      {config.fields.map(([name,label,type='text',required=false,source]) => <label key={name}>{label}{type === 'select' ? <select required={required} disabled={section === 'faculty' && name === 'program_id' && !form.department_id} value={form[name] ?? ''} onChange={(event) => setForm(name === 'department_id' && section === 'faculty' ? { ...form, department_id: event.target.value, program_id: '' } : { ...form, [name]: event.target.value })}><option value="">{section === 'faculty' && name === 'program_id' && !form.department_id ? 'Select department first' : 'Select…'}</option>{fieldOptions([name,label,type,required,source],data,section,form).map(([value,text]) => <option key={value} value={value}>{text}</option>)}</select> : type === 'textarea' ? <textarea rows="2" placeholder={name === 'additional_qualifications' ? 'One per line: degree level | degree name | field of study | institution | year completed' : undefined} value={form[name] ?? ''} onChange={(event) => setForm({ ...form, [name]: event.target.value })} /> : <input type={type} required={required} min={type === 'number' ? '0' : undefined} value={form[name] ?? ''} onChange={(event) => setForm({ ...form, [name]: event.target.value })} />}</label>)}
      <button className="submit-button workspace-submit" type="submit" disabled={saving || loading}>{saving ? 'Saving…' : editingFaculty ? 'Update record' : 'Save record'} <span aria-hidden="true">→</span></button>{editingFaculty && <button className="outline-button" type="button" onClick={() => { setEditingFaculty(false); setForm({}); }}>Cancel edit</button>}
    </div></form>}
    {message && <p className="scorecard-message" role="status">{message}</p>}
    {section === 'ai-support' ? <section className="insight-list">{(data.drafts || []).map((draft) => <article className="insight-card" key={draft.title}><span className="panel-kicker">DRAFT OBSERVATION</span><h3>{draft.title}</h3><p><strong>Finding:</strong> {draft.finding}</p><p><strong>Suggested review:</strong> {draft.action}</p><label className="review-check"><input type="checkbox" /> I reviewed this observation against source records</label></article>)}{data.notice && <div className="review-notice">{data.notice}</div>}</section> : null}
    {section === 'faculty' ? <section className="faculty-directory"><div className="faculty-tools"><label className="faculty-search"><span>Search faculty</span><input type="search" value={facultySearch} onChange={(event) => { setFacultySearch(event.target.value); setShownFaculty(10); }} placeholder="Name, university number, department, program…" /></label><label><span>Department</span><select value={departmentFilter} onChange={(event) => { setDepartmentFilter(event.target.value); setProgramFilter(''); setShownFaculty(10); }}><option value="">All departments</option>{(data.lookups?.departments || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label><span>Program</span><select value={programFilter} onChange={(event) => { setProgramFilter(event.target.value); setShownFaculty(10); }}><option value="">All programs</option>{facultyFilterPrograms.map((program) => <option key={program} value={program}>{program}</option>)}</select></label><label><span>Campus</span><select value={campusFilter} onChange={(event) => { setCampusFilter(event.target.value); setShownFaculty(10); }}><option value="">All campuses</option>{facultyFilterCampuses.map((campus) => <option key={campus.id} value={campus.id}>{campus.name}</option>)}</select></label><YearSelect selectedYear={selectedYear} onChange={onYearChange} /></div>{loading ? <div className="managed-empty">Loading faculty directory…</div> : filteredFaculty.length === 0 ? <div className="managed-empty">No faculty match these search and filter settings.</div> : <><div className="faculty-directory-list">{filteredFaculty.slice(0, shownFaculty).map((faculty) => <button type="button" className={`faculty-directory-entry ${selectedFaculty?.id === faculty.id ? 'selected' : ''}`} key={faculty.id} onClick={() => { setSelectedFaculty(faculty); setEditingFaculty(false); }}><span className="faculty-entry-avatar">{faculty.full_name?.trim().slice(0,1) || 'F'}</span><span className="faculty-entry-main"><strong>{faculty.full_name}</strong><span>{faculty.department}{faculty.program ? ` · ${faculty.program}` : ''}</span></span><span className="faculty-entry-status">{faculty.appointment_type === 'regular' ? 'Regular' : 'VL'}</span></button>)}</div>{filteredFaculty.length > shownFaculty && <button type="button" className="outline-button faculty-see-more" onClick={() => setShownFaculty((count) => count + 10)}>See More ({filteredFaculty.length - shownFaculty} remaining)</button>}</>}{selectedFaculty && <article className="faculty-detail"><div className="faculty-detail-heading"><div><span className="panel-kicker">FACULTY PROFILE</span><h3>{selectedFaculty.full_name}</h3></div>{isIqa && <button type="button" className="outline-button" onClick={() => startEdit(selectedFaculty)}>Edit record</button>}</div><dl><div><dt>Name</dt><dd>{selectedFaculty.full_name}</dd></div><div><dt>University number</dt><dd>{displayValue(selectedFaculty.employee_no)}</dd></div><div><dt>Employment status</dt><dd>{selectedFaculty.appointment_type === 'regular' ? 'Regular' : 'VL'}</dd></div><div><dt>Department</dt><dd>{displayValue(selectedFaculty.department)}</dd></div><div><dt>Program</dt><dd>{displayValue(selectedFaculty.program)}</dd></div><div><dt>Rank</dt><dd>{displayValue(selectedFaculty.academic_rank)}</dd></div><div><dt>Qualifications</dt><dd>{displayValue(selectedFaculty.qualifications)}</dd></div><div><dt>Date of application</dt><dd>{displayValue(selectedFaculty.application_date)}</dd></div></dl></article>}</section> : config.columns && <section className="managed-scorecards workspace-table"><div className="managed-heading"><strong>{section === 'audit' ? 'Recent activity' : section === 'reports' ? 'Program performance' : 'Current records'}</strong><span>{items.length} shown</span><YearSelect selectedYear={selectedYear} onChange={onYearChange} /></div>{loading ? <div className="managed-empty">Loading records…</div> : items.length === 0 ? <div className="managed-empty">No records yet. Use the form above to add the first one.</div> : <div className="scorecard-table-wrap"><table className="scorecard-table"><thead><tr>{config.columns.map(([key,label]) => <th key={key}>{label.toUpperCase()}</th>)}</tr></thead><tbody>{items.map((item) => <tr key={item.id}>{config.columns.map(([key]) => <td key={key}>{key === 'full_name' || key === 'student_name' || key === 'title' ? <strong>{displayValue(item[key],key)}</strong> : displayValue(item[key],key)}</td>)}</tr>)}</tbody></table></div>}</section>}
  </div>;
}
