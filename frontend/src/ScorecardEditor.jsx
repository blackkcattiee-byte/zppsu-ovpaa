import { useState } from 'react';

export default function ScorecardEditor({ api, measure, selectedYear, onCancel, onSaved }) {
  const [fields, setFields] = useState({
    indicator: measure.indicator ?? '',
    strategic_area: measure.strategic_area ?? '',
    academic_year: measure.academic_year ?? selectedYear,
    unit: measure.unit ?? '%',
    target_value: measure.target_value ?? '',
    actual_value: measure.actual_value ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const editing = measure.id != null;

  function updateField(event) {
    const { name, value } = event.target;
    setFields((current) => ({ ...current, [name]: value }));
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = editing
        ? { ...fields, id: measure.id, expected_updated_at: measure.updated_at }
        : fields;
      const response = await fetch(api, {
        method: editing ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok || !result.scorecard) throw new Error(result.error || 'Could not save this measure.');
      onSaved(result.scorecard, editing);
    } catch (reason) {
      setError(reason.message || 'Could not save this measure.');
    } finally {
      setSaving(false);
    }
  }

  return <form aria-labelledby="scorecard-editor-title" className="workspace-form scorecard-editor" onSubmit={save}>
    <div className="workspace-form-heading">
      <h3 id="scorecard-editor-title">{editing ? 'Edit KPI measure' : 'Add KPI measure'}</h3>
      <span>Fields marked * are required.</span>
    </div>
    {error && <div className="dashboard-error" role="alert">{error}</div>}
    <div className="workspace-fields">
      <label>Indicator *
        <input name="indicator" value={fields.indicator} onChange={updateField} maxLength={200} required autoFocus />
      </label>
      <label>Strategic area
        <input name="strategic_area" value={fields.strategic_area} onChange={updateField} maxLength={120} placeholder="Institutional Performance" />
      </label>
      <label>Academic year *
        <input name="academic_year" value={fields.academic_year} onChange={updateField} maxLength={20} placeholder="2026 or 2025–2026" required />
      </label>
      <label>Target *
        <input name="target_value" value={fields.target_value} onChange={updateField} type="number" min="0" max="999999999999.99" step="0.01" required />
      </label>
      <label>Actual
        <input name="actual_value" value={fields.actual_value} onChange={updateField} type="number" min="0" max="999999999999.99" step="0.01" placeholder="Awaiting data" />
      </label>
      <label>Unit
        <input name="unit" value={fields.unit} onChange={updateField} maxLength={40} placeholder="%" />
      </label>
    </div>
    <div className="scorecard-editor-actions">
      <button type="submit" className="submit-button" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Save measure'}</button>
      <button type="button" className="outline-button" onClick={onCancel} disabled={saving}>Cancel</button>
    </div>
  </form>;
}
