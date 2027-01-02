const paths = {
  dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  faculty: 'm2 9 10-5 10 5-10 5L2 9Z M6 11v5c3 3 9 3 12 0v-5 M22 9v7',
  'board-exams': 'M8 3H5a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1h-3 M8 2h8v4H8z m0 10 2 2 5-5 M8 17h8',
  accreditation: 'm12 2 8 3v6c0 5-3.5 8-8 11-4.5-3-8-6-8-11V5l8-3Z m-3 10 2 2 4-4',
  scorecards: 'M3 12h5l3-7 3 14 3-7h4',
  students: 'M4 3h16v18H4z M15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z M7 18a5 5 0 0 1 10 0',
  'licensure-catalog': 'M3 7h8l2 2h8v11H3z M3 7V4h7l2 3h7v2',
  'licensure-activity': 'M3 12a9 9 0 1 1 3 6.7 M3 5v7h7 M12 7v5l3 2',
  'my-account': 'M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20Z M15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z M5.5 19a7 7 0 0 1 13 0',
  'student-requests': 'M11 21H5V3h14v10 M8 7h8 M8 11h8 M8 15h3 M17 16v6 M14 19h6',
  'ai-support': 'M12 2c0 6-4 10-10 10 6 0 10 4 10 10 0-6 4-10 10-10-6 0-10-4-10-10Z',
  reports: 'M3 3v18h18 M8 16v-4 M13 16V8 M18 16V5',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z M22 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8',
  audit: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M12 7v5l3 2',
  logout: 'M10 4H4v16h6 M9 12h11 m-4-4 4 4-4 4',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  close: 'm6 6 12 12 M18 6 6 18',
  email: 'M3 5h18v14H3z m0 1 9 7 9-7',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
  check: 'm5 12 4 4L19 6',
  programs: 'M12 6C9 3 5 3 2 4v15c4-1 7-1 10 2 3-3 6-3 10-2V4c-3-1-7-1-10 2Z M12 6v15',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z M12 2v2 M12 20v2 M4.93 4.93l1.42 1.42 m11.3 11.3 1.42 1.42 M2 12h2 m16 0h2 M4.93 19.07l1.42-1.42 m11.3-11.3 1.42-1.42',
  moon: 'M20.99 13.13A9 9 0 0 1 10.87 3.01a9 9 0 1 0 10.12 10.12Z',
  edit: 'm13.5 6.5 4 4 M4 20l4.5-1 11-11a2.83 2.83 0 0 0-4-4l-11 11L4 20Z',
  delete: 'M3 6h18 M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2 M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14 M10 10v7 M14 10v7',
  sort: 'm8 9 4-4 4 4 m-8 6 4 4 4-4',
  'sort-up': 'm8 14 4-4 4 4',
  'sort-down': 'm8 10 4 4 4-4',
  alert: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M12 8v4 m0 4h.01',
};

export default function PortalIcon({ name, className }) {
  return <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true" focusable="false">
    <path d={paths[name === 'quality-reports' ? 'reports' : name]} />
  </svg>;
}
