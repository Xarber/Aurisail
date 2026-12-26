// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react';
export function useMotionAllowed(reduced: boolean, owner: Document = document) {
  const [allowed, set] = useState(false);
  useEffect(() => {
    const rule = matchMedia('(prefers-reduced-motion: reduce)');
    const refresh = () => set(!reduced && !rule.matches && !owner.hidden);
    refresh();
    rule.addEventListener('change', refresh);
    owner.addEventListener('visibilitychange', refresh);
    return () => {
      rule.removeEventListener('change', refresh);
      owner.removeEventListener('visibilitychange', refresh);
    };
  }, [owner, reduced]);
  return !reduced && allowed;
}
