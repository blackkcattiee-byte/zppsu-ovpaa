import { useEffect, useState } from 'react';
import { formatStudentId } from './formatStudentId.js';

const statuses = {
  awaiting_submission: ['Awaiting Submission', 'pending'],
  draft: ['Draft', 'pending'],
  pending_review: ['Pending Review', 'review'],
  approved: ['Approved', 'met'],
  declined: ['Declined', 'attention'],
};

const collegeUpdates = {
  awaiting_submission: 'New request from the VP',
  draft: 'Draft saved',
  pending_review: 'Sent to the VP',
  approved: 'The VP approved your submission',
  declined: 'The VP declined your submission',
};

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

async function requestData(url, options) {
  const response = await fetch(url, { credentials: 'include', ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    const error = new Error(data.error || 'The student request service is unavailable.');
    error.status = response.status;
    throw error;
  }
  return data;
}

function postRequest(url, body) {
  return requestData(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function useRequestData(url, live = false) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const result = await requestData(url, { signal: controller.signal });
        if (!controller.signal.aborted) {
          setData(result);
          setError('');
        }
      } catch (error) {
        if (!controller.signal.aborted) setError(error.message);
      } finally {
        pending = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    setLoading(true);
    load();
    if (!live) return () => controller.abort();

    const updateWhenVisible = () => { if (!document.hidden) load(); };
    const timer = window.setInterval(updateWhenVisible, 30000);
    window.addEventListener('focus', updateWhenVisible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', updateWhenVisible);
    };
  }, [url, live, refresh]);

  return { data, setData, error, loading, reload: () => setRefresh((value) => value + 1) };
}

function RequestStatus({ status }) {
  const [label, color] = statuses[status];
  return <span className={`kpi-status ${color}`}>{label}</span>;
}

