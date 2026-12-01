import { useEffect, useState } from 'react';
import Workspace, { YearSelect } from './Workspace.jsx';

// Production API calls stay on the Vercel origin so mobile browsers treat the
// PHP session cookie as first-party. frontend/vercel.json proxies /api to Render.
const API_BASE_URL = import.meta.env.PROD ? '' : (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const AUTH_API = `${API_BASE_URL}/api/auth.php`;
const DASHBOARD_API = `${API_BASE_URL}/api/dashboard.php`;
const FACULTY_RECORDS_API = `${API_BASE_URL}/api/workspace.php?section=faculty`;
const facultyStudyFields = {
  masters: 'studying_masters',
  doctorate: 'studying_doctorate',
  post_doctorate: 'studying_post_doctorate',
};
const NAVIGATION = [
  { id: 'dashboard', label: 'Dashboard', icon: '▦' },
  { id: 'faculty', label: 'Faculty Records', icon: '♟' },
  { id: 'board-exams', label: 'Board Exam Records', icon: '▣' },
  { id: 'accreditation', label: 'IQA Accreditation', icon: '✿' },
  { id: 'scorecards', label: 'KPI Scorecards', icon: '◉' },
  { id: 'assignments', label: 'KPI Assignments', icon: '◯' },
  { id: 'ai-support', label: 'AI Decision Support', icon: '✣' },
  { id: 'reports', label: 'Reports', icon: '▥' },
  { id: 'users', label: 'User Management', icon: '♙' },
  { id: 'audit', label: 'Audit Logs', icon: '◷' },
];
const CTE_NAVIGATION = [
  { id: 'dashboard', label: 'Dashboard', icon: '▦' },
  { id: 'board-exams', label: 'Board Exam', icon: '▣' },
  { id: 'assignments', label: 'KPI', icon: '◯' },
  { id: 'reports', label: 'Report', icon: '▥' },
];
const IQA_NAVIGATION = [
  { id: 'dashboard', label: 'Dashboard', icon: '▦' },
  { id: 'accreditation', label: 'Program Accreditation', icon: '✿' },
  { id: 'faculty', label: 'Faculty Records', icon: '♟' },
  { id: 'reports', label: 'Report', icon: '▥' },
];

function Mark({ children }) {
  return <span className="field-icon" aria-hidden="true">{children}</span>;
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

function AccreditationAttention({ rows, visibleRows, loading, error, onExpand, onOpen }) {
  return <section className="scorecard-panel performance-panel" aria-labelledby="accreditation-attention-title">
    <div className="panel-heading">
      <h2 id="accreditation-attention-title">Programs requiring accreditation attention</h2>
      <button className="panel-link" type="button" onClick={onOpen}>Open IQA accreditation →</button>
    </div>
    {loading || error || !rows?.length ? <div className="managed-empty" role="status">
      {loading ? 'Loading accreditation portfolio…' : error || !rows ? 'Accreditation portfolio is unavailable.' : 'No program offerings require accreditation attention for these filters.'}
    </div> : <>
      <div className="scorecard-table-wrap">
        <table className="scorecard-table"><thead><tr><th scope="col">Program</th><th scope="col">Academic unit or campus</th><th scope="col">Status</th></tr></thead>
          <tbody>{visibleRows.map((row) => <tr key={`${row.program_id}-${row.campus_id}`}>
            <td><strong>{row.program}</strong></td><td>{row.academic_unit}</td><td><span className="kpi-status attention">{row.status}</span></td>
          </tr>)}</tbody>
        </table>
      </div>
      {visibleRows.length < rows.length && <button className="outline-button faculty-see-more" type="button" onClick={onExpand}>See more ({rows.length - visibleRows.length} remaining)</button>}
    </>}
  </section>;
}

function BoardExamPassingChart({ breakdown, loading }) {
  const [view, setView] = useState('all');
  const groups = breakdown?.[view] ?? [];
  const total = groups.reduce((sum, group) => sum + group.passed, 0);
  let end = 0;
  const slices = groups.map((group, index) => {
    const start = end;
    end += group.passed / total * 100;
    return { ...group, start, end, color: `hsl(${index * 137.508 % 360} 54% ${index % 2 === 0 ? 38 : 52}%)` };
  });
  const stops = slices.map(({ color, start, end }) => `${color} ${start}% ${end}%`).join(', ');

  return <div className="board-passing-chart">
    <div className="board-passing-heading">
      <h3>Passing records by {passingViews[view][1].toLowerCase()}</h3>
      <label>View <select value={view} onChange={(event) => setView(event.target.value)}>
        {Object.entries(passingViews).map(([key, [label]]) => <option value={key} key={key}>{label}</option>)}
      </select></label>
    </div>
    {loading || !breakdown || !total ? <p role="status">{loading ? 'Loading passing records…' : !breakdown ? 'Passing record breakdown is unavailable.' : 'No passing records for the selected year.'}</p> : <div className="board-passing-content">
      <div className="board-passing-pie" aria-hidden="true" style={{ background: `conic-gradient(${stops})` }} />
      <table className="board-passing-legend">
        <thead><tr><th scope="col">{passingViews[view][1]}</th><th scope="col">Passed</th><th scope="col">Share</th></tr></thead>
        <tbody>{slices.map(({ label, passed, color }, index) => <tr key={`${label}-${index}`}>
          <th scope="row"><span className="board-passing-swatch" aria-hidden="true" style={{ background: color }} />{label}</th>
          <td>{formatValue(passed)}</td><td>{formatValue(100 * passed / total)}%</td>
        </tr>)}</tbody>
        <tfoot><tr><th scope="row">Total</th><td>{formatValue(total)}</td><td>100%</td></tr></tfoot>
      </table>
    </div>}
  </div>;
}

export default function App() {
  const [view, setView] = useState('login');
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [user, setUser] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [activeSection, setActiveSection] = useState('dashboard');
  const [dashboardYear, setDashboardYear] = useState('');
  const [dashboardDepartment, setDashboardDepartment] = useState('');
  const [draftDepartment, setDraftDepartment] = useState('');
  const [draftYear, setDraftYear] = useState('');
  const [showAllAccreditation, setShowAllAccreditation] = useState(false);
  const [showAllDashboardScorecards, setShowAllDashboardScorecards] = useState(false);
  const [scorecardsYear, setScorecardsYear] = useState('');
  const [overview, setOverview] = useState(null);
  const [overviewError, setOverviewError] = useState('');
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [facultyOverview, setFacultyOverview] = useState(null);
  const [facultyEducation, setFacultyEducation] = useState(null);
  const overviewYear = activeSection === 'dashboard' ? dashboardYear : activeSection === 'scorecards' ? scorecardsYear : '';
  const overviewDepartment = activeSection === 'dashboard' ? dashboardDepartment : '';

  useEffect(() => {
    fetch(AUTH_API, { credentials: 'include' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (data?.user) setUser(data.user); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setShowAllDashboardScorecards(false);
    setShowAllAccreditation(false);
  }, [activeSection, dashboardYear, dashboardDepartment]);

  useEffect(() => {
    setDraftDepartment(dashboardDepartment);
    setDraftYear(dashboardYear);
  }, [dashboardDepartment, dashboardYear]);

  useEffect(() => {
    if (!user || !['vpaa', 'iqa', 'cet_dean', 'cet_chair', 'cte_dean', 'cte_chair'].includes(user.role)) return;
    if (activeSection !== 'dashboard' && activeSection !== 'scorecards') return;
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
        if (user.role !== 'vpaa' || activeSection !== 'dashboard') return;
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
  }, [user, activeSection, overviewYear, overviewDepartment]);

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
    } catch (error) {
      setNotice(error.message || 'Could not connect to the sign-in service.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    try {
      await fetch(AUTH_API, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      });
    } catch {
      // Always return to the sign-in screen even if the server session is unavailable.
    } finally {
      setUser(null);
      setPassword('');
      setDashboardYear('');
      setDashboardDepartment('');
      setScorecardsYear('');
      setView('login');
      setActiveSection('dashboard');
      setNotice('You have signed out.');
    }
  }

  function handleReset(event) {
    event.preventDefault();
    setNotice(`If an account exists for ${email}, password reset instructions will be sent.`);
  }

  function openLogin() {
    setView('login');
    setNotice('');
  }

  if (user) {
    const iqaAccount = user.role === 'iqa';
    const collegeAccount = ['cet_dean', 'cet_chair', 'cte_dean', 'cte_chair'].includes(user.role);
    const cteAccount = ['cte_dean', 'cte_chair'].includes(user.role);
    const collegeCode = cteAccount ? 'CTE' : 'CET';
    const collegeName = collegeCode === 'CTE' ? 'College of Teacher Education' : 'College of Engineering and Technology';
    const collegeRole = user.role.endsWith('_dean') ? `${collegeCode} Dean` : `${collegeCode} Chair`;
    const visibleNavigation = iqaAccount
      ? IQA_NAVIGATION
      : cteAccount
      ? CTE_NAVIGATION
      : collegeAccount
        ? NAVIGATION.filter((item) => ['dashboard', 'board-exams', 'assignments', 'reports'].includes(item.id))
        .map((item) => item.id === 'assignments' ? { ...item, label: 'KPI' } : item)
      : NAVIGATION.filter((item) => item.id !== 'assignments');
    const currentSection = (collegeAccount || iqaAccount) && !visibleNavigation.some((item) => item.id === activeSection) ? 'dashboard' : activeSection;
    const activeItem = visibleNavigation.find((item) => item.id === currentSection) || visibleNavigation[0];
    const counts = overview?.counts || {};
    const accreditationAttention = overview?.accreditation_attention;
    const visibleAccreditation = showAllAccreditation ? accreditationAttention : accreditationAttention?.slice(0, 10);
    const departments = overview?.departments ?? [];
    const boardExam = overviewLoading || overviewError ? null : overview?.board_exam_overview;
    const gradedExams = boardExam ? boardExam.passed + boardExam.failed : 0;
    const scorecards = overview?.scorecards || [];
    const dashboardScorecards = showAllDashboardScorecards ? scorecards : scorecards.slice(0, 10);
    const latestMeasures = new Map();
    for (const measure of scorecards) {
      const key = JSON.stringify([measure.strategic_area, measure.indicator]);
      if (!latestMeasures.has(key)) latestMeasures.set(key, measure);
    }
    const priorities = [...latestMeasures.values()].filter((item) => item.actual_value !== null && Number(item.actual_value) < Number(item.target_value));
    const onTrack = [...latestMeasures.values()].filter((item) => item.actual_value !== null && Number(item.actual_value) >= Number(item.target_value)).length;
    const openScorecards = () => { setScorecardsYear(dashboardYear); setActiveSection('scorecards'); };
    return <main className="portal-layout">
      <aside className="portal-sidebar">
        <div className="sidebar-brand"><img src="/zppsu-logo.png" alt="" /><div><strong>ZPPSU</strong><span>{iqaAccount ? 'IQA PORTAL' : collegeAccount ? `${collegeCode} PORTAL` : 'VPAA PORTAL'}</span></div></div>
        <div className="sidebar-label">{iqaAccount ? 'QUALITY ASSURANCE' : collegeAccount ? `${collegeCode} DEPARTMENT` : 'VPAA / ADMINISTRATOR'}</div>
        <nav className="sidebar-nav" aria-label={iqaAccount ? 'IQA portal sections' : collegeAccount ? `${collegeCode} portal sections` : 'VPAA portal sections'}>
          {visibleNavigation.map((item) => <button key={item.id} type="button" className={`nav-item ${currentSection === item.id ? 'active' : ''}`} onClick={() => setActiveSection(item.id)} aria-current={currentSection === item.id ? 'page' : undefined}><span className="nav-icon" aria-hidden="true">{item.icon}</span><span>{item.label}</span></button>)}
        </nav>
        <div className="sidebar-account"><div className="account-profile"><span className="account-avatar">{user.display_name?.slice(0, 1) || 'V'}</span><div className="account-meta"><strong>{user.display_name}</strong><span>{iqaAccount ? 'Institutional Quality Assurance' : collegeAccount ? collegeRole : 'Vice President for Academic Affairs'}</span></div></div><button type="button" className="sidebar-signout" onClick={handleLogout}><span aria-hidden="true">↪</span><span>Log out</span></button></div>
      </aside>
      <section className="portal-main">
        <header className="portal-topbar"><div><span className="topbar-kicker">{iqaAccount ? 'ZPPSU · QUALITY ASSURANCE' : collegeAccount ? `ZPPSU · ${collegeCode} DEPARTMENT` : 'ZPPSU · INSTITUTIONAL RECORDS'}</span><h1>{activeItem.label}</h1></div><div className="topbar-actions"><div className="topbar-user"><span className="status-dot" /> <span>{user.email}</span></div></div></header>
        {currentSection === 'dashboard' && iqaAccount ? <div className="dashboard-content">
          <div className="overview-heading"><div><h2>University wide records</h2><p>Faculty qualifications and program accreditation across the main and extension campuses.</p></div><div className="overview-heading-actions"><YearSelect selectedYear={dashboardYear} onChange={setDashboardYear} /><span className="live-badge"><i /> IQA WORKSPACE</span></div></div>
          {overviewError && <div className="dashboard-error" role="alert">{overviewError}</div>}
          <div className="summary-grid">
            <article className="summary-card"><div className="summary-top"><span>Faculty records</span><span className="summary-icon gold">♟</span></div><strong>{overviewLoading ? '—' : formatValue(counts.faculty || 0)}</strong><small>University wide faculty profiles</small></article>
            <article className="summary-card"><div className="summary-top"><span>Academic programs</span><span className="summary-icon blush">▤</span></div><strong>{overviewLoading ? '—' : formatValue(counts.programs || 0)}</strong><small>Programs across all campuses</small></article>
            <article className="summary-card"><div className="summary-top"><span>Current accreditations</span><span className="summary-icon lavender">✿</span></div><strong>{overviewLoading ? '—' : formatValue(counts.accredited_programs || 0)}</strong><small>Program and campus combinations</small></article>
          </div>
          <section className="scorecard-panel"><div className="panel-heading"><div><span className="panel-kicker">IQA RECORDS</span><h2>Maintain university quality records</h2><p>Record accreditation levels per program and campus, and maintain faculty appointment and qualification details.</p></div></div><div className="panel-heading"><button type="button" className="outline-button" onClick={() => setActiveSection('accreditation')}>Open accreditation records</button><button type="button" className="outline-button" onClick={() => setActiveSection('faculty')}>Open faculty records</button></div></section>
        </div> : currentSection === 'dashboard' && collegeAccount ? <div className="dashboard-content">
          <div className="overview-heading"><div><h2>{collegeCode} dashboard</h2><p>Board examination submissions and KPI assignments for the {collegeName}.</p></div><div className="overview-heading-actions"><YearSelect selectedYear={dashboardYear} onChange={setDashboardYear} /><span className="live-badge"><i /> {collegeCode} WORKSPACE</span></div></div>
          {overviewError && <div className="dashboard-error" role="alert">{overviewError}</div>}
          <div className="summary-grid">
            <article className="summary-card"><div className="summary-top"><span>All board exam outcomes</span><span className="summary-icon blush">▣</span></div><strong>{overviewLoading || overviewError ? '—' : formatValue(counts.board_exam_records || 0)}</strong><small>{collegeCode} records across all result statuses</small></article>
            <article className="summary-card"><div className="summary-top"><span>Passed examinees</span><span className="summary-icon green">✓</span></div><strong>{overviewLoading || overviewError ? '—' : formatValue(counts.passed || 0)}</strong><small>{collegeCode} records in the Board Exam directory</small></article>
            <article className="summary-card"><div className="summary-top"><span>Open KPI assignments</span><span className="summary-icon lavender">◯</span></div><strong>{overviewLoading ? '—' : formatValue(counts.open_kpi_requests || 0)}</strong><small>Requests accepting submissions</small></article>
            <article className="summary-card"><div className="summary-top"><span>Board exam programs</span><span className="summary-icon gold">▤</span></div><strong>{overviewLoading ? '—' : formatValue(counts.programs || 0)}</strong><small>{collegeCode} programs in the system</small></article>
          </div>
          <section className="scorecard-panel">
            <div className="panel-heading"><div><span className="panel-kicker">{collegeCode} DATA ENTRY</span><h2>Manage board exam submissions</h2><p>Enter student outcomes against an open KPI request and review {collegeCode} performance reports.</p></div></div>
            <div className="panel-heading"><button type="button" className="outline-button" onClick={() => setActiveSection('board-exams')}>Open board exam records</button><button type="button" className="outline-button" onClick={() => setActiveSection('assignments')}>View KPI assignments</button><button type="button" className="outline-button" onClick={() => setActiveSection('reports')}>View reports</button></div>
          </section>
        </div> : currentSection === 'dashboard' ? <div className="dashboard-content">
          <div className="overview-heading performance-heading">
            <div><h2>Academic performance</h2><p>Program quality, student outcomes, and measures that need review.</p></div>
            <span className="reporting-year">Reporting year <strong>{dashboardYear || 'All years'}</strong></span>
          </div>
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
          </form>
          {overviewError && <div className="dashboard-error" role="alert">{overviewError}</div>}
          <dl className="performance-summary">
            <div><dt>Academic programs</dt><dd>{overviewLoading || overviewError ? '—' : formatValue(counts.programs ?? 0)}</dd><small>{departments.find((department) => String(department.id) === dashboardDepartment)?.name || 'All academic units'}</small></div>
            <div><dt>KPIs on track</dt><dd>{overviewLoading || overviewError ? '—' : `${onTrack} / ${latestMeasures.size}`}</dd><small>Latest university-wide result per measure</small></div>
            <div><dt>Requires attention</dt><dd>{overviewLoading || overviewError ? '—' : formatValue(priorities.length)}</dd><small>University-wide measures below target</small></div>
          </dl>
          <div className="summary-grid">
            <article className="summary-card"><div className="summary-top"><span>Faculty records</span><span className="summary-icon gold">♟</span></div><strong>{overviewLoading ? '—' : formatValue(counts.faculty || 0)}</strong><small>University faculty profiles</small></article>
            <article className="summary-card"><div className="summary-top"><span>Board exam records</span><span className="summary-icon blush">▣</span></div><strong>{overviewLoading || overviewError ? '—' : formatValue(counts.board_exam_records || 0)}</strong><small>Passing records in the Board Exam directory</small></article>
            <article className="summary-card"><div className="summary-top"><span>Current accreditations</span><span className="summary-icon lavender">✿</span></div><strong>{overviewLoading ? '—' : formatValue(counts.accredited_programs || 0)}</strong><small>Program and campus combinations</small></article>
            <article className="summary-card"><div className="summary-top"><span>Open KPI assignments</span><span className="summary-icon green">◯</span></div><strong>{overviewLoading ? '—' : formatValue(counts.open_kpi_requests || 0)}</strong><small>Requests awaiting submissions</small></article>
          </div>
          <div className="performance-grid">
          <section className="scorecard-panel performance-panel">
            <div className="panel-heading"><div><h2>Target vs. actual performance</h2><p>University-wide institutional scorecard</p></div><div className="panel-heading-actions">{!overviewLoading && !overviewError && dashboardScorecards.length < scorecards.length && <button type="button" className="outline-button" onClick={() => setShowAllDashboardScorecards(true)}>See more ({scorecards.length - dashboardScorecards.length} remaining)</button>}<button type="button" className="panel-link" onClick={openScorecards}>View full scorecard <span>→</span></button></div></div>
            {overviewLoading ? <div className="empty-scorecard">Loading institutional scorecard…</div> : overviewError ? <div className="managed-empty">The scorecard is unavailable.</div> : scorecards.length === 0 ? <div className="empty-scorecard"><span className="empty-mark">◎</span><strong>No scorecard measures yet</strong><p>Institutional targets and actual results will appear here once KPI scorecard data is entered.</p><button type="button" className="outline-button" onClick={openScorecards}>Open KPI scorecards</button></div> : <div className="scorecard-table-wrap"><table className="scorecard-table"><thead><tr><th>INDICATOR</th><th>TARGET</th><th>ACTUAL</th><th>PROGRESS TO TARGET</th></tr></thead><tbody>{dashboardScorecards.map((item) => {
              const target = Number(item.target_value);
              const actual = item.actual_value === null ? null : Number(item.actual_value);
              const met = actual !== null && actual >= target;
              const progress = actual === null ? 0 : met ? 100 : (actual / target) * 100;
              return <tr key={item.id}><td><strong>{item.indicator}</strong><small>{item.strategic_area} · {item.academic_year}</small></td><td>{formatValue(target)} {item.unit}</td><td>{actual === null ? <span className="awaiting-data">Awaiting data</span> : `${formatValue(actual)} ${item.unit}`}</td><td><div className="progress-cell"><div className="progress-track"><span style={{ width: `${progress}%` }} /></div><span className={`kpi-status ${actual === null ? 'pending' : met ? 'met' : 'attention'}`}>{actual === null ? 'Awaiting data' : met ? 'Target met' : 'Needs attention'}</span></div></td></tr>;
            })}</tbody></table></div>}
          </section>
            <section className="scorecard-panel performance-panel" aria-labelledby="priority-review-title">
              <div className="panel-heading"><div><h2 id="priority-review-title">Priority review</h2><p>Latest university-wide measures below target</p></div></div>
              {overviewLoading || overviewError || !priorities.length ? <div className="managed-empty" role="status">{overviewLoading ? 'Loading priorities…' : overviewError ? 'Priorities are unavailable.' : 'No reported measures are below target.'}</div> :
                <ul className="priority-list">{priorities.map((item) => <li key={item.id}><strong>{item.indicator}</strong><small>{formatMeasure(item.actual_value, item.unit)} actual · {formatMeasure(item.target_value, item.unit)} target · {item.academic_year}</small></li>)}</ul>}
            </section>
          </div>
          <AccreditationAttention rows={accreditationAttention} visibleRows={visibleAccreditation} loading={overviewLoading} error={overviewError}
            onExpand={() => setShowAllAccreditation(true)} onOpen={() => setActiveSection('accreditation')} />
          <section className="scorecard-panel board-exam-overview" aria-labelledby="board-exam-overview-title">
            <div className="panel-heading">
              <div>
                <h2 id="board-exam-overview-title">Student board exam overview</h2>
                <p>{dashboardYear ? `Records for ${dashboardYear}` : 'Records across all years'} · Passing rate is based on passed and failed results.</p>
              </div>
              <button type="button" className="panel-link" onClick={() => setActiveSection('board-exams')}>View board exam records <span aria-hidden="true">→</span></button>
            </div>
            {boardExam ? <dl className="board-exam-metrics">
              {[
                ['Students who passed', formatValue(boardExam.passed)],
                ['Passing rate', gradedExams > 0 ? `${formatValue(boardExam.passed / gradedExams * 100)}%` : 'No graded results'],
              ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl> : <div className="managed-empty" role="status">{overviewLoading ? 'Loading board exam results…' : 'Board exam totals are unavailable.'}</div>}
            <BoardExamPassingChart breakdown={boardExam?.passing_breakdown} loading={overviewLoading} />
          </section>
          <section className="faculty-overview" aria-labelledby="faculty-overview-title">
            <h2 id="faculty-overview-title">Faculty overview</h2>
            <p>Current university-wide counts across all campuses.</p>
            <div className="overview-bottom">
              {[
                ['Faculty appointments', [['regular', 'Regular faculty'], ['visiting', 'Visiting lecturers']]],
                ['Graduate studies in progress', [['masters', 'Master’s'], ['doctorate', 'Doctoral'], ['post_doctorate', 'Postdoctoral']]],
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
          <div className="overview-bottom"><section className="system-pulse"><div className="panel-heading compact"><div><span className="panel-kicker">SYSTEM COVERAGE</span><h2>Records at a glance</h2></div></div><div className="pulse-row"><span>Academic programs</span><strong>{overviewLoading ? '—' : formatValue(counts.programs || 0)}</strong></div><div className="pulse-row"><span>Programs with current accreditation</span><strong>{overviewLoading ? '—' : formatValue(counts.accredited_programs || 0)}</strong></div><div className="pulse-row"><span>Passing board exam records</span><strong>{overviewLoading || overviewError ? '—' : formatValue(counts.board_exam_records || 0)}</strong></div></section>
            <section className="welcome-panel"><span className="welcome-symbol">✦</span><span className="panel-kicker">VICE PRESIDENT FOR ACADEMIC AFFAIRS</span><h2>Welcome, {user.display_name?.split(' ')[0] || 'VPAA'}</h2><p>Use this workspace to monitor records and institutional performance across ZPPSU.</p></section></div>
        </div> : currentSection === 'scorecards' ? <div className="module-placeholder scorecard-management">
          <span className="module-icon">{activeItem.icon}</span><span className="panel-kicker">PERFORMANCE MONITORING</span><h2>Institutional KPI scorecards</h2><p>Compare institutional targets with actual performance.</p>
          <div className="managed-scorecards"><div className="managed-heading"><strong>{scorecardsYear ? `Measures for ${scorecardsYear}` : 'Current measures'}</strong><span>{scorecards.length} shown</span><YearSelect selectedYear={scorecardsYear} onChange={setScorecardsYear} /></div>
            {scorecards.length === 0 ? <div className="managed-empty">No institutional measures have been added yet.</div> : <div className="scorecard-table-wrap"><table className="scorecard-table"><thead><tr><th>INDICATOR</th><th>ACADEMIC YEAR</th><th>TARGET</th><th>ACTUAL</th></tr></thead><tbody>{scorecards.map((item) => <tr key={item.id}><td><strong>{item.indicator}</strong><small>{item.strategic_area}</small></td><td>{item.academic_year}</td><td>{formatValue(item.target_value)} {item.unit}</td><td>{item.actual_value === null ? <span className="awaiting-data">Awaiting data</span> : `${formatValue(item.actual_value)} ${item.unit}`}</td></tr>)}</tbody></table></div>}
          </div>
        </div> : <Workspace key={currentSection} section={currentSection} isCollege={collegeAccount} isIqa={iqaAccount} collegeCode={collegeCode} selectedYear={currentSection === 'board-exams' ? dashboardYear : ''} onYearChange={setDashboardYear} selectedDepartment={currentSection === 'board-exams' ? dashboardDepartment : ''} onNavigate={setActiveSection} />}
      </section>
    </main>;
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
        <div className="mobile-brand"><img src="/zppsu-logo.png" alt="" /><span>ZPPSU</span></div>
        <div className="form-wrap">
          <div className="form-heading">
            <span className="form-kicker">{view === 'login' ? 'WELCOME BACK' : 'ACCOUNT RECOVERY'}</span>
            <h2>{view === 'login' ? 'Sign in to your account' : 'Reset your password'}</h2>
            <p>{view === 'login' ? 'Enter your university credentials to continue.' : 'We’ll send password reset instructions to your university email.'}</p>
          </div>

          {notice && <div className="notice" role="status"><span className="notice-mark">i</span>{notice}</div>}

          {view === 'login' ? <form className="auth-form" onSubmit={handleLogin}>
            <div className="form-field">
              <label htmlFor="email">University email</label>
              <div className="input-wrap"><Mark>✉</Mark><input id="email" type="email" autoComplete="username" placeholder="name@zppsu.edu.ph" required value={email} onChange={(event) => setEmail(event.target.value)} /></div>
            </div>
            <div className="form-field">
              <div className="label-row"><label htmlFor="password">Password</label><button className="text-button" type="button" onClick={() => { setView('forgot'); setNotice(''); }}>Forgot password?</button></div>
              <div className="input-wrap"><Mark>▣</Mark><input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" required value={password} onChange={(event) => setPassword(event.target.value)} /><button className="show-password" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? 'HIDE' : 'SHOW'}</button></div>
            </div>
            <label className="remember"><input type="checkbox" /><span className="checkmark" /> Remember me</label>
            <button className="submit-button" type="submit" disabled={submitting}>{submitting ? 'Signing in…' : 'Sign in'} <span aria-hidden="true">→</span></button>
          </form> : <form className="auth-form" onSubmit={handleReset}>
            <div className="form-field">
              <label htmlFor="recovery-email">University email</label>
              <div className="input-wrap"><Mark>✉</Mark><input id="recovery-email" type="email" autoComplete="email" placeholder="name@zppsu.edu.ph" required value={email} onChange={(event) => setEmail(event.target.value)} /></div>
              <span className="field-hint">Use the email address associated with your account.</span>
            </div>
            <button className="submit-button" type="submit">Send reset instructions <span aria-hidden="true">→</span></button>
            <button className="back-button" type="button" onClick={openLogin}><span aria-hidden="true">←</span> Back to sign in</button>
          </form>}

          <div className="form-footer"><span className="footer-rule" /> <span>SECURE UNIVERSITY ACCESS</span> <span className="footer-rule" /></div>
        </div>
        <footer className="copyright">© {new Date().getFullYear()} Zamboanga Peninsula Polytechnic State University</footer>
      </div>
    </section>
  </main>;
}
