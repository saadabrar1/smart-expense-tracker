import { describeWarning, type Warning } from '@smart-expense/engine';
import { styleFor } from './ui/categories';
import { pkr } from './ui/theme';

/** Short headline for a warning. Today and Insights show the same words. */
export function warningTitle(w: Warning): string {
  switch (w.type) {
    case 'category-spike': return `${styleFor(w.category).short} spending is up`;
    case 'pace-up': return 'Spending faster than usual';
    case 'runs-out-before-payday': return 'Money may run out before payday';
    case 'low-runway': return `About ${w.days} day${w.days === 1 ? '' : 's'} of money left`;
    case 'over-today': return 'A big spending day';
  }
}

/**
 * One-line support text under the headline. The engine's "usual week" for a category spike is the
 * weekly average of the three weeks *before* the last 7 days, so say that.
 */
export function warningDetail(w: Warning): string {
  if (w.type === 'category-spike') return `${pkr(w.last7)} in the last 7 days, usually about ${pkr(w.typicalWeek)} a week`;
  return describeWarning(w);
}
