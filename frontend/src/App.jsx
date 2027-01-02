import { useEffect, useRef, useState } from 'react';
import AccountAvatar from './AccountAvatar.jsx';
import AnnualRecords from './AnnualRecords.jsx';
import useRecordRevision from './useRecordRevision.js';
import MyAccount from './MyAccount.jsx';
import PasswordRecovery from './PasswordRecovery.jsx';
import PortalIcon from './PortalIcon.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import Workspace, { LIST_PREVIEW_LIMIT, WORKSPACE_API, YearSelect } from './Workspace.jsx';
import ScorecardEditor from './ScorecardEditor.jsx';
import Licensure, { LicensureActivity, LicensureTrend, passingRate } from './Licensure.jsx';

// Production API calls stay on the Vercel origin so mobile browsers treat the
// PHP session cookie as first-party. frontend/vercel.json proxies /api to Render.
const API_BASE_URL = import.meta.env.PROD ? '' : (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const AUTH_API = `${API_BASE_URL}/api/auth.php`;
const PASSWORD_RESET_API = `${API_BASE_URL}/api/password-reset.php`;
const ACCOUNT_API = `${API_BASE_URL}/api/account.php`;
const ACCOUNT_PHOTO_API = `${API_BASE_URL}/api/account-photo.php`;
const DASHBOARD_API = `${API_BASE_URL}/api/dashboard.php`;
const LICENSURE_API = `${API_BASE_URL}/api/licensure.php`;
const RECORD_REVISION_API = API_BASE_URL + '/api/record-revision.php';
const ACCREDITATION_DOCUMENT_API = API_BASE_URL + '/api/accreditation-document.php';
const facultyStudyFields = {
  masters: 'studying_masters',
  doctorate: 'studying_doctorate',
  post_doctorate: 'studying_post_doctorate',
};
const MY_ACCOUNT_NAV_ITEM = { id: 'my-account', label: 'My Account' };
const DASHBOARD_NAV_ITEM = { id: 'dashboard', label: 'Dashboard' };
const FACULTY_NAV_ITEM = { id: 'faculty', label: 'Faculty Records' };
const ACCREDITATION_NAV_ITEM = { id: 'accreditation', label: 'Program Accreditation' };
const BOARD_EXAMS_NAV_ITEM = { id: 'board-exams', label: 'Board Exam Records' };
const REPORTS_NAV_ITEM = { id: 'reports', label: 'Reports' };
const PORTAL_NAVIGATION = {
  vpaa: {
    sidebar: [
      DASHBOARD_NAV_ITEM,
      BOARD_EXAMS_NAV_ITEM,
      FACULTY_NAV_ITEM,
      ACCREDITATION_NAV_ITEM,
      { id: 'scorecards', label: 'KPI Scorecard' },
      { id: 'ai-support', label: 'Rule Based Decision Support' },
      REPORTS_NAV_ITEM,
      { id: 'quality-reports', label: 'Faculty and Accreditation Reports' },
      { id: 'users', label: 'User Management' },
      MY_ACCOUNT_NAV_ITEM,
    ],
    related: [
      { id: 'licensure-activity', label: 'Licensure Activity' },
      { id: 'licensure-catalog', label: 'Campus and Program Catalog' },
      { id: 'audit', label: 'Audit Logs' },
    ],
  },
  lemu: {
    sidebar: [
      DASHBOARD_NAV_ITEM,
      { id: 'students', label: 'Students Records' },
      REPORTS_NAV_ITEM,
      MY_ACCOUNT_NAV_ITEM,
    ],
    related: [
      BOARD_EXAMS_NAV_ITEM,
      { id: 'licensure-catalog', label: 'Campus and Program Catalog' },
      { id: 'licensure-activity', label: 'Activity History' },
    ],
  },
  iqa: {
    sidebar: [
      DASHBOARD_NAV_ITEM,
      FACULTY_NAV_ITEM,
      ACCREDITATION_NAV_ITEM,
      { id: 'reports', label: 'Report' },
      { ...MY_ACCOUNT_NAV_ITEM, label: 'My Accounts' },
    ],
    related: [],
  },
};
const LICENSURE_VIEWS = {
  students: 'students', 'board-exams': 'attempts', 'licensure-catalog': 'catalog',
  reports: 'performance', 'licensure-activity': 'activity',
};

function sectionFromUrl() {
  return new URLSearchParams(window.location.search).get('section') || 'dashboard';
}

function decisionYearFromUrl() {
  const year = new URLSearchParams(window.location.search).get('review_year') || '';
  return /^\d{4}$/.test(year) && Number(year) >= 1900 && Number(year) <= 2200 ? year : '';
}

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
    </div> : <div className="scorecard-table-wrap" role="region" aria-label="Programs requiring accreditation attention" tabIndex={0}>
        <table id="accreditation-attention-table" className="scorecard-table"><thead><tr><th scope="col">Program</th><th scope="col">Academic unit or campus</th><th scope="col">Status</th></tr></thead>
          <tbody>{visibleRows.map((row) => <tr key={`${row.program_id}-${row.campus_id}`}>
            <td><strong>{row.program}</strong></td><td>{row.academic_unit}</td><td><span className="kpi-status attention">{row.status}</span></td>
          </tr>)}</tbody>
        </table>
    </div>}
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

