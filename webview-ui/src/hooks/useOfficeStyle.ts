import { useSyncExternalStore } from 'react';

import { getOfficeStyle, type OfficeStyle, subscribeOfficeStyle } from '../officeStyle.js';

/** The office style this browser chose, re-rendering when Settings flips it (Q12). */
export function useOfficeStyle(): OfficeStyle {
  return useSyncExternalStore(subscribeOfficeStyle, getOfficeStyle);
}
