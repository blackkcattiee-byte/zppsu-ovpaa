import { useEffect, useRef, useState } from 'react';
import DecisionSupport from './DecisionSupport.jsx';
import PortalIcon from './PortalIcon.jsx';

const WORKSPACE_API_BASE = import.meta.env.PROD ? '' : (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
export const WORKSPACE_API = `${WORKSPACE_API_BASE}/api/workspace.php`;
export const LIST_PREVIEW_LIMIT = 5;
const ACCOUNT_YEARS = Array.from({ length: Math.max(1, new Date().getFullYear() - 1999) }, (_, index) => new Date().getFullYear() - index);

export function YearSelect({ selectedYear, onChange, label = 'Year', years = ACCOUNT_YEARS }) {
  const options = [...new Set([...years.map(String), ...(selectedYear ? [String(selectedYear)] : [])])]
    .sort((a, b) => Number(b) - Number(a));
  return <label className="year-filter"><span>{label}</span><select value={selectedYear} onChange={(event) => onChange(event.target.value)}>
    <option value="">All years</option>{options.map((year) => <option key={year} value={year}>{year}</option>)}
  </select></label>;
}

const MODULES = {
  users: {
    title: 'User Management', description: 'Create accounts for VPAA, IQA, and LEMU.',
    fields: [['display_name', 'Name', 'text'], ['email', 'Email', 'email'], ['password', 'Temporary password', 'password'], ['role', 'Role', 'select']],
    columns: [['display_name', 'Name'], ['email', 'Email'], ['role', 'Role'], ['active', 'Active'], ['created_at', 'Created']],
  },
  audit: {
    title: 'Audit Logs', description: 'Recent account and records activity. The latest 200 events are shown.',
    columns: [['created_at', 'Time'], ['display_name', 'Account'], ['action', 'Action'], ['entity', 'Record type'], ['entity_id', 'Record ID'], ['details', 'Details']],
  },
  'ai-support': { title: 'Rule-based Decision Support', description: 'Review licensure results and trends, faculty qualifications, and accreditation coverage.' },
};

function displayValue(value, key) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  if (key === 'role') return ({ vpaa: 'VPAA', iqa: 'IQA', lemu: 'LEMU' })[value] || value;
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

function fileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.readAsDataURL(file);
  });
}

