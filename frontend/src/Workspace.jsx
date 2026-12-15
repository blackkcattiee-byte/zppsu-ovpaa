import { useEffect, useId, useRef, useState } from 'react';
import DecisionSupport from './DecisionSupport.jsx';
import { PROGRAM_CATALOG } from './programCatalog';
import PortalIcon from './PortalIcon.jsx';
import { formatStudentId } from './formatStudentId.js';
import './submission-review.css';

const WORKSPACE_API_BASE = import.meta.env.PROD ? '' : (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const WORKSPACE_API = `${WORKSPACE_API_BASE}/api/workspace.php`;
const BOARD_EXAM_DEPARTMENTS = ['College of Engineering and Technology', 'College of Teacher Education'];
export const LIST_PREVIEW_LIMIT = 5;
const BOARD_EXAM_BATCHES = [['1', '1st Batch'], ['2', '2nd Batch']];
const REVIEW_STATUSES = {
  draft: 'Draft',
  pending: 'Pending review',
  approved: 'Approved',
  returned: 'Returned for correction',
  legacy: 'Historical',
};
export const BOARD_EXAM_REQUEST_STATUSES = { awaiting_submission: 'Awaiting submission', closed: 'Closed', ...REVIEW_STATUSES };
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
  'board-exams': {
    title: 'Board Exam Records', description: 'Review exam scores for students who passed and request records from the responsible department.',
    fields: [['request_id','Board exam request','select',true,'requests'],['program_id','Board exam program','select',true,'programs'],['campus_id','Campus','select',true,'campuses'],['student_name','Student name','text',true],['student_number','Student ID number','text'],['student_email','Student email','email'],['enrollment_year','Year enrolled','year'],['graduation_year','Year graduated','year',true],['exam_date','Date taken','date'],['exam_batch','Exam batch','select',true,BOARD_EXAM_BATCHES],['first_time','First-time examinee','select',true,[['true','Yes'],['false','No']]],['attempt_count','Total exam attempts','number'],['result','Exam outcome','select',true,[['passed','Passed'],['failed','Failed']]],['percentile','Score (%)','number']],
    columns: [['student_name','Student'],['department','Department'],['program','Program'],['campus','Campus'],['request_title','Request'],['graduation_year','Year graduated'],['exam_batch','Batch'],['percentile','Score (%)']],
  },
  accreditation: {
    title: 'IQA Accreditation', description: 'Track accreditation level, status, validity, and evidence by campus and program.',
    fields: [['program_id','Program','select',true,'programs'],['campus_id','Campus','select',true,'campuses'],['accreditation_level','Accreditation level','text',true],['accrediting_body','Accrediting body','text'],['status','Status','select',true,[['current','Current'],['candidate','Candidate'],['expired','Expired'],['planned','Planned']]],['valid_from','Valid from','date'],['valid_until','Valid until','date'],['evidence_url','Evidence link','url'],['notes','Notes','textarea']],
    columns: [['program','Program'],['campus','Campus'],['accreditation_level','Level'],['status','Status'],['accrediting_body','Accrediting body'],['valid_until','Valid until']],
  },
  assignments: {
    title: 'Board Exam Requests', description: 'Request board exam records from CET, CTE, or both by program and year.',
    fields: [['department_id','Department','select',true,'boardDepartments'],['program_id','Program','select',true,'boardPrograms'],['academic_year','Year','select',true,'years'],['title','Request title','text',true],['exam_name','Board exam','text',true],['due_date','Due date','date'],['instructions','Instructions','textarea']],
    columns: [['title','Request'],['department','Department'],['program','Program'],['exam_name','Board exam'],['academic_year','Year'],['due_date','Due date'],['submission_status','Submission status'],['records_entered','Records entered'],['instructions','Instructions']],
  },
  users: {
    title: 'User Management', description: 'Create accounts for VPAA, IQA, and college dean and chair roles.',
    fields: [['display_name','Name','text',true],['email','Email','email',true],['password','Temporary password','password',true],['role','Role','select',true,'roles']],
    columns: [['display_name','Name'],['email','Email'],['role','Role'],['active','Active'],['created_at','Created']],
  },
  reports: { title: 'Board Exam Performance', description: 'Passing rates by program and campus for approved submissions and historical results.', columns: [['program','Program'],['campus','Campus'],['total_examinees','Examinees'],['passed','Passed'],['failed','Failed'],['passing_rate','Passing rate']] },
  audit: { title: 'Audit Logs', description: 'Recent account and records activity. The latest 200 events are shown.', columns: [['created_at','Time'],['display_name','Account'],['action','Action'],['entity','Record type'],['entity_id','Record ID'],['details','Details']] },
  'ai-support': { title: 'Rule-based Decision Support', description: 'Prioritize pending student submissions, board exam follow-ups, and gaps in faculty and accreditation records.' },
};

const optionList = (field, data, form = {}) => {
  const source = field[4];
  if (Array.isArray(source)) return source;
  if (source === 'years') return YEAR_OPTIONS.map((year) => [year, year]);
  if (source === 'boardDepartments') return (data.lookups?.departments || []).filter((department) => BOARD_EXAM_DEPARTMENTS.includes(department.name)).map((department) => [department.id, department.name]);
  if (source === 'boardPrograms') return (data.lookups?.programs || []).filter((program) => BOARD_EXAM_DEPARTMENTS.includes(program.department) && (program.board_exam === true || program.board_exam === 't' || program.board_exam === 1) && (!form.department_id || String(program.department_id) === String(form.department_id))).map((program) => [program.id, program.name]);
  if (source === 'requests') return (data.requests || []).map((request) => [request.id, `${request.title} — ${request.academic_year}`]);
  if (source === 'roles') return (data.roles || []).map((role) => [role, ({ vpaa: 'VPAA', iqa: 'IQA', cet_dean: 'CET Dean', cet_chair: 'CET Chair', cte_dean: 'CTE Dean', cte_chair: 'CTE Chair' })[role] || role]);
  return (data.lookups?.[source] || []).map((option) => [option.id, option.name]);
};

function fieldOptions(field, data, section, form, originalRecord) {
  const options = optionList(field, data, form);
  if (section === 'board-exams' && field[0] === 'result' && ['pending', 'absent'].includes(originalRecord?.result)) {
    return [...options, [originalRecord.result, displayValue(originalRecord.result, 'result')]];
  }
  if (section === 'board-exams' && field[0] === 'program_id') {
    const boardPrograms = options.filter(([id]) => {
      const program = (data.lookups?.programs || []).find((item) => String(item.id) === String(id));
      return program && BOARD_EXAM_DEPARTMENTS.includes(program.department) && (program.board_exam === true || program.board_exam === 't' || program.board_exam === 1);
    });
    if (form.request_id) {
      const selectedRequest = (data.requests || []).find((request) => String(request.id) === String(form.request_id));
      if (selectedRequest?.program_id) return boardPrograms.filter(([id]) => String(id) === String(selectedRequest.program_id));
    }
    return boardPrograms;
  }
  if (section === 'board-exams' && field[0] === 'campus_id' && Array.isArray(data.lookups?.program_campuses)) {
    const allowed = data.lookups.program_campuses.filter(({ program_id }) => String(program_id) === form.program_id);
    return options.filter(([id]) => allowed.some(({ campus_id }) => String(campus_id) === String(id))
      || (String(originalRecord?.program_id) === form.program_id && String(originalRecord?.campus_id) === String(id)));
  }
  if (section !== 'faculty' || field[0] !== 'program_id') return options;
  if (!form.department_id) return [];
  return options.filter(([id]) => String(data.lookups?.programs?.find((program) => String(program.id) === String(id))?.department_id) === String(form.department_id));
}

function displayValue(value, key) {
  if (key === 'percentile' && (value === null || value === undefined || value === '')) return 'Not recorded';
  if (key === 'exam_batch') return BOARD_EXAM_BATCHES.find(([batch]) => batch === String(value))?.[1] || 'Unassigned';
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  if (key === 'appointment_type') return value === 'visiting' ? 'Visiting lecturer' : 'Regular';
  if (key === 'role') return ({ cet_dean: 'CET Dean', cet_chair: 'CET Chair', cte_dean: 'CTE Dean', cte_chair: 'CTE Chair' })[value] || String(value).replaceAll('_',' ');
  if (key === 'active') return value ? 'Active' : 'Inactive';
  if (key === 'passing_rate') return `${value}%`;
  if (key === 'student_number') return formatStudentId(value);
  if (key === 'percentile') return `${Number(value)}%`;
  if (key === 'result') return ({ passed: 'Passed', failed: 'Failed', pending: 'Pending', absent: 'Absent' })[value] || value;
  return String(value);
}

