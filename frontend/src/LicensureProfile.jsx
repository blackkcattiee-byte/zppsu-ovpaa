import { useEffect, useRef, useState } from 'react';

function encodeFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export default function LicensureProfile({ endpoint, row, canEdit, onClose, onSaved, onEditStudent, onEditOutcome, recordRevision }) {
  const dialog = useRef(null);
  const [profile, setProfile] = useState(null);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploadType, setUploadType] = useState('');

  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    return () => modal.close();
  }, []);

  useEffect(() => {
    const request = new AbortController();
    fetch(endpoint + '?view=profile&attempt_id=' + row.id, { credentials: 'include', signal: request.signal })
      .then(async (response) => {
        const data = await response.json();
        if (response.status === 404 && !request.signal.aborted) { onClose(); return null; }
        if (!response.ok) throw new Error(data.error || 'Could not load this profile.');
        return data;
      })
      .then((data) => { if (data && !request.signal.aborted) setProfile(data); })
      .catch((error) => { if (!request.signal.aborted) setNotice({ error: true, text: error.message }); });
    return () => request.abort();
  }, [endpoint, row.id, revision, recordRevision]);

  async function addAttachment(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const file = values.get('file');
    setSaving(true);
    setNotice(null);
    try {
      const upload = { mode: uploadType, attempt_id: row.id, title: values.get('title'), source_url: values.get('source_url') };
      if (file?.size) {
        if (file.size > 5 * 1024 * 1024) throw new Error('Choose a file of 5 MB or smaller.');
        if (upload.source_url) throw new Error('Choose either an evidence link or a file.');
        upload.file_name = file.name;
        upload.file_base64 = await encodeFile(file);
      }
      const response = await fetch(endpoint, { method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(upload) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save the attachment.');
      setUploadType('');
      setNotice({ text: 'Attachment saved.' });
      setRevision((value) => value + 1);
      onSaved();
    } catch (error) {
      setNotice({ error: true, text: error.message });
    } finally {
      setSaving(false);
    }
  }

  const record = profile?.record ?? row;
  const photo = profile?.attachments.find((attachment) => attachment.kind === 'photo');
  const evidence = profile?.attachments.filter((attachment) => attachment.kind === 'evidence') ?? [];
  const attachmentUrl = (id) => endpoint + '?view=attachment&id=' + id;
  return <dialog className="licensure-profile-modal" ref={dialog} onCancel={(event) => { event.preventDefault(); onClose(); }}
    aria-labelledby="licensure-profile-heading">
    <div className="panel-heading">
      <div><h2 id="licensure-profile-heading">{record.full_name}</h2><p>{record.program} · {record.schedule}</p></div>
      <button type="button" className="outline-button" onClick={onClose}>Close</button>
    </div>
    <div className="licensure-profile-content">
      <div className="licensure-profile-meta">
        {photo && <img src={attachmentUrl(photo.id) + '&v=' + encodeURIComponent(photo.created_at)} alt="" />}
        <dl>{[
          ['Student ID', record.student_number], ['Student email', record.student_email],
          ['Examinee number', record.examinee_number || 'Needs verification'],
          ['Enrollment year', record.enrollment_year], ['Graduation year', record.graduation_year],
          ['Attempts recorded', record.attempt_count],
        ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>
      </div>
      <h3>Supporting evidence</h3>
      {!profile && !notice && <p role="status">Loading attachments…</p>}
      {profile && evidence.length === 0 && <p>No supporting evidence attached.</p>}
      {evidence.length > 0 && <ul>{evidence.map((item) => <li key={item.id}>
        {item.source_url || item.file_name ? <a href={item.source_url || attachmentUrl(item.id)} target="_blank" rel="noopener noreferrer">
          {item.title}
        </a> : item.title}
      </li>)}</ul>}
      {canEdit && <div className="licensure-actions">
        <button type="button" className="outline-button" disabled={saving} onClick={() => onEditStudent(record)}>Edit student</button>
        <button type="button" className="outline-button" disabled={saving} onClick={() => onEditOutcome(record)}>Edit outcome</button>
        <button type="button" className="outline-button" disabled={saving} onClick={() => setUploadType('photo')}>Upload photo</button>
        <button type="button" className="outline-button" disabled={saving} onClick={() => setUploadType('evidence')}>Add evidence</button>
      </div>}
      {notice && <p role={notice.error ? 'alert' : 'status'} className={notice.error ? 'dashboard-error' : 'scorecard-message'}>{notice.text}</p>}
      {uploadType && <form key={uploadType} className="workspace-form" onSubmit={addAttachment}>
        <fieldset disabled={saving} className="workspace-fields">
          {uploadType === 'evidence' && <>
            <label>Evidence title <input name="title" maxLength={180} required /></label>
            <label>Evidence link <input name="source_url" type="url" maxLength={2048} /></label>
          </>}
          <label>{uploadType === 'photo' ? 'Student photo' : 'Evidence file'}
            <input name="file" type="file" accept={uploadType === 'photo' ? 'image/jpeg,image/png,image/webp' : undefined} required={uploadType === 'photo'} />
          </label>
          <div className="licensure-actions"><button type="submit" className="submit-button">{saving ? 'Saving…' : 'Save attachment'}</button>
            <button type="button" className="outline-button" onClick={() => setUploadType('')}>Cancel</button></div>
        </fieldset>
      </form>}
    </div>
  </dialog>;
}
