import { useEffect, useState } from 'react';

const WORKSPACE_API = `${(import.meta.env.VITE_API_BASE_URL || (import.meta.env.PROD ? 'https://zppsu-api.onrender.com' : '')).replace(/\/+$/, '')}/api/workspace.php`;

const MODULES = {
  faculty: {
    title: 'Faculty Records', description: 'Maintain faculty appointments and academic qualifications.',
    fields: [
      ['full_name','Full name','text',true],['employee_no','Employee number','text'],['department_id','Department','select',true,'departments'],['campus_id','Campus','select',false,'campuses'],
      ['appointment_type','Appointment','select',true,[['regular','Regular'],['visiting','Visiting lecturer']]],['academic_rank','Academic rank','text'],
      ['degree_name','Highest degree','text'],['degree_level','Degree level','select',false,[['masters','Master’s'],['doctorate','Doctorate'],['post_doctorate','Post doctorate'],['bachelors','Bachelor’s'],['other','Other']]],['field_of_study','Field of study','text'],['institution','Institution','text'],['year_completed','Year completed','number'],
      ['additional_qualifications','Additional qualifications','textarea'],
    ], columns: [['full_name','Faculty member'],['department','Department'],['campus','Campus'],['appointment_type','Appointment'],['academic_rank','Rank'],['qualifications','Qualifications']],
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

function displayValue(value, key) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  if (key === 'appointment_type') return value === 'visiting' ? 'Visiting lecturer' : 'Regular';
  if (key === 'role') return ({ cet_dean: 'CET Dean', cet_chair: 'CET Chair', cte_dean: 'CTE Dean', cte_chair: 'CTE Chair' })[value] || String(value).replaceAll('_',' ');
  if (key === 'active') return value ? 'Active' : 'Inactive';
  if (key === 'passing_rate') return `${value}%`;
  return String(value);
}

export default function Workspace({ section, isCollege = false, isIqa = false, collegeCode = 'CET' }) {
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

  useEffect(() => {
    let mounted = true;
    setLoading(true); setError('');
    fetch(`${WORKSPACE_API}?section=${encodeURIComponent(section)}`, { credentials: 'include' })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load this workspace.');
        return result;
      })
      .then((result) => { if (mounted) setData(result); })
      .catch((reason) => { if (mounted) setError(reason.message || 'Could not load this workspace.'); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [section, refresh]);

  if (!config) return null;

  async function save(event) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    try {
      const response = await fetch(`${WORKSPACE_API}?section=${encodeURIComponent(section)}`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save this record.');
      setForm({}); setMessage('Record saved successfully.'); setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason.message || 'Could not save this record.');
    } finally { setSaving(false); }
  }

  const items = data.items || [];
  return <div className="module-placeholder workspace-page">
    <div className="workspace-intro"><span className="panel-kicker">{section === 'board-exams' ? 'BOARD EXAM DATA ENTRY' : isIqa ? 'IQA WORKSPACE' : isCollege ? `${collegeCode} WORKSPACE` : 'VPAA WORKSPACE'}</span><h2>{config.title}</h2><p>{config.description}</p><span className="record-count">{loading ? 'Loading…' : `${items.length} record${items.length === 1 ? '' : 's'}`}</span></div>
    {error && <div className="dashboard-error" role="alert">{error}</div>}
    {config.fields && <form className="workspace-form" onSubmit={save}><div className="workspace-form-heading"><strong>Add a record</strong><span>Fields marked required must be completed.</span></div><div className="workspace-fields">
      {config.fields.map(([name,label,type='text',required=false,source]) => <label key={name}>{label}{type === 'select' ? <select required={required} value={form[name] ?? ''} onChange={(event) => setForm({ ...form, [name]: event.target.value })}><option value="">Select…</option>{optionList([name,label,type,required,source],data).map(([value,text]) => <option key={value} value={value}>{text}</option>)}</select> : type === 'textarea' ? <textarea rows="2" placeholder={name === 'additional_qualifications' ? 'One per line: degree level | degree name | field of study | institution | year completed' : undefined} value={form[name] ?? ''} onChange={(event) => setForm({ ...form, [name]: event.target.value })} /> : <input type={type} required={required} min={type === 'number' ? '0' : undefined} value={form[name] ?? ''} onChange={(event) => setForm({ ...form, [name]: event.target.value })} />}</label>)}
      <button className="submit-button workspace-submit" type="submit" disabled={saving || loading}>{saving ? 'Saving…' : 'Save record'} <span aria-hidden="true">→</span></button>
    </div></form>}
    {message && <p className="scorecard-message" role="status">{message}</p>}
    {section === 'ai-support' ? <section className="insight-list">{(data.drafts || []).map((draft) => <article className="insight-card" key={draft.title}><span className="panel-kicker">DRAFT OBSERVATION</span><h3>{draft.title}</h3><p><strong>Finding:</strong> {draft.finding}</p><p><strong>Suggested review:</strong> {draft.action}</p><label className="review-check"><input type="checkbox" /> I reviewed this observation against source records</label></article>)}{data.notice && <div className="review-notice">{data.notice}</div>}</section> : null}
    {config.columns && <section className="managed-scorecards workspace-table"><div className="managed-heading"><strong>{section === 'audit' ? 'Recent activity' : section === 'reports' ? 'Program performance' : 'Current records'}</strong><span>{items.length} shown</span></div>{loading ? <div className="managed-empty">Loading records…</div> : items.length === 0 ? <div className="managed-empty">No records yet. Use the form above to add the first one.</div> : <div className="scorecard-table-wrap"><table className="scorecard-table"><thead><tr>{config.columns.map(([key,label]) => <th key={key}>{label.toUpperCase()}</th>)}</tr></thead><tbody>{items.map((item) => <tr key={item.id}>{config.columns.map(([key]) => <td key={key}>{key === 'full_name' || key === 'student_name' || key === 'title' ? <strong>{displayValue(item[key],key)}</strong> : displayValue(item[key],key)}</td>)}</tr>)}</tbody></table></div>}</section>}
  </div>;
}