export function FacultyProfileDialog({ faculty, isIqa, onClose, onEdit, onPhotoUploaded }) {
  const dialog = useRef(null);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [photoVersion, setPhotoVersion] = useState(0);
  const photoUrl = `${WORKSPACE_API}?section=faculty&photo_id=${encodeURIComponent(faculty.id)}&v=${photoVersion}`;
  const [hasPhoto, setHasPhoto] = useState(Boolean(faculty.has_photo));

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
      <div className="faculty-profile-summary"><h3>{faculty.full_name}</h3><p>{faculty.academic_rank || 'Rank not recorded'}{faculty.department ? ` · ${faculty.department}` : ''}</p>
        {isIqa && <div className="faculty-photo-control"><label className="student-file-picker"><span>{savingPhoto ? 'Uploading…' : hasPhoto ? 'Replace photo' : 'Add faculty photo'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={savingPhoto} onChange={uploadPhoto} /></span></label><small>JPG, PNG, or WebP · up to 5 MB</small>{photoError && <p className="dashboard-error" role="alert">{photoError}</p>}</div>}
      </div>
    </section>
    <dl className="faculty-profile-details">
      <div><dt>Academic year</dt><dd>{displayValue(faculty.academic_year)}</dd></div>
      <div><dt>University number</dt><dd>{displayValue(faculty.employee_no)}</dd></div>
      <div><dt>Employment status</dt><dd>{faculty.appointment_type === 'regular' ? 'Regular' : 'Visiting Lecturer (VL)'}</dd></div>
      <div><dt>Department</dt><dd>{displayValue(faculty.department)}</dd></div>
      <div className="faculty-profile-detail-wide"><dt>Roster assignments</dt>
        <dd>{faculty.assignments?.length ? <ul className="faculty-roster-list">
          {faculty.assignments.map(({ campus, program, major, campus_id, program_id }) =>
            <li key={campus_id + ':' + program_id}>{[program, campus, major].filter(Boolean).join(' · ')}</li>)}
        </ul> : [faculty.program, faculty.campus].filter(Boolean).join(' · ') || 'No assignment recorded'}</dd>
      </div>
      <div><dt>Rank</dt><dd>{displayValue(faculty.academic_rank)}</dd></div>
      <div><dt>Highest educational attainment</dt><dd>{highestEducationSummary(faculty.highest_education_detail) || attainmentLabels(faculty.attainment_levels).join(' · ') || 'Not recorded'}</dd></div>
      <div><dt>Graduate studies in progress</dt><dd>{facultyStudyLevels.filter(([key]) => Number(faculty[key]) === 1).map(([, label]) => label).join(' · ') || 'None recorded'}</dd></div>
      <div><dt>Qualifications</dt><dd>{displayValue(faculty.qualification_details)}</dd></div>
      <div><dt>Date of application</dt><dd>{displayValue(faculty.application_date)}</dd></div>
    </dl>
  </dialog>;
}

function DecisionBriefing({ year, available, drafts, recommendations, summary, source, status, refreshFindings, onUpdate, onNavigate }) {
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
  useEffect(() => {
    if (!available || !refreshFindings?.length || source === 'gemini') return;
    const timer = window.setTimeout(() => {
      const known = new Set(drafts.filter(({ state }) => state === 'attention').map(({ id }) => id));
      const findingsToRefresh = refreshFindings.filter((id) => known.has(id));
      if (findingsToRefresh.length) generateBriefing(findingsToRefresh);
    }, 21000);
    return () => window.clearTimeout(timer);
  }, [available, refreshFindings, source, drafts]);

  async function generateBriefing(findingIds) {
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
        body: JSON.stringify({ finding_ids: findingIds }),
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
        onUpdate({ ...result, briefing_selection: findingIds, refresh_findings: null });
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
          <button className="outline-button" type="button" disabled={pending || selectedIds.length === 0} onClick={() => generateBriefing(selectedIds)}>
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

export default function Workspace({ section, selectedYear = '', reviewerId, onDecisionYearChange, onNavigate, recordRevision }) {
  const config = MODULES[section];
  const [data, setData] = useState({ items: [] });
  const [loadedYear, setLoadedYear] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [form, setForm] = useState({});
  const [pageYear, setPageYear] = useState('');
  const decision = section === 'ai-support';
  const year = decision ? selectedYear : pageYear;
  const revision = decision || section === 'audit' ? recordRevision : null;

  useEffect(() => {
    const request = new AbortController();
    setLoading(true);
    setLoadError('');
    const params = new URLSearchParams({ section });
    if (year) params.set('year', year);
    fetch(`${WORKSPACE_API}?${params}`, { credentials: 'include', signal: request.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load this workspace.');
        return result;
      })
      .then((result) => {
        if (request.signal.aborted) return;
        setData((current) => {
          if (!decision || current.year !== year) return { ...result, year };
          const findings = current.refresh_findings || (current.briefing_source === 'gemini' ? current.briefing_selection : null);
          if (current.revision === result.revision && current.briefing_source) {
            return { ...current, drafts: result.drafts, years: result.years, notice: result.notice, ai_available: result.ai_available };
          }
          const refreshFindings = findings?.filter((id) => result.drafts?.some((finding) => finding.id === id && finding.state === 'attention'));
          let status;
          if (findings) status = refreshFindings?.length && result.ai_available
            ? 'The previous AI briefing is stale. Review the updated findings while it refreshes.'
            : 'The previous AI briefing is stale. The findings below reflect the latest records.';
          return { ...result, year, refresh_findings: refreshFindings, briefing_status: status };
        });
        setLoadedYear(year);
      })
      .catch((reason) => { if (!request.signal.aborted) setLoadError(reason.message); })
      .finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [section, refresh, year, revision]);

  if (!config) return null;
  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch(`${WORKSPACE_API}?section=users`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save this account.');
      setForm({});
      setNotice({ text: 'Account created.' });
      setRefresh((value) => value + 1);
    } catch (reason) {
      setNotice({ error: true, text: reason.message });
    } finally { setSaving(false); }
  }

  const decisionReady = decision && !loading && !loadError && loadedYear === year;
  return <div className="module-placeholder workspace-page">
    <header className="workspace-intro">
      <span className="workspace-intro-icon"><PortalIcon name={section} /></span>
      <div><h2>{config.title}</h2><p>{config.description}</p>
        {decision && <div className="workspace-record-tools decision-tools">
          <YearSelect selectedYear={year} onChange={onDecisionYearChange} years={data.years || []} />
          <button type="button" className="outline-button" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>Refresh checks</button>
          {decisionReady && <a className="panel-link" href="#decision-briefing">Go to action plan</a>}
        </div>}
      </div>
    </header>
    {loadError && <div className="dashboard-error load-error" role="alert"><span>{loadError}</span>
      <button type="button" className="outline-button" onClick={() => setRefresh((value) => value + 1)}>Try again</button></div>}
    {notice && <p className={notice.error ? 'dashboard-error' : 'scorecard-message'} role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
    {config.fields && !loadError && <form className="workspace-form" onSubmit={save}>
      <div className="workspace-form-heading"><strong>Create account</strong></div>
      <fieldset className="workspace-fields" disabled={saving || loading}>
        {config.fields.map(([name, label, type]) => <label key={name}>{label}
          {type === 'select' ? <select required value={form[name] ?? ''} onChange={(event) => setForm({ ...form, [name]: event.target.value })}>
            <option value="">Select…</option>
            {(data.roles || []).map((role) => <option key={role} value={role}>{displayValue(role, 'role')}</option>)}
          </select> : <input type={type} required value={form[name] ?? ''} onChange={(event) => setForm({ ...form, [name]: event.target.value })} />}
        </label>)}
        <div className="workspace-form-actions"><button className="submit-button" type="submit">{saving ? 'Saving…' : 'Create account'}</button></div>
      </fieldset>
    </form>}
    {decision && !decisionReady && !loadError && <div className="managed-empty" role="status">Running record checks…</div>}
    {decisionReady && <DecisionSupport key={year} drafts={data.drafts || []} notice={data.notice} year={year} reviewerId={reviewerId} onNavigate={onNavigate}>
      <DecisionBriefing year={year} available={data.ai_available} drafts={data.drafts || []} recommendations={data.recommendations || []}
        summary={data.briefing_summary} source={data.briefing_source} status={data.briefing_status} refreshFindings={data.refresh_findings}
        onUpdate={(result) => setData((current) => current.revision === result.revision ? { ...current, ...result }
          : { ...current, briefing_status: 'The AI briefing is stale. Generate it again using the latest findings.' })}
        onNavigate={onNavigate} />
    </DecisionSupport>}
    {config.columns && <section className="managed-scorecards workspace-table">
      <div className="managed-heading"><strong>{section === 'audit' ? 'Recent activity' : 'Current accounts'}</strong>
        <span>{loading ? 'Loading…' : loadError ? 'Unavailable' : `${data.items.length} shown`}</span>
        <YearSelect selectedYear={year} onChange={setPageYear} /></div>
      {loading ? <div className="managed-empty" role="status">Loading records…</div> : loadError ? null
        : !data.items.length ? <div className="managed-empty">No records found.</div> :
          <div className="scorecard-table-wrap" role="region" aria-label={config.title} tabIndex={0}>
            <table className="scorecard-table">
              <thead><tr>{config.columns.map(([key, label]) => <th scope="col" key={key}>{label}</th>)}</tr></thead>
              <tbody>{data.items.map((item) => <tr key={item.id}>
                {config.columns.map(([key]) => <td key={key}>{displayValue(item[key], key)}</td>)}
              </tr>)}</tbody>
            </table>
          </div>}
    </section>}
  </div>;
}
