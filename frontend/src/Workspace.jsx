import { useEffect, useRef, useState } from 'react';
import DecisionSupport from './DecisionSupport.jsx';
import { PROGRAM_CATALOG } from './programCatalog';
import PortalIcon from './PortalIcon.jsx';
import './submission-review.css';

const WORKSPACE_API_BASE = import.meta.env.PROD ? '' : (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const WORKSPACE_API = `${WORKSPACE_API_BASE}/api/workspace.php`;
export const LIST_PREVIEW_LIMIT = 5;
const YEAR_OPTIONS = Array.from({ length: Math.max(1, new Date().getFullYear() - 1999) }, (_, index) => 2000 + index);

export function YearSelect({ selectedYear, onChange, label = 'Year' }) {
  return <label className="year-filter"><span>{label}</span><select value={selectedYear} onChange={(event) => onChange(event.target.value)}><option value="">All years</option>{YEAR_OPTIONS.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>;
}

const MODULES = {
  faculty: {
    title: 'Faculty Directory', description: 'Search and review faculty appointments and academic qualifications.',
    fields: [
      ['full_name','Full name','text',true],['employee_no','University number','text'],['department_id','Department','select',true,'departments'],['program_id','Program','select',false,'programs'],['campus_id','Campus','select',false,'campuses'],
      ['appointment_type','Employment status','select',true,[['regular','Regular'],['visiting','VL']]],['academic_rank','Academic rank','text'],['application_date','Date of application','date'],
      ['degree_name','Highest degree','text'],['degree_level','Degree level','select',false,[['masters','Master’s'],['doctorate','Doctorate'],['post_doctorate','Post doctorate'],['bachelors','Bachelor’s'],['other','Other']]],['field_of_study','Field of study','text'],['institution','School / institution','text'],['graduation_date','Graduation date','date'],
      ['additional_qualifications','Additional qualifications','textarea'],
    ], columns: [['full_name','Faculty member'],['department','Department'],['campus','Campus'],['appointment_type','Appointment'],['academic_rank','Rank'],['qualification_years','Qualification year(s)'],['qualifications','Qualifications']],
  },
  accreditation: {
    title: 'IQA Accreditation', description: 'Track accreditation level, status, validity, and evidence by campus and program.',
    fields: [['program_id','Program','select',true,'programs'],['campus_id','Campus','select',true,'campuses'],['accreditation_level','Accreditation level','text',true],['accrediting_body','Accrediting body','text'],['status','Status','select',true,[['current','Current'],['candidate','Candidate'],['expired','Expired'],['planned','Planned']]],['valid_from','Valid from','date'],['valid_until','Valid until','date'],['evidence_url','Evidence link','url'],['notes','Notes','textarea']],
    columns: [['program','Program'],['campus','Campus'],['accreditation_level','Level'],['status','Status'],['accrediting_body','Accrediting body'],['valid_until','Valid until']],
  },
  users: {
    title: 'User Management', description: 'Create accounts for VPAA, IQA, and LEMU.',
    fields: [['display_name','Name','text',true],['email','Email','email',true],['password','Temporary password','password',true],['role','Role','select',true,'roles']],
    columns: [['display_name','Name'],['email','Email'],['role','Role'],['active','Active'],['created_at','Created']],
  },
  audit: { title: 'Audit Logs', description: 'Recent account and records activity. The latest 200 events are shown.', columns: [['created_at','Time'],['display_name','Account'],['action','Action'],['entity','Record type'],['entity_id','Record ID'],['details','Details']] },
  'ai-support': { title: 'Rule-based Decision Support', description: 'Review licensure trends, faculty qualifications, and accreditation coverage.' },
};

const optionList = (field, data) => {
  const source = field[4];
  if (Array.isArray(source)) return source;
  if (source === 'roles') return (data.roles || []).map((role) => [role, ({ vpaa: 'VPAA', iqa: 'IQA', lemu: 'LEMU' })[role] || role]);
  return (data.lookups?.[source] || []).map((option) => [option.id, option.name]);
};

function fieldOptions(field, data, section, form) {
  const options = optionList(field, data);
  if (section !== 'faculty' || field[0] !== 'program_id') return options;
  if (!form.department_id) return [];
  return options.filter(([id]) => String(data.lookups?.programs?.find((program) => String(program.id) === String(id))?.department_id) === String(form.department_id));
}

function displayValue(value, key, emptyValue = '—') {
  if (value === null || value === undefined || value === '') return emptyValue;
  if (typeof value === 'object') return JSON.stringify(value);
  if (key === 'appointment_type') return value === 'visiting' ? 'Visiting lecturer' : 'Regular';
  if (key === 'role') return ({ vpaa: 'VPAA', iqa: 'IQA', lemu: 'LEMU' })[value] || String(value).replaceAll('_',' ');
  if (key === 'active') return value ? 'Active' : 'Inactive';
  return String(value);
}

const facultyStudyLevels = [
  ['studying_masters', 'Master’s'],
  ['studying_doctorate', 'Doctoral'],
  ['studying_post_doctorate', 'Postdoctoral'],
];

function attainmentLabels(levels = '') {
  const labels = { masters: 'Master’s', doctorate: 'Doctoral', post_doctorate: 'Postdoctoral', bachelors: 'Bachelor’s', other: 'Other' };
  return String(levels).split(',').filter(Boolean).map((level) => labels[level] || level);
}

function highestEducationSummary(detail = '') {
  const [level = '', degree = '', school = '', graduated = ''] = String(detail).split('|').map((part) => part.trim());
  return [attainmentLabels(level)[0] || level, degree, school, graduated ? `Graduated ${graduated}` : ''].filter(Boolean).join(' · ');
}

function WorkspaceFields({ fields, data, section, form, setForm }) {
  return fields.map((field) => {
    const [name, label, type = 'text', required = false] = field;
    const needsDepartment = name === 'program_id' && section === 'faculty' && !form.department_id;
    const value = form[name] ?? '';
    const change = (event) => {
      const next = { ...form, [name]: event.target.value };
      if (section === 'faculty' && name === 'department_id') next.program_id = '';
      setForm(next);
    };
    return <label key={name}><span>{label}{required && ' *'}</span>
      {type === 'select' ? <select name={name} value={value} required={required} disabled={needsDepartment} onChange={change}>
        <option value="">{needsDepartment ? 'Choose department first' : 'Select…'}</option>
        {fieldOptions(field, data, section, form).map(([id, option]) => <option value={id} key={id}>{option}</option>)}
      </select> : type === 'textarea' ? <textarea name={name} rows="2" required={required}
        placeholder={name === 'additional_qualifications' ? 'One per line: degree level | degree name | field of study | school | graduation date (YYYY-MM-DD)' : undefined}
        value={value} onChange={change} /> : <input type={type} name={name} required={required} value={value} onChange={change} />}
    </label>;
  });
}

function fileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.readAsDataURL(file);
  });
}