function BoardExamRequestTable({ title, items, emptyMessage, loading, loadError, year, isCollege, onOpen, children }) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { setExpanded(false); }, [year]);
  const visibleItems = expanded ? items : items.slice(0, LIST_PREVIEW_LIMIT);
  const columns = MODULES.assignments.columns.map(([key, label]) =>
    [key, key === 'records_entered' && !isCollege ? 'Records submitted' : label]);

  return <section className="managed-scorecards workspace-table" aria-label={title}>
    <div className="managed-heading">
      <strong role="heading" aria-level={3}>{title}</strong>
      <span>{loading ? 'Loading…' : loadError ? 'Unavailable' : `${visibleItems.length} of ${items.length} shown`}</span>
      {!loading && !loadError && items.length > LIST_PREVIEW_LIMIT && <button
        type="button"
        className="outline-button"
        aria-expanded={expanded}
        onClick={() => setExpanded((showing) => !showing)}
      >{expanded ? 'Show less' : `See more (${items.length - visibleItems.length} remaining)`}</button>}
      {children}
    </div>
    {loading ? <div className="managed-empty" role="status">Loading requests…</div> : loadError ? null : items.length === 0
      ? <div className="managed-empty">{emptyMessage}</div>
      : <div className="scorecard-table-wrap" role="region" aria-label={`${title} table`} tabIndex={0}>
        <table className="scorecard-table">
          <thead><tr>{columns.map(([key, label]) => <th key={key} scope="col">{label.toUpperCase()}</th>)}</tr></thead>
          <tbody>{visibleItems.map((item) => <tr key={`${item.id}:${item.department_id}`}
            className={onOpen ? 'board-student-row' : undefined}
            onClick={onOpen ? (event) => onOpen(item, event.currentTarget.querySelector('button')) : undefined}>
            {columns.map(([key]) => <td key={key}>{onOpen && key === 'title'
              ? <button type="button" className="panel-link board-request-link">{item.title}</button>
              : key === 'submission_status' ? BOARD_EXAM_REQUEST_STATUSES[item.submission_status]
                : displayValue(item[key], key)}</td>)}
          </tr>)}</tbody>
        </table>
      </div>}
  </section>;
}

