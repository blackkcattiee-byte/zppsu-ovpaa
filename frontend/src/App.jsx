import { useEffect, useRef, useState } from 'react';
import AccountAvatar from './AccountAvatar.jsx';
import MyAccount from './MyAccount.jsx';
import PasswordRecovery from './PasswordRecovery.jsx';
import PortalIcon from './PortalIcon.jsx';
import Workspace, { BOARD_EXAM_REQUEST_STATUSES, LIST_PREVIEW_LIMIT, YearSelect } from './Workspace.jsx';
import ScorecardEditor from './ScorecardEditor.jsx';
import StudentRequests from './StudentRequests.jsx';

// Production API calls stay on the Vercel origin so mobile browsers treat the
// PHP session cookie as first-party. frontend/vercel.json proxies /api to Render.
const API_BASE_URL = import.meta.env.PROD ? '' : (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const AUTH_API = `${API_BASE_URL}/api/auth.php`;
const PASSWORD_RESET_API = `${API_BASE_URL}/api/password-reset.php`;
const ACCOUNT_API = `${API_BASE_URL}/api/account.php`;
const ACCOUNT_PHOTO_API = `${API_BASE_URL}/api/account-photo.php`;
const DASHBOARD_API = `${API_BASE_URL}/api/dashboard.php`;
const STUDENT_REQUESTS_API = `${API_BASE_URL}/api/student-requests.php`;
const FACULTY_RECORDS_API = `${API_BASE_URL}/api/workspace.php?section=faculty`;
const facultyStudyFields = {
  masters: 'studying_masters',
  doctorate: 'studying_doctorate',
  post_doctorate: 'studying_post_doctorate',
};
const MY_ACCOUNT_NAV_ITEM = { id: 'my-account', label: 'My Account' };
const NAVIGATION = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'faculty', label: 'Faculty Records' },
  { id: 'board-exams', label: 'Board Exam Records' },
  { id: 'accreditation', label: 'IQA Accreditation' },
  { id: 'scorecards', label: 'KPI Scorecards' },
  { id: 'student-requests', label: 'VP Student Requests' },
  { id: 'ai-support', label: 'Rule-based Decision Support' },
  { id: 'reports', label: 'Reports' },
  { id: 'users', label: 'User Management' },
  { id: 'audit', label: 'Audit Logs' },
  MY_ACCOUNT_NAV_ITEM,
];
const COLLEGE_NAVIGATION = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'board-exams', label: 'Board Exam Records' },
  { id: 'assignments', label: 'Board Exam Requests' },
  { id: 'student-requests', label: 'VP Student Requests' },
  { id: 'reports', label: 'Reports' },
  MY_ACCOUNT_NAV_ITEM,
];
const IQA_NAVIGATION = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'accreditation', label: 'Program Accreditation' },
  { id: 'faculty', label: 'Faculty Records' },
  { id: 'reports', label: 'Report' },
  MY_ACCOUNT_NAV_ITEM,
];

function sectionFromUrl() {
  const query = new URLSearchParams(window.location.search);
  const section = query.get('section');
  if (section === 'assignments' || (section === 'board-exams' && query.get('view') === 'requests')) {
    return 'assignments';
  }
  return NAVIGATION.some((item) => item.id === section) ? section : 'dashboard';
}

function studentSubmissionFromUrl() {
  const id = new URLSearchParams(window.location.search).get('student_submission') || '';
  return /^[1-9]\d{0,18}$/.test(id) ? id : '';
}

function decisionYearFromUrl() {
  const year = new URLSearchParams(window.location.search).get('review_year') || '';
  return /^\d{4}$/.test(year) && Number(year) >= 2000 && Number(year) <= new Date().getFullYear() ? year : '';
}

const passingViews = {
  all: ['All', 'Campus'],
  department: ['By department', 'Department'],
  program: ['By program', 'Program'],
};