function FacultyProfileDialog({ faculty, isIqa, onClose, onEdit, onPhotoUploaded }) {
  const dialog = useRef(null);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [photoVersion, setPhotoVersion] = useState(0);
  const photoUrl = `${WORKSPACE_API}?section=faculty&photo_id=${encodeURIComponent(faculty.id)}&v=${photoVersion}`;
  const [hasPhoto, setHasPhoto] = useState(true);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, [faculty.id]);

  async function uploadPhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setPhotoError('');
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Choose a photo that is 5 MB or smaller.');
      return;
    }
    setSavingPhoto(true);
    try {
      const response = await fetch(`${WORKSPACE_API}?section=faculty`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'upload-photo', record_id: faculty.id, file_name: file.name, file_base64: await fileAsBase64(file) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not upload the faculty photo.');
      setHasPhoto(true);
      setPhotoVersion((version) => version + 1);
      onPhotoUploaded();
    } catch (reason) {
      setPhotoError(reason.message || 'Could not read the selected photo.');
    } finally {
      setSavingPhoto(false);
    }
  }

  return <dialog ref={dialog} className="submission-dialog faculty-profile-dialog" aria-labelledby="faculty-profile-title" onCancel={(event) => { event.preventDefault(); if (!savingPhoto) onClose(); }} onClick={(event) => { if (event.target === dialog.current && !savingPhoto) onClose(); }}>
    <div className="submission-dialog-header faculty-profile-dialog-heading">
      <div><span className="panel-kicker">FACULTY PROFILE</span><h2 id="faculty-profile-title">{faculty.full_name}</h2><span className="faculty-entry-status">{faculty.appointment_type === 'regular' ? 'Regular' : 'Visiting Lecturer (VL)'}</span></div>
      <div className="faculty-profile-actions">{isIqa && <button type="button" className="outline-button" onClick={() => onEdit(faculty)}>Edit record</button>}<button type="button" className="outline-button" disabled={savingPhoto} onClick={onClose}>Close</button></div>
    </div>
    <section className="faculty-profile-hero">
      {hasPhoto ? <img className="faculty-profile-photo" src={photoUrl} alt={`${faculty.full_name}`} onError={() => setHasPhoto(false)} /> : <div className="faculty-profile-photo faculty-profile-photo-placeholder" aria-label="No faculty photo">{String(faculty.full_name || 'F').trim().charAt(0).toUpperCase()}</div>}
      <div className="faculty-profile-summary"><h3>{faculty.full_name}</h3><p>{faculty.academic_rank || 'Rank not recorded'}{faculty.department ? ` · ${faculty.department}` : ''}</p><p>{faculty.program || 'Program not recorded'}</p>
        {isIqa && <div className="faculty-photo-control"><label className="student-file-picker"><span>{savingPhoto ? 'Uploading…' : hasPhoto ? 'Replace photo' : 'Add faculty photo'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={savingPhoto} onChange={uploadPhoto} /></span></label><small>JPG, PNG, or WebP · up to 5 MB</small>{photoError && <p className="dashboard-error" role="alert">{photoError}</p>}</div>}
      </div>
    </section>
    <dl className="faculty-profile-details">
      <div><dt>University number</dt><dd>{displayValue(faculty.employee_no)}</dd></div>
      <div><dt>Employment status</dt><dd>{faculty.appointment_type === 'regular' ? 'Regular' : 'Visiting Lecturer (VL)'}</dd></div>
      <div><dt>Department</dt><dd>{displayValue(faculty.department)}</dd></div>
      <div><dt>Program</dt><dd>{displayValue(faculty.program)}</dd></div>
      <div><dt>Campus</dt><dd>{displayValue(faculty.campus)}</dd></div>
      <div><dt>Rank</dt><dd>{displayValue(faculty.academic_rank)}</dd></div>
      <div><dt>Highest educational attainment</dt><dd>{highestEducationSummary(faculty.highest_education_detail) || attainmentLabels(faculty.attainment_levels).join(' · ') || 'Not recorded'}</dd></div>
      <div><dt>Graduate studies in progress</dt><dd>{facultyStudyLevels.filter(([key]) => Number(faculty[key]) === 1).map(([, label]) => label).join(' · ') || 'None recorded'}</dd></div>
      <div><dt>Date of application</dt><dd>{displayValue(faculty.application_date)}</dd></div>
    </dl>
  </dialog>;
}

