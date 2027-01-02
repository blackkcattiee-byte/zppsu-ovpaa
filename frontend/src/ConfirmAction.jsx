import { useEffect, useId, useRef, useState } from 'react';

export default function useConfirmAction() {
  const [request, setRequest] = useState(null);
  const dialog = useRef(null);
  const cancel = useRef(null);
  const resolveRequest = useRef(null);
  const title = useId();
  const description = useId();

  useEffect(() => {
    if (!request) return;
    dialog.current.returnValue = '';
    dialog.current.showModal();
    cancel.current.focus();
  }, [request]);

  useEffect(() => () => resolveRequest.current?.(false), []);

  function confirm(options) {
    if (resolveRequest.current) return Promise.resolve(false);
    return new Promise((resolve) => {
      resolveRequest.current = resolve;
      setRequest(options);
    });
  }

  const confirmation = <dialog ref={dialog} className="confirm-dialog" aria-labelledby={title} aria-describedby={description}
    onClose={() => {
      resolveRequest.current?.(dialog.current.returnValue === 'confirm');
      resolveRequest.current = null;
    }}>
    {request && <form method="dialog">
      <h2 id={title}>{request.title}</h2>
      <p id={description}>{request.description}</p>
      <div className="confirm-actions">
        <button type="submit" value="cancel" className="outline-button" ref={cancel}>Cancel</button>
        <button type="submit" value="confirm" className={`submit-button${request.danger ? ' danger-button' : ''}`}>{request.action}</button>
      </div>
    </form>}
  </dialog>;

  return [confirm, confirmation];
}
