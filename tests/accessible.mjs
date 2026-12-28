import fs from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { parseHTML } = await import(process.env.SHELF_DOM || 'linkedom/worker');
const mainUrl = new URL('../openshelf/main.js', import.meta.url);
const { mountLibrary, deadlines } = new Function(
  'module',
  'require',
  fs.readFileSync(mainUrl, 'utf8') + '\nreturn {mountLibrary,deadlines}'
)({}, () => ({ Plugin: class {}, Modal: class {}, PluginSettingTab: class {}, Notice: class {}, Setting: class {} }));

function createRoot() {
  const { document } = parseHTML('<!doctype html><html><body><main></main></body></html>');
  // linkedom exposes only a getter. Model native single-select assignment.
  const proto = Object.getPrototypeOf(document.createElement('select'));
  const value = Object.getOwnPropertyDescriptor(proto, 'value');
  if (value && !value.set) Object.defineProperty(proto, 'value', {
    ...value, set(v) {
      for (const option of this.options) option.toggleAttribute('selected', option.value === v);
    }
  });
  const dialogProto = Object.getPrototypeOf(document.createElement('dialog'));
  if (typeof dialogProto.showModal !== 'function') {
    dialogProto.showModal = function () { this.setAttribute('open', ''); };
  }
  if (typeof dialogProto.close !== 'function') {
    dialogProto.close = function () { this.removeAttribute('open'); this.onclose?.(); };
  }
  return { document, root: document.querySelector('main') };
}

function fire(node, type) {
  const EventCtor = node.ownerDocument.defaultView?.Event || globalThis.Event;
  const ev = new EventCtor(type, { bubbles: true });
  node.dispatchEvent(ev);
  const prop = 'on' + type;
  if (typeof node[prop] === 'function' && !(prop in Object.getPrototypeOf(node))) {
    node[prop](ev);
  }
}