function DecisionBriefing({ year, available, drafts, recommendations, summary, source, status, onUpdate, onNavigate }) {
  const requestRef = useRef(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [excludedFindings, setExcludedFindings] = useState([]);
  const [briefingReviewed, setBriefingReviewed] = useState(false);
  const [briefingApproved, setBriefingApproved] = useState(false);
  const findings = drafts.filter(({ state }) => state === 'attention');
  const selectedIds = findings.filter(({ id }) => !excludedFindings.includes(id)).map(({ id }) => id);
  const canSelectFindings = available && findings.length > 0;
  const hasRecords = drafts.some(({ total_count }) => total_count > 0);

  useEffect(() => () => requestRef.current?.abort(), []);

  async function generateBriefing() {
    if (requestRef.current) return;
    const request = new AbortController();
    requestRef.current = request;
    setPending(true);
    setError('');
    const params = new URLSearchParams({ section: 'ai-support' });
    if (year) params.set('year', year);

    try {
      const response = await fetch(`${WORKSPACE_API}?${params}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ finding_ids: selectedIds }),
        signal: request.signal,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || typeof result.briefing_summary !== 'string'
        || !Array.isArray(result.recommendations) || !Array.isArray(result.drafts)) {
        throw new Error(result.error || 'The AI briefing could not be generated. Try again shortly.');
      }
      if (!request.signal.aborted) {
        setBriefingReviewed(false);
        setBriefingApproved(false);
        onUpdate(result);
      }
    } catch (reason) {
      if (!request.signal.aborted) setError(reason.message);
    } finally {
      requestRef.current = null;
      if (!request.signal.aborted) setPending(false);
    }
  }

  return (
    <article id="decision-briefing" className="insight-card decision-briefing" aria-labelledby="decision-briefing-title" aria-busy={pending}>
      <div className="decision-briefing-heading">
        <div>
          <h3 id="decision-briefing-title">VPAA action plan</h3>
          <p>University staff verify findings against source records and make official decisions.</p>
        </div>
        {canSelectFindings && (
          <button className="outline-button" type="button" disabled={pending || selectedIds.length === 0} onClick={generateBriefing}>
            {pending ? 'Generating briefing…' : 'Generate AI briefing'}
          </button>
        )}
      </div>
      {canSelectFindings && (
        <fieldset className="decision-briefing-findings" disabled={pending}>
          <legend>Findings to include in the AI briefing</legend>
          {findings.map(({ id, title }) => (
            <label key={id}>
              <input type="checkbox" checked={selectedIds.includes(id)} onChange={(event) => {
                const checked = event.target.checked;
                setExcludedFindings((current) => checked ? current.filter((item) => item !== id) : [...current, id]);
              }} />
              {title}
            </label>
          ))}
        </fieldset>
      )}
      {error && <p className="dashboard-error" role="alert">{error}</p>}
      <p className="decision-briefing-source" role="status">{source === 'gemini'
        ? (briefingApproved ? 'AI briefing approved for this review' : 'Draft AI briefing awaiting human approval')
        : 'Rule-based suggestions'}</p>
      {status && !pending && !error && <p role="status">{status}</p>}
      {!available && !status && recommendations.length > 0 && <p>Gemini is unavailable for this workspace.</p>}
      {summary && (
        <div className="decision-briefing-summary">
          <h4>Findings summary</h4>
          <p>{summary}</p>
          <h4>Suggested checks</h4>
        </div>
      )}
      {recommendations.length > 0 ? (
        <ol className="decision-briefing-actions">
          {recommendations.map(({ rule_id: ruleId, title, evidence, action, destination }) => (
            <li key={ruleId}>
              <h4>{title}</h4>
              <p>{action}</p>
              {!summary && <p className="decision-briefing-evidence">{evidence}</p>}
              <button type="button" className="outline-button" onClick={() => onNavigate(destination)}>
                Open source records <span aria-hidden="true">→</span>
              </button>
            </li>
          ))}
        </ol>
      ) : !status && <p>{hasRecords
        ? 'The available records did not flag any follow-up actions. See the review queue for individual results.'
        : `No source records are available for ${year || 'the selected period'}.`}</p>}
      {source === 'gemini' && recommendations.length > 0 && !briefingApproved && (
        <div className="licensure-actions decision-rule-actions">
          <label className="decision-review-check"><input type="checkbox" checked={briefingReviewed}
            disabled={pending} onChange={(event) => setBriefingReviewed(event.target.checked)} />
            I reviewed the briefing against the source records
          </label>
          <button className="outline-button" type="button" disabled={!briefingReviewed || pending}
            onClick={() => setBriefingApproved(true)}>Approve briefing</button>
        </div>
      )}
    </article>
  );
}

export default function Workspace({ section, isIqa = false, selectedYear = '', reviewerId, onDecisionYearChange, onNavigate = () => {} }) {
  const config = isIqa && section === 'reports' ? {
    title: 'Program Accreditation Report',
    description: 'Review accreditation level, status, and validity for university programs at each campus.',
    columns: [['program','Program'],['campus','Campus'],['accreditation_level','Level'],['status','Status'],['accrediting_body','Accrediting body'],['valid_until','Valid until']],
  } : MODULES[section];
  const [data, setData] = useState({ items: [] });
  const [loadedYear, setLoadedYear] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [form, setForm] = useState({});
  const [facultySearch, setFacultySearch] = useState('');
  const [accreditationSearch, setAccreditationSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [programFilter, setProgramFilter] = useState('');
  const [educationFilter, setEducationFilter] = useState('');
  const [campusFilter, setCampusFilter] = useState('');
  const [showAllRecords, setShowAllRecords] = useState(false);
  const [pageYearOverride, setPageYearOverride] = useState(null);
  const [shownFaculty, setShownFaculty] = useState(LIST_PREVIEW_LIMIT);
  const [selectedFaculty, setSelectedFaculty] = useState(null);
  const [editingFaculty, setEditingFaculty] = useState(false);
  const pageYear = pageYearOverride ?? selectedYear;
  useEffect(() => {
    const request = new AbortController();
    setLoading(true);
    setLoadError('');
    const params = new URLSearchParams({ section });
    if (pageYear) params.set('year', pageYear);
    fetch(`${WORKSPACE_API}?${params.toString()}`, { credentials: 'include', signal: request.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load this workspace.');
        return result;
      })
      .then((result) => {
        if (request.signal.aborted) return;
        setData(result);
        if (section === 'ai-support') setLoadedYear(pageYear);
      })
      .catch((reason) => { if (!request.signal.aborted) setLoadError(reason.message || 'Could not load this workspace.'); })
      .finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [section, refresh, pageYear]);

  useEffect(() => {
    setShowAllRecords(false);



  }, [section, refresh, pageYear, accreditationSearch, departmentFilter, programFilter, campusFilter]);

  if (!config) return null;

  async function save(event) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    try {
      const response = await fetch(`${WORKSPACE_API}?section=${encodeURIComponent(section)}`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save this record.');
      setForm({});
      setEditingFaculty(false);
      setMessage('Record saved successfully.');
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason.message || 'Could not save this record.');
    } finally { setSaving(false); }
  }

  const isVpaa = !isIqa;
  const isAccreditationReview = isVpaa && section === 'accreditation';
  const accreditationQuery = accreditationSearch.trim().toLocaleLowerCase();
  const records = data.items || [];
  const items = isAccreditationReview ? records.filter((record) => {
    const searchable = [record.program, record.department, record.campus, record.accreditation_level, record.status, record.accrediting_body].join(' ').toLocaleLowerCase();
    return searchable.includes(accreditationQuery)
      && (!departmentFilter || String(record.department_id) === departmentFilter)
      && (!programFilter || String(record.program_id) === programFilter)
      && (!campusFilter || String(record.campus_id) === campusFilter);
  }) : records;
  const accreditationPrograms = (data.lookups?.programs || [])
    .filter((program) => !departmentFilter || String(program.department_id) === departmentFilter);
  const limitRecords = Boolean(config.columns);
  const visibleItems = limitRecords && !showAllRecords ? items.slice(0, LIST_PREVIEW_LIMIT) : items;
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
    const searchable = [faculty.full_name, faculty.employee_no, faculty.department, faculty.program, faculty.campus, faculty.academic_rank, faculty.qualifications, faculty.qualification_details, faculty.attainment_levels].join(' ').toLocaleLowerCase();
    const departmentMatches = !departmentFilter
      || String(faculty.department_id) === departmentFilter
      || (selectedDepartmentName && String(faculty.department || '').trim().toLocaleLowerCase() === selectedDepartmentName.trim().toLocaleLowerCase());
    const educationMatches = !educationFilter || String(faculty.attainment_levels ?? '').split(',').includes(educationFilter);
    return (!query || searchable.includes(query)) && departmentMatches
      && (!programFilter || faculty.program === programFilter)
      && educationMatches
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
    setForm({ id: faculty.id, full_name: faculty.full_name || '', employee_no: faculty.employee_no || '', department_id: String(faculty.department_id || ''), program_id: String(faculty.program_id || ''), campus_id: String(faculty.campus_id || ''), appointment_type: faculty.appointment_type || 'regular', academic_rank: faculty.academic_rank || '', application_date: faculty.application_date || '', additional_qualifications: faculty.qualification_details || '', ...Object.fromEntries(facultyStudyLevels.map(([key]) => [key, Number(faculty[key]) === 1])) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  function openFacultyProfile(faculty) {
    if (editingFaculty) setForm({});
    setEditingFaculty(false);
    setSelectedFaculty(faculty);
  }
  const decisionReady = section === 'ai-support' && !loading && !loadError && loadedYear === pageYear;
  return <div className="module-placeholder workspace-page">
    <header className="workspace-intro">
      <span className="workspace-intro-icon"><PortalIcon name={section} /></span>
      <div>
        <h2 id="workspace-heading" tabIndex={-1}>{config.title}</h2>
        <p>{config.description}</p>
        {section === 'users' && <button type="button" className="panel-link" onClick={() => onNavigate('audit')}>View audit logs</button>}
        {section === 'ai-support' && <div className="workspace-record-tools decision-tools">
          <YearSelect selectedYear={pageYear} onChange={onDecisionYearChange} />
          <button type="button" className="outline-button" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>Refresh checks</button>
          {decisionReady && <a className="panel-link" href="#decision-briefing">Go to action plan</a>}
        </div>}
        {section === 'faculty' && <div className="workspace-record-tools"><span className="record-count">{loading ? 'Loading…' : loadError ? 'Unavailable' : `${filteredFaculty.length} record${filteredFaculty.length === 1 ? '' : 's'}${pageYear ? ` for ${pageYear}` : ''}`}</span></div>}
      </div>
    </header>
    {loadError && <div className="dashboard-error load-error" role="alert"><span>{loadError}</span><button type="button" className="outline-button" onClick={() => setRefresh((value) => value + 1)}>Try again</button></div>}
    {error && <div className="dashboard-error" role="alert">{error}</div>}
    {config.fields && !loadError && (section !== 'accreditation' || isIqa) && (section !== 'faculty' || isIqa) && <form className="workspace-form" onSubmit={section === 'faculty' ? saveFaculty : save}><div className="workspace-form-heading"><strong>{editingFaculty ? 'Update faculty record' : 'Add a record'}</strong><span>Required fields are marked with *.</span></div><div className="workspace-fields">
      <WorkspaceFields fields={config.fields} data={data} section={section} form={form} setForm={setForm} />
      {section === 'faculty' && <fieldset className="faculty-study-fields">
        <legend>Graduate studies in progress</legend>
        {facultyStudyLevels.map(([key, label]) => <label key={key}>
          <input type="checkbox" checked={form[key] ?? false} onChange={(event) => setForm({ ...form, [key]: event.target.checked })} />
          {label}
        </label>)}
      </fieldset>}
      <button className="submit-button workspace-submit" type="submit" disabled={saving || loading}>{saving ? 'Saving…' : editingFaculty ? 'Update record' : 'Save record'} <span aria-hidden="true">→</span></button>{editingFaculty && <button className="outline-button" type="button" onClick={() => { setEditingFaculty(false); setForm({}); }}>Cancel edit</button>}
    </div></form>}
    {message && <p className="scorecard-message" role="status">{message}</p>}
    {section === 'ai-support' && !decisionReady && !loadError && <div className="managed-empty" role="status">Running record checks…</div>}
    {decisionReady && (
      <DecisionSupport key={pageYear} drafts={data.drafts || []} notice={data.notice} year={pageYear} reviewerId={reviewerId} onNavigate={onNavigate}>
        <DecisionBriefing
          year={pageYear}
          available={data.ai_available}
          drafts={data.drafts || []}
          recommendations={data.recommendations || []}
          summary={data.briefing_summary}
          source={data.briefing_source}
          status={data.briefing_status}
          onUpdate={(result) => setData((current) => ({ ...current, ...result }))}
          onNavigate={onNavigate}
        />
      </DecisionSupport>
    )}
    {isAccreditationReview && <div className="faculty-tools accreditation-tools">
      <label className="faculty-search">
        <span>Search accreditation</span>
        <input type="search" value={accreditationSearch} onChange={(event) => setAccreditationSearch(event.target.value)} placeholder="Program, department, level, status…" />
      </label>
      {[
        ['Department', 'All departments', data.lookups?.departments || [], departmentFilter, (value) => { setDepartmentFilter(value); setProgramFilter(''); }],
        ['Program', 'All programs', accreditationPrograms, programFilter, setProgramFilter],
        ['Campus', 'All campuses', facultyFilterCampuses, campusFilter, setCampusFilter],
      ].map(([label, allLabel, options, value, onChange]) => <label key={label}>
        <span>{label}</span>
        <select value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">{allLabel}</option>
          {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select>
      </label>)}
      <YearSelect selectedYear={pageYear} onChange={setPageYearOverride} />
    </div>}
    {section === 'faculty' ? <section className="faculty-directory">
      <div className="faculty-tools">
        <label className="faculty-search"><span>Search faculty</span><input type="search" value={facultySearch} onChange={(event) => { setFacultySearch(event.target.value); setShownFaculty(LIST_PREVIEW_LIMIT); }} placeholder="Name, university number, department, program…" /></label>
        <label><span>Department</span><select value={departmentFilter} onChange={(event) => { setDepartmentFilter(event.target.value); setProgramFilter(''); setShownFaculty(LIST_PREVIEW_LIMIT); }}><option value="">All departments</option>{(data.lookups?.departments || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label><span>Program</span><select value={programFilter} onChange={(event) => { setProgramFilter(event.target.value); setShownFaculty(LIST_PREVIEW_LIMIT); }}><option value="">All programs</option>{facultyFilterPrograms.map((program) => <option key={program} value={program}>{program}</option>)}</select></label>
        <label><span>Education</span><select value={educationFilter} onChange={(event) => { setEducationFilter(event.target.value); setShownFaculty(LIST_PREVIEW_LIMIT); }}><option value="">All education levels</option><option value="bachelors">Bachelor’s</option><option value="masters">Master’s</option><option value="doctorate">Doctoral</option><option value="post_doctorate">Postdoctoral</option><option value="other">Other</option></select></label>
        <YearSelect selectedYear={pageYear} onChange={(year) => { setShownFaculty(LIST_PREVIEW_LIMIT); setPageYearOverride(year); }} />
      </div>
      {loading ? <div className="managed-empty">Loading faculty directory…</div> : loadError ? null : filteredFaculty.length === 0 ? <div className="managed-empty">No faculty match these search and filter settings.</div> : <div className="managed-scorecards faculty-table-panel">
        {filteredFaculty.length > LIST_PREVIEW_LIMIT && <div className="managed-heading">
          <span>{Math.min(shownFaculty, filteredFaculty.length)} of {filteredFaculty.length} shown</span>
          <button
            type="button"
            className="outline-button"
            aria-controls="faculty-directory-table"
            onClick={() => setShownFaculty((count) => count >= filteredFaculty.length ? LIST_PREVIEW_LIMIT : filteredFaculty.length)}
          >{shownFaculty >= filteredFaculty.length ? 'Show less' : `See more (${filteredFaculty.length - shownFaculty} remaining)`}</button>
        </div>}
        <div className="scorecard-table-wrap"><table id="faculty-directory-table" className="scorecard-table faculty-directory-table"><thead><tr><th>FACULTY MEMBER</th><th>DEPARTMENT</th><th>PROGRAM</th><th>CAMPUS</th><th>STATUS</th><th>RANK</th><th>EDUCATION</th></tr></thead><tbody>{filteredFaculty.slice(0, shownFaculty).map((faculty) => <tr key={faculty.id} className={selectedFaculty?.id === faculty.id ? 'selected' : ''} tabIndex={0} aria-label={`View ${faculty.full_name}'s faculty profile`} onClick={() => { openFacultyProfile(faculty); }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openFacultyProfile(faculty); } }}>
          <td data-label="Faculty member"><button type="button" className="faculty-name-trigger" onClick={(event) => { event.stopPropagation(); openFacultyProfile(faculty); }} aria-haspopup="dialog">{faculty.full_name}</button></td><td data-label="Department">{displayValue(faculty.department)}</td><td data-label="Program">{displayValue(faculty.program)}</td><td data-label="Campus">{displayValue(faculty.campus)}</td><td data-label="Status"><span className="faculty-entry-status">{faculty.appointment_type === 'regular' ? 'Regular' : 'VL'}</span></td><td data-label="Rank">{displayValue(faculty.academic_rank)}</td><td data-label="Education">{attainmentLabels(faculty.attainment_levels).join(' · ') || '—'}</td>
        </tr>)}</tbody></table></div>
      </div>}
      {!loading && !loadError && !editingFaculty && selectedFaculty && filteredFaculty.some((record) => record.id === selectedFaculty.id) && <FacultyProfileDialog key={selectedFaculty.id} faculty={selectedFaculty} isIqa={isIqa} onClose={() => setSelectedFaculty(null)} onEdit={(faculty) => startEdit(faculty)} onPhotoUploaded={() => setRefresh((value) => value + 1)} />}
    </section> : config.columns && <>
      <section className="managed-scorecards workspace-table">
        <div className="managed-heading">
          <strong>{section === 'audit' ? 'Recent activity' : 'Current records'}</strong>
          <span>{loading ? 'Loading…' : loadError ? 'Unavailable' : limitRecords ? `${visibleItems.length} of ${items.length} shown` : `${items.length} shown`}</span>
          {!loading && !loadError && limitRecords && items.length > LIST_PREVIEW_LIMIT && <button type="button" className="outline-button" onClick={() => setShowAllRecords((showing) => !showing)}>{showAllRecords ? 'Show less' : `See more (${items.length - visibleItems.length} remaining)`}</button>}
          {!isAccreditationReview && <YearSelect selectedYear={pageYear} onChange={setPageYearOverride} />}
        </div>
        {loading ? <div className="managed-empty" role="status">Loading records…</div> : loadError ? null : items.length === 0 ? <div className="managed-empty">
          {isAccreditationReview ? 'No accreditation records match these search and filter settings.' : 'No records found.'}
        </div> : <div className="scorecard-table-wrap" role="region" aria-label={config.title + " table"} tabIndex={0}><table className="scorecard-table">
          <thead><tr>
            {config.columns.map(([key, label]) => <th scope="col" key={key}>{label.toUpperCase()}</th>)}
          </tr></thead>
          <tbody>{visibleItems.map((item) => <tr key={item.id ?? JSON.stringify([item.program, item.campus])}>
            {config.columns.map(([key, label]) => <td key={key} data-label={label}>{displayValue(item[key], key)}</td>)}
          </tr>)}</tbody>
        </table></div>}
      </section>
    </>}
  </div>;
}
