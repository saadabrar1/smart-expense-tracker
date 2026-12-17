import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVoiceEntry, type Category } from '../src/index.ts';

const check = (said: string, want: { amount: number | null; direction?: 'debit' | 'credit'; category?: string; description?: string; daysAgo?: number }) => {
  const got = parseVoiceEntry(said);
  assert.equal(got.amount, want.amount, `amount for "${said}"`);
  assert.equal(got.direction, want.direction ?? 'debit', `direction for "${said}"`);
  if (want.category) assert.equal(got.category, want.category, `category for "${said}"`);
  if (want.description != null) assert.equal(got.description, want.description, `description for "${said}"`);
  assert.equal(got.daysAgo, want.daysAgo ?? 0, `day for "${said}"`);
};

test('English', () => {
  check('I spent 500 rupees on lunch', { amount: 500, category: 'Food & Dining', description: 'Lunch' });
  check('Paid 2,500 for petrol', { amount: 2500, category: 'Fuel', description: 'Petrol' });
  check('spent two thousand five hundred on groceries yesterday', { amount: 2500, category: 'Groceries', description: 'Groceries', daysAgo: 1 });
  check('Received salary 85000', { amount: 85000, direction: 'credit', category: 'Income', description: 'Salary' });
  check('got 5000 from Ali', { amount: 5000, direction: 'credit', category: 'Income', description: 'Ali' });
  check('Foodpanda order 1,280', { amount: 1280, category: 'Food & Dining', description: 'Foodpanda Order' });
  check('electricity bill 4500 rupees', { amount: 4500, category: 'Bills & Utilities' });
  check('paid Rs 1.5 lakh rent', { amount: 150000, category: 'Rent', description: 'Rent' });
  check('uber 750', { amount: 750, category: 'Transport' });
  check('2 burgers for 900', { amount: 900, category: 'Food & Dining', description: '2 Burgers' });
  check('5k for shoes', { amount: 5000, category: 'Clothing' });
});

test('Roman Urdu', () => {
  check('500 rupay khane pe kharch kiye', { amount: 500, category: 'Food & Dining', description: 'Khane' });
  check('maine kal petrol ke 3000 diye', { amount: 3000, category: 'Fuel', description: 'Petrol', daysAgo: 1 });
  check('salary 85 hazaar mili', { amount: 85000, direction: 'credit', category: 'Income', description: 'Salary' });
  check('dhai hazaar ka sabzi aur phal', { amount: 2500, category: 'Groceries' });
  check('dedh sau ki chai', { amount: 150, category: 'Food & Dining', description: 'Chai' });
  check('saarhe teen hazar bijli ka bill', { amount: 3500, category: 'Bills & Utilities', description: 'Bijli Bill' });
  check('pachaas rupay rickshaw', { amount: 50, category: 'Transport', description: 'Rickshaw' });
  check('ghar ka kiraya 25000 diya', { amount: 25000, category: 'Rent' });
  check('parson dawai pe 1200 lagaye', { amount: 1200, category: 'Health', description: 'Dawai', daysAgo: 2 });
  check('Ali se do hazar mile', { amount: 2000, direction: 'credit', description: 'Ali' });
  check('salary se 500 ka mobile load kharch kiya', { amount: 500, category: 'Mobile & Internet' });
  check('khane k 500', { amount: 500, category: 'Food & Dining' });
});

test('Urdu', () => {
  check('میں نے کھانے پر 500 روپے خرچ کیے', { amount: 500, category: 'Food & Dining', description: 'کھانے' });
  check('کل بجلی کے بل کے 4500 روپے دیے', { amount: 4500, category: 'Bills & Utilities', daysAgo: 1 });
  check('تنخواہ 85000 روپے ملی', { amount: 85000, direction: 'credit', category: 'Income' });
  check('پانچ ہزار روپے پٹرول', { amount: 5000, category: 'Fuel' });
  check('ڈیڑھ سو کی چائے', { amount: 150, category: 'Food & Dining' });
  check('۱۲۰۰ روپے دوائی', { amount: 1200, category: 'Health' });
  check('ڈھائی ہزار سبزی', { amount: 2500, category: 'Groceries' });
});

test('no amount heard: the user types it', () => {
  check('spent on lunch', { amount: null, category: 'Food & Dining' });
  check('do', { amount: null });
});

test('the user’s own category rule wins', () => {
  const rules = new Map<string, Category>([['chai dhaba', 'Groceries']]);
  assert.equal(parseVoiceEntry('chai dhaba 300', rules).category, 'Groceries');
});

test('the Indian rupee sign from the speech service is read as PKR', () => {
  check('spent ₹500 on lunch', { amount: 500, category: 'Food & Dining', description: 'Lunch' });
  check('₹2,500 petrol', { amount: 2500, category: 'Fuel' });
});

