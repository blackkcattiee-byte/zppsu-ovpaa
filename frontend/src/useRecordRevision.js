import { useEffect, useState } from 'react';

export default function useRecordRevision(endpoint, accountId, setUser) {
  const [revision, setRevision] = useState(null);

  useEffect(() => {
    setRevision(null);
    if (!accountId) return undefined;
    let request;
    async function check() {
      if (document.hidden || request) return;
      const active = new AbortController();
      request = active;
      try {
        const response = await fetch(endpoint, { credentials: 'include', cache: 'no-store', signal: active.signal });
        if (response.status === 401 && !active.signal.aborted) setUser(null);
        if (!response.ok) return;
        const result = await response.json();
        if (!active.signal.aborted) setRevision(result.revision);
      } catch {
        // The next visible check can recover a temporary network failure.
      } finally {
        request = null;
      }
    }
    check();
    const timer = window.setInterval(check, 5000);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      request?.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [endpoint, accountId, setUser]);

  return revision;
}