export default function App() {
  const [view, setView] = useState('login');
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState(null);
  const [email, setEmail] = useState('');
  const [user, setUser] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [activeSection, setActiveSection] = useState(sectionFromUrl);
  const [examScope, setExamScope] = useState(null);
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
  const menuToggle = useRef(null);
  const [reportDataset, setReportDataset] = useState('accreditation');
  const recordRevision = useRecordRevision(RECORD_REVISION_API, user?.id, setUser);
  const iqaAccount = user?.role === 'iqa';
  const lemuAccount = user?.role === 'lemu';
  const { sidebar, related } = PORTAL_NAVIGATION[user?.role] ?? PORTAL_NAVIGATION.vpaa;
  const activeItem = [...sidebar, ...related].find(({ id }) => id === activeSection) ?? DASHBOARD_NAV_ITEM;
  const currentSection = activeItem.id;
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
    const title = user ? activeItem.label : view === 'forgot' ? 'Password recovery' : 'Sign in';
    document.title = title + ' | ZPPSU';
  }, [user, activeItem.label, view]);

  useEffect(() => {
    const restoreSection = () => {
      const section = sectionFromUrl();
      setActiveSection(section);
      setExamScope(null);
      if (section === 'ai-support') setDecisionYear(decisionYearFromUrl());
      setMenuExpanded(false);
      setEditingMeasure(null);
      setScorecardNotice('');
    };
    window.addEventListener('popstate', restoreSection);
    return () => window.removeEventListener('popstate', restoreSection);
  }, []);

  function navigate(section, replace = false, scope = null) {
    const url = new URL(window.location.href);
    url.searchParams.delete('view');
    if (section === 'dashboard') url.searchParams.delete('section');
    else url.searchParams.set('section', section);
    if (section === 'ai-support' && decisionYear) url.searchParams.set('review_year', decisionYear);
    else url.searchParams.delete('review_year');
    url.searchParams.delete('student_submission');
    url.hash = '';
    if (url.href !== window.location.href) window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
    if (section !== currentSection) {
      setEditingMeasure(null);
      setScorecardNotice('');
    }
    setActiveSection(section);
    setExamScope(section === 'board-exams' ? scope : null);
    setMenuExpanded(false);
    window.scrollTo(0, 0);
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
    if (!user || !['vpaa', 'iqa'].includes(user.role)) return;
    if (currentSection !== 'dashboard' && currentSection !== 'scorecards') return;
    let request;
    setOverviewError('');
    setOverviewLoading(true);
    setFacultyOverview(null);
    setFacultyEducation(null);
    const filters = new URLSearchParams();
    if (overviewYear) filters.set('year', overviewYear);
    if (overviewDepartment) filters.set('department_id', overviewDepartment);
    async function load() {
      request?.abort();
      const next = new AbortController();
      request = next;
      try {
        const response = await fetch(`${DASHBOARD_API}?${filters}`, { credentials: 'include', signal: next.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load the institutional overview.');
        if (next.signal.aborted) return;
        setOverviewError('');
        setOverview(data);
        setFacultyEducation(data.faculty_education ?? null);
        setFacultyOverview(data.faculty_overview ?? null);
      } catch (error) {
        if (!next.signal.aborted) {
          setOverview(null);
          setOverviewError(error.message || 'Could not load the institutional overview.');
        }
      } finally {
        if (!next.signal.aborted) setOverviewLoading(false);
      }
    }
    load();
    return () => request?.abort();
  }, [user, currentSection, overviewYear, overviewDepartment, overviewRetry, recordRevision]);

  function openMeasureEditor(measure = {}) {
    setScorecardNotice('');
    setEditingMeasure(measure);
  }

  function handleMeasureSaved(measure, wasEditing) {
    setEditingMeasure(null);
    setScorecardNotice(`KPI measure ${wasEditing ? 'updated' : 'added'} for ${measure.academic_year}.`);
    setOverviewRetry((value) => value + 1);
  }

  async function signIn(accountEmail, accountPassword) {
    const response = await fetch(AUTH_API, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: accountEmail, password: accountPassword }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.user) throw new Error(data?.error || 'Sign-in could not be completed.');
    setUser(data.user);
    setShowPassword(false);
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      document.getElementById('portal-page-title')?.focus({ preventScroll: true });
    });
  }

  async function handleLogin(event) {
    event.preventDefault();
    const credentials = new FormData(event.currentTarget);
    setNotice(null);
    setSubmitting(true);
    try {
      await signIn(credentials.get('email'), credentials.get('password'));
    } catch (error) {
      setNotice({ tone: 'error', text: error.message || 'Could not connect to the sign-in service.' });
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
      setDashboardYear('');
      setDashboardDepartment('');
      setScorecardsYear('');
      setEditingMeasure(null);
      setScorecardNotice('');
      setView('login');
      navigate('dashboard', true);
      setNotice({ tone: 'success', text: 'You have signed out.' });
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
    setNotice(message ? { tone: 'success', text: message } : null);
    setShowPassword(false);
  }

  if (user) {
    const cteAccount = ['cte_dean', 'cte_chair'].includes(user.role);
    const workspaceYear = currentSection === 'ai-support' ? decisionYear
      : ['reports', 'accreditation'].includes(currentSection) ? dashboardYear : '';
    const counts = overview?.counts || {};
    const accreditationAttention = overview?.accreditation_attention;
    const visibleAccreditation = showAllAccreditation ? accreditationAttention : accreditationAttention?.slice(0, LIST_PREVIEW_LIMIT);
    const departments = overview?.departments ?? [];
    const boardExam = overviewLoading || overviewError ? null : overview?.licensure_performance?.overall;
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
        ['Faculty members', metricCount(facultyTotal)],
      ] },
      { title: 'Board exams', section: 'board-exams', action: 'Open board exam records', metrics: [
        ['Taker attempts', metricCount(boardExam?.takers)],
        ['Unique students', metricCount(boardExam?.unique_students)],
        ['Passers', metricCount(boardExam?.passed)],
        ['Failed', metricCount(boardExam?.failed)],
        ['Pending', metricCount(boardExam?.pending)],
        ['Passing rate', boardExam ? passingRate(boardExam) : '—'],

      ] },
      { title: 'Accreditation', target: 'accreditation-attention-title', section: 'accreditation', action: 'Open accreditation records', metrics: [
        ['Accredited programs', metricCount(counts.accredited_programs)],
        ['Programs without current accreditation', metricCount(counts.non_accredited_programs)],
        ['Offerings requiring attention', metricCount(accreditationAttention?.length)],
      ] },
      { title: 'Institutional KPIs', target: 'institutional-performance-title', section: 'scorecards', action: 'Open KPI scorecards', metrics: [
        ['KPIs on track', overviewReady ? `${onTrack} / ${latestMeasures.size}` : '—'],
        ['KPIs below target', metricCount(priorities.length)],
      ] },
    ];
    return <div className="portal-layout">
      <a className="portal-skip-link" href="#portal-content">Skip to content</a>
      <aside className="portal-sidebar" onKeyDown={(event) => {
        if (event.key === 'Escape' && menuExpanded) {
          setMenuExpanded(false);
          menuToggle.current?.focus();
        }
      }}>
        <div className="sidebar-header">
          <div className="sidebar-brand"><img src="/zppsu-logo.png" alt="" /><div><strong>ZPPSU</strong><span>{iqaAccount ? 'IQA PORTAL' : lemuAccount ? 'LEMU PORTAL' : 'VPAA PORTAL'}</span></div></div>
          <button ref={menuToggle} type="button" className="menu-toggle" aria-expanded={menuExpanded} aria-controls="sidebar-sections" onClick={() => setMenuExpanded((expanded) => !expanded)}>
            <PortalIcon name={menuExpanded ? 'close' : 'menu'} /> Menu
          </button>
        </div>
        <div className={`sidebar-sections${menuExpanded ? ' is-expanded' : ''}`} id="sidebar-sections">
          <div className="sidebar-sections-inner">
            <nav className="sidebar-nav" aria-label={iqaAccount ? 'IQA portal sections' : lemuAccount ? 'LEMU portal sections' : 'VPAA portal sections'}>
              {sidebar.map(({ id, label }) => {
                const current = currentSection === id ? 'page' : undefined;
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
                <div className="account-meta"><strong>{user.display_name}</strong><span>{iqaAccount ? 'Institutional Quality Assurance' : lemuAccount ? 'LEMU' : 'Vice President for Academic Affairs'}</span></div>
                <span className="account-profile-action">Profile <span aria-hidden="true">↗</span></span>
              </a>
              <button type="button" className="sidebar-signout" onClick={handleLogout} disabled={signingOut}><PortalIcon name="logout" /><span>{signingOut ? 'Signing out…' : 'Log out'}</span></button>
            </div>
          </div>
        </div>
      </aside>
      <main className="portal-main" id="portal-content" tabIndex={-1}>
        {logoutError && <div className="dashboard-error logout-error" role="alert">{logoutError}</div>}
        {user.demo_data && <p className="demo-data-notice" role="status"><strong>Demo Data</strong> · Fictional faculty and examinee records. Accreditation is unverified unless documented.</p>}
        <header className="portal-topbar"><div><span className="topbar-kicker">{iqaAccount ? 'Quality assurance' : lemuAccount ? 'Licensure records' : 'Institutional records'}</span><h1 id="portal-page-title" tabIndex={-1}>{activeItem.label}</h1></div><ThemeToggle /></header>
        {currentSection === 'dashboard' && iqaAccount ? <div className="dashboard-content" aria-busy={overviewLoading}>
          <div className="overview-heading"><div><h2>University-wide records</h2><p>Faculty qualifications and program accreditation across the main and extension campuses.</p></div><YearSelect selectedYear={dashboardYear} onChange={setDashboardYear} years={overview?.years || []} /></div>
          {overviewError && <div className="dashboard-error load-error" role="alert"><span>{overviewError}</span><button type="button" className="outline-button" onClick={() => setOverviewRetry((value) => value + 1)}>Try again</button></div>}
          <div className="summary-grid iqa-summary-grid">
            <article className="summary-card"><div className="summary-top"><span>Faculty records</span><span className="summary-icon gold"><PortalIcon name="faculty" /></span></div><strong>{overviewLoading || overviewError ? '—' : formatValue(counts.faculty || 0)}</strong><small>University-wide faculty profiles</small></article>
            <article className="summary-card"><div className="summary-top"><span>Academic programs</span><span className="summary-icon blush"><PortalIcon name="programs" /></span></div><strong>{overviewLoading || overviewError ? '—' : formatValue(counts.programs || 0)}</strong><small>Programs across all campuses</small></article>
            <article className="summary-card"><div className="summary-top"><span>Current accreditations</span><span className="summary-icon lavender"><PortalIcon name="accreditation" /></span></div><strong>{overviewLoading || overviewError ? '—' : formatValue(counts.accredited_programs || 0)}</strong><small>Distinct programs across campuses</small></article>
          </div>
          <section className="scorecard-panel dashboard-shortcuts"><div className="panel-heading"><div><span className="panel-kicker">IQA RECORDS</span><h2>Maintain university quality records</h2><p>Record accreditation levels per program and campus, and maintain faculty appointment and qualification details.</p></div></div><div className="shortcut-actions"><button type="button" className="outline-button" onClick={() => navigate('accreditation')}>Open accreditation records</button><button type="button" className="outline-button" onClick={() => navigate('faculty')}>Open faculty records</button></div></section>
        </div> : currentSection === 'dashboard' && lemuAccount ? <Licensure
          key="lemu-dashboard" endpoint={LICENSURE_API} view="operations" canEdit onNavigate={navigate} recordRevision={recordRevision} /> : currentSection === 'dashboard' ? <div className="dashboard-content">
          <div className="overview-heading performance-heading">
            <div><h2>Institutional overview</h2><p>Academic records, board exam results, accreditation, and KPI performance.</p></div>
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
            <YearSelect label="Reporting year" selectedYear={draftYear} onChange={setDraftYear} years={overview?.years || []} />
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
            {dashboardDepartment && <p>{departments.find((department) => String(department.id) === dashboardDepartment)?.name || 'Selected academic unit'} · KPI scorecards cover the university.</p>}
            <div className="summary-grid">
              {summaryGroups.map(({ title, target, section, action, metrics }) => <article className="summary-card" data-section={section} key={section}>
                <h3>{target ? <a href={`#${target}`}>{title} <span aria-hidden="true">↓</span></a> : title}</h3>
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
          {overviewReady && <LicensureTrend rows={overview.licensure_performance?.annual} onOpen={() => navigate('reports')} />}
          {overviewReady && <LicensureActivity rows={overview.licensure_activity} onOpen={() => navigate('licensure-activity')} />}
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
            {overviewLoading ? <div className="managed-empty" role="status">Loading institutional scorecard…</div> : overviewError ? <div className="managed-empty">The scorecard is unavailable.</div> : scorecards.length === 0 ? <div className="empty-scorecard"><span className="empty-mark">◎</span><strong>No scorecard measures yet</strong><p>Institutional targets and actual results will appear here once KPI scorecard data is entered.</p><button type="button" className="outline-button" onClick={openScorecards}>Open KPI scorecards</button></div> : <div className="scorecard-table-wrap" role="region" aria-label="Target vs. actual performance" tabIndex={0}><table id="dashboard-scorecard-table" className="scorecard-table"><thead><tr><th>INDICATOR</th><th>TARGET</th><th>ACTUAL</th><th>PROGRESS TO TARGET</th></tr></thead><tbody>{dashboardScorecards.map((item) => {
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
          <div className="managed-scorecards"><div className="managed-heading"><strong>{scorecardsYear ? `Measures for ${scorecardsYear}` : 'Current measures'}</strong><span>{overviewLoading ? 'Loading…' : overviewError ? 'Unavailable' : `${visibleScorecards.length} of ${scorecards.length} shown`}</span>{!overviewLoading && !overviewError && scorecards.length > LIST_PREVIEW_LIMIT && <button type="button" className="outline-button" aria-expanded={showAllScorecards} onClick={() => setShowAllScorecards((showing) => !showing)}>{showAllScorecards ? 'Show less' : `See more (${scorecards.length - visibleScorecards.length} remaining)`}</button>}<YearSelect selectedYear={scorecardsYear} years={overview?.scorecard_years || []} onChange={(year) => { setShowAllScorecards(false); setScorecardsYear(year); }} /></div>
            {overviewLoading ? <div className="managed-empty" role="status">Loading KPI scorecards…</div> : overviewError ? <div className="managed-empty" role="alert">{overviewError} <button type="button" className="outline-button" onClick={() => setOverviewRetry((value) => value + 1)}>Try again</button></div> : scorecards.length === 0 ? <div className="managed-empty">{scorecardsYear ? `No institutional measures for ${scorecardsYear}.` : 'No institutional measures have been added yet.'}</div> : <div className="scorecard-table-wrap" role="region" aria-label="Institutional measures" tabIndex={0}><table className="scorecard-table"><thead><tr><th>INDICATOR</th><th>ACADEMIC YEAR</th><th>TARGET</th><th>ACTUAL</th>{user.role === 'vpaa' && <th>ACTIONS</th>}</tr></thead><tbody>{visibleScorecards.map((item) => <tr key={item.id}><td><strong>{item.indicator}</strong><small>{item.strategic_area}</small></td><td>{item.academic_year}</td><td>{formatValue(item.target_value)} {item.unit}</td><td>{item.actual_value === null ? <span className="awaiting-data">Awaiting data</span> : `${formatValue(item.actual_value)} ${item.unit}`}</td>{user.role === 'vpaa' && <td><button type="button" className="outline-button" aria-label={`Edit ${item.indicator}, ${item.academic_year}`} onClick={() => openMeasureEditor(item)}>Edit</button></td>}</tr>)}</tbody></table></div>}
          </div>
        </div> : currentSection === MY_ACCOUNT_NAV_ITEM.id ? <MyAccount key={user.id} endpoint={ACCOUNT_API}
          photoEndpoint={ACCOUNT_PHOTO_API} onPhotoSaved={updateAccountPhoto} /> : !iqaAccount && LICENSURE_VIEWS[currentSection] ? <Licensure key={currentSection}
          endpoint={LICENSURE_API} view={LICENSURE_VIEWS[currentSection]} canEdit={lemuAccount} onNavigate={navigate} recordRevision={recordRevision}
          initialFilters={lemuAccount && currentSection === 'board-exams' ? examScope ?? {}
            : user.role === 'vpaa' && ['board-exams', 'reports'].includes(currentSection)
              ? { exam_year: dashboardYear, department_id: dashboardDepartment } : {}} /> : ['faculty', 'accreditation'].includes(currentSection)
          ? <AnnualRecords key={currentSection} endpoint={WORKSPACE_API} documentEndpoint={ACCREDITATION_DOCUMENT_API}
            dataset={currentSection} canEdit={iqaAccount} selectedYear={currentSection === 'faculty' && dashboardYear
              ? dashboardYear + '-' + (Number(dashboardYear) + 1) : dashboardYear}
            department={dashboardDepartment} recordRevision={recordRevision} />
          : currentSection === 'quality-reports' || iqaAccount && currentSection === 'reports' ? <>
            <div className="licensure-actions quality-report-tabs" role="group" aria-label="Quality report">
              {[['faculty', 'Faculty report'], ['accreditation', 'Accreditation report']].map(([key, label]) =>
                <button type="button" key={key} aria-pressed={reportDataset === key}
                  className={reportDataset === key ? 'submit-button' : 'outline-button'} onClick={() => setReportDataset(key)}>{label}</button>)}
            </div>
            <AnnualRecords key={reportDataset} endpoint={WORKSPACE_API} documentEndpoint={ACCREDITATION_DOCUMENT_API}
              dataset={reportDataset} reports recordRevision={recordRevision} />
          </> : <Workspace
          key={currentSection}
          section={currentSection}

          recordRevision={recordRevision}
          selectedYear={workspaceYear}

          reviewerId={user.id}
          onDecisionYearChange={changeDecisionYear}
          onNavigate={navigate}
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
            <p className="brand-title">Institutional<br />Monitoring System</p>
            <p>Faculty, accreditation, licensure, and university performance records.</p>
          </div>
          <div className="brand-foot"><span className="seal-dot" /> ZAMBOANGA CITY, PHILIPPINES</div>
        </div>
      </aside>

      <div className="form-panel">
        <div className="access-toolbar">
          <div className="mobile-brand"><img src="/zppsu-logo.png" alt="" /><div><strong>ZPPSU</strong><span>Monitoring System</span></div></div>
          <ThemeToggle />
        </div>
        <div className="form-wrap">
          <div className="form-heading">
            <h1>{view === 'login' ? 'Sign in to your account' : 'Reset your password'}</h1>
            <p>{view === 'login' ? 'Enter your university credentials to continue.' : 'Use the email you sign in with to request a six-digit code.'}</p>
          </div>

          {notice && <div className={`notice ${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}>
            <PortalIcon name={notice.tone === 'error' ? 'alert' : 'check'} />{notice.text}
          </div>}

          {checkingSession ? <p className="managed-empty" role="status">Checking your session…</p> : view === 'login' ? <form id="sign-in-form" className="auth-form" onSubmit={handleLogin}>
            <div className="form-field">
              <label htmlFor="email">University email</label>
              <div className="input-wrap"><span className="field-icon"><PortalIcon name="email" /></span><input id="email" name="email" type="email" autoComplete="username" placeholder="name@zppsu.edu.ph" required defaultValue={email} onChange={(event) => setEmail(event.target.value)} /></div>
            </div>
            <div className="form-field">
              <div className="label-row">
                <label htmlFor="password">Password</label>
                <button className="text-button" type="button" disabled={submitting} onClick={(event) => {
                  setEmail(new FormData(event.currentTarget.form).get('email'));
                  changeAccessView('forgot');
                }}>Forgot password?</button>
              </div>
              <div className="input-wrap"><span className="field-icon"><PortalIcon name="lock" /></span><input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" required /><button className="show-password" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? 'HIDE' : 'SHOW'}</button></div>
            </div>
            <button className="submit-button" type="submit" disabled={submitting}>{submitting ? 'Signing in…' : 'Sign in'}</button>
          </form> : <PasswordRecovery api={PASSWORD_RESET_API} email={email}
            onEmailChange={setEmail} onBack={() => changeAccessView('login')} onSignIn={signIn} />}

        </div>
        <footer className="copyright">© {new Date().getFullYear()} Zamboanga Peninsula Polytechnic State University</footer>
      </div>
    </section>
  </main>;
}
