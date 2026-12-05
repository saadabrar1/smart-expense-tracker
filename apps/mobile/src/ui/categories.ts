import type { Category } from '@smart-expense/engine';

import { CATEGORY_GLYPHS as G } from './categoryGlyphs';

/**
 * A category's icon. Spending categories use the supplied filled glyphs (categoryGlyphs.ts);
 * Income and Transfers, which the set doesn't cover, keep a 24×24 stroke arrow.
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
  'Other': from('Other', G.other),
  'Transfers': { short: 'Transfers', icon: stroke('M4 8h15l-3-3M20 16H5l3 3'), fg: '#536071', bg: '#EDEFF1' },
  'Income': { short: 'Income', icon: stroke('M12 4v14M6 12l6 6 6-6'), fg: '#176106', bg: '#E4F5E5' },
};

export function styleFor(category: string): CategoryStyle {
  return CATEGORY_STYLE[category as Category] ?? CATEGORY_STYLE.Other;
}

/** Categories offered when adding an expense (most common first). */
export const PICKER_CATEGORIES: Category[] = [
  'Food & Dining', 'Groceries', 'Clothing', 'Transport', 'Fuel', 'Bills & Utilities', 'Mobile & Internet', 'Shopping',
  'Health', 'Education', 'Entertainment', 'Rent', 'Cash Withdrawal', 'Other',
];