function RequestTime({ value }) {
  const date = new Date(value.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
  return <time dateTime={date.toISOString()}>{dateFormat.format(date)}</time>;
}

function RequestLoadError({ error, onRetry }) {
  return <div className="dashboard-error load-error" role="alert">
    <span>{error}</span><button type="button" className="outline-button" onClick={onRetry}>Try again</button>
  </div>;
}

function RequestRows({ items, isVp, onOpen }) {
  return <ul className="student-request-list">
    {items.map((item) => <li key={item.id}>
      <button type="button" className="student-request-row" onClick={() => onOpen(item.id)}>
        <span className="student-request-row-main">
          <strong>{item.title}</strong>
          <span>{isVp ? item.college_code : collegeUpdates[item.status]} · <RequestTime value={item.updated_at} /></span>
        </span>
        <RequestStatus status={item.status} />
        <span className="student-request-arrow" aria-hidden="true">→</span>
      </button>
    </li>)}
  </ul>;
}

export function StudentRequestDashboard({ endpoint, isVp, onOpen }) {
  const { data, error, loading, reload } = useRequestData(`${endpoint}?view=dashboard`, true);
  return <section className="scorecard-panel student-request-panel" aria-labelledby="student-request-dashboard-heading">
    <div className="panel-heading">
      <div>
        <h2 id="student-request-dashboard-heading">{isVp ? 'Student list requests' : 'VP Student Request notifications'}</h2>
        <p>{isVp ? 'Request a list of students from existing board exam records.' : 'Requests from the VP and updates on your submissions.'}</p>
      </div>
      <button type="button" className="panel-link" onClick={() => onOpen()}>{isVp ? 'View student list requests' : 'View all requests'} <span aria-hidden="true">→</span></button>
    </div>
    {error && <RequestLoadError error={error} onRetry={reload} />}
    {data?.items?.length ? <RequestRows items={data.items} isVp={isVp} onOpen={onOpen} />
      : !error && (loading || !isVp) && <div className="managed-empty" role="status">{loading ? 'Loading student requests…' : 'No student requests yet.'}</div>}
  </section>;
}

function NewRequestForm({ endpoint, onSent, onCancel }) {
  const [colleges, setColleges] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function send(event) {
    event.preventDefault();
    if (busy) return;
    if (!colleges.length) {
      setError('Select CET, CTE, or both.');
      return;
    }
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await postRequest(endpoint, { action: 'create', colleges, title: form.get('title'), instructions: form.get('instructions') });
      onSent(colleges);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <form className="workspace-form student-request-form" onSubmit={send} aria-labelledby="new-student-request-heading">
    <h3 id="new-student-request-heading">New student request</h3>
    <fieldset disabled={busy}>
      <div className="workspace-fields">
        <label>Request title<input name="title" autoFocus required maxLength={200} /></label>
        <label>Instructions<textarea name="instructions" required maxLength={5000} rows={4} /></label>
      </div>
      <fieldset className="student-request-colleges">
        <legend>Send to</legend>
        {['CET', 'CTE'].map((college) => <label key={college}>
          <input type="checkbox" checked={colleges.includes(college)} onChange={(event) => {
            setColleges(event.target.checked ? [...colleges, college] : colleges.filter((item) => item !== college));
          }} /> {college}
        </label>)}
      </fieldset>
      {error && <p className="dashboard-error" role="alert">{error}</p>}
      <div className="student-request-actions">
        <button type="submit" className="submit-button">{busy ? 'Sending…' : 'Send request'}</button>
        <button type="button" className="outline-button" onClick={onCancel}>Cancel</button>
      </div>
    </fieldset>
  </form>;
}

function StudentPicker({ endpoint, submissionId, onAdd, onCancel, busy }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [studentId, setStudentId] = useState('');
  const params = new URLSearchParams({ id: submissionId, student_search: query });
  const { data, error, loading, reload } = useRequestData(`${endpoint}?${params}`);
  const students = data?.students || [];
  const searching = loading || search.trim() !== query;

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  return <form className="student-request-picker" onSubmit={(event) => {
    event.preventDefault();
    if (studentId && !searching) onAdd(studentId);
  }}>
    <fieldset disabled={busy}>
      <legend>Select a student</legend>
      <div className="workspace-fields">
        <label>Search your college’s records<input type="search" value={search} autoFocus maxLength={180} onChange={(event) => {
          setSearch(event.target.value);
          setStudentId('');
        }} /></label>
        <label>Student<select value={studentId} onChange={(event) => setStudentId(event.target.value)} disabled={searching || !!error || !students.length} required>
          <option value="">{searching ? 'Searching…' : 'Select a student'}</option>
          {students.map((student) => <option key={student.id} value={student.id}>
            {[student.student_name, formatStudentId(student.student_number), student.program].filter(Boolean).join(' · ')}
          </option>)}
        </select></label>
      </div>
      {error && <RequestLoadError error={error} onRetry={reload} />}
      {!searching && !error && <p className="student-request-hint" role="status">
        {students.length === 0 ? 'No available students match this search.' : data.has_more ? 'Showing the first 50 results. Search by name, student number, or program to narrow the list.' : `${students.length} available ${students.length === 1 ? 'student' : 'students'}`}
      </p>}
      <div className="student-request-actions">
        <button type="submit" className="submit-button" disabled={!studentId || searching || !!error}>{busy ? 'Saving…' : 'Add selected student'}</button>
        <button type="button" className="outline-button" onClick={onCancel}>Cancel</button>
      </div>
    </fieldset>
  </form>;
}

function SavedStudents({ students, canRemove, onRemove, busy }) {
  if (!students.length) return <div className="managed-empty">No students added yet.</div>;
  return <div className="scorecard-table-wrap" role="region" aria-label="Selected students" tabIndex={0}>
    <table className="scorecard-table student-request-table">
      <thead><tr><th scope="col">Student</th><th scope="col">Student number</th><th scope="col">Program</th>{canRemove && <th scope="col">Action</th>}</tr></thead>
      <tbody>{students.map((student) => <tr key={student.id}>
        <td><strong>{student.student_name}</strong></td><td>{formatStudentId(student.student_number) || '—'}</td><td>{student.program}</td>
        {canRemove && <td><button className="outline-button" type="button" aria-label={`Remove ${student.student_name}`} disabled={busy} onClick={() => onRemove(student.id)}>Remove</button></td>}
      </tr>)}</tbody>
    </table>
  </div>;
}

function RequestDetail({ endpoint, id, isVp, onBack }) {
  const { data, setData, error, loading, reload } = useRequestData(`${endpoint}?id=${id}`);
  const [editing, setEditing] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [showDecline, setShowDecline] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [updateError, setUpdateError] = useState('');
  const submission = data?.submission;
  const status = submission?.status;
  const mayEdit = !isVp && ['awaiting_submission', 'draft', 'declined'].includes(status);
  const activeEdit = mayEdit && (editing || status === 'awaiting_submission');
  const mayReview = isVp && status === 'pending_review';
  const disabled = busy || loading || !!error;

  async function change(action, fields = {}) {
    if (disabled) return;
    setBusy(true);
    setNotice('');
    setUpdateError('');
    try {
      const result = await postRequest(endpoint, { action, submission_id: id, version: submission.version, ...fields });
      setData(result);
      if (action === 'add_student') setShowPicker(false);
      if (action === 'submit') {
        setShowPicker(false);
        setEditing(false);
      }
      if (action === 'decline') {
        setShowDecline(false);
        setReason('');
      }
      setNotice({ add_student: 'Student added and saved.', remove_student: 'Student removed and list saved.', submit: 'Submission sent to the VP.', approve: 'Submission approved.', decline: 'Submission declined.' }[action]);
    } catch (error) {
      setUpdateError(error.message);
      if (error.status === 409) reload();
    } finally {
      setBusy(false);
    }
  }

  return <div className="student-request-detail">
    <button type="button" className="panel-link" onClick={onBack}><span aria-hidden="true">←</span> All student requests</button>
    {error && <RequestLoadError error={error} onRetry={reload} />}
    {!submission ? !error && <div className="managed-empty" role="status">Loading student request…</div> : <>
      <section className="scorecard-panel student-request-panel" aria-labelledby="student-request-title">
        <div className="panel-heading student-request-detail-heading">
          <div><h2 id="student-request-title">{submission.title}</h2><p>{submission.college_code} · Sent <RequestTime value={submission.created_at} /></p></div>
          <RequestStatus status={status} />
        </div>
        <div className="student-request-body">
          <h3>Instructions from the VP</h3><p className="student-request-text">{submission.instructions}</p>
          {submission.decline_reason && <div className="student-request-note"><h3>VP’s decline reason</h3><p className="student-request-text">{submission.decline_reason}</p></div>}
        </div>
      </section>
      <section className="scorecard-panel student-request-panel" aria-labelledby="student-request-students-heading">
        <div className="panel-heading student-request-detail-heading">
          <div><h2 id="student-request-students-heading">Selected students</h2>
            {!isVp && <p>Choose students from your college’s board exam records. Changes save as you make them.</p>}
          </div>
          {mayEdit && (activeEdit ? <div className="student-request-actions">
            {!showPicker && <button type="button" className="outline-button" disabled={disabled} onClick={() => {
              setEditing(true);
              setShowPicker(true);
            }}>Add Student</button>}
            {status !== 'awaiting_submission' && <button type="button" className="outline-button" disabled={disabled} onClick={() => {
              setEditing(false);
              setShowPicker(false);
            }}>Done editing</button>}
          </div> : <button type="button" className="outline-button" disabled={disabled} onClick={() => setEditing(true)}>Edit</button>)}
        </div>
        {activeEdit && showPicker && <StudentPicker endpoint={endpoint} submissionId={id} onAdd={(studentId) => change('add_student', { student_id: studentId })} onCancel={() => setShowPicker(false)} busy={disabled} />}
        {isVp && ['awaiting_submission', 'draft'].includes(status)
          ? <div className="managed-empty">The student list will appear after {submission.college_code} submits it.</div>
          : <SavedStudents students={submission.students} canRemove={activeEdit} busy={disabled} onRemove={(studentId) => change('remove_student', { student_id: studentId })} />}
        {(mayEdit || mayReview || notice || updateError) && <div className="student-request-body student-request-footer">
          {notice && <p className="student-request-feedback" role="status">{notice}</p>}
          {updateError && <p className="dashboard-error" role="alert">{updateError}</p>}
          {mayEdit && <button type="button" className="submit-button" onClick={() => change('submit')} disabled={disabled || !submission.students.length || showPicker}>Submit to VP</button>}
          {mayReview && !showDecline && <div className="student-request-actions">
            <button type="button" className="submit-button" disabled={disabled} onClick={() => change('approve')}>Approve</button>
            <button type="button" className="outline-button" disabled={disabled} onClick={() => setShowDecline(true)}>Decline</button>
          </div>}
          {mayReview && showDecline && <form onSubmit={(event) => { event.preventDefault(); change('decline', { reason }); }}>
            <fieldset disabled={disabled}>
              <div className="workspace-fields"><label>Reason for declining<textarea value={reason} onChange={(event) => setReason(event.target.value)} autoFocus required maxLength={5000} rows={4} /></label></div>
              <div className="student-request-actions">
                <button type="submit" className="submit-button" disabled={!reason.trim()}>Decline submission</button>
                <button type="button" className="outline-button" onClick={() => { setShowDecline(false); setReason(''); }}>Cancel</button>
              </div>
            </fieldset>
          </form>}
        </div>}
      </section>
    </>}
  </div>;
}

function RequestInbox({ endpoint, isVp, onOpen }) {
  const { data, error, loading, reload } = useRequestData(endpoint);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');

  return <section className="scorecard-panel student-request-panel" aria-labelledby="student-request-inbox-heading">
    <div className="panel-heading">
      <div><h2 id="student-request-inbox-heading">{isVp ? 'College submissions' : 'Requests from the VP'}</h2>
        <p>{isVp ? 'Track the status for each college.' : 'Open a request to see its instructions and student list.'}</p>
      </div>
      {isVp && !creating && <button type="button" className="submit-button" onClick={() => { setNotice(''); setCreating(true); }}>New request</button>}
    </div>
    {creating && <NewRequestForm endpoint={endpoint} onSent={(colleges) => {
      setCreating(false);
      setNotice(`Request sent to ${colleges.join(' and ')}.`);
      reload();
    }} onCancel={() => setCreating(false)} />}
    {notice && <p className="student-request-body student-request-feedback" role="status">{notice}</p>}
    {error && <RequestLoadError error={error} onRetry={reload} />}
    {data?.items?.length ? <RequestRows items={data.items} isVp={isVp} onOpen={onOpen} />
      : !error && <div className="managed-empty" role="status">{loading ? 'Loading student requests…' : 'No student requests yet.'}</div>}
  </section>;
}

export default function StudentRequests({ endpoint, submissionId, isVp, onOpen }) {
  return <div className="workspace-page student-request-workspace">
    {submissionId ? <RequestDetail key={submissionId} endpoint={endpoint} id={submissionId} isVp={isVp} onBack={() => onOpen()} />
      : <RequestInbox endpoint={endpoint} isVp={isVp} onOpen={onOpen} />}
  </div>;
}
