import type { Category } from '@smart-expense/engine';

import { CATEGORY_GLYPHS as G } from './categoryGlyphs';

/**
 * A category's icon. Spending categories use the supplied filled glyphs (categoryGlyphs.ts);
 * categories the set doesn't cover (Loans, Fees, Income, Transfers) use a 24×24 stroke icon.
 */
export interface CategoryIcon { d: string; box: string; filled: boolean }

const filled = (g: { d: string; box: string }): CategoryIcon => ({ d: g.d, box: g.box, filled: true });
const stroke = (d: string): CategoryIcon => ({ d, box: '0 0 24 24', filled: false });

export interface CategoryStyle {
  /** The one display name used on every screen (the stored category keeps its full name). */
  short: string;
  icon: CategoryIcon;
  /** Glyph colour and tile colour, both from the supplied icon set. */
  fg: string;
  bg: string;
}

const from = (short: string, g: (typeof G)[keyof typeof G]): CategoryStyle => ({ short, icon: filled(g), fg: g.fill, bg: g.tile });

export const CATEGORY_STYLE: Record<Category, CategoryStyle> = {
  'Food & Dining': from('Food', G.food),
  'Groceries': from('Groceries', G.groceries),
  'Clothing': from('Clothing', G.clothing),
  'Transport': from('Transport', G.transport),
  'Fuel': from('Fuel', G.fuel),
  'Bills & Utilities': from('Bills', G.bills),
  'Mobile & Internet': from('Mobile', G.mobile),
  'Shopping': from('Shopping', G.shopping),
  'Health': from('Health', G.health),
  'Education': from('Education', G.education),
  'Entertainment': from('Entertainment', G.entertainment),
  'Rent': from('Rent', G.rent),
  'Cash Withdrawal': from('Cash', G.cash),
  // Bank building / receipt with a percent sign.
  'Loans & EMI': { short: 'Loans', icon: stroke('M3 9.5 12 4l9 5.5M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18'), fg: '#3B4A9C', bg: '#E8EBFA' },
  'Bank Charges': { short: 'Fees', icon: stroke('M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 15l6-6M9.5 9.5h.01M14.5 14.5h.01'), fg: '#9C2A1F', bg: '#FCE8E5' },
  'Other': from('Other', G.other),
  'Transfers': { short: 'Transfers', icon: stroke('M4 8h15l-3-3M20 16H5l3 3'), fg: '#536071', bg: '#EDEFF1' },
  'Income': { short: 'Income', icon: stroke('M12 4v14M6 12l6 6 6-6'), fg: '#176106', bg: '#E4F5E5' },
  // Udhaar: a person with an arrow going to them (lent) or coming from them (borrowed).
  'Lent': { short: 'Lent', icon: stroke('M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 8h6m-2.5-2.5L21 8l-2.5 2.5'), fg: '#8A4B00', bg: '#FDEFD9' },
  'Borrowed': { short: 'Borrowed', icon: stroke('M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M21 8h-6m2.5-2.5L15 8l2.5 2.5'), fg: '#5B3FA0', bg: '#EEE9FB' },
};

export function styleFor(category: string): CategoryStyle {
  return CATEGORY_STYLE[category as Category] ?? CATEGORY_STYLE.Other;
}

/** Categories offered when adding an expense (most common first). */
export const PICKER_CATEGORIES: Category[] = [
  'Food & Dining', 'Groceries', 'Clothing', 'Transport', 'Fuel', 'Bills & Utilities', 'Mobile & Internet', 'Shopping',
  'Health', 'Education', 'Entertainment', 'Rent', 'Loans & EMI', 'Bank Charges', 'Cash Withdrawal', 'Other',
];
