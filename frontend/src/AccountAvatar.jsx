import { useState } from 'react';

export default function AccountAvatar({ name, src, className = '', onLoad, onError }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const initial = Array.from(name?.trim() || '?')[0].toLocaleUpperCase();

  return <span className={`account-avatar ${className}`} aria-hidden="true">
    {src && failedSrc !== src ? <img key={src} src={src} alt="" onLoad={onLoad} onError={() => {
      setFailedSrc(src);
      onError?.();
    }} /> : initial}
  </span>;
}
