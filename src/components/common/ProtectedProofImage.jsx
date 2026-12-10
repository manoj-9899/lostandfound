import { useEffect, useState } from 'react';
import { api } from '../../services/api';

/**
 * Loads private claim proof images using the authenticated Bearer token
 * so confidential ownership evidence is never served on public URLs.
 */
export default function ProtectedProofImage({ claimId, alt = 'Private ownership proof' }) {
  const [objectUrl, setObjectUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl = '';

    api.claims
      .fetchProofImageBlob(claimId)
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [claimId]);

  if (failed) {
    return (
      <p className="text-xs text-slate-500">
        Proof image unavailable for this session.
      </p>
    );
  }

  if (!objectUrl) {
    return (
      <div
        role="status"
        aria-label="Loading ownership proof"
        className="ll-skeleton h-32 w-48 rounded-lg border border-slate-200"
      />
    );
  }

  return (
    <img
      src={objectUrl}
      alt={alt}
      className="ll-fade-in max-h-48 rounded-lg border border-slate-200 object-contain bg-slate-50"
    />
  );
}