function BoardExamRequestTables({ items, year, onYearChange, loading, loadError, onOpen, isCollege }) {
  const current = items.filter((item) => item.request_group === 'current');
  const approved = items.filter((item) => item.request_group === 'approved');
  const closed = items.filter((item) => item.request_group === 'closed');

  return <>
    <BoardExamRequestTable title="Current VPAA requests" items={current} emptyMessage="No current VPAA requests for the selected year." loading={loading} loadError={loadError} year={year} onOpen={onOpen} isCollege={isCollege}>
      <YearSelect selectedYear={year} onChange={onYearChange} />
    </BoardExamRequestTable>
    <BoardExamRequestTable title="Approved requests" items={approved} emptyMessage="No approved requests for the selected year." loading={loading} loadError={loadError} year={year} onOpen={onOpen} isCollege={isCollege} />
    {!loading && !loadError && closed.length > 0 && <BoardExamRequestTable title="Closed request history" items={closed} year={year} onOpen={onOpen} isCollege={isCollege} />}
  </>;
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

function PassingRateChart({ items, demoData }) {
  const [expanded, setExpanded] = useState(false);
  const graded = items.filter(({ passing_rate }) => passing_rate != null);
  const visibleGraded = expanded ? graded : graded.slice(0, LIST_PREVIEW_LIMIT);

  return <section className="passing-rate-chart" aria-labelledby="passing-rate-title">
    <div className="passing-rate-heading">
      <h3 id="passing-rate-title">{demoData ? 'ZPPSU board exam passing rates' : 'Board exam passing rates'}</h3>
      <p>{demoData && 'This report includes illustrative ZPPSU sample results. '}Passing rates use passed and failed results. “No results reported” means there are no results available for the selected period.</p>
    </div>
    {graded.length ? <ul className="passing-rate-grid">
      {visibleGraded.map(({ id, program, campus, passing_rate: rate }) => <li key={id ?? JSON.stringify([program, campus])}>
        <div className="passing-rate-label"><strong>{program}</strong><span>{campus}</span></div>
        <span className="passing-rate-value">{Number(rate).toLocaleString(undefined, { maximumFractionDigits: 1 })}%</span>
        <div className="passing-rate-track" aria-hidden="true"><span style={{ width: `${rate}%` }} /></div>
      </li>)}
    </ul> : <p className="passing-rate-empty" role="status">No graded results for this reporting period.</p>}
    {graded.length > LIST_PREVIEW_LIMIT && <button type="button" className="outline-button" aria-expanded={expanded} onClick={() => setExpanded((showing) => !showing)}>{expanded ? 'Show less' : `See more (${graded.length - visibleGraded.length} remaining)`}</button>}
  </section>;
}

const YEARS_PER_PAGE = 12;
const YEAR_PATTERN = YEAR_OPTIONS.join('|');

function YearPickerField({ name, label, required, value, onChange, originalYear }) {
  const id = useId();
  const field = useRef(null);
  const input = useRef(null);
  const trigger = useRef(null);
  const [page, setPage] = useState(null);
  const isOpen = page !== null;
  const latestYear = YEAR_OPTIONS.at(-1);
  const earliestYear = YEAR_OPTIONS[0];
  const recordedYear = String(originalYear ?? '');
  const pattern = /^\d+$/.test(recordedYear) && !YEAR_OPTIONS.includes(Number(recordedYear))
    ? YEAR_PATTERN + '|' + recordedYear : YEAR_PATTERN;
  const lastYear = latestYear - (page ?? 0) * YEARS_PER_PAGE;
  const firstYear = Math.max(earliestYear, lastYear - YEARS_PER_PAGE + 1);

  useEffect(() => {
    if (!isOpen) return;
    function dismissOutside(event) {
      if (!field.current?.contains(event.target)) setPage(null);
    }
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [isOpen]);

  function togglePicker() {
    if (isOpen) {
      setPage(null);
      return;
    }
    const selectedYear = YEAR_OPTIONS.includes(Number(value)) ? Number(value) : latestYear;
    trigger.current?.focus();
    setPage(Math.floor((latestYear - selectedYear) / YEARS_PER_PAGE));
  }

  return <div ref={field} className="year-picker-field"
    onBlur={(event) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setPage(null);
    }}
    onKeyDown={(event) => {
      if (event.key !== 'Escape' || !isOpen) return;
      event.preventDefault();
      trigger.current?.focus();
      setPage(null);
    }}>
    <label htmlFor={id}>{label}{required && ' *'}</label>
    <div className="year-picker-control">
      <input ref={input} id={id} name={name} type="text" inputMode="numeric" maxLength={4}
        required={required} pattern={pattern} title={`Enter a four-digit year from ${earliestYear} to ${latestYear}.`}
        placeholder="YYYY" value={value} onChange={(event) => onChange(event.target.value)} />
      <button ref={trigger} type="button" className="year-picker-trigger" aria-label={`Choose ${label.toLowerCase()}`}
        aria-expanded={isOpen} aria-controls={isOpen ? `${id}-picker` : undefined} onClick={togglePicker}>
        <PortalIcon name="calendar" />
      </button>
      {isOpen && <div id={`${id}-picker`} className="year-picker-popup" role="group" aria-label={label}>
        <div className="year-picker-navigation">
          <button type="button" aria-label="Earlier years" aria-disabled={firstYear === earliestYear}
            onClick={() => { if (firstYear > earliestYear) setPage(page + 1); }}>‹</button>
          <span aria-live="polite">{firstYear}–{lastYear}</span>
          <button type="button" aria-label="Later years" aria-disabled={page === 0}
            onClick={() => { if (page > 0) setPage(page - 1); }}>›</button>
        </div>
        <div className="year-picker-options">
          {YEAR_OPTIONS.slice(firstYear - earliestYear, lastYear - earliestYear + 1).map((year) => <button
            type="button" key={year} aria-pressed={String(year) === value}
            onClick={() => {
              onChange(String(year));
              input.current?.focus();
              setPage(null);
            }}>{year}</button>)}
        </div>
      </div>}
    </div>
  </div>;
}

function boardExamFirstTime(value) {
  return [true, 't', 1, '1', 'true'].includes(value);
}

function WorkspaceFields({ fields, data, section, form, setForm, fixedRequest = false, originalRecord }) {
  const wasRepeatExaminee = Boolean(originalRecord) && !boardExamFirstTime(originalRecord.first_time);
  const scopedBoardEntry = section === 'board-exams' && Array.isArray(data.lookups?.program_campuses);

  function changeField(name, value) {
    if (section === 'board-exams' && name === 'request_id') {
      const request = (data.requests || []).find((item) => String(item.id) === value);
      const requestYear = String(request?.academic_year || '').match(/\b\d{4}\b/)?.[0] || '';
      setForm({ ...form, request_id: value, program_id: request?.program_id ? String(request.program_id) : '', campus_id: '', graduation_year: requestYear });
    } else if (section === 'board-exams' && name === 'program_id') {
      setForm({ ...form, program_id: value, campus_id: '' });
    } else if ((section === 'faculty' || section === 'assignments') && name === 'department_id') {
      const next = { ...form, department_id: value, program_id: '' };
      if (section === 'assignments') next.additional_program_id = '';
      setForm(next);
    } else {
      setForm({ ...form, [name]: value });
    }
  }

  return fields.map((field) => {
    const [name, label, type = 'text', required = false] = field;
    if (name === 'attempt_count' && form.first_time !== 'false') return null;
    if (name === 'result' && !scopedBoardEntry) return null;
    const waitingForDepartment = name === 'program_id' && (section === 'faculty' || section === 'assignments') && !form.department_id;
    const waitingForRequest = name === 'program_id' && section === 'board-exams' && !form.request_id;
    const waitingForProgram = name === 'campus_id' && scopedBoardEntry && !form.program_id;
    const allowExistingBlank = originalRecord && originalRecord[name] == null && (
      name === 'graduation_year' || name === 'exam_batch' || (name === 'attempt_count' && wasRepeatExaminee)
      || (name === 'percentile' && originalRecord.result === 'passed')
    );
    const fieldRequired = !allowExistingBlank && (required || (name === 'attempt_count' && form.first_time === 'false')
      || (name === 'percentile' && (!scopedBoardEntry || form.result === 'passed')));
    const value = form[name] ?? '';
    if (type === 'year') return <YearPickerField key={name} name={name} label={label} required={fieldRequired} value={value}
      originalYear={originalRecord?.[name]} onChange={(year) => changeField(name, year)} />;
    const onChange = (event) => changeField(name, event.target.value);
    return <label key={name}>
      <span>{label}{fieldRequired && ' *'}</span>
      {type === 'select' ? <select
        name={name}
        required={fieldRequired}
        disabled={waitingForDepartment || waitingForRequest || waitingForProgram || (fixedRequest && name === 'request_id')}
        value={value}
        onChange={onChange}
      >
        <option value="">{waitingForDepartment ? 'Choose department first' : waitingForRequest ? 'Choose request first' : waitingForProgram ? 'Choose program first' : 'Select…'}</option>
        {fieldOptions(field, data, section, form, originalRecord).map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}
      </select> : type === 'textarea' ? <textarea
        name={name}
        rows="2"
        required={fieldRequired}
        placeholder={name === 'additional_qualifications' ? 'One per line: degree level | degree name | field of study | school | graduation date (YYYY-MM-DD)' : undefined}
        value={value}
        onChange={onChange}
      /> : <input
        name={name}
        type={type}
        required={fieldRequired}
        min={name === 'attempt_count' ? (wasRepeatExaminee && Number(originalRecord.attempt_count) === 1 ? '1' : '2') : type === 'number' ? '0' : undefined}
        max={name === 'attempt_count' ? '99' : name === 'percentile' ? '100' : undefined}
        step={name === 'percentile' ? '0.01' : undefined}
        value={value}
        onChange={onChange}
      />}
    </label>;
  });
}

function SubmissionReviewDialog({ record, data, isCollege, initialAction, onClose, onSave }) {
  const dialog = useRef(null);
  const [returning, setReturning] = useState(false);
  const [correcting, setCorrecting] = useState(initialAction === 'edit');
  const deleting = initialAction === 'delete';
  const editAction = initialAction === 'edit' ? 'edit' : 'resubmit';
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState(() => ({
    ...Object.fromEntries(MODULES['board-exams'].fields.map(([key]) => [key, String(record[key] ?? '')])),
    student_number: formatStudentId(record.student_number),
    first_time: boardExamFirstTime(record.first_time) ? 'true' : 'false',
  }));

  useEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();
    if (initialAction === 'edit') element.querySelector('[name="student_name"]')?.focus();
    if (initialAction === 'delete') element.querySelector('.submission-actions .outline-button')?.focus();
  }, [initialAction]);

  const requestData = {
    ...data,
    requests: [{ id: record.request_id, title: record.request_title, academic_year: record.request_year, program_id: record.request_program_id }],
  };

  const reviewDate = record.reviewed_at ? new Date(record.reviewed_at) : null;
  const formattedReviewDate = reviewDate && !Number.isNaN(reviewDate.valueOf()) ? reviewDate.toLocaleString() : record.reviewed_at;
  const details = [
    ['Student number', formatStudentId(record.student_number)],
    ['Student email', record.student_email],
    ['Year enrolled', record.enrollment_year],
    ['Department', record.department],
    ['Program', record.program],
    ['Campus', record.campus],
    ['Board exam request', record.request_title],
    ['Year graduated', record.graduation_year],
    ['Exam date', record.exam_date],
    ['Exam batch', displayValue(record.exam_batch, 'exam_batch')],
    ['First-time examinee', boardExamFirstTime(record.first_time) ? 'Yes' : 'No'],
    ['Exam attempts', record.attempt_count || (boardExamFirstTime(record.first_time) ? 1 : null)],
    ['Exam outcome', displayValue(record.result, 'result')],
    ['Score', displayValue(record.percentile, 'percentile')],
    [record.review_status === 'pending' ? 'Previous reviewer' : 'Reviewed by', record.reviewed_by_name],
    [record.review_status === 'pending' ? 'Previous review' : 'Reviewed at', formattedReviewDate],
  ];
  const canReview = !isCollege && record.review_status === 'pending';
  const canCorrect = isCollege && !deleting && (initialAction === 'edit' || record.review_status === 'returned');

  async function save(action) {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const fields = action === 'resubmit' || action === 'edit' ? {
        ...form,
        student_number: form.student_number === formatStudentId(record.student_number)
          ? String(record.student_number ?? '') : form.student_number,
      } : action === 'delete' ? { request_id: record.request_id } : { review_note: action === 'return' ? note.trim() : '' };
      await onSave({ ...fields, action, id: record.id, review_version: record.review_version });
    } catch (reason) {
      setError(reason.message || 'Could not update this submission.');
    } finally {
      setSaving(false);
    }
  }

  return <dialog
    ref={dialog}
    className="submission-dialog"
    aria-labelledby="submission-dialog-title"
    onCancel={(event) => {
      event.preventDefault();
      if (!saving) onClose();
    }}
  >
    <div className="submission-dialog-header">
      <div>
        <span className="panel-kicker">{initialAction === 'edit' ? 'EDIT BOARD EXAM SUBMISSION' : 'BOARD EXAM SUBMISSION'}</span>
        <h2 id="submission-dialog-title">{deleting ? 'Delete student submission?' : record.student_name}</h2>
        <SubmissionStatus status={record.review_status} />
      </div>
      <button type="button" className="outline-button" disabled={saving} onClick={onClose}>Close</button>
    </div>
    {!correcting && !deleting && <dl className="submission-details">
      {details.filter(([, value]) => value != null && value !== '').map(([label, value]) => <div key={label}>
        <dt>{label}</dt><dd>{value}</dd>
      </div>)}
    </dl>}
    {!deleting && record.review_note && <div className="submission-note">
      <strong>{record.review_status === 'pending' ? 'Previous return reason' : 'Return reason'}</strong>
      <p>{record.review_note}</p>
    </div>}
    {error && <div className="dashboard-error" role="alert">{error}</div>}
    {deleting && <form onSubmit={(event) => { event.preventDefault(); save('delete'); }}>
      <p>Delete <strong>{record.student_name}</strong> from this request? This also removes any attached evidence.</p>
      <div className="submission-actions">
        <button type="button" className="outline-button" disabled={saving} onClick={onClose}>Cancel</button>
        <button type="submit" className="submit-button" disabled={saving}>{saving ? 'Deleting…' : 'Delete submission'}</button>
      </div>
    </form>}
    {canReview && (returning ? <form onSubmit={(event) => { event.preventDefault(); save('return'); }}>
      <label className="submission-reason">
        <span>Reason for return *</span>
        <textarea name="review_note" required rows="3" maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      <div className="submission-actions">
        <button type="submit" className="submit-button" disabled={saving || !note.trim()}>{saving ? 'Returning…' : 'Send return reason'}</button>
        <button type="button" className="outline-button" disabled={saving} onClick={() => { setReturning(false); setError(''); }}>Cancel return</button>
      </div>
    </form> : <div className="submission-actions">
      <button type="button" className="submit-button" disabled={saving} onClick={() => save('approve')}>{saving ? 'Approving…' : 'Approve submission'}</button>
      <button type="button" className="outline-button" disabled={saving} onClick={() => { setReturning(true); setError(''); }}>Return for correction</button>
    </div>)}
    {canCorrect && (correcting ? <form onSubmit={(event) => { event.preventDefault(); save(editAction); }}>
      <fieldset className="workspace-fields" disabled={saving}>
        <WorkspaceFields fields={MODULES['board-exams'].fields} data={requestData} section="board-exams" form={form} setForm={setForm} fixedRequest originalRecord={record} />
      </fieldset>
      <div className="submission-actions">
        <button type="submit" className="submit-button" disabled={saving}>{saving ? 'Saving…'
          : record.review_status === 'draft' ? 'Save draft'
            : editAction === 'edit' ? 'Save and send for review' : 'Resubmit for review'}</button>
        <button type="button" className="outline-button" disabled={saving} onClick={initialAction === 'edit' ? onClose : () => { setCorrecting(false); setError(''); }}>{initialAction === 'edit' ? 'Cancel' : 'Back to details'}</button>
      </div>
    </form> : <div className="submission-actions">
      <button type="button" className="submit-button" onClick={() => setCorrecting(true)}>Correct this submission</button>
    </div>)}
  </dialog>;
}

