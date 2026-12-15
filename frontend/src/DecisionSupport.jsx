import { useId, useState } from 'react';

const destinations = {
  'student-requests': 'Open VP Student Requests',
  faculty: 'Open Faculty Records',
  assignments: 'Open KPI Assignments',
  accreditation: 'Open IQA Accreditation',
};

const chartLabels = {
  'student-submissions': ['Student requests', 'pending review', 'college requests'],
  'faculty-qualifications': ['Faculty qualifications', 'without a documented qualification', 'faculty profiles'],
  'kpi-requests': ['Board exam requests', 'open', 'requests'],
  accreditation: ['Accreditation', 'without a qualifying accreditation record', 'campus offerings'],
};

const ruleStates = {
  attention: 'Needs follow-up',
  'no-data': 'No source records',
  clear: 'No issues flagged',
};
const reviewOrder = { pending: 0, reviewed: 1, clear: 2, 'no-data': 3 };

const reviewSignature = (rule) => JSON.stringify([
  rule.state, rule.affected_count, rule.total_count, rule.finding,
  rule.records?.map(({ id }) => id),
]);

function readReviews(storageKey) {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey)) || {};
  } catch {
    return {};
  }
}

function DecisionChart({ rules, year }) {
  const headingId = useId();
  const scopes = rules.map((rule) => rule.scope).filter(Boolean);
  return (
    <section className="insight-card decision-chart" aria-labelledby={headingId}>
      <h3 id={headingId}>Records that need attention</h3>
      <p>{year ? `Reporting year ${year}` : 'All years'}. Each bar uses the records in scope for its check.</p>
      <ul className="decision-chart-rows">
        {rules.filter((rule) => chartLabels[rule.id]).map((rule) => {
          const [label, flagged, unit] = chartLabels[rule.id];
          const flagLabel = year && rule.id === 'faculty-qualifications'
            ? `without a qualification recorded as completed by ${year}`
            : flagged;
          const total = rule.total_count;
          const affected = rule.affected_count;
          const overdue = rule.overdue_count || 0;
          return (
            <li key={rule.id} className="decision-chart-row">
              <strong>{label}</strong>
              {total > 0 ? (
                <>
                  <div className="decision-chart-track" aria-hidden="true">
                    <span className="decision-chart-overdue" style={{ width: `${100 * overdue / total}%` }} />
                    <span className="decision-chart-flagged" style={{ width: `${100 * (affected - overdue) / total}%` }} />
                  </div>
                  <span className="decision-chart-count">{affected.toLocaleString()} of {total.toLocaleString()} {unit} {flagLabel}{overdue > 0 && ` · ${overdue.toLocaleString()} overdue`}</span>
                </>
              ) : <span className="decision-chart-count">{year ? `No records for ${year}` : 'No source records'}</span>}
            </li>
          );
        })}
      </ul>
      {scopes.length > 0 && (
        <details className="decision-records">
          <summary>How records are selected</summary>
          <ul>{scopes.map((scope) => <li key={scope}>{scope}</li>)}</ul>
        </details>
      )}
    </section>
  );
}

function RuleCard({ rule, reviewed, onReview, onNavigate }) {
  const headingId = useId();
  const state = ruleStates[rule.state];
  const records = rule.records || [];
  const destination = destinations[rule.destination];
  return (
    <article className="insight-card decision-rule" aria-labelledby={headingId}>
      <div className="decision-rule-heading">
        <h4 id={headingId}>{rule.title}</h4>
        {state && <span className="decision-state" data-state={rule.state}>{state}</span>}
      </div>
      <p>{rule.finding}</p>
      {rule.state === 'attention' && <p><strong>Next step</strong> {rule.action}</p>}
      {records.length > 0 && (
        <details className="decision-records">
          <summary>View {records.length === rule.affected_count ? 'flagged records' : `first ${records.length} of ${rule.affected_count.toLocaleString()} flagged records`}</summary>
          <ul>
            {records.map(({ id, label, detail }) => (
              <li key={id}>
                {rule.destination === 'student-requests' ? (
                  <button type="button" className="panel-link" onClick={() => onNavigate(rule.destination, { submissionId: id })}>
                    {label}
                  </button>
                ) : <strong>{label}</strong>}
                {detail && <span>{detail}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="decision-rule-actions">
        {destination && (
          <button type="button" className="outline-button" onClick={() => onNavigate(rule.destination)}>
            {destination} <span aria-hidden="true">→</span>
          </button>
        )}
        {onReview && (
          <label className="decision-review-check">
            <input type="checkbox" aria-label={`Mark ${rule.title} as reviewed`} checked={reviewed} onChange={(event) => onReview(event.target.checked)} />
            Mark as reviewed
          </label>
        )}
      </div>
    </article>
  );
}

export default function DecisionSupport({ drafts, notice, year, reviewerId, onNavigate, children }) {
  const storageKey = `zppsu.decision-reviews.${reviewerId}.${year || 'all'}`;
  const [reviews, setReviews] = useState(() => readReviews(storageKey));
  const [filter, setFilter] = useState('all');
  const rules = drafts.map((rule) => ({ ...rule, id: rule.id || rule.title }));
  const status = (rule) => {
    if (rule.state !== 'attention') return rule.state;
    return reviews[rule.id] === reviewSignature(rule) ? 'reviewed' : 'pending';
  };
  const counts = { pending: 0, reviewed: 0, clear: 0, 'no-data': 0 };
  for (const rule of rules) counts[status(rule)] += 1;
  const visibleRules = rules
    .filter((rule) => filter === 'all' || status(rule) === 'pending')
    .sort((left, right) => reviewOrder[status(left)] - reviewOrder[status(right)]);

  function markReviewed(rule, checked) {
    const next = { ...reviews };
    if (checked) next[rule.id] = reviewSignature(rule);
    else delete next[rule.id];
    setReviews(next);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Keep the current review marks available when browser storage is disabled.
    }
  }

  return (
    <div className="decision-support">
      <DecisionChart rules={rules} year={year} />
      {children}
      <section aria-labelledby="decision-queue-title">
        <div className="decision-queue-heading">
          <div>
            <h3 id="decision-queue-title">Review queue</h3>
            <p>Review marks stay in this browser tab for the selected year.</p>
          </div>
          <label className="year-filter decision-filter">
            <span>Show</span>
            <select value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="all">All checks</option>
              <option value="pending">To review</option>
            </select>
          </label>
        </div>
        <dl className="decision-summary" aria-label="Review progress" aria-live="polite">
          <div><dt>To review</dt><dd>{counts.pending}</dd></div>
          <div><dt>Reviewed</dt><dd>{counts.reviewed}</dd></div>
          <div><dt>Clear</dt><dd>{counts.clear}</dd></div>
        </dl>
        <div className="decision-rules">
          {visibleRules.map((rule) => (
            <RuleCard
              key={rule.id}
              rule={rule}
              reviewed={status(rule) === 'reviewed'}
              onReview={rule.state === 'attention' ? (checked) => markReviewed(rule, checked) : null}
              onNavigate={onNavigate}
            />
          ))}
          {visibleRules.length === 0 && (
            <p className="managed-empty" role="status">{rules.length ? 'No checks are waiting for review for this period.' : 'No checks are available for this period.'}</p>
          )}
        </div>
      </section>
      {notice && <p className="review-notice">{notice}</p>}
    </div>
  );
}