function visibleText(node, skipControls = false) {
  if (!node) return '';
  if (node.nodeType === 3) return node.data || node.nodeValue || '';
  if (node.nodeType !== 1) return '';
  if (node.hidden === true || node.hasAttribute?.('hidden') || node.getAttribute?.('aria-hidden') === 'true') return '';
  const tag = (node.tagName || '').toUpperCase();
  if (tag === 'SCRIPT' || tag === 'STYLE') return '';
  if (skipControls && (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA')) return '';
  let out = '';
  for (const child of node.childNodes || []) out += visibleText(child, skipControls);
  return out;
}

function accName(node) {
  if (!node) return '';
  const doc = node.ownerDocument;
  const labelledBy = node.getAttribute?.('aria-labelledby');
  if (labelledBy) {
    const parts = labelledBy
      .split(/\s+/)
      .filter(Boolean)
      .map(id => visibleText(doc.getElementById(id)).replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (parts.length) return parts.join(' ');
  }
  const ariaLabel = node.getAttribute?.('aria-label');
  if (ariaLabel && ariaLabel.trim()) return ariaLabel.replace(/\s+/g, ' ').trim();
  const tag = (node.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
    if (node.id) {
      const explicit = doc.querySelector(`label[for="${node.id}"]`);
      if (explicit) {
        const text = visibleText(explicit, true).replace(/\s+/g, ' ').trim();
        if (text) return text;
      }
    }
    let parent = node.parentElement;
    while (parent) {
      if ((parent.tagName || '').toUpperCase() === 'LABEL') {
        const text = visibleText(parent, true).replace(/\s+/g, ' ').trim();
        if (text) return text;
        break;
      }
      parent = parent.parentElement;
    }
  }
  return visibleText(node).replace(/\s+/g, ' ').trim();
}

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasPhrase = (text, phrase) =>
  new RegExp('(?:^|[^\\p{L}\\p{N}])' + escapeRe(phrase) + '(?:$|[^\\p{L}\\p{N}])', 'u').test(text);
const startsWithLabel = (text, label) =>
  new RegExp('^' + escapeRe(label) + '(?:$|[^\\p{L}\\p{N}])', 'u').test(text);

function cardTitles(root) {
  return Array.from(root.querySelectorAll('.os-book'), card =>
    (card.querySelector('.os-copy strong') || card.querySelector('strong')).textContent
  );
}

function navButton(root, key, name) {
  return Array.from(root.querySelectorAll('nav button')).find(
    b => b.dataset.key === key && (name === undefined || b.querySelector('span')?.textContent === name)
  );
}

function findButton(root, pattern) {
  return Array.from(root.querySelectorAll('button')).find(b => pattern.test(accName(b) || b.textContent));
}

test('combined filters intersect shelf, purchased, loans, deadlines, course, and search', () => {
  const { root } = createRoot();
  const books = [
    { title: 'Target Match', author: 'Herodotus', isbn: '9780000000019', status: 'queued', course: 'History', purchased: true, loan: 'borrowed', due: '2027-02-10', assignment: '2027-02-05' },
    { title: 'Other Author', author: 'Thucydides', status: 'queued', course: 'History', purchased: true, loan: 'hold', assignment: '2027-02-12' },
    { title: 'No Deadline Hold', author: 'Herodotus', status: 'queued', course: 'History', purchased: true, loan: 'hold' },
    { title: 'Returned Copy', author: 'Herodotus', status: 'queued', course: 'History', purchased: true, loan: 'returned', assignment: '2027-02-08' },
    { title: 'Unpurchased Loan', author: 'Herodotus', status: 'queued', course: 'History', purchased: false, loan: 'borrowed', due: '2027-02-10' },
    { title: 'Different Course', author: 'Herodotus', status: 'queued', course: 'Biology', purchased: true, loan: 'borrowed', due: '2027-02-10' },
    { title: 'Reading Shelf', author: 'Herodotus', status: 'reading', course: 'History', purchased: true, loan: 'borrowed', due: '2027-02-10' }
  ];
  mountLibrary(root, { books: () => books.slice(), save: async () => {} });

  assert.equal(cardTitles(root).length, 7);

  navButton(root, 'queued').click();
  assert.equal(navButton(root, 'queued').getAttribute('aria-pressed'), 'true');
  assert.equal(cardTitles(root).length, 6);

  navButton(root, 'purchased').click();
  assert.equal(navButton(root, 'purchased').getAttribute('aria-pressed'), 'true');
  assert.equal(cardTitles(root).length, 5);

  navButton(root, 'course', 'History').click();
  assert.equal(navButton(root, 'course', 'History').getAttribute('aria-pressed'), 'true');
  assert.equal(cardTitles(root).length, 4);

  navButton(root, 'loans').click();
  assert.equal(navButton(root, 'loans').getAttribute('aria-pressed'), 'true');
  assert.equal(cardTitles(root).length, 3);

  navButton(root, 'planned').click();
  assert.equal(navButton(root, 'planned').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(cardTitles(root), ['Target Match', 'Other Author']);

  const search = root.querySelector('input[type="search"]');
  search.value = 'herodotus';
  fire(search, 'input');
  assert.deepEqual(cardTitles(root), ['Target Match']);
  assert.match(root.querySelector('[aria-live="polite"]').textContent, /\b1 book\b/);

  const clearFilters = findButton(root, /^Clear All$/);
  assert.ok(clearFilters);
  clearFilters.click();
  assert.equal(navButton(root, 'purchased').getAttribute('aria-pressed'), 'false');
  assert.equal(navButton(root, 'loans').getAttribute('aria-pressed'), 'false');
  assert.equal(navButton(root, 'planned').getAttribute('aria-pressed'), 'false');
  assert.equal(cardTitles(root).length, 7);
  assert.equal(search.value, '');
  assert.equal(navButton(root, '').getAttribute('aria-pressed'), 'true');

  navButton(root, '').click();
  assert.equal(search.value, '');
  assert.equal(cardTitles(root).length, 7);
});

test('accessible names keep existing source labels cleanly separated on controls, filters, cards, and dialog', () => {
  const { root } = createRoot();
  const books = Array.from({ length: 50 }, (_, i) =>
    i === 0
      ? {
          title: 'Silent Spring',
          author: 'Rachel Carson',
          status: 'reading',
          course: 'History',
          purchased: true,
          loan: 'borrowed',
          branch: 'Central',
          due: '2027-03-15',
          assignment: '2027-03-10',
          page: 40,
          total: 200
        }
      : {
          title: `Reference ${String(i).padStart(2, '0')}`,
          author: 'Staff',
          status: i === 1 ? 'reading' : 'queued',
          course: i % 2 === 0 ? 'History' : ''
        }
  );

  mountLibrary(root, {
    books: () => books.slice(),
    save: async () => {},
    stats: () => {},
    help: () => {},
    alerts: () => {},
    highlight: () => {},
    notes: () => {},
    shops: () => {}
  });

  assert.equal(accName(root.querySelector('input[type="search"]')), 'Search title, author, ISBN');
  assert.equal(accName(root.querySelector('select')), 'Sort books');
  assert.equal(accName(root.querySelector('.os-gallery')), 'Books');

  assert.ok(findButton(root, /Add book/));
  assert.ok(findButton(root, /^Stats$/));
  assert.ok(findButton(root, /^Guide$/));
  assert.ok(findButton(root, /^Alerts$/));
  assert.ok(findButton(root, /^Update progress$/));
  assert.ok(findButton(root, /^Next/));
  assert.ok(findButton(root, /^Show more/));

  const viewToggle = findButton(root, /List/);
  assert.ok(viewToggle);
  viewToggle.click();
  assert.ok(findButton(root, /Grid/));
  findButton(root, /Grid/).click();

  const expectedNavLabels = [
    ['', 'All books'],
    ['reading', 'Reading'],
    ['queued', 'To read'],
    ['finished', 'Finished'],
    ['wishlist', 'Wishlist'],
    ['purchased', 'Purchased'],
    ['loans', 'Loans & holds'],
    ['planned', 'Deadlines'],
    ['course', 'History']
  ];
  for (const [key, label] of expectedNavLabels) {
    const btn = navButton(root, key, key === 'course' ? label : undefined);
    assert.ok(btn, `missing nav button for ${label}`);
    const name = accName(btn);
    assert.ok(startsWithLabel(name, label), `expected "${name}" to separate "${label}" from its count`);
  }

  const firstCard = root.querySelector('.os-book');
  const cardLabel = accName(firstCard);
  assert.ok(hasPhrase(cardLabel, 'Silent Spring'), `card accessible name "${cardLabel}" must separate title`);
  assert.ok(hasPhrase(cardLabel, 'Rachel Carson'), `card accessible name "${cardLabel}" must separate author`);
  assert.ok(hasPhrase(cardLabel, 'Reading'), `card accessible name "${cardLabel}" must separate shelf status`);
  assert.equal((cardLabel.match(/Silent Spring/g) || []).length, 1);

  firstCard.click();
  const dialog = root.querySelector('dialog.os-dialog');
  assert.ok(dialog);
  assert.ok(hasPhrase(accName(dialog), 'Silent Spring'));
  const controlNames = Array.from(dialog.querySelectorAll('input, select'), accName);
  for (const label of [
    'Shelf',
    'Course',
    'Track by',
    'Current page or %',
    'Total pages',
    'Purchased',
    'Bookstore',
    'Read by',
    'Library status',
    'Library or branch',
    'Return by'
  ]) {
    assert.ok(controlNames.includes(label), `missing dialog field accessible name "${label}"`);
  }
});

test('show more appends 48 books while preserving first card identity', () => {
  const { root } = createRoot();
  const books = Array.from({ length: 110 }, (_, i) => ({
    title: `Volume ${String(i + 1).padStart(3, '0')}`,
    author: 'Archivist',
    status: 'queued'
  }));
  mountLibrary(root, { books: () => books.slice(), save: async () => {} });

  const initialCards = root.querySelectorAll('.os-book');
  assert.equal(initialCards.length, 48);
  const firstCard = initialCards[0];
  const lastFirstPageCard = initialCards[47];

  const more1 = findButton(root, /^Show more/);
  assert.ok(more1);
  more1.click();

  const secondCards = root.querySelectorAll('.os-book');
  assert.equal(secondCards.length, 96);
  assert.equal(secondCards[0], firstCard);
  assert.equal(secondCards[47], lastFirstPageCard);
  assert.equal(cardTitles(root)[48], 'Volume 049');
  assert.equal(cardTitles(root)[95], 'Volume 096');

  const more2 = findButton(root, /^Show more/);
  assert.ok(more2);
  more2.click();

  const allCards = root.querySelectorAll('.os-book');
  assert.equal(allCards.length, 110);
  assert.equal(allCards[0], firstCard);
  assert.equal(findButton(root, /^Show more/), undefined);
});

test('search resets pagination to 48 books', () => {
  const { root } = createRoot();
  const books = [
    ...Array.from({ length: 120 }, (_, i) => ({
      title: `Atlas ${String(i + 1).padStart(3, '0')}`,
      author: 'Cartographer',
      status: 'queued'
    })),
    ...Array.from({ length: 5 }, (_, i) => ({
      title: `Beacon ${i + 1}`,
      author: 'Navigator',
      status: 'queued'
    }))
  ];
  mountLibrary(root, { books: () => books.slice(), save: async () => {} });

  assert.equal(root.querySelectorAll('.os-book').length, 48);
  findButton(root, /^Show more/).click();
  assert.equal(root.querySelectorAll('.os-book').length, 96);

  const search = root.querySelector('input[type="search"]');
  search.value = 'Atlas';
  fire(search, 'input');
  assert.equal(root.querySelectorAll('.os-book').length, 48);
  assert.match(root.querySelector('[aria-live="polite"]').textContent, /\b120 books\b/);
  assert.ok(findButton(root, /^Show more/));

  findButton(root, /^Show more/).click();
  assert.equal(root.querySelectorAll('.os-book').length, 96);
  search.value = '';
  fire(search, 'input');
  assert.equal(root.querySelectorAll('.os-book').length, 48);
  assert.match(root.querySelector('[aria-live="polite"]').textContent, /\b125 books\b/);
});

test('course counts list sorted non-empty courses and update shelf breakdowns', () => {
  const { root } = createRoot();
  const books = [
    { title: 'Hist 1', status: 'reading', course: 'History' },
    { title: 'Hist 2', status: 'queued', course: 'History' },
    { title: 'Hist 3', status: 'finished', course: 'History' },
    { title: 'Arch 1', status: 'wishlist', course: 'Architecture' },
    { title: 'Arch 2', status: 'queued', course: 'Architecture' },
    { title: 'Bio 1', status: 'reading', course: 'Biology' },
    { title: 'Bio 2', status: 'queued', course: 'Biology' },
    { title: 'Bio 3', status: 'queued', course: 'Biology' },
    { title: 'Bio 4', status: 'finished', course: 'Biology' },
    { title: 'Independent 1', status: 'queued', course: '' },
    { title: 'Independent 2', status: 'wishlist' }
  ];
  mountLibrary(root, { books: () => books.slice(), save: async () => {} });

  const courseButtons = Array.from(root.querySelectorAll('nav button[data-key="course"]'));
  assert.deepEqual(
    courseButtons.map(b => [b.querySelector('span').textContent, b.querySelector('small').textContent]),
    [
      ['Architecture', '2'],
      ['Biology', '4'],
      ['History', '3']
    ]
  );

  navButton(root, 'course', 'Biology').click();
  assert.equal(cardTitles(root).length, 4);
  assert.equal(navButton(root, '').querySelector('small').textContent, '11');
  assert.equal(navButton(root, 'reading').querySelector('small').textContent, '1');
  assert.equal(navButton(root, 'queued').querySelector('small').textContent, '2');
  assert.equal(navButton(root, 'finished').querySelector('small').textContent, '1');
  assert.equal(navButton(root, 'wishlist').querySelector('small').textContent, '0');
});

test('deadline ordering ranks active read-by and borrowed return-by dates and places non-deadline books last', () => {
  const { root } = createRoot();
  const books = [
    { title: 'No Date', status: 'queued' },
    { title: 'Invalid Leap Day', status: 'queued', assignment: '2026-02-29' },
    { title: 'Finished Assignment Only', status: 'finished', assignment: '2027-01-01' },
    { title: 'Returned With Old Due', status: 'wishlist', assignment: '2027-01-18', loan: 'returned', due: '2027-01-02' },
    { title: 'Finished Still Borrowed', status: 'finished', assignment: '2027-01-01', loan: 'borrowed', due: '2027-01-11' },
    { title: 'Assignment Mid', status: 'queued', assignment: '2027-01-07' },
    { title: 'Dual Deadlines Earliest Due', status: 'reading', assignment: '2027-01-25', loan: 'borrowed', due: '2027-01-04' }
  ];

  assert.equal(deadlines(books[1]).length, 0);
  assert.equal(deadlines(books[2]).length, 0);
  assert.deepEqual(deadlines(books[3]), [{ date: '2027-01-18', label: 'Read by' }]);
  assert.deepEqual(deadlines(books[4]), [{ date: '2027-01-11', label: 'Return by' }]);
  assert.equal(deadlines(books[6])[0].date, '2027-01-04');

  mountLibrary(root, { books: () => books.slice(), save: async () => {} });

  const sort = root.querySelector('select');
  sort.value = 'due';
  fire(sort, 'change');

  const ordered = cardTitles(root);
  assert.deepEqual(ordered.slice(0, 4), [
    'Dual Deadlines Earliest Due',
    'Assignment Mid',
    'Finished Still Borrowed',
    'Returned With Old Due'
  ]);
  assert.deepEqual(
    new Set(ordered.slice(4)),
    new Set(['No Date', 'Invalid Leap Day', 'Finished Assignment Only'])
  );

  sort.value = 'recent';
  fire(sort, 'change');
  navButton(root, 'planned').click();
  assert.equal(sort.value, 'due');
  assert.equal(navButton(root, 'planned').querySelector('small').textContent, '4');
  assert.deepEqual(cardTitles(root), [
    'Dual Deadlines Earliest Due',
    'Assignment Mid',
    'Finished Still Borrowed',
    'Returned With Old Due'
  ]);
});