function SubmissionStatus({ status }) {
  return REVIEW_STATUSES[status] ? <span className={`submission-status ${status}`}>{REVIEW_STATUSES[status]}</span> : '—';
}

async function saveBoardExamOutcome(fields) {
  const response = await fetch(`${WORKSPACE_API}?section=board-exams`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.ok !== true) {
    const error = new Error(result?.error || 'Could not confirm the save. Check the student list before trying again.');
    error.status = response.status;
    throw error;
  }
  return result;
}

async function loadBoardExamRequest(requestId, departmentId, signal) {
  const params = new URLSearchParams({ section: 'assignments', request_id: requestId, department_id: departmentId });
  const response = await fetch(`${WORKSPACE_API}?${params}`, {
    credentials: 'include',
    signal,
  });
  const result = await response.json();
  if (!response.ok || !result.request || !Array.isArray(result.students)) {
    throw new Error(result.error || 'Could not open this board exam request.');
  }
  return result;
}

const boardExamEntryFields = MODULES['board-exams'].fields.filter(([key]) => key !== 'request_id');
const requestStudentColumns = [
  ['student_name', 'Student'], ['student_number', 'Student ID'], ['department', 'Department'], ['program', 'Program'], ['campus', 'Campus'],
  ['exam_batch', 'Batch'], ['result', 'Exam outcome'], ['percentile', 'Score (%)'], ['review_status', 'Review status'],
];

function BoardRequestStudentActions({ student, disabled, onChoose }) {
  const id = useId();
  const trigger = useRef(null);
  const menu = useRef(null);
  const label = 'Actions for ' + student.student_name;

  function positionMenu() {
    const bounds = trigger.current.getBoundingClientRect();
    const above = window.innerHeight - bounds.bottom < 100;
    menu.current.style.right = Math.max(8, document.documentElement.clientWidth - bounds.right) + 'px';
    menu.current.style.top = above ? 'auto' : (bounds.bottom + 4) + 'px';
    menu.current.style.bottom = above ? (window.innerHeight - bounds.top + 4) + 'px' : 'auto';
  }

  function choose(action) {
    menu.current.hidePopover();
    onChoose(student, action, trigger.current);
  }

  return <td className="board-request-action-cell">
    <button ref={trigger} type="button" className="board-request-action-trigger"
      aria-label={label} popovertarget={id} disabled={disabled} onClick={positionMenu}>
      <span aria-hidden="true">⋯</span>
    </button>
    <div ref={menu} className="board-request-row-menu" id={id} popover="auto" role="group" aria-label={label}>
      <button type="button" onClick={() => choose('edit')}>Edit</button>
      <button type="button" onClick={() => choose('delete')}>Delete</button>
    </div>
  </td>;
}

