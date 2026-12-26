// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react';
export function useMotionAllowed(reduced: boolean) {
  const [allowed, set] = useState(false);
  useEffect(() => {
    const rule = matchMedia('(prefers-reduced-motion: reduce)');
    const refresh = () => set(!reduced && !rule.matches && !document.hidden);
    refresh();
    rule.addEventListener('change', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      rule.removeEventListener('change', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [reduced]);
  return !reduced && allowed;
}