test('several things said in one go become separate entries', async () => {
  const { parseVoiceEntries } = await import('../src/index.ts');
  const many = (said: string) => parseVoiceEntries(said).map(e => [e.amount, e.direction, e.category, e.description, e.daysAgo]);

  assert.deepEqual(many('I have sent 1000 to my wife and I have also bought a chicken for 100'), [
    [1000, 'debit', 'Other', 'Wife', 0],
    [100, 'debit', 'Groceries', 'Chicken', 0],
  ]);
  assert.deepEqual(many('maine wife ko 1000 bheje aur 100 ka chicken bhi khareeda'), [
    [1000, 'debit', 'Other', 'Wife', 0],
    [100, 'debit', 'Groceries', 'Chicken', 0],
  ]);
  assert.deepEqual(many('بیوی کو 1000 روپے بھیجے اور 100 روپے کی مرغی خریدی'), [
    [1000, 'debit', 'Other', 'بیوی', 0],
    [100, 'debit', 'Groceries', 'مرغی', 0],
  ]);
  // A day said once goes for all; a part without an amount stays with the one before.
  assert.deepEqual(many('kal petrol 3000, chai 150, Ali ke sath'), [
    [3000, 'debit', 'Fuel', 'Petrol', 1],
    [150, 'debit', 'Food & Dining', 'Chai Ali Sath', 1],
  ]);
  // Money in carries on until something says it was spent.
  assert.deepEqual(many('Ali se 2000 mile aur 500 Sara se, phir 300 ki chai'), [
    [2000, 'credit', 'Income', 'Ali', 0],
    [500, 'credit', 'Income', 'Sara', 0],
    [300, 'debit', 'Food & Dining', 'Chai', 0],
  ]);
  // One number split by "and" is still one amount.
  assert.deepEqual(many('spent two thousand and five hundred on groceries').map(e => e[0]), [2500]);
  // Rs. with a dot is not a pause.
  assert.deepEqual(many('Paid Rs. 500 for lunch').map(e => e[0]), [500]);
});

test('every amount said becomes its own entry, even without "and" between them', async () => {
  const { parseVoiceEntries } = await import('../src/index.ts');
  const many = (said: string) => parseVoiceEntries(said).map(e => [e.amount, e.direction, e.category, e.description]);

  assert.deepEqual(many('I sent 1000 to my wife I bought a chicken for 100 eggs for 200 and petrol 500'), [
    [1000, 'debit', 'Other', 'Wife'],
    [100, 'debit', 'Groceries', 'Chicken'],
    [200, 'debit', 'Groceries', 'Eggs'],
    [500, 'debit', 'Fuel', 'Petrol'],
  ]);
  assert.deepEqual(many('wife ko 1000 bheje 100 ka chicken liya 200 ke ande aur 500 ka petrol').map(e => e[0]), [1000, 100, 200, 500]);
  assert.deepEqual(many('بیوی کو 1000 روپے بھیجے 100 روپے کی مرغی 200 روپے کے انڈے اور 500 روپے کا پیٹرول').map(e => e[3]), ['بیوی', 'مرغی', 'انڈے', 'پیٹرول']);
  assert.deepEqual(many('chicken 100 eggs 200 milk 150 petrol 500').map(e => e[3]), ['Chicken', 'Eggs', 'Milk', 'Petrol']);
  assert.deepEqual(many('100 chicken 200 eggs 150 milk').map(e => e[3]), ['Chicken', 'Eggs', 'Milk']);
  assert.deepEqual(
    many('I sent 1000 to my wife I bought a chicken for 100 eggs for 200 milk 150 petrol 500 and 300 on rickshaw').map(e => [e[0], e[3]]),
    [[1000, 'Wife'], [100, 'Chicken'], [200, 'Eggs'], [150, 'Milk'], [500, 'Petrol'], [300, 'Rickshaw']],
  );
  assert.deepEqual(
    many('spent 500 on lunch 300 on chai 1200 on petrol 2000 on electricity bill 800 on medicine 150 rickshaw').map(e => e[2]),
    ['Food & Dining', 'Food & Dining', 'Fuel', 'Bills & Utilities', 'Health', 'Transport'],
  );
  assert.deepEqual(many('salary 85000 mili aur 2000 ka petrol dala 500 ki chai pi'), [
    [85000, 'credit', 'Income', 'Salary'],
    [2000, 'debit', 'Fuel', 'Petrol'],
    [500, 'debit', 'Food & Dining', 'Chai'],
  ]);
  // Counts and weights are not amounts of their own.
  assert.deepEqual(many('kal do sau rupay ka doodh liya 50 rupay ki roti aur tankhwah 85 hazar mili'), [
    [200, 'debit', 'Groceries', 'Doodh'],
    [50, 'debit', 'Food & Dining', 'Roti'],
    [85000, 'credit', 'Income', 'Tankhwah'],
  ]);
  assert.deepEqual(many('2 burgers for 900').map(e => e[0]), [900]);
  assert.deepEqual(many('3 kg chicken 600 2 dozen eggs 400').map(e => [e[0], e[3]]), [[600, '3 Kg Chicken'], [400, '2 Dozen Eggs']]);
});