function BoardExamRequestDetail({ requestId, departmentId, isCollege, onBack }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [revision, setRevision] = useState(0);
  const [enteredFields, setEnteredFields] = useState({});
  const [entering, setEntering] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reviewRecord, setReviewRecord] = useState(null);
  const [addedStudentId, setAddedStudentId] = useState(null);
  const heading = useRef(null);
  const entryForm = useRef(null);
  const addedStudentRow = useRef(null);
  const reviewTrigger = useRef(null);
  const refreshButton = useRef(null);
  const request = data?.request;
  const students = data?.students || [];
  const draftCount = students.filter((student) => student.review_status === 'draft').length;
  const columns = isCollege ? requestStudentColumns.filter(([key]) => key !== 'department') : requestStudentColumns;
  const requestYear = String(request?.academic_year || '').match(/\b\d{4}\b/)?.[0] || '';
  const form = {
    program_id: String(request?.program_id || ''),
    graduation_year: requestYear,
    ...enteredFields,
    request_id: String(requestId),
  };

  useEffect(() => { heading.current?.focus(); }, []);

  useEffect(() => {
    const row = addedStudentRow.current;
    if (row) {
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      setAddedStudentId(null);
    }
  }, [addedStudentId, data]);

  useEffect(() => {
    const controller = new AbortController();
    loadBoardExamRequest(requestId, departmentId, controller.signal).then((result) => {
      if (!controller.signal.aborted) setData(result);
    }).catch((reason) => {
      if (!controller.signal.aborted) setLoadError(reason.message || 'Could not open this board exam request.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [requestId, departmentId, revision]);

  function reload() {
    setLoading(true);
    setLoadError('');
    setRevision((value) => value + 1);
  }

  async function submitStudent(event) {
    event.preventDefault();
    if (saving || loading || loadError) return;
    const fields = { ...form, ...Object.fromEntries(new FormData(event.currentTarget)) };
    setEnteredFields(fields);
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await saveBoardExamOutcome({ ...fields, action: 'save-draft' });
      if (!result.id) throw new Error('Could not confirm the save. Check the student list before trying again.');
      setAddedStudentId(String(result.id));
      const record = result.record;
      if (String(record?.id) === String(result.id) && String(record.request_id) === String(requestId)) {
        setData((current) => ({
          ...current,
          students: [record, ...current.students.filter((student) => String(student.id) !== String(record.id))],
        }));
      } else {
        reload();
      }
      setEnteredFields({});
      setEntering(false);
      setMessage('Student saved as a draft.');
    } catch (reason) {
      setError(reason.message);
    } finally {
      setSaving(false);
    }
  }

  function addAnotherStudent() {
    setAddedStudentId(null);
    setEnteredFields({});
    setEntering(true);
    setMessage('');
    requestAnimationFrame(() => entryForm.current?.querySelector('[name="student_name"]')?.focus());
  }

  async function submitList() {
    if (saving || loading || loadError || !draftCount) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const { submitted_count: count } = await saveBoardExamOutcome({ action: 'submit-list', request_id: requestId });
      if (!count) throw new Error('Could not confirm submission. Refresh the student list.');
      setMessage(`${count} ${count === 1 ? 'student' : 'students'} sent to VPAA for review.`);
      reload();
    } catch (reason) {
      setError(reason.message);
      if (reason.status === 409) reload();
    } finally {
      setSaving(false);
    }
  }

  function openReview(student, action, trigger) {
    reviewTrigger.current = trigger;
    setReviewRecord({ student, action });
  }

  function closeReview() {
    setReviewRecord(null);
    requestAnimationFrame(() => {
      const trigger = reviewTrigger.current;
      if (trigger?.isConnected) trigger.focus();
      else refreshButton.current?.focus();
    });
  }

  async function saveStudentChange(fields) {
    let result;
    try {
      result = await saveBoardExamOutcome(fields);
    } catch (reason) {
      if (reason.status === 409) {
        reload();
        throw new Error('This submission changed. Close the dialog and open the row again.');
      }
      throw reason;
    }
    if (String(result.id) !== String(fields.id)) {
      reload();
      throw new Error('The change could not be confirmed. Check the student list.');
    }
    closeReview();
    if (fields.action === 'delete') {
      setData((current) => ({
        ...current,
        students: current.students.filter((student) => String(student.id) !== String(fields.id)),
      }));
      setMessage('Student submission deleted.');
    } else {
      const record = result.record;
      if (String(record?.id) === String(fields.id) && String(record.request_id) === String(requestId)) {
        setData((current) => ({
          ...current,
          students: current.students.map((student) => String(student.id) === String(fields.id) ? record : student),
        }));
      } else reload();
      setMessage({
        approve: 'Submission approved and included in reporting.',
        return: 'Submission returned to the college for correction.',
        edit: record?.review_status === 'draft' ? 'Draft changes saved.' : 'Changes saved and sent to VPAA for review.',
        resubmit: 'Corrected submission sent to VPAA for review.',
      }[fields.action]);
    }
  }

  return <section className="board-request-detail" aria-labelledby="board-request-detail-title">
    <button type="button" className="panel-link" onClick={onBack} disabled={saving}><span aria-hidden="true">←</span> All board exam requests</button>
    <header className="workspace-intro">
      <span className="workspace-intro-icon"><PortalIcon name="assignments" /></span>
      <div>
        <h2 id="board-request-detail-title" tabIndex={-1} ref={heading}>{request?.title || 'Board exam request'}</h2>
        {request && <>
          <p>{[request.department, request.exam_name, request.program, request.academic_year, request.due_date && `Due ${request.due_date}`].filter(Boolean).join(' · ')}</p>
          {request.instructions && <p className="board-request-instructions">{request.instructions}</p>}
        </>}
      </div>
    </header>
    {loadError && <div className="dashboard-error load-error" role="alert">
      <span>{loadError}</span><button type="button" className="outline-button" onClick={reload}>Try again</button>
    </div>}
    {!request && loading && <div className="managed-empty" role="status">Loading board exam request…</div>}
    {request && <>
      {message && <p className="scorecard-message" role="status">{message}</p>}
      {error && <div className="dashboard-error board-request-error" role="alert">{error}</div>}
      {isCollege && (request.status === 'open' ? entering
        ? <form className="workspace-form" onSubmit={submitStudent} ref={entryForm} aria-labelledby="board-request-entry-title">
          <div className="workspace-form-heading"><strong id="board-request-entry-title">Enter board exam outcome</strong><span>Required fields are marked with *.</span></div>
          <fieldset className="workspace-fields" disabled={saving || loading || Boolean(loadError)}>
            <WorkspaceFields fields={boardExamEntryFields} data={{ ...data, requests: [request] }} section="board-exams" form={form} setForm={setEnteredFields} />
            <button type="submit" className="submit-button workspace-submit">{saving ? 'Saving…' : 'Add student to list'}</button>
          </fieldset>
        </form>
        : <div className="board-request-actions"><button type="button" className="outline-button" onClick={addAnotherStudent}>Add another student</button></div>
        : <p className="board-request-closed">This request is closed for new student entries.</p>)}
      <section className="managed-scorecards workspace-table" aria-labelledby="request-students-title" aria-busy={loading}>
        <div className="managed-heading"><strong id="request-students-title" role="heading" aria-level={3}>{isCollege ? 'Students for this request' : 'Students submitted for this request'}</strong>
          <span>{students.length} {students.length === 1 ? 'student' : 'students'}</span>
          {isCollege && request.status === 'open' && draftCount > 0 && <button type="button" className="submit-button" onClick={submitList} disabled={saving || loading || Boolean(loadError)}>
            Submit to VPAA ({draftCount})
          </button>}
          <button type="button" className="outline-button" ref={refreshButton} onClick={reload} disabled={saving || loading}>Refresh list</button>
        </div>
        {students.length > 0 ? <div className="scorecard-table-wrap" role="region" aria-labelledby="request-students-title" tabIndex={0}>
          <table className="scorecard-table">
            <thead><tr>{columns.map(([key, label]) => <th scope="col" key={key}>{label}</th>)}{isCollege && <th scope="col" aria-label="Actions" />}</tr></thead>
            <tbody>{students.map((student) => <tr key={student.id} tabIndex={isCollege ? -1 : undefined}
              ref={String(student.id) === addedStudentId ? addedStudentRow : null}>
              {columns.map(([key]) => <td key={key}>
                {key === 'student_name' ? <button type="button" className="panel-link board-request-link" disabled={loading || saving}
                  onClick={(event) => openReview(student, null, event.currentTarget)}>{student.student_name}</button>
                  : key === 'review_status' ? <SubmissionStatus status={student.review_status} /> : displayValue(student[key], key)}
              </td>)}
              {isCollege && <BoardRequestStudentActions student={student} disabled={saving || loading} onChoose={openReview} />}
            </tr>)}</tbody>
          </table>
        </div> : !loadError && <div className="managed-empty">{loading ? 'Loading students…'
          : isCollege ? 'Add students for this request.' : request.status === 'open'
            ? `The student list will appear after ${request.department} submits it.` : 'No students were submitted for this request.'}</div>}
      </section>
      {reviewRecord && <SubmissionReviewDialog record={reviewRecord.student} data={data} isCollege initialAction={reviewRecord.action} onClose={closeReview} onSave={saveStudentChange} />}
    </>}
  </section>;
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

function StudentOutcomeDialog({ record, isCollege, canUpload, onClose, onSaved }) {
  const dialog = useRef(null);
  const [details, setDetails] = useState(record);
  const [evidence, setEvidence] = useState([]);
  const [form, setForm] = useState({
    student_email: record.student_email || '',
    enrollment_year: record.enrollment_year || '',
    attempt_count: record.attempt_count || ([true, 't', 1, '1', 'true'].includes(record.first_time) ? '1' : ''),
  });
  const [evidenceForm, setEvidenceForm] = useState({ title: '', source_url: '', file: null });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();
    let active = true;
    fetch(`${WORKSPACE_API}?section=board-exams&record_id=${encodeURIComponent(record.id)}`, { credentials: 'include' })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load student details.');
        return result;
      })
      .then((result) => {
        if (!active) return;
        setDetails(result.record || record);
        setEvidence(result.evidence || []);
        setForm({
          student_email: result.record?.student_email || '',
          enrollment_year: result.record?.enrollment_year || '',
          attempt_count: result.record?.attempt_count || ([true, 't', 1, '1', 'true'].includes(result.record?.first_time) ? '1' : ''),
        });
      })
      .catch((reason) => { if (active) setError(reason.message || 'Could not load student details.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [record]);

  async function post(payload, successMessage) {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch(`${WORKSPACE_API}?section=board-exams`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save student information.');
      const refreshResponse = await fetch(`${WORKSPACE_API}?section=board-exams&record_id=${encodeURIComponent(record.id)}`, { credentials: 'include' });
      const refreshed = await refreshResponse.json();
      if (!refreshResponse.ok) throw new Error(refreshed.error || 'Saved, but the updated details could not be reloaded.');
      setDetails(refreshed.record || record);
      setEvidence(refreshed.evidence || []);
      setForm({
        student_email: refreshed.record?.student_email || '',
        enrollment_year: refreshed.record?.enrollment_year || '',
        attempt_count: refreshed.record?.attempt_count || ([true, 't', 1, '1', 'true'].includes(refreshed.record?.first_time) ? '1' : ''),
      });
      setEvidenceForm({ title: '', source_url: '', file: null });
      setMessage(successMessage);
      onSaved();
    } catch (reason) {
      setError(reason.message || 'Could not save student information.');
    } finally {
      setSaving(false);
    }
  }

  function saveStudentDetails(event) {
    event.preventDefault();
    return post({ action: 'update-student-details', record_id: record.id, ...form }, 'Student details updated.');
  }

  async function uploadPhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Choose a photo that is 5 MB or smaller.');
      return;
    }
    try {
      const file_base64 = await fileAsBase64(file);
      await post({ action: 'upload-student-photo', record_id: record.id, file_name: file.name, file_base64 }, 'Student photo uploaded.');
    } catch (reason) {
      setError(reason.message || 'Could not read the selected photo.');
    }
  }

  async function addEvidence(event) {
    event.preventDefault();
    if (!evidenceForm.title.trim()) return;
    try {
      const payload = { action: 'add-student-evidence', record_id: record.id, title: evidenceForm.title.trim(), source_url: evidenceForm.source_url.trim() };
      if (!payload.source_url) {
        if (!evidenceForm.file) {
          setError('Choose a link or a file to add as evidence.');
          return;
        }
        if (evidenceForm.file.size > 5 * 1024 * 1024) {
          setError('Choose an evidence file that is 5 MB or smaller.');
          return;
        }
        payload.file_name = evidenceForm.file.name;
        payload.file_base64 = await fileAsBase64(evidenceForm.file);
      }
      await post(payload, 'Evidence added.');
    } catch (reason) {
      setError(reason.message || 'Could not read the selected evidence file.');
    }
  }

  const firstTime = [true, 't', 1, '1', 'true'].includes(details.first_time);
  const photo = details.student_photo_base64 && details.student_photo_mime
    ? `data:${details.student_photo_mime};base64,${details.student_photo_base64}`
    : '';
  const examAttempts = firstTime ? 'Yes — first attempt' : details.attempt_count ? `No — ${details.attempt_count} attempts` : 'No — attempt count not recorded';

  return <dialog ref={dialog} className="submission-dialog student-outcome-dialog" aria-labelledby="student-outcome-title" onCancel={(event) => { event.preventDefault(); if (!saving) onClose(); }}>
    <div className="submission-dialog-header">
      <div><span className="panel-kicker">STUDENT BOARD EXAM RECORD</span><h2 id="student-outcome-title">{details.student_name}</h2><SubmissionStatus status={details.review_status} /></div>
      <button type="button" className="outline-button" disabled={saving} onClick={onClose}>Close</button>
    </div>
    {loading ? <div className="managed-empty" role="status">Loading student details…</div> : <>
      <section className="student-outcome-profile">
        {photo ? <img className="student-outcome-photo" src={photo} alt={`${details.student_name}`} /> : <div className="student-outcome-photo student-outcome-placeholder" aria-label="No student photo">{String(details.student_name || 'S').trim().charAt(0).toUpperCase()}</div>}
        <dl className="submission-details student-outcome-details">
          {[
            ['Name', details.student_name], ['Student ID number', formatStudentId(details.student_number)], ['Email', details.student_email],
            ['Campus', details.campus], ['Department', details.department], ['Program', details.program],
            ['Year enrolled', details.enrollment_year], ['Year graduated', details.graduation_year],
            ['Board exam batch', displayValue(details.exam_batch, 'exam_batch')], ['Date taken', details.exam_date],
            ['First time examinee', examAttempts], ['Exam outcome', displayValue(details.result, 'result')], ['Score', displayValue(details.percentile, 'percentile')],
          ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Not recorded'}</dd></div>)}
        </dl>
      </section>
      {(isCollege || canUpload) && <div className={`student-outcome-edit-grid${isCollege ? '' : ' single'}`}>
        {isCollege && <form className="student-outcome-edit" onSubmit={saveStudentDetails}>
          <h3>Student information</h3>
          <label><span>Email</span><input type="email" maxLength="254" value={form.student_email} onChange={(event) => setForm({ ...form, student_email: event.target.value })} /></label>
          <label><span>Year enrolled</span><select value={form.enrollment_year} onChange={(event) => setForm({ ...form, enrollment_year: event.target.value })}><option value="">Not recorded</option>{YEAR_OPTIONS.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
          {!firstTime && <label><span>Total exam attempts</span><input type="number" min="2" max="99" required value={form.attempt_count} onChange={(event) => setForm({ ...form, attempt_count: event.target.value })} />
            <small>Enter 2 or more for a repeat examinee.</small></label>}
          <button className="outline-button" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save student information'}</button>
        </form>}
        {canUpload && <div className="student-outcome-edit">
          <h3>Student photo</h3>
          <p>Upload a JPG, PNG, or WebP image up to 5 MB.</p>
          <label className="student-file-picker"><span>{photo ? 'Replace photo' : 'Upload photo'}</span><input type="file" accept="image/jpeg,image/png,image/webp" disabled={saving} onChange={uploadPhoto} /></label>
        </div>}
      </div>}
      <section className="student-evidence-section">
        <div><h3>Supporting evidence</h3><p>Records, certificates, or source links attached to this student outcome.</p></div>
        {evidence.length ? <ul className="student-evidence-list">{evidence.map((entry) => <li key={entry.id}>
          <div><strong>{entry.title}</strong><small>{entry.file_name || entry.source_url} · {entry.uploaded_by_name}</small></div>
          {entry.source_url ? <a href={entry.source_url} target="_blank" rel="noreferrer">Open link</a> : <a href={`${WORKSPACE_API}?section=board-exams&attachment_id=${encodeURIComponent(entry.id)}`}>Download file</a>}
        </li>)}</ul> : <p className="student-evidence-empty">No evidence attached yet.</p>}
        {canUpload && <form className="student-evidence-form" onSubmit={addEvidence}>
          <label><span>Evidence title</span><input required maxLength="180" value={evidenceForm.title} onChange={(event) => setEvidenceForm({ ...evidenceForm, title: event.target.value })} placeholder="Board exam certificate" /></label>
          <label><span>Evidence link (optional)</span><input type="url" value={evidenceForm.source_url} onChange={(event) => setEvidenceForm({ ...evidenceForm, source_url: event.target.value, file: null })} placeholder="https://…" /></label>
          <label><span>Or upload a file (max 5 MB)</span><input type="file" disabled={saving || Boolean(evidenceForm.source_url)} accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx,.xls,.xlsx,.ppt,.pptx" onChange={(event) => setEvidenceForm({ ...evidenceForm, file: event.target.files?.[0] || null, source_url: '' })} /></label>
          <button type="submit" className="submit-button" disabled={saving || !evidenceForm.title.trim() || (!evidenceForm.source_url.trim() && !evidenceForm.file)}>{saving ? 'Saving…' : evidenceForm.source_url.trim() ? 'Add evidence link' : 'Upload evidence file'}</button>
        </form>}
      </section>
    </>}
    {error && <div className="dashboard-error" role="alert">{error}</div>}
    {message && <p className="scorecard-message" role="status">{message}</p>}
  </dialog>;
}

function RankingTable({ title, kind, rows, selected, onSelect, expanded, onExpand, loading }) {
  const visibleRows = expanded ? rows : rows.slice(0, LIST_PREVIEW_LIMIT);
  return <section className="passer-ranking-card">
    <div className="ranking-table-heading">
      <h3>{title}</h3>
      {!loading && rows.length > LIST_PREVIEW_LIMIT && <button
        type="button"
        className="outline-button"
        aria-controls={`passer-ranking-${kind}`}
        onClick={onExpand}
      >{expanded ? 'Show less' : `See more (${rows.length - visibleRows.length} remaining)`}</button>}
    </div>
    {loading ? <p className="ranking-empty">Loading rankings…</p> : rows.length === 0 ? <p className="ranking-empty">No recorded outcomes for this year.</p> : <>
      <div className="ranking-table-wrap"><table id={`passer-ranking-${kind}`} className="passer-ranking-table"><thead><tr><th>Rank</th><th>{kind === 'department' ? 'Department' : 'Program'}</th><th>Passers</th><th>Pass rate</th></tr></thead><tbody>
        {visibleRows.map((row, index) => {
          const key = `${kind}:${row.id}`;
          const chosen = selected === key;
          return <tr key={key} className={chosen ? 'selected' : ''}>
            <td>{index + 1}</td>
            <td><button type="button" className="ranking-name-button" aria-pressed={chosen} onClick={() => onSelect({ key, kind, row })}><strong>{row.label}</strong><small>{kind === 'department' ? `${row.program_count} program${Number(row.program_count) === 1 ? '' : 's'}` : row.department}</small></button></td>
            <td>{row.passers}</td>
            <td>{row.pass_rate === null || row.pass_rate === undefined ? '—' : `${Number(row.pass_rate).toFixed(2)}%`}</td>
          </tr>;
        })}
      </tbody></table></div>
    </>}
  </section>;
}

function DecisionBriefing({ year, available, drafts, recommendations, summary, source, status, onUpdate, onNavigate }) {
  const requestRef = useRef(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [excludedFindings, setExcludedFindings] = useState([]);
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
      if (!request.signal.aborted) onUpdate(result);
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
      <p className="decision-briefing-source" role="status">{source === 'gemini' ? 'AI briefing' : 'Rule-based suggestions'}</p>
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
    </article>
  );
}

export default function Workspace({ section, isCollege = false, isIqa = false, collegeCode = 'CET', selectedYear = '', selectedDepartment = '', reviewerId, onDecisionYearChange, onNavigate = () => {} }) {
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
  const [boardDepartmentFilter, setBoardDepartmentFilter] = useState(selectedDepartment);
  const [boardProgramFilter, setBoardProgramFilter] = useState('');
  const [boardExamSearch, setBoardExamSearch] = useState('');
  const [boardExamBatch, setBoardExamBatch] = useState('all');
  const [activeBoardRequest, setActiveBoardRequest] = useState(null);
  const requestTrigger = useRef(null);
  const [openSubmission, setOpenSubmission] = useState(null);
  const submissionTrigger = useRef(null);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const studentTrigger = useRef(null);
  const [showAllRecords, setShowAllRecords] = useState(false);
  const [selectedRanking, setSelectedRanking] = useState(null);
  const [showAllDepartmentRankings, setShowAllDepartmentRankings] = useState(false);
  const [showAllProgramRankings, setShowAllProgramRankings] = useState(false);
  const [pageYearOverride, setPageYearOverride] = useState(null);
  const [shownFaculty, setShownFaculty] = useState(LIST_PREVIEW_LIMIT);
  const [selectedFaculty, setSelectedFaculty] = useState(null);
  const [editingFaculty, setEditingFaculty] = useState(false);
  const pageYear = pageYearOverride ?? selectedYear;
  const isBoardExam = section === 'board-exams';
  const isBoardReport = section === 'reports' && !isIqa;
  const scopedBoardEntry = isBoardExam && Array.isArray(data.lookups?.program_campuses);
  const reviewEnabled = isBoardExam && data.review_enabled === true;

  useEffect(() => {
    const request = new AbortController();
    setLoading(true);
    setLoadError('');
    const params = new URLSearchParams({ section });
    if (pageYear) params.set('year', pageYear);
    if (section === 'board-exams' && boardDepartmentFilter) params.set('department_id', boardDepartmentFilter);
    if (section === 'board-exams' && boardProgramFilter) params.set('program_id', boardProgramFilter);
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
  }, [section, refresh, pageYear, boardDepartmentFilter, boardProgramFilter]);

  useEffect(() => {
    setShowAllRecords(false);
    setSelectedRanking(null);
    setShowAllDepartmentRankings(false);
    setShowAllProgramRankings(false);
  }, [section, refresh, pageYear, boardDepartmentFilter, boardProgramFilter, boardExamSearch, accreditationSearch, departmentFilter, programFilter, campusFilter]);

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
      if (section === 'assignments' && pageYear && pageYear !== form.academic_year) setPageYearOverride(form.academic_year);
      setMessage(section === 'assignments'
        ? form.additional_program_id ? 'Board exam requests sent to CET and CTE.' : 'Board exam request sent to the selected department.'
        : 'Record saved successfully.');
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason.message || 'Could not save this record.');
    } finally { setSaving(false); }
  }

  function closeSubmission() {
    setOpenSubmission(null);
    requestAnimationFrame(() => {
      const trigger = submissionTrigger.current;
      if (trigger?.isConnected) trigger.focus();
      else document.querySelector('.board-exam-search input')?.focus();
    });
  }

  function closeStudentDetails() {
    setSelectedStudent(null);
    requestAnimationFrame(() => {
      if (studentTrigger.current?.isConnected) studentTrigger.current.focus();
    });
  }

  async function updateSubmission(payload) {
    setMessage('');
    try {
      await saveBoardExamOutcome(payload);
    } catch (reason) {
      if (reason.status !== 409) throw reason;
      setRefresh((value) => value + 1);
      throw new Error('This submission changed. Close the details and open the record again to see its current status.');
    }
    const messages = {
      approve: 'Submission approved and included in reporting.',
      return: 'Submission returned to the college for correction.',
      resubmit: 'Corrected submission sent to VPAA for review.',
    };
    closeSubmission();
    setMessage(messages[payload.action]);
    setRefresh((value) => value + 1);
  }

  const isVpaa = !isCollege && !isIqa;
  const otherRequestDepartment = section === 'assignments' && form.department_id
    ? optionList(MODULES.assignments.fields[0], data).find(([id]) => String(id) !== form.department_id)
    : null;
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
  const hasUnassignedBatch = isBoardExam && items.some((item) => item.exam_batch == null);
  const activeBatch = boardExamBatch === '' && !hasUnassignedBatch ? 'all' : boardExamBatch;
  const batchOptions = [['all', 'All batches'], ...BOARD_EXAM_BATCHES, ...(hasUnassignedBatch ? [['', 'Unassigned']] : [])];
  const boardExamQuery = boardExamSearch.trim().toLocaleLowerCase();
  const tableItems = isBoardExam ? items.filter((item) => {
    const searchable = [item.student_name, item.student_number, item.student_email, item.department, item.program, item.campus, item.request_title, item.enrollment_year, item.graduation_year, item.exam_batch, item.percentile, item.review_status, item.result, formatStudentId(item.student_number)]
      .map((value) => String(value ?? '')).join(' ').toLocaleLowerCase();
    return (activeBatch === 'all' || String(item.exam_batch ?? '') === activeBatch)
      && (!boardExamQuery || searchable.includes(boardExamQuery));
  }) : items;
  const baseColumns = reviewEnabled
    ? [config.columns[0], ['review_status', 'Review status'], ...config.columns.slice(1)]
    : config.columns;
  const tableColumns = scopedBoardEntry ? [...baseColumns, ['result', 'Exam outcome']] : baseColumns;
  const boardRankings = data.rankings || { departments: [], programs: [] };
  const visibleItems = limitRecords && !showAllRecords ? tableItems.slice(0, LIST_PREVIEW_LIMIT) : tableItems;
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
  const ownDepartmentName = collegeCode === 'CTE' ? 'College of Teacher Education' : 'College of Engineering and Technology';
  const boardDepartments = (data.lookups?.departments || []).filter((department) => BOARD_EXAM_DEPARTMENTS.includes(department.name) && (!isCollege || department.name === ownDepartmentName));
  const boardPrograms = (data.lookups?.programs || []).filter((program) => BOARD_EXAM_DEPARTMENTS.includes(program.department) && (program.board_exam === true || program.board_exam === 't' || program.board_exam === 1) && (!boardDepartmentFilter || String(program.department_id) === boardDepartmentFilter));
  const boardDescription = isCollege
    ? 'Browse student outcomes. To enter a new outcome, open a request from Board Exam Requests.'
    : 'Review student outcomes and request records from the responsible department.';
  const workspaceDescription = isBoardExam
    ? boardDescription + (reviewEnabled ? ' Reports and rankings count approved submissions and historical outcomes.' : '')
    : section === 'assignments' && isCollege
      ? 'Open a request to submit student outcomes and see students already entered.'
      : config.description;
  const decisionReady = section === 'ai-support' && !loading && !loadError && loadedYear === pageYear;
  return <div className="module-placeholder workspace-page">
    {(isBoardExam || section === 'assignments') && <nav className="board-exam-section-nav" aria-label="Board exam workspace">
      {['board-exams', 'assignments'].map((item) => <button
        key={item}
        type="button"
        className="outline-button"
        aria-current={section === item ? 'page' : undefined}
        onClick={() => onNavigate(item)}
      >{MODULES[item].title}</button>)}
    </nav>}
    {!activeBoardRequest && <header className="workspace-intro">
      <span className="workspace-intro-icon"><PortalIcon name={section} /></span>
      <div>
        <h2 id="workspace-heading" tabIndex={-1}>{config.title}</h2>
        <p>{workspaceDescription}</p>
        {section === 'ai-support' && <div className="workspace-record-tools decision-tools">
          <YearSelect selectedYear={pageYear} onChange={onDecisionYearChange} />
          <button type="button" className="outline-button" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>Refresh checks</button>
          {decisionReady && <a className="panel-link" href="#decision-briefing">Go to action plan</a>}
        </div>}
        {section === 'faculty' && <div className="workspace-record-tools"><span className="record-count">{loading ? 'Loading…' : loadError ? 'Unavailable' : `${filteredFaculty.length} record${filteredFaculty.length === 1 ? '' : 's'}${pageYear ? ` for ${pageYear}` : ''}`}</span></div>}
      </div>
    </header>}
    {loadError && <div className="dashboard-error load-error" role="alert"><span>{loadError}</span><button type="button" className="outline-button" onClick={() => setRefresh((value) => value + 1)}>Try again</button></div>}
    {error && <div className="dashboard-error" role="alert">{error}</div>}
    {config.fields && !isBoardExam && !loadError && (section !== 'accreditation' || isIqa) && (section !== 'faculty' || isIqa) && (section !== 'assignments' || (isVpaa && !activeBoardRequest)) && <form className="workspace-form" onSubmit={section === 'faculty' ? saveFaculty : save}><div className="workspace-form-heading"><strong>{section === 'assignments' ? 'Request board exam records' : editingFaculty ? 'Update faculty record' : 'Add a record'}</strong><span>Required fields are marked with *.</span></div><div className="workspace-fields">
      <WorkspaceFields fields={config.fields} data={data} section={section} form={form} setForm={setForm} />
      {otherRequestDepartment && <label>
        <span>Also send to {otherRequestDepartment[1]}</span>
        <select value={form.additional_program_id || ''} onChange={(event) => setForm({ ...form, additional_program_id: event.target.value })}>
          <option value="">Select a program (optional)</option>
          {optionList(MODULES.assignments.fields[1], data, { department_id: otherRequestDepartment[0] })
            .map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>}
      {section === 'faculty' && <fieldset className="faculty-study-fields">
        <legend>Graduate studies in progress</legend>
        {facultyStudyLevels.map(([key, label]) => <label key={key}>
          <input type="checkbox" checked={form[key] ?? false} onChange={(event) => setForm({ ...form, [key]: event.target.checked })} />
          {label}
        </label>)}
      </fieldset>}
      <button className="submit-button workspace-submit" type="submit" disabled={saving || loading}>{saving ? 'Saving…' : section === 'assignments' ? 'Send record request' : editingFaculty ? 'Update record' : 'Save record'} <span aria-hidden="true">→</span></button>{editingFaculty && <button className="outline-button" type="button" onClick={() => { setEditingFaculty(false); setForm({}); }}>Cancel edit</button>}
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
    </section> : section === 'assignments' ? <>
      <div hidden={Boolean(activeBoardRequest)}>
        <BoardExamRequestTables
          items={records}
          year={pageYear}
          onYearChange={setPageYearOverride}
          loading={loading}
          loadError={loadError}
          isCollege={isCollege}
          onOpen={isCollege || isVpaa ? (request, trigger) => {
            requestTrigger.current = trigger;
            setActiveBoardRequest(request);
          } : undefined}
        />
      </div>
      {activeBoardRequest && <BoardExamRequestDetail key={`${activeBoardRequest.id}:${activeBoardRequest.department_id}`}
        requestId={activeBoardRequest.id} departmentId={activeBoardRequest.department_id} isCollege={isCollege} onBack={() => {
        setActiveBoardRequest(null);
        setRefresh((value) => value + 1);
        requestAnimationFrame(() => {
          const trigger = requestTrigger.current;
          if (!isCollege && trigger?.isConnected) trigger.focus();
          else document.getElementById('workspace-heading')?.focus();
        });
      }} />}
    </> : config.columns && <>
      {isBoardExam && <div className="faculty-tools board-exam-tools">
        <label className="board-exam-search"><span>Search student outcomes</span><input type="search" value={boardExamSearch} onChange={(event) => setBoardExamSearch(event.target.value)} placeholder="Student name, number, program, campus, year…" /></label>
        <label><span>Department</span><select value={boardDepartmentFilter} onChange={(event) => { setBoardDepartmentFilter(event.target.value); setBoardProgramFilter(''); setShowAllRecords(false); }}><option value="">{isCollege ? ownDepartmentName : 'All departments'}</option>{!isCollege && boardDepartments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></label>
        <label><span>Program</span><select value={boardProgramFilter} onChange={(event) => { setBoardProgramFilter(event.target.value); setShowAllRecords(false); }}><option value="">All programs</option>{boardPrograms.map((program) => <option key={program.id} value={program.id}>{program.name}</option>)}</select></label>
        <YearSelect selectedYear={pageYear} onChange={(year) => { setShowAllRecords(false); setPageYearOverride(year); }} />
      </div>}
      <section className="managed-scorecards workspace-table">
        <div className="managed-heading">
          <strong>{section === 'audit' ? 'Recent activity' : section === 'reports' ? 'Program performance' : isBoardExam ? 'Student outcomes' : 'Current records'}</strong>
          {isBoardExam && <div className="board-exam-batches" role="group" aria-label="Exam batch">
            {batchOptions.map(([batch, label]) => <button key={batch || 'unassigned'} type="button" className="outline-button" aria-pressed={activeBatch === batch} onClick={() => { setBoardExamBatch(batch); setShowAllRecords(false); }}>{label}</button>)}
          </div>}
          <span>{loading ? 'Loading…' : loadError ? 'Unavailable' : limitRecords ? `${visibleItems.length} of ${tableItems.length} shown` : `${tableItems.length} shown`}</span>
          {!loading && !loadError && limitRecords && tableItems.length > LIST_PREVIEW_LIMIT && <button type="button" className="outline-button" onClick={() => setShowAllRecords((showing) => !showing)}>{showAllRecords ? 'Show less' : `See more (${tableItems.length - visibleItems.length} remaining)`}</button>}
          {!isBoardExam && !isAccreditationReview && <YearSelect selectedYear={pageYear} onChange={setPageYearOverride} />}
        </div>
        {isBoardReport && !loading && !loadError && <PassingRateChart items={tableItems} demoData={data.demo_data} />}
        {loading ? <div className="managed-empty" role="status">Loading records…</div> : loadError ? null : tableItems.length === 0 ? <div className="managed-empty">
          {isBoardExam ? 'No student outcomes match the current filters.' : isAccreditationReview ? 'No accreditation records match these search and filter settings.' : 'No records found.'}
        </div> : <div className="scorecard-table-wrap" role="region" aria-label={config.title + " table"} tabIndex={0}><table className="scorecard-table">
          <thead><tr>
            {tableColumns.map(([key, label]) => <th scope="col" key={key}>{label.toUpperCase()}</th>)}
          </tr></thead>
          <tbody>{visibleItems.map((item) => <tr key={item.id ?? JSON.stringify([item.program, item.campus])}
            className={isBoardExam ? 'board-student-row' : undefined}
            tabIndex={isBoardExam ? 0 : undefined}
            aria-label={isBoardExam ? `View details for ${item.student_name}` : undefined}
            onClick={isBoardExam ? (event) => { studentTrigger.current = event.currentTarget; setSelectedStudent(item); } : undefined}
            onKeyDown={isBoardExam ? (event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); studentTrigger.current = event.currentTarget; setSelectedStudent(item); } } : undefined}>
            {isBoardReport && item.total_examinees == null ? <>
              <td data-label="Program">{item.program}</td><td data-label="Campus">{item.campus}</td>
              <td data-label="Results" colSpan={4}>No results reported</td>
            </> : tableColumns.map(([key, label]) => key === 'review_status' ? <td key={key} data-label={label} className="submission-review-cell">
              <SubmissionStatus status={item.review_status} />
              {item.review_status !== 'legacy' && <button
                type="button"
                className="outline-button"
                aria-label={`${isVpaa && item.review_status === 'pending' ? 'Review' : 'View'} submission for ${item.student_name}`}
                onClick={(event) => { event.stopPropagation(); submissionTrigger.current = event.currentTarget; setOpenSubmission(item); }}
              >{isVpaa && item.review_status === 'pending' ? 'Review' : 'View details'}</button>}
            </td> : <td key={key} data-label={label}>{isBoardReport && key === 'passing_rate' && item.passing_rate == null ? 'No graded results' : displayValue(item[key], key)}</td>)}
          </tr>)}</tbody>
        </table></div>}
      </section>
      {section === 'board-exams' && !loadError && <section className="passer-rankings">
        <header className="passer-rankings-heading"><span className="panel-kicker">BOARD EXAM PERFORMANCE</span><h2>Passer rankings · {pageYear || 'All years'}</h2><p>Ranked by the number of students who passed. Select a department or program to see how its pass rate was calculated.</p></header>
        <div className="passer-rankings-grid">
          <RankingTable title="By department" kind="department" rows={boardRankings.departments || []} selected={selectedRanking?.key} onSelect={setSelectedRanking} expanded={showAllDepartmentRankings} onExpand={() => setShowAllDepartmentRankings((showing) => !showing)} loading={loading} />
          <RankingTable title="By program" kind="program" rows={boardRankings.programs || []} selected={selectedRanking?.key} onSelect={setSelectedRanking} expanded={showAllProgramRankings} onExpand={() => setShowAllProgramRankings((showing) => !showing)} loading={loading} />
        </div>
        {selectedRanking && <aside className="ranking-calculation" aria-live="polite"><strong>{selectedRanking.row.label} · pass-rate calculation</strong><p>{Number(selectedRanking.row.passers)} passed + {Number(selectedRanking.row.failures)} failed = {Number(selectedRanking.row.total_examinees)} outcomes recorded. {Number(selectedRanking.row.total_examinees) ? `${Number(selectedRanking.row.passers)} ÷ ${Number(selectedRanking.row.total_examinees)} × 100 = ${Number(selectedRanking.row.pass_rate).toFixed(2)}%.` : 'There are not enough recorded outcomes to calculate a pass rate.'}</p><small>This rate uses outcomes recorded as passed or failed.</small></aside>}
      </section>}
    </>}
    {openSubmission && <SubmissionReviewDialog record={openSubmission} data={data} isCollege={isCollege} onClose={closeSubmission} onSave={updateSubmission} />}
    {selectedStudent && <StudentOutcomeDialog record={selectedStudent} isCollege={isCollege} canUpload={isCollege} onClose={closeStudentDetails} onSaved={() => setRefresh((value) => value + 1)} />}
  </div>;
}
