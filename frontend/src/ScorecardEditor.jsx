import { useId, useState } from 'react';

const DEFAULT_AREA = 'Institutional Performance';
const PRESET_INDICATORS = [
  'Accredited Program Ratio',
  'Overall Licensure & Competency Assessment Performance',
  'Faculty with Master’s / Doctoral Degrees',
  'Graduation Rate',
  'Publications per Regular Faculty',
  'Plan Execution Rate',
];

function ScorecardChoice({ name, label, value, options, onChange, maxLength, required = false, autoFocus = false }) {
  const id = useId();
  const [custom, setCustom] = useState(false);

  return <div className="scorecard-choice">
    <label htmlFor={id}>{label}{required ? ' *' : ''}</label>
    <select id={id} autoFocus={autoFocus} required={required} value={custom ? 'custom' : value && ('option:' + value)}
      onChange={(event) => {
        const choice = event.target.value;
        setCustom(choice === 'custom');
        onChange(name, choice === 'custom' ? '' : choice.slice('option:'.length));
      }}>
      <option value="" disabled>Choose {label.toLowerCase()}</option>
      {options.map((option) => <option key={option} value={'option:' + option}>{option}</option>)}
      <option value="custom">Enter a custom value…</option>
    </select>
    {custom && <input aria-label={'Custom ' + label.toLowerCase()} value={value} onChange={(event) => onChange(name, event.target.value)} maxLength={maxLength} required />}
  </div>;
}

export default function ScorecardEditor({ api, measure, records, selectedYear, onCancel, onSaved }) {
  const currentYear = new Date().getFullYear();
  const defaultYear = selectedYear || String(currentYear);
  const [fields, setFields] = useState({
    indicator: measure.indicator ?? '',
    strategic_area: measure.strategic_area ?? DEFAULT_AREA,
    academic_year: measure.academic_year ?? defaultYear,
    unit: measure.unit ?? '%',
    target_value: measure.target_value ?? '',
    actual_value: measure.actual_value ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const editing = measure.id != null;

  const years = Array.from({ length: 6 }, (_, offset) => currentYear - offset)
    .flatMap((year) => [String(year), year + '–' + (year + 1)]);
  const choices = (field, presets) => [...new Set([...presets, measure[field], ...records.map((record) => record[field])].filter(Boolean))];

  function setField(name, value) {
    setFields((current) => ({ ...current, [name]: value }));
  }

  function updateField(event) {
    setField(event.target.name, event.target.value);
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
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
      <ScorecardChoice name="indicator" label="Indicator" value={fields.indicator} options={choices('indicator', PRESET_INDICATORS)} onChange={setField} maxLength={200} required autoFocus />
      <ScorecardChoice name="strategic_area" label="Strategic area" value={fields.strategic_area} options={choices('strategic_area', [DEFAULT_AREA, 'Instruction', 'Research', 'Extension'])} onChange={setField} maxLength={120} />
      <ScorecardChoice name="academic_year" label="Academic year" value={fields.academic_year} options={choices('academic_year', [...years, defaultYear])} onChange={setField} maxLength={20} required />
      <label>Target *
        <input name="target_value" value={fields.target_value} onChange={updateField} type="number" min="0" max="999999999999.99" step="0.01" required />
      </label>
      <label>Actual
        <input name="actual_value" value={fields.actual_value} onChange={updateField} type="number" min="0" max="999999999999.99" step="0.01" placeholder="Awaiting data" />
      </label>
      <ScorecardChoice name="unit" label="Unit" value={fields.unit} options={choices('unit', ['%', 'students', 'programs', 'faculty members', 'publications', 'points', 'ratio'])} onChange={setField} maxLength={40} />
    </div>
    <div className="scorecard-editor-actions">
      <button type="submit" className="submit-button" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Save measure'}</button>
      <button type="button" className="outline-button" onClick={onCancel} disabled={saving}>Cancel</button>
    </div>
  </form>;
}