function formatValue(value) {
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function formatMeasure(value, unit) {
  return `${formatValue(value)}${unit === '%' ? '%' : ` ${unit}`}`;
}

function AccreditationAttention({ rows, visibleRows, loading, error, showAll, onToggle, onOpen }) {
  return <section className="scorecard-panel performance-panel" aria-labelledby="accreditation-attention-title">
    <div className="panel-heading">
      <h2 id="accreditation-attention-title">Programs requiring accreditation attention</h2>
      <div className="panel-heading-actions table-panel-actions">
        <button className="panel-link" type="button" onClick={onOpen}>Open IQA accreditation <span aria-hidden="true">→</span></button>
        {!loading && !error && rows?.length > LIST_PREVIEW_LIMIT && <button
          className="outline-button"
          type="button"
          aria-expanded={showAll}
          aria-controls="accreditation-attention-table"
          onClick={onToggle}
        >{showAll ? 'Show less' : `See more (${rows.length - visibleRows.length} remaining)`}</button>}
      </div>
    </div>
    {loading || error || !rows?.length ? <div className="managed-empty" role="status">
      {loading ? 'Loading accreditation portfolio…' : error || !rows ? 'Accreditation portfolio is unavailable.' : 'No program offerings require accreditation attention for these filters.'}
    </div> : <div className="scorecard-table-wrap">
        <table id="accreditation-attention-table" className="scorecard-table"><thead><tr><th scope="col">Program</th><th scope="col">Academic unit or campus</th><th scope="col">Status</th></tr></thead>
          <tbody>{visibleRows.map((row) => <tr key={`${row.program_id}-${row.campus_id}`}>
            <td><strong>{row.program}</strong></td><td>{row.academic_unit}</td><td><span className="kpi-status attention">{row.status}</span></td>
          </tr>)}</tbody>
        </table>
    </div>}
  </section>;
}

function BoardExamPassingChart({ breakdown, loading }) {
  const [view, setView] = useState('all');
  const [expanded, setExpanded] = useState(false);
  const groups = breakdown?.[view] ?? [];
  const total = groups.reduce((sum, group) => sum + group.passed, 0);
  let end = 0;
  const slices = groups.map((group, index) => {
    const start = end;
    end += total ? group.passed / total * 100 : 0;
    return { ...group, start, end, color: `hsl(${index * 137.508 % 360} 54% ${index % 2 === 0 ? 38 : 52}%)` };
  });
  const stops = slices.map(({ color, start, end }) => `${color} ${start}% ${end}%`).join(', ');
  const visibleSlices = expanded ? slices : slices.slice(0, LIST_PREVIEW_LIMIT);

  return <div className="board-passing-chart">
    <div className="board-passing-heading">
      <h3>Passing records by {passingViews[view][1].toLowerCase()}</h3>
      <label>View <select value={view} onChange={(event) => { setView(event.target.value); setExpanded(false); }}>
        {Object.entries(passingViews).map(([key, [label]]) => <option value={key} key={key}>{label}</option>)}
      </select></label>
    </div>
    {loading || !breakdown || !total ? <p role="status">{loading ? 'Loading passing records…' : !breakdown ? 'Passing record breakdown is unavailable.' : 'No passing records for the selected year.'}</p> : <div className="board-passing-content">
      <div className="board-passing-pie" aria-hidden="true" style={{ background: `conic-gradient(${stops})` }}>
        <div className="donut-center"><strong>{formatValue(total)}</strong><span>Passed</span></div>
      </div>
      <table className="board-passing-legend">
        <thead><tr><th scope="col">{passingViews[view][1]}</th><th scope="col">Passed</th><th scope="col">Share</th></tr></thead>
        <tbody>{visibleSlices.map(({ label, passed, color }, index) => <tr key={`${label}-${index}`}>
          <th scope="row"><span className="board-passing-swatch" aria-hidden="true" style={{ background: color }} />{label}</th>
          <td>{formatValue(passed)}</td><td>{formatValue(100 * passed / total)}%</td>
        </tr>)}</tbody>
        <tfoot><tr><th scope="row">Total</th><td>{formatValue(total)}</td><td>100%</td></tr></tfoot>
      </table>
      {slices.length > LIST_PREVIEW_LIMIT && <button type="button" className="outline-button" aria-expanded={expanded} onClick={() => setExpanded((showing) => !showing)}>{expanded ? 'Show less' : `See more (${slices.length - visibleSlices.length} remaining)`}</button>}
    </div>}
  </div>;
}

function BoardExamHistoryChart({ history, loading, department }) {
  const chartRef = useRef(null);
  const [chartWidth, setChartWidth] = useState(1080);
  const width = chartWidth;
  const height = 320;
  const plotLeft = 42;
  const plotRight = width - 42;
  const plotTop = 24;
  const plotBottom = height - 38;
  const plotHeight = plotBottom - plotTop;
  const points = Array.isArray(history) ? history : [];
  const maxCount = Math.max(1, ...points.map(({ examinees }) => Number(examinees) || 0));
  const countCeiling = Math.max(4, Math.ceil(maxCount / 4) * 4);
  const step = points.length > 1 ? (plotRight - plotLeft) / (points.length - 1) : 0;
  const barWidth = Math.max(2, Math.min(14, step * 0.58));
  const xFor = (index) => plotLeft + step * index;
  const yForRate = (rate) => plotBottom - (Number(rate) / 100) * plotHeight;
  const hasResults = points.some(({ examinees }) => Number(examinees) > 0);
  const showEveryYear = width >= 700;
  const rateSegments = [];
  let currentSegment = [];
  points.forEach((point, index) => {
    if (point.passing_rate == null) {
      if (currentSegment.length) rateSegments.push(currentSegment);
      currentSegment = [];
      return;
    }
    currentSegment.push({ x: xFor(index), y: yForRate(point.passing_rate), point });
  });
  if (currentSegment.length) rateSegments.push(currentSegment);

  useEffect(() => {
    const element = chartRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      setChartWidth(Math.max(320, Math.round(entry.contentRect.width)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return <section className="annual-board-history" aria-labelledby="annual-board-history-title">
    <div className="annual-board-history-heading">
      <div>
        <h3 id="annual-board-history-title">Board exam results by year</h3>
        <p>2000–2026 · Passed and failed examinees with annual passing rate{department ? ` · ${department}` : ' · All departments'}</p>
      </div>
    </div>
    {loading ? <p className="annual-board-history-empty" role="status">Loading annual results…</p>
      : !Array.isArray(history) ? <p className="annual-board-history-empty" role="status">Annual board exam results are unavailable.</p>
        : !hasResults ? <p className="annual-board-history-empty" role="status">No passed or failed results are recorded from 2000 through 2026.</p>
          : <>
            <div className="annual-board-history-legend" aria-hidden="true">
              <span><i className="annual-legend-passed" />Passed</span>
              <span><i className="annual-legend-failed" />Failed</span>
              <span><i className="annual-legend-rate" />Passing rate</span>
            </div>
            <div className="annual-board-chart" ref={chartRef}>
              <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby="annual-board-chart-title annual-board-chart-desc">
                <title id="annual-board-chart-title">Board exam results, 2000 to 2026</title>
                <desc id="annual-board-chart-desc">Stacked bars compare the number of examinees who passed and failed each year. The line shows the passing rate among examinees with a recorded pass or fail result.</desc>
                {[0, 1, 2, 3, 4].map((tick) => {
                  const fraction = tick / 4;
                  const y = plotBottom - fraction * plotHeight;
                  return <g key={tick} className="annual-chart-gridline">
                    <line x1={plotLeft} x2={plotRight} y1={y} y2={y} />
                    <text x={plotLeft - 7} y={y + 4} textAnchor="end">{formatValue(countCeiling * fraction)}</text>
                    <text x={plotRight + 7} y={y + 4} textAnchor="start">{tick * 25}%</text>
                  </g>;
                })}
                {points.map((point, index) => {
                  const passed = Number(point.passed) || 0;
                  const failed = Number(point.failed) || 0;
                  const passedHeight = passed / countCeiling * plotHeight;
                  const failedHeight = failed / countCeiling * plotHeight;
                  const x = xFor(index);
                  const showYear = showEveryYear || index % 3 === 0 || index === points.length - 1;
                  return <g key={point.year}>
                    {passed > 0 && <rect className="annual-bar-passed" x={x - barWidth / 2} y={plotBottom - passedHeight} width={barWidth} height={passedHeight} rx="1">
                      <title>{`${point.year}: ${passed} passed`}</title>
                    </rect>}
                    {failed > 0 && <rect className="annual-bar-failed" x={x - barWidth / 2} y={plotBottom - passedHeight - failedHeight} width={barWidth} height={failedHeight} rx="1">
                      <title>{`${point.year}: ${failed} failed`}</title>
                    </rect>}
                    {showYear && <text className="annual-chart-year" x={x} y={height - 9} textAnchor="middle">{point.year}</text>}
                  </g>;
                })}
                {rateSegments.map((segment, index) => segment.length > 1 && <polyline
                  key={`rate-${index}`}
                  className="annual-rate-line"
                  points={segment.map(({ x, y }) => `${x},${y}`).join(' ')}
                />)}
                {rateSegments.flat().map(({ x, y, point }) => <circle key={`rate-${point.year}`} className="annual-rate-point" cx={x} cy={y} r="3">
                  <title>{`${point.year}: ${formatValue(point.passing_rate)}% passing rate`}</title>
                </circle>)}
              </svg>
            </div>
            <p className="annual-chart-note">Bars use the left scale for examinee counts; the line uses the right scale for passing rate. Select a dashboard year to view the full year-by-year trend.</p>
          </>}
  </section>;
}

function KpiStatusChart({ total, onTrack, belowTarget }) {
  const statuses = [
    { label: 'Target met', count: onTrack, tone: 'met' },
    { label: 'Below target', count: belowTarget, tone: 'attention' },
    { label: 'Awaiting data', count: total - onTrack - belowTarget, tone: 'pending' },
  ];

  return <section className="kpi-distribution" aria-labelledby="kpi-distribution-title">
    <h3 id="kpi-distribution-title">Latest result per indicator</h3>
    <div className="kpi-distribution-bar" aria-hidden="true">
      {statuses.filter(({ count }) => count > 0).map(({ tone, label, count }) =>
        <span key={label} className={tone} style={{ flexGrow: count }} />
      )}
    </div>
    <dl className="kpi-distribution-legend">
      {statuses.map(({ tone, label, count }) => <div key={label}>
        <dt><span className={tone} aria-hidden="true" />{label}</dt><dd>{formatValue(count)}</dd>
      </div>)}
    </dl>
  </section>;
}

function BoardExamRequestDashboard({ requests, loading, error, isVp = false, onOpen }) {
  return <section className="scorecard-panel board-request-panel" aria-labelledby="board-request-dashboard-heading">
    <div className="panel-heading">
      <h2 id="board-request-dashboard-heading">{isVp ? 'Current VPAA board exam requests' : 'Open VPAA board exam requests'}</h2>
      <button type="button" className="panel-link" onClick={onOpen}>View board exam requests <span aria-hidden="true">→</span></button>
    </div>
    {loading ? <div className="managed-empty" role="status">Loading board exam requests…</div>
      : error || !Array.isArray(requests) ? <div className="managed-empty">Board exam requests are unavailable.</div>
      : requests.length === 0 ? <div className="managed-empty" role="status">No open board exam requests.</div>
      : <div className="scorecard-table-wrap" role="region" aria-labelledby="board-request-dashboard-heading" tabIndex={0}>
        <table className="scorecard-table">
          <thead><tr><th scope="col">Request</th>{isVp && <th scope="col">Department</th>}<th scope="col">Board exam</th><th scope="col">Year</th><th scope="col">Due date</th>{isVp && <th scope="col">Submission status</th>}</tr></thead>
          <tbody>{requests.map((request) => <tr key={`${request.id}:${request.department_id ?? ''}`}>
            <td><strong>{request.title}</strong></td>
            {isVp && <td>{request.department}</td>}
            <td>{request.exam_name}{request.program && <small>{request.program}</small>}</td>
            <td>{request.academic_year}</td>
            <td>{request.due_date ? <time dateTime={request.due_date}>{request.due_date}</time> : '—'}</td>
            {isVp && <td>{BOARD_EXAM_REQUEST_STATUSES[request.submission_status]}</td>}
          </tr>)}</tbody>
        </table>
      </div>}
  </section>;
}

export default function App() {
  const [view, setView] = useState('login');
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [user, setUser] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [activeSection, setActiveSection] = useState(sectionFromUrl);
  const [studentSubmission, setStudentSubmission] = useState(studentSubmissionFromUrl);
  const [decisionYear, setDecisionYear] = useState(decisionYearFromUrl);
  const [dashboardYear, setDashboardYear] = useState('');
  const [dashboardDepartment, setDashboardDepartment] = useState('');
  const [draftDepartment, setDraftDepartment] = useState('');
  const [draftYear, setDraftYear] = useState('');
  const [showAllAccreditation, setShowAllAccreditation] = useState(false);
  const [showAllDashboardScorecards, setShowAllDashboardScorecards] = useState(false);
  const [showAllPriorities, setShowAllPriorities] = useState(false);
  const [showAllScorecards, setShowAllScorecards] = useState(false);
  const [scorecardsYear, setScorecardsYear] = useState('');
  const [editingMeasure, setEditingMeasure] = useState(null);
  const [scorecardNotice, setScorecardNotice] = useState('');
  const [overview, setOverview] = useState(null);
  const [overviewError, setOverviewError] = useState('');
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewRetry, setOverviewRetry] = useState(0);
  const [facultyOverview, setFacultyOverview] = useState(null);
  const [facultyEducation, setFacultyEducation] = useState(null);
  const [menuExpanded, setMenuExpanded] = useState(false);
  const iqaAccount = user?.role === 'iqa';
  const collegeAccount = ['cet_dean', 'cet_chair', 'cte_dean', 'cte_chair'].includes(user?.role);
  const visibleNavigation = iqaAccount ? IQA_NAVIGATION : collegeAccount ? COLLEGE_NAVIGATION : NAVIGATION;
  const canOpenRequests = user?.role === 'vpaa' || collegeAccount;
  const sectionAllowed = activeSection === 'assignments'
    ? canOpenRequests
    : visibleNavigation.some((item) => item.id === activeSection);
  const currentSection = sectionAllowed ? activeSection : 'dashboard';
  const sidebarSection = currentSection === 'assignments' && !collegeAccount ? 'board-exams' : currentSection;
  const overviewYear = currentSection === 'dashboard' ? dashboardYear : currentSection === 'scorecards' ? scorecardsYear : '';
  const overviewDepartment = currentSection === 'dashboard' ? dashboardDepartment : '';

  useEffect(() => {
    fetch(AUTH_API, { credentials: 'include' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (data?.user) setUser(data.user); })
      .catch(() => {})
      .finally(() => setCheckingSession(false));
  }, []);

  useEffect(() => {
    const item = visibleNavigation.find(({ id }) => id === sidebarSection);
    const title = user ? (item?.label || 'Dashboard') : view === 'forgot' ? 'Password recovery' : 'Sign in';
    document.title = title + ' | ZPPSU';
  }, [user, visibleNavigation, sidebarSection, view]);

  useEffect(() => {
    const restoreSection = () => {
      const section = sectionFromUrl();
      setActiveSection(section);
      setStudentSubmission(studentSubmissionFromUrl());
      if (section === 'ai-support') setDecisionYear(decisionYearFromUrl());
      setMenuExpanded(false);
      setEditingMeasure(null);
      setScorecardNotice('');
    };
    window.addEventListener('popstate', restoreSection);
    return () => window.removeEventListener('popstate', restoreSection);
  }, []);

  function navigate(section, replace = false, submissionId = '') {
    const url = new URL(window.location.href);
    url.searchParams.delete('view');
    if (section === 'dashboard') url.searchParams.delete('section');
    else url.searchParams.set('section', section === 'assignments' ? 'board-exams' : section);
    if (section === 'assignments') url.searchParams.set('view', 'requests');
    if (section === 'ai-support' && decisionYear) url.searchParams.set('review_year', decisionYear);
    else url.searchParams.delete('review_year');
    if (section === 'student-requests' && submissionId) url.searchParams.set('student_submission', submissionId);
    else url.searchParams.delete('student_submission');
    url.hash = '';
    if (url.href !== window.location.href) window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
    if (section !== currentSection) {
      setEditingMeasure(null);
      setScorecardNotice('');
    }
    setActiveSection(section);
    setStudentSubmission(section === 'student-requests' ? String(submissionId) : '');
    setMenuExpanded(false);
    window.scrollTo(0, 0);
  }

  function openStudentRequests(submissionId) {
    navigate('student-requests', false, submissionId);
    requestAnimationFrame(() => document.getElementById('portal-page-title')?.focus({ preventScroll: true }));
  }

  function changeDecisionYear(year) {
    setDecisionYear(year);
    const url = new URL(window.location.href);
    if (year) url.searchParams.set('review_year', year);
    else url.searchParams.delete('review_year');
    window.history.replaceState(null, '', url);
  }

  useEffect(() => {
    setShowAllDashboardScorecards(false);
    setShowAllAccreditation(false);
    setShowAllPriorities(false);
    setShowAllScorecards(false);
  }, [activeSection, dashboardYear, dashboardDepartment, scorecardsYear]);

  useEffect(() => {
    setDraftDepartment(dashboardDepartment);
    setDraftYear(dashboardYear);
  }, [dashboardDepartment, dashboardYear]);

  useEffect(() => {
    if (!user || !['vpaa', 'iqa', 'cet_dean', 'cet_chair', 'cte_dean', 'cte_chair'].includes(user.role)) return;
    if (currentSection !== 'dashboard' && currentSection !== 'scorecards') return;
    const request = new AbortController();
    setOverviewError('');
    setOverviewLoading(true);
    setFacultyOverview(null);
    setFacultyEducation(null);
    const filters = new URLSearchParams();
    if (overviewYear) filters.set('year', overviewYear);
    if (overviewDepartment) filters.set('department_id', overviewDepartment);
    fetch(`${DASHBOARD_API}?${filters}`, { credentials: 'include', signal: request.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load the institutional overview.');
        return data;
      })
      .catch((error) => {
        if (!request.signal.aborted) setOverviewError(error.message || 'Could not load the institutional overview.');
        return null;
      })
      .then(async (data) => {
        if (request.signal.aborted) return;
        setOverview(data);
        if (data?.faculty_education) setFacultyEducation(data.faculty_education);
        if (user.role !== 'vpaa' || currentSection !== 'dashboard') return;
        if (data?.faculty_overview) {
          setFacultyOverview(data.faculty_overview);
          return;
        }

        // Older dashboard responses can lack the aggregate during a backend rollout.
        try {
          const response = await fetch(FACULTY_RECORDS_API, { credentials: 'include', signal: request.signal });
          if (!response.ok) return;
          const { items } = await response.json();
          if (request.signal.aborted || !Array.isArray(items)) return;
          const totals = {
            regular: items.filter((faculty) => faculty.appointment_type === 'regular').length,
            visiting: items.filter((faculty) => faculty.appointment_type === 'visiting').length,
          };
          for (const [level, field] of Object.entries(facultyStudyFields)) {
            const hasStudyStatus = items.every((faculty) => [true, false, 0, 1, '0', '1'].includes(faculty[field]));
            totals[level] = hasStudyStatus ? items.filter((faculty) => Number(faculty[field]) === 1).length : null;
          }
          setFacultyOverview(totals);
        } catch {
          // The overview displays an unavailable status when neither response can supply counts.
        }
      })
      .finally(() => { if (!request.signal.aborted) setOverviewLoading(false); });
    return () => request.abort();
  }, [user, currentSection, overviewYear, overviewDepartment, overviewRetry]);

  function openMeasureEditor(measure = {}) {
    setScorecardNotice('');
    setEditingMeasure(measure);
  }

  function handleMeasureSaved(measure, wasEditing) {
    setEditingMeasure(null);
    setScorecardNotice(`KPI measure ${wasEditing ? 'updated' : 'added'} for ${measure.academic_year}.`);
    setOverviewRetry((value) => value + 1);
  }

  async function handleLogin(event) {
    event.preventDefault();
    setNotice('');
    setSubmitting(true);
    try {
      const response = await fetch(AUTH_API, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Sign-in could not be completed.');
      setUser(data.user);
      setPassword('');
      setShowPassword(false);
      requestAnimationFrame(() => {
        window.scrollTo(0, 0);
        document.getElementById('portal-page-title')?.focus({ preventScroll: true });
      });
    } catch (error) {
      setNotice(error.message || 'Could not connect to the sign-in service.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    setSigningOut(true);
    setLogoutError('');
    try {
      const response = await fetch(AUTH_API, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      });
      if (!response.ok) throw new Error('Sign-out failed.');
      setUser(null);
      setPassword('');
      setDashboardYear('');
      setDashboardDepartment('');
      setScorecardsYear('');
      setEditingMeasure(null);
      setScorecardNotice('');
      setView('login');
      navigate('dashboard', true);
      setNotice('You have signed out.');
    } catch {
      setLogoutError('Could not confirm sign-out. Please try again.');
    } finally {
      setSigningOut(false);
    }
  }

  function updateAccountPhoto(version) {
    const accountId = user.id;
    setUser((current) => current?.id === accountId ? { ...current, photo_version: version } : current);
  }

  function changeAccessView(nextView, message = '') {
    setView(nextView);
    setNotice(message);
    setPassword('');
    setShowPassword(false);
  }

  if (user) {
    const cteAccount = ['cte_dean', 'cte_chair'].includes(user.role);
    const collegeCode = cteAccount ? 'CTE' : 'CET';
    const collegeName = collegeCode === 'CTE' ? 'College of Teacher Education' : 'College of Engineering and Technology';
    const collegeRole = user.role.endsWith('_dean') ? `${collegeCode} Dean` : `${collegeCode} Chair`;
    const activeItem = visibleNavigation.find((item) => item.id === sidebarSection) || visibleNavigation[0];
    const workspaceYear = currentSection === 'ai-support' ? decisionYear
      : (['board-exams', 'reports', 'accreditation'].includes(currentSection) || (currentSection === 'assignments' && !collegeAccount))
        ? dashboardYear : '';
    const counts = overview?.counts || {};
    const accreditationAttention = overview?.accreditation_attention;
    const visibleAccreditation = showAllAccreditation ? accreditationAttention : accreditationAttention?.slice(0, LIST_PREVIEW_LIMIT);
    const departments = overview?.departments ?? [];
    const boardExam = overviewLoading || overviewError ? null : overview?.board_exam_overview;
    const gradedExams = boardExam ? boardExam.passed + boardExam.failed : 0;
    const passingRate = gradedExams > 0 ? `${formatValue(boardExam.passed / gradedExams * 100)}%` : 'No graded results';
    const scorecards = overview?.scorecards || [];
    const dashboardScorecards = showAllDashboardScorecards ? scorecards : scorecards.slice(0, LIST_PREVIEW_LIMIT);
    const visibleScorecards = showAllScorecards ? scorecards : scorecards.slice(0, LIST_PREVIEW_LIMIT);
    const latestMeasures = new Map();
    for (const measure of scorecards) {
      const key = JSON.stringify([measure.strategic_area, measure.indicator]);
      if (!latestMeasures.has(key)) latestMeasures.set(key, measure);
    }
    const priorities = [...latestMeasures.values()].filter((item) => item.actual_value !== null && Number(item.actual_value) < Number(item.target_value));
    const visiblePriorities = showAllPriorities ? priorities : priorities.slice(0, LIST_PREVIEW_LIMIT);
    const onTrack = [...latestMeasures.values()].filter((item) => item.actual_value !== null && Number(item.actual_value) >= Number(item.target_value)).length;
    const openScorecards = () => { setScorecardsYear(dashboardYear); navigate('scorecards'); };
    const scorecardEditor = user.role === 'vpaa' && editingMeasure && <ScorecardEditor
      key={editingMeasure.id ?? 'new'}
      api={DASHBOARD_API}
      measure={editingMeasure}
      records={overview?.scorecard_options ?? scorecards}
      selectedYear={overviewYear}
      onCancel={() => setEditingMeasure(null)}
      onSaved={handleMeasureSaved}
    />;
    const measureNotice = scorecardNotice && <p className="scorecard-message scorecard-save-notice" role="status">{scorecardNotice}</p>;
    const overviewReady = !!overview && !overviewLoading && !overviewError;
    const metricCount = (value) => overviewReady && value != null ? formatValue(value) : '—';
    const facultyTotal = facultyOverview?.regular != null && facultyOverview.visiting != null
      ? facultyOverview.regular + facultyOverview.visiting
      : dashboardYear ? null : counts.faculty;
    const summaryGroups = [
      { title: 'Academic records', target: 'faculty-overview-title', section: 'faculty', action: 'Open faculty records', metrics: [
        ['Academic programs', metricCount(counts.programs)],
        ['University-wide faculty records', metricCount(facultyTotal)],
      ] },
      { title: 'Board exams', target: 'board-exam-overview-title', section: 'board-exams', action: 'Open board exam records', metrics: [
        ['Students who passed', metricCount(boardExam?.passed)],
        ['Passing rate', boardExam ? passingRate : '—'],
        ['Open requests', metricCount(counts.open_kpi_requests)],
      ] },
      { title: 'Accreditation', target: 'accreditation-attention-title', section: 'accreditation', action: 'Open accreditation records', metrics: [
        ['Current program accreditations', metricCount(counts.accredited_programs)],
        ['Offerings requiring attention', metricCount(accreditationAttention?.length)],
      ] },
      { title: 'Institutional KPIs', target: 'institutional-performance-title', section: 'scorecards', action: 'Open KPI scorecards', metrics: [
        ['KPIs on track', overviewReady ? `${onTrack} / ${latestMeasures.size}` : '—'],
        ['KPIs below target', metricCount(priorities.length)],
      ] },
    ];
    return <div className="portal-layout">
      <a className="portal-skip-link" href="#portal-content">Skip to content</a>
      <aside className="portal-sidebar">
        <div className="sidebar-header">
          <div className="sidebar-brand"><img src="/zppsu-logo.png" alt="" /><div><strong>ZPPSU</strong><span>{iqaAccount ? 'IQA PORTAL' : collegeAccount ? `${collegeCode} PORTAL` : 'VPAA PORTAL'}</span></div></div>
          <button type="button" className="menu-toggle" aria-expanded={menuExpanded} aria-controls="sidebar-sections" onClick={() => setMenuExpanded((expanded) => !expanded)}>
            <PortalIcon name={menuExpanded ? 'close' : 'menu'} /> Menu
          </button>
        </div>
        <div className={`sidebar-sections${menuExpanded ? ' is-expanded' : ''}`} id="sidebar-sections">
          <nav className="sidebar-nav" aria-label={iqaAccount ? 'IQA portal sections' : collegeAccount ? `${collegeCode} portal sections` : 'VPAA portal sections'}>
            {visibleNavigation.filter(({ id }) => id !== 'student-requests' && id !== 'reports' && !(collegeAccount && id === 'assignments')).map(({ id, label }) => {
              const current = sidebarSection === id ? 'page' : undefined;
              const className = `nav-item${current ? ' active' : ''}`;
              const content = <><PortalIcon name={id} className="nav-icon" /><span>{label}</span></>;
              const openSection = () => {
                navigate(id);
                if (menuExpanded || id === MY_ACCOUNT_NAV_ITEM.id) {
                  requestAnimationFrame(() => document.getElementById('portal-page-title')?.focus({ preventScroll: true }));
                }
              };
              return id === MY_ACCOUNT_NAV_ITEM.id ? <a key={id} href={`?section=${id}`} className={className} aria-current={current} onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                openSection();
              }}>{content}</a> : <button key={id} type="button" className={className} aria-current={current} onClick={openSection}>{content}</button>;
            })}
          </nav>
          <div className="sidebar-account">
            <a className="account-profile account-profile-link" href={`?section=${MY_ACCOUNT_NAV_ITEM.id}`} aria-label="Open My Account profile" onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              navigate(MY_ACCOUNT_NAV_ITEM.id);
              requestAnimationFrame(() => document.getElementById('portal-page-title')?.focus({ preventScroll: true }));
            }}>
              <AccountAvatar name={user.display_name} src={user.photo_version && `${ACCOUNT_PHOTO_API}?v=${user.photo_version}`} />
              <div className="account-meta"><strong>{user.display_name}</strong><span>{iqaAccount ? 'Institutional Quality Assurance' : collegeAccount ? collegeRole : 'Vice President for Academic Affairs'}</span></div>
              <span className="account-profile-action">Profile <span aria-hidden="true">↗</span></span>
            </a>
            <button type="button" className="sidebar-signout" onClick={handleLogout} disabled={signingOut}><PortalIcon name="logout" /><span>{signingOut ? 'Signing out…' : 'Log out'}</span></button>
          </div>
        </div>
      </aside>
      <main className="portal-main" id="portal-content" tabIndex={-1}>
        {logoutError && <div className="dashboard-error logout-error" role="alert">{logoutError}</div>}
        <header className="portal-topbar"><div><span className="topbar-kicker">{iqaAccount ? 'ZPPSU · QUALITY ASSURANCE' : collegeAccount ? `ZPPSU · ${collegeCode} DEPARTMENT` : 'ZPPSU · INSTITUTIONAL RECORDS'}</span><h1 id="portal-page-title" tabIndex={-1}>{activeItem.label}</h1></div><div className="topbar-actions"><div className="topbar-user"><span>{user.email}</span></div></div></header>
        {currentSection === 'dashboard' && iqaAccount ? <div className="dashboard-content" aria-busy={overviewLoading}>
          <div className="overview-heading"><div><h2>University-wide records</h2><p>Faculty qualifications and program accreditation across the main and extension campuses.</p></div><YearSelect selectedYear={dashboardYear} onChange={setDashboardYear} /></div>
          {overviewError && <div className="dashboard-error load-error" role="alert"><span>{overviewError}</span><button type="button" className="outline-button" onClick={() => setOverviewRetry((value) => value + 1)}>Try again</button></div>}
          <div className="summary-grid iqa-summary-grid">
            <article className="summary-card"><div className="summary-top"><span>Faculty records</span><span className="summary-icon gold"><PortalIcon name="faculty" /></span></div><strong>{overviewLoading || overviewError ? '—' : formatValue(counts.faculty || 0)}</strong><small>University-wide faculty profiles</small></article>
            <article className="summary-card"><div className="summary-top"><span>Academic programs</span><span className="summary-icon blush"><PortalIcon name="programs" /></span></div><strong>{overviewLoading || overviewError ? '—' : formatValue(counts.programs || 0)}</strong><small>Programs across all campuses</small></article>
            <article className="summary-card"><div className="summary-top"><span>Current accreditations</span><span className="summary-icon lavender"><PortalIcon name="accreditation" /></span></div><strong>{overviewLoading || overviewError ? '—' : formatValue(counts.accredited_programs || 0)}</strong><small>Program and campus combinations</small></article>
          </div>
          <section className="scorecard-panel dashboard-shortcuts"><div className="panel-heading"><div><span className="panel-kicker">IQA RECORDS</span><h2>Maintain university quality records</h2><p>Record accreditation levels per program and campus, and maintain faculty appointment and qualification details.</p></div></div><div className="shortcut-actions"><button type="button" className="outline-button" onClick={() => navigate('accreditation')}>Open accreditation records</button><button type="button" className="outline-button" onClick={() => navigate('faculty')}>Open faculty records</button></div></section>
        </div> : currentSection === 'dashboard' && collegeAccount ? <div className="dashboard-content" aria-busy={overviewLoading}>
          <div className="overview-heading"><div><h2>{collegeCode} dashboard</h2><p>Student requests and board exam submissions for the {collegeName}.</p></div><YearSelect selectedYear={dashboardYear} onChange={setDashboardYear} /></div>
          <BoardExamRequestDashboard requests={overview?.open_board_exam_requests} loading={overviewLoading}
            error={overviewError} onOpen={() => navigate('assignments')} />
          {overviewError && <div className="dashboard-error load-error" role="alert"><span>{overviewError}</span><button type="button" className="outline-button" onClick={() => setOverviewRetry((value) => value + 1)}>Try again</button></div>}
          <div className="summary-grid">
            <article className="summary-card"><div className="summary-top"><span>Reported board exam outcomes</span><span className="summary-icon blush"><PortalIcon name="board-exams" /></span></div><strong>{overviewLoading || overviewError ? '—' : formatValue(counts.board_exam_records || 0)}</strong><small>Approved and historical {collegeCode} records</small></article>
            <article className="summary-card"><div className="summary-top"><span>Passed examinees</span><span className="summary-icon green"><PortalIcon name="check" /></span></div><strong>{overviewLoading || overviewError ? '—' : formatValue(counts.passed || 0)}</strong><small>Passed among reported {collegeCode} records</small></article>
            <article className="summary-card"><div className="summary-top"><span>Open board exam requests</span><span className="summary-icon lavender"><PortalIcon name="assignments" /></span></div><strong>{overviewLoading || overviewError ? '—' : formatValue(counts.open_kpi_requests || 0)}</strong><small>Requests accepting submissions</small></article>
            <article className="summary-card"><div className="summary-top"><span>Board exam programs</span><span className="summary-icon gold"><PortalIcon name="programs" /></span></div><strong>{overviewLoading || overviewError ? '—' : formatValue(counts.programs || 0)}</strong><small>{collegeCode} programs in the system</small></article>
          </div>
          <section className="scorecard-panel dashboard-shortcuts">
            <div className="panel-heading"><div><span className="panel-kicker">{collegeCode} DATA ENTRY</span><h2>Manage board exam submissions</h2><p>Submit student outcomes against an open board exam request, track VPAA review, and open {collegeCode} reports.</p></div></div>
            <div className="shortcut-actions"><button type="button" className="outline-button" onClick={() => navigate('board-exams')}>Open board exam records</button><button type="button" className="outline-button" onClick={() => navigate('assignments')}>View board exam requests</button></div>
          </section>
        </div> : currentSection === 'dashboard' ? <div className="dashboard-content">
          <div className="overview-heading performance-heading">
            <div><h2>Institutional overview</h2><p>Academic records, board exam results, accreditation, and KPI performance.</p></div>
            <span className="reporting-year">Reporting year <strong>{dashboardYear || 'All years'}</strong></span>
          </div>
          <BoardExamRequestDashboard requests={overview?.open_board_exam_requests} loading={overviewLoading}
            error={overviewError} isVp onOpen={() => navigate('assignments')} />
          <form className="dashboard-filters" onSubmit={(event) => {
            event.preventDefault();
            setDashboardDepartment(draftDepartment);
            setDashboardYear(draftYear);
          }}>
            <label>Academic unit <select value={draftDepartment} onChange={(event) => setDraftDepartment(event.target.value)}>
              <option value="">All colleges and departments</option>
              {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
            </select></label>
            <YearSelect label="Academic year" selectedYear={draftYear} onChange={setDraftYear} />
            <button type="submit" className="submit-button">Apply filters</button>
            {(draftDepartment || draftYear || dashboardDepartment || dashboardYear) && <button type="button" className="outline-button" onClick={() => {
              setDraftDepartment('');
              setDraftYear('');
              setDashboardDepartment('');
              setDashboardYear('');
            }}>Clear filters</button>}
          </form>
          {overviewError && <div className="dashboard-error load-error" role="alert"><span>{overviewError}</span><button type="button" className="outline-button" onClick={() => setOverviewRetry((value) => value + 1)}>Try again</button></div>}
          <section className="records-overview" aria-labelledby="records-overview-title" aria-busy={overviewLoading}>
            <h2 id="records-overview-title">Records at a glance</h2>
            {dashboardDepartment && <p>{departments.find((department) => String(department.id) === dashboardDepartment)?.name || 'Selected academic unit'} · Faculty and KPI totals are university-wide.</p>}
            <div className="summary-grid">
              {summaryGroups.map(({ title, target, section, action, metrics }) => <article className="summary-card" data-section={section} key={target}>
                <h3><a href={`#${target}`}>{title} <span aria-hidden="true">↓</span></a></h3>
                <dl>{metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
                <button type="button" className="panel-link summary-action" onClick={section === 'scorecards' ? openScorecards : () => navigate(section)}>{action} <span aria-hidden="true">→</span></button>
              </article>)}
            </div>
          </section>
          <section className="faculty-overview" aria-labelledby="faculty-overview-title">
            <h2 id="faculty-overview-title">Faculty overview</h2>
            <p>Current university-wide counts across all campuses.</p>
            <div className="overview-bottom">
              {[
                ['Faculty appointments', [['regular', 'Regular faculty'], ['visiting', 'Visiting lecturers']]],
                ['Qualifications completed', [['masters', 'Master’s'], ['doctorate', 'Doctoral'], ['post_doctorate', 'Postdoctoral']]],
              ].map(([title, metrics]) => <section className="system-pulse" key={title}>
                <h3>{title}</h3>
                <dl>{metrics.map(([key, label]) => <div className="pulse-row" key={key}>
                  <dt>{label}</dt>
                  <dd>{overviewLoading ? 'Loading…' : (title === 'Qualifications completed' ? facultyEducation?.[key] : facultyOverview?.[key]) == null ? 'Unavailable' : formatValue(title === 'Qualifications completed' ? facultyEducation[key] : facultyOverview[key])}</dd>
                </div>)}</dl>
              </section>)}
            </div>
            {!overviewLoading && facultyOverview && Object.keys(facultyStudyFields).some((level) => facultyOverview[level] == null) &&
              <p>The Faculty Records service has yet to provide study statuses.</p>}
          </section>
          <section className="scorecard-panel board-exam-overview" aria-labelledby="board-exam-overview-title">
            <div className="panel-heading">
              <div>
                <h2 id="board-exam-overview-title">Student board exam overview</h2>
                <p>{dashboardYear ? `Records for ${dashboardYear}` : 'Records across all years'} · Counts include approved and historical results.</p>
              </div>
              <button type="button" className="panel-link" onClick={() => navigate('board-exams')}>View board exam records <span aria-hidden="true">→</span></button>
            </div>
            {boardExam ? <dl className="board-exam-metrics">
              {[
                ['Students who passed', formatValue(boardExam.passed)],
                ['Passing rate', passingRate],
              ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl> : <div className="managed-empty" role="status">{overviewLoading ? 'Loading board exam results…' : 'Board exam totals are unavailable.'}</div>}
            <BoardExamHistoryChart
              history={boardExam?.annual_history}
              loading={overviewLoading}
              department={dashboardDepartment ? departments.find((item) => String(item.id) === dashboardDepartment)?.name : ''}
            />
            <BoardExamPassingChart breakdown={boardExam?.passing_breakdown} loading={overviewLoading} />
          </section>
          <AccreditationAttention rows={accreditationAttention} visibleRows={visibleAccreditation} loading={overviewLoading} error={overviewError} showAll={showAllAccreditation}
            onToggle={() => setShowAllAccreditation((showing) => !showing)} onOpen={() => navigate('accreditation')} />
          <div className="performance-grid">
          <section className="scorecard-panel performance-panel">
            <div className="panel-heading">
              <div><h2 id="institutional-performance-title">Target vs. actual performance</h2><p>University-wide institutional scorecard</p></div>
              <div className="panel-heading-actions table-panel-actions">
                {user.role === 'vpaa' && !editingMeasure && <button type="button" className="outline-button" onClick={() => openMeasureEditor()}>Add KPI measure</button>}
                <button type="button" className="panel-link" onClick={openScorecards}>View full scorecard <span aria-hidden="true">→</span></button>
                {!overviewLoading && !overviewError && scorecards.length > LIST_PREVIEW_LIMIT && <button
                  type="button"
                  className="outline-button"
                  aria-expanded={showAllDashboardScorecards}
                  aria-controls="dashboard-scorecard-table"
                  onClick={() => setShowAllDashboardScorecards((showing) => !showing)}
                >{showAllDashboardScorecards ? 'Show less' : `See more (${scorecards.length - dashboardScorecards.length} remaining)`}</button>}
              </div>
            </div>
            {scorecardEditor}
            {measureNotice}
            {overviewReady && latestMeasures.size > 0 && <KpiStatusChart total={latestMeasures.size} onTrack={onTrack} belowTarget={priorities.length} />}
            {overviewLoading ? <div className="empty-scorecard">Loading institutional scorecard…</div> : overviewError ? <div className="managed-empty">The scorecard is unavailable.</div> : scorecards.length === 0 ? <div className="empty-scorecard"><span className="empty-mark">◎</span><strong>No scorecard measures yet</strong><p>Institutional targets and actual results will appear here once KPI scorecard data is entered.</p><button type="button" className="outline-button" onClick={openScorecards}>Open KPI scorecards</button></div> : <div className="scorecard-table-wrap"><table id="dashboard-scorecard-table" className="scorecard-table"><thead><tr><th>INDICATOR</th><th>TARGET</th><th>ACTUAL</th><th>PROGRESS TO TARGET</th></tr></thead><tbody>{dashboardScorecards.map((item) => {
              const target = Number(item.target_value);
              const actual = item.actual_value === null ? null : Number(item.actual_value);
              const met = actual !== null && actual >= target;
              const progress = actual === null ? 0 : met ? 100 : (actual / target) * 100;
              return <tr key={item.id}><td><strong>{item.indicator}</strong><small>{item.strategic_area} · {item.academic_year}</small></td><td>{formatValue(target)} {item.unit}</td><td>{actual === null ? <span className="awaiting-data">Awaiting data</span> : `${formatValue(actual)} ${item.unit}`}</td><td><div className="progress-cell"><div className="progress-track"><span style={{ width: `${progress}%` }} /></div><span className={`kpi-status ${actual === null ? 'pending' : met ? 'met' : 'attention'}`}>{actual === null ? 'Awaiting data' : met ? 'Target met' : 'Needs attention'}</span></div></td></tr>;
            })}</tbody></table></div>}
          </section>
            <section className="scorecard-panel performance-panel" aria-labelledby="priority-review-title">
              <div className="panel-heading"><div><h2 id="priority-review-title">Priority review</h2><p>Latest university-wide measures below target</p></div>{priorities.length > LIST_PREVIEW_LIMIT && <button type="button" className="outline-button" aria-expanded={showAllPriorities} onClick={() => setShowAllPriorities((showing) => !showing)}>{showAllPriorities ? 'Show less' : `See more (${priorities.length - visiblePriorities.length} remaining)`}</button>}</div>
              {overviewLoading || overviewError || !priorities.length ? <div className="managed-empty" role="status">{overviewLoading ? 'Loading priorities…' : overviewError ? 'Priorities are unavailable.' : 'No reported measures are below target.'}</div> :
                <ul className="priority-list">{visiblePriorities.map((item) => <li key={item.id}><strong>{item.indicator}</strong><small>{formatMeasure(item.actual_value, item.unit)} actual · {formatMeasure(item.target_value, item.unit)} target · {item.academic_year}</small></li>)}</ul>}
            </section>
          </div>
        </div> : currentSection === 'scorecards' ? <div className="module-placeholder scorecard-management">
          <div className="scorecard-management-intro">
            <div><h2>Institutional KPI scorecards</h2><p>Track institutional targets and record actual results.</p></div>
            {user.role === 'vpaa' && !editingMeasure && <button type="button" className="outline-button" onClick={() => openMeasureEditor()}>Add KPI measure</button>}
          </div>
          {scorecardEditor}
          {measureNotice}
          <div className="managed-scorecards"><div className="managed-heading"><strong>{scorecardsYear ? `Measures for ${scorecardsYear}` : 'Current measures'}</strong><span>{overviewLoading ? 'Loading…' : overviewError ? 'Unavailable' : `${visibleScorecards.length} of ${scorecards.length} shown`}</span>{!overviewLoading && !overviewError && scorecards.length > LIST_PREVIEW_LIMIT && <button type="button" className="outline-button" aria-expanded={showAllScorecards} onClick={() => setShowAllScorecards((showing) => !showing)}>{showAllScorecards ? 'Show less' : `See more (${scorecards.length - visibleScorecards.length} remaining)`}</button>}<YearSelect selectedYear={scorecardsYear} onChange={(year) => { setShowAllScorecards(false); setScorecardsYear(year); }} /></div>
            {overviewLoading ? <div className="managed-empty" role="status">Loading KPI scorecards…</div> : overviewError ? <div className="managed-empty" role="alert">{overviewError} <button type="button" className="outline-button" onClick={() => setOverviewRetry((value) => value + 1)}>Try again</button></div> : scorecards.length === 0 ? <div className="managed-empty">{scorecardsYear ? `No institutional measures for ${scorecardsYear}.` : 'No institutional measures have been added yet.'}</div> : <div className="scorecard-table-wrap"><table className="scorecard-table"><thead><tr><th>INDICATOR</th><th>ACADEMIC YEAR</th><th>TARGET</th><th>ACTUAL</th>{user.role === 'vpaa' && <th>ACTIONS</th>}</tr></thead><tbody>{visibleScorecards.map((item) => <tr key={item.id}><td><strong>{item.indicator}</strong><small>{item.strategic_area}</small></td><td>{item.academic_year}</td><td>{formatValue(item.target_value)} {item.unit}</td><td>{item.actual_value === null ? <span className="awaiting-data">Awaiting data</span> : `${formatValue(item.actual_value)} ${item.unit}`}</td>{user.role === 'vpaa' && <td><button type="button" className="outline-button" aria-label={`Edit ${item.indicator}, ${item.academic_year}`} onClick={() => openMeasureEditor(item)}>Edit</button></td>}</tr>)}</tbody></table></div>}
          </div>
        </div> : currentSection === MY_ACCOUNT_NAV_ITEM.id ? <MyAccount key={user.id} endpoint={ACCOUNT_API}
          photoEndpoint={ACCOUNT_PHOTO_API} onPhotoSaved={updateAccountPhoto} /> : currentSection === 'student-requests' ? <StudentRequests
          endpoint={STUDENT_REQUESTS_API}
          submissionId={studentSubmission}
          isVp={user.role === 'vpaa'}
          onOpen={openStudentRequests}
        /> : <Workspace
          key={currentSection}
          section={currentSection}
          isCollege={collegeAccount}
          isIqa={iqaAccount}
          collegeCode={collegeCode}
          selectedYear={workspaceYear}
          selectedDepartment={currentSection === 'board-exams' ? dashboardDepartment : ''}
          reviewerId={user.id}
          onDecisionYearChange={changeDecisionYear}
          onNavigate={(section, options) => navigate(section, false, options?.submissionId)}
        />}
      </main>
    </div>;
  }

  return <main className="login-page">
    <section className="login-shell" aria-label="ZPPSU account access">
      <aside className="brand-panel">
        <div className="brand-pattern" />
        <div className="brand-content">
          <div className="university-lockup">
            <img className="university-logo" src="/zppsu-logo.png" alt="ZPPSU seal" />
            <div className="university-name">Zamboanga Peninsula<br />Polytechnic State University</div>
          </div>
          <div className="brand-message">
            <span className="brand-kicker">OFFICE OF THE VICE PRESIDENT FOR ACADEMIC AFFAIRS</span>
            <h1>Knowledge.<br />Integrity.<br /><em>Excellence.</em></h1>
            <p>Supporting the people and programs that move our university forward.</p>
          </div>
          <div className="brand-foot"><span className="seal-dot" /> ZAMBOANGA CITY, PHILIPPINES</div>
        </div>
      </aside>

      <div className="form-panel">
        <div className="mobile-brand"><img src="/zppsu-logo.png" alt="" /><div><strong>ZPPSU</strong><span>Academic Affairs Portal</span></div></div>
        <div className="form-wrap">
          <div className="form-heading">
            <span className="form-kicker">{view === 'login' ? 'WELCOME BACK' : 'ACCOUNT RECOVERY'}</span>
            <h2>{view === 'login' ? 'Sign in to your account' : 'Reset your password'}</h2>
            <p>{view === 'login' ? 'Enter your university credentials to continue.' : 'Use the email you sign in with to request a six-digit code.'}</p>
          </div>

          {notice && <div className="notice" role="status"><span className="notice-mark">i</span>{notice}</div>}

          {checkingSession ? <p role="status">Checking your session…</p> : view === 'login' ? <form className="auth-form" onSubmit={handleLogin}>
            <div className="form-field">
              <label htmlFor="email">University email</label>
              <div className="input-wrap"><span className="field-icon"><PortalIcon name="email" /></span><input id="email" type="email" autoComplete="username" placeholder="name@zppsu.edu.ph" required value={email} onChange={(event) => setEmail(event.target.value)} /></div>
            </div>
            <div className="form-field">
              <div className="label-row"><label htmlFor="password">Password</label><button className="text-button" type="button" disabled={submitting} onClick={() => changeAccessView('forgot')}>Forgot password?</button></div>
              <div className="input-wrap"><span className="field-icon"><PortalIcon name="lock" /></span><input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" required value={password} onChange={(event) => setPassword(event.target.value)} /><button className="show-password" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? 'HIDE' : 'SHOW'}</button></div>
            </div>
            <button className="submit-button" type="submit" disabled={submitting}>{submitting ? 'Signing in…' : 'Sign in'}</button>
          </form> : <PasswordRecovery api={PASSWORD_RESET_API} email={email}
            onEmailChange={setEmail} onBack={() => changeAccessView('login')}
            onReset={() => changeAccessView('login', 'Your password has been reset. Sign in with your new password.')} />}

          <div className="form-footer"><span className="footer-rule" /> <span>SECURE UNIVERSITY ACCESS</span> <span className="footer-rule" /></div>
        </div>
        <footer className="copyright">© {new Date().getFullYear()} Zamboanga Peninsula Polytechnic State University</footer>
      </div>
    </section>
  </main>;
}
