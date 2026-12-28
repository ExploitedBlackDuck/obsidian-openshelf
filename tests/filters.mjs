import fs from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { parseHTML } = await import(process.env.SHELF_DOM || 'linkedom/worker');
const mainUrl = new URL('../openshelf/main.js', import.meta.url);
const { mountLibrary } = new Function(
  'module',
  'require',
  fs.readFileSync(mainUrl, 'utf8') + '\nreturn {mountLibrary}'
)({}, () => ({ Plugin: class {}, Modal: class {}, PluginSettingTab: class {}, Notice: class {}, Setting: class {} }));

function createRoot() {
  const { document } = parseHTML('<!doctype html><html><body><main></main></body></html>');
  const proto = Object.getPrototypeOf(document.createElement('select'));
  const value = Object.getOwnPropertyDescriptor(proto, 'value');
  if (value && !value.set) {
    Object.defineProperty(proto, 'value', {
      ...value,
      set(v) {
        for (const option of this.options) option.toggleAttribute('selected', option.value === v);
      }
    });
  }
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

function visibleText(node) {
  if (!node) return '';
  if (node.nodeType === 3) return node.data || node.nodeValue || '';
  if (node.nodeType !== 1) return '';
  if (node.hidden === true || node.hasAttribute?.('hidden') || node.getAttribute?.('aria-hidden') === 'true') return '';
  const tag = (node.tagName || '').toUpperCase();
  if (tag === 'SCRIPT' || tag === 'STYLE') return '';
  let out = '';
  for (const child of node.childNodes || []) out += visibleText(child);
  return out;
}

function accName(node) {
  if (!node) return '';
  const ariaLabel = node.getAttribute?.('aria-label');
  if (ariaLabel && ariaLabel.trim()) return ariaLabel.replace(/\s+/g, ' ').trim();
  return visibleText(node).replace(/\s+/g, ' ').trim();
}

function isDisabled(btn) {
  return Boolean(btn.disabled || btn.hasAttribute?.('disabled') || btn.getAttribute?.('aria-disabled') === 'true');
}

function cardTitles(root) {
  return Array.from(root.querySelectorAll('.os-book'), card =>
    (card.querySelector('.os-copy strong') || card.querySelector('strong')).textContent
  );
}

function navButton(root, key, name) {
  return Array.from(root.querySelectorAll('.os-nav button')).find(
    b => b.dataset.key === key && (name === undefined || b.querySelector('span')?.textContent === name)
  );
}

function clearAllButton(root) {
  return Array.from(root.querySelectorAll('.os-nav button')).find(
    b => !b.hidden && !b.hasAttribute?.('hidden') && /clear\s+all\b/i.test(accName(b) || b.textContent)
  );
}

test('disables unselected zero-match filters across shelf, search, and active filter changes', () => {
  const { root } = createRoot();
  const books = [
    { title: 'Cell Atlas', author: 'Darwin', status: 'reading', course: 'Biology', purchased: true },
    { title: 'Field Notes', author: 'Linnaeus', status: 'reading', course: 'Biology', purchased: false },
    { title: 'Histories', author: 'Herodotus', status: 'queued', course: 'History', purchased: false, loan: 'hold' },
    { title: 'Ethics Reader', author: 'Aristotle', status: 'wishlist', course: 'Ethics', purchased: true, assignment: '2027-03-01' }
  ];
  mountLibrary(root, { books: () => books.slice(), save: async () => {} });

  for (const btn of [
    navButton(root, 'purchased'),
    navButton(root, 'loans'),
    navButton(root, 'planned'),
    navButton(root, 'course', 'Biology'),
    navButton(root, 'course', 'Ethics'),
    navButton(root, 'course', 'History')
  ]) {
    assert.ok(btn);
    assert.equal(isDisabled(btn), false);
  }

  // Shelf narrowing: 'Reading' has only Biology books (one purchased, none on loan, none with deadlines).
  navButton(root, 'reading').click();
  assert.equal(isDisabled(navButton(root, 'purchased')), false);
  assert.equal(isDisabled(navButton(root, 'loans')), true);
  assert.equal(isDisabled(navButton(root, 'planned')), true);
  assert.equal(isDisabled(navButton(root, 'course', 'Biology')), false);
  assert.equal(isDisabled(navButton(root, 'course', 'History')), true);
  assert.equal(isDisabled(navButton(root, 'course', 'Ethics')), true);

  // Reset to All books, then narrow via search: 'Linnaeus' is unpurchased Biology with no loan or deadline.
  navButton(root, '').click();
  const search = root.querySelector('input[type="search"]');
  search.value = 'linnaeus';
  fire(search, 'input');
  assert.deepEqual(cardTitles(root), ['Field Notes']);
  assert.equal(isDisabled(navButton(root, 'purchased')), true);
  assert.equal(isDisabled(navButton(root, 'loans')), true);
  assert.equal(isDisabled(navButton(root, 'planned')), true);
  assert.equal(isDisabled(navButton(root, 'course', 'Biology')), false);
  assert.equal(isDisabled(navButton(root, 'course', 'History')), true);
  assert.equal(isDisabled(navButton(root, 'course', 'Ethics')), true);

  // Clear search, then narrow via another filter: 'Purchased' matches Biology + Ethics (with deadline), but zero Loans or History.
  search.value = '';
  fire(search, 'input');
  navButton(root, 'purchased').click();
  assert.equal(isDisabled(navButton(root, 'purchased')), false);
  assert.equal(isDisabled(navButton(root, 'planned')), false);
  assert.equal(isDisabled(navButton(root, 'loans')), true);
  assert.equal(isDisabled(navButton(root, 'course', 'Biology')), false);
  assert.equal(isDisabled(navButton(root, 'course', 'Ethics')), false);
  assert.equal(isDisabled(navButton(root, 'course', 'History')), true);
});

test('keeps selected filters and courses removable even when search or refresh drops matches to zero', () => {
  const { root } = createRoot();
  const books = [
    {
      title: 'Archive Loan',
      author: 'Herodotus',
      status: 'queued',
      course: 'History',
      purchased: true,
      loan: 'borrowed',
      due: '2027-02-15'
    },
    {
      title: 'Origin Sketch',
      author: 'Darwin',
      status: 'reading',
      course: 'Biology',
      purchased: false
    }
  ];
  const refresh = mountLibrary(root, { books: () => books.slice(), save: async () => {} });

  navButton(root, 'purchased').click();
  navButton(root, 'loans').click();
  navButton(root, 'planned').click();
  navButton(root, 'course', 'History').click();
  assert.deepEqual(cardTitles(root), ['Archive Loan']);

  // Searching 'darwin' yields 0 matches under the selected filters, but every selected filter stays enabled and removable.
  const search = root.querySelector('input[type="search"]');
  search.value = 'darwin';
  fire(search, 'input');
  assert.deepEqual(cardTitles(root), []);

  for (const selected of [
    navButton(root, 'purchased'),
    navButton(root, 'loans'),
    navButton(root, 'planned'),
    navButton(root, 'course', 'History')
  ]) {
    assert.equal(selected.getAttribute('aria-pressed'), 'true');
    assert.equal(isDisabled(selected), false);
  }

  // Removing each zero-match selected filter one by one works and reveals 'Origin Sketch'.
  navButton(root, 'course', 'History').click();
  assert.equal(navButton(root, 'course', 'History').getAttribute('aria-pressed'), 'false');
  navButton(root, 'planned').click();
  assert.equal(navButton(root, 'planned').getAttribute('aria-pressed'), 'false');
  navButton(root, 'loans').click();
  assert.equal(navButton(root, 'loans').getAttribute('aria-pressed'), 'false');
  navButton(root, 'purchased').click();
  assert.equal(navButton(root, 'purchased').getAttribute('aria-pressed'), 'false');
  assert.deepEqual(cardTitles(root), ['Origin Sketch']);

  // Data refresh dropping an active filter to 0 matches also keeps it removable.
  search.value = '';
  fire(search, 'input');
  navButton(root, 'loans').click();
  assert.deepEqual(cardTitles(root), ['Archive Loan']);
  books[0] = { ...books[0], loan: 'returned', due: '' };
  refresh();
  assert.deepEqual(cardTitles(root), []);
  assert.equal(navButton(root, 'loans').getAttribute('aria-pressed'), 'true');
  assert.equal(isDisabled(navButton(root, 'loans')), false);
  navButton(root, 'loans').click();
  assert.equal(navButton(root, 'loans').getAttribute('aria-pressed'), 'false');
  assert.equal(cardTitles(root).length, 2);
});

test('renders a separate Courses heading in .os-nav when courses exist and supports direct course switching', () => {
  const { root: emptyCourseRoot } = createRoot();
  mountLibrary(emptyCourseRoot, {
    books: () => [{ title: 'Solo Reading', status: 'reading' }],
    save: async () => {}
  });
  const noCourseHeadings = Array.from(emptyCourseRoot.querySelectorAll('.os-nav .os-caption'), n => n.textContent.trim());
  assert.equal(noCourseHeadings.includes('Courses'), false);

  const { root } = createRoot();
  const books = [
    { title: 'Bio Seminar 1', status: 'reading', course: 'Biology', purchased: true },
    { title: 'Bio Seminar 2', status: 'reading', course: 'Biology', purchased: true },
    { title: 'History Lecture 1', status: 'reading', course: 'History', purchased: true },
    { title: 'Ethics Wishlist', status: 'wishlist', course: 'Ethics', purchased: false }
  ];
  mountLibrary(root, { books: () => books.slice(), save: async () => {} });

  const navChildren = Array.from(root.querySelectorAll('.os-nav .os-caption, .os-nav button'));
  const idx = predicate => navChildren.findIndex(predicate);
  const shelvesIdx = idx(n => n.tagName !== 'BUTTON' && n.textContent.trim() === 'Shelves');
  const filtersIdx = idx(n => n.tagName !== 'BUTTON' && n.textContent.trim() === 'Filters');
  const coursesIdx = idx(n => n.tagName !== 'BUTTON' && n.textContent.trim() === 'Courses');
  const firstCourseBtnIdx = idx(n => n.tagName === 'BUTTON' && n.dataset.key === 'course');

  assert.ok(shelvesIdx >= 0, 'missing Shelves heading');
  assert.ok(filtersIdx > shelvesIdx, 'Filters heading must follow Shelves heading');
  assert.ok(coursesIdx > filtersIdx, 'separate Courses heading must follow Filters heading');
  assert.ok(firstCourseBtnIdx > coursesIdx, 'course buttons must follow Courses heading');

  // On 'Reading' shelf, Biology (2) and History (1) both match while Ethics (0) is disabled.
  navButton(root, 'reading').click();
  assert.equal(isDisabled(navButton(root, 'course', 'Ethics')), true);

  // Selecting Biology keeps History enabled so user can switch directly between matching courses.
  navButton(root, 'course', 'Biology').click();
  assert.equal(navButton(root, 'course', 'Biology').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(cardTitles(root), ['Bio Seminar 1', 'Bio Seminar 2']);
  assert.equal(isDisabled(navButton(root, 'course', 'History')), false);
  assert.equal(isDisabled(navButton(root, 'course', 'Ethics')), true);

  // Direct switch from Biology -> History without clearing Biology first.
  navButton(root, 'course', 'History').click();
  assert.equal(navButton(root, 'course', 'Biology').getAttribute('aria-pressed'), 'false');
  assert.equal(navButton(root, 'course', 'History').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(cardTitles(root), ['History Lecture 1']);

  // Clicking active course again toggles it off.
  navButton(root, 'course', 'History').click();
  assert.equal(navButton(root, 'course', 'History').getAttribute('aria-pressed'), 'false');
  assert.deepEqual(cardTitles(root), ['Bio Seminar 1', 'Bio Seminar 2', 'History Lecture 1']);
});

test('combined filters and Clear All in .os-nav reset search, shelf, filters, and course', () => {
  const { root } = createRoot();
  const books = [
    {
      title: 'Target Match',
      author: 'Herodotus',
      status: 'queued',
      course: 'History',
      purchased: true,
      loan: 'borrowed',
      due: '2027-02-10',
      assignment: '2027-02-04'
    },
    {
      title: 'Second Match Author',
      author: 'Thucydides',
      status: 'queued',
      course: 'History',
      purchased: true,
      loan: 'hold',
      assignment: '2027-02-12'
    },
    { title: 'No Deadline Hold', author: 'Herodotus', status: 'queued', course: 'History', purchased: true, loan: 'hold' },
    { title: 'Unpurchased Hold', author: 'Herodotus', status: 'queued', course: 'History', purchased: false, loan: 'hold', assignment: '2027-02-09' },
    { title: 'Biology Loan', author: 'Herodotus', status: 'queued', course: 'Biology', purchased: true, loan: 'borrowed', due: '2027-02-10' },
    { title: 'Reading Match', author: 'Herodotus', status: 'reading', course: 'History', purchased: true, loan: 'borrowed', due: '2027-02-10' },
    ...Array.from({ length: 50 }, (_, i) => ({
      title: `Filler ${String(i + 1).padStart(2, '0')}`,
      author: 'Archivist',
      status: 'wishlist'
    }))
  ];
  mountLibrary(root, { books: () => books.slice(), save: async () => {} });
  assert.equal(root.querySelectorAll('.os-book').length, 48);

  navButton(root, 'queued').click();
  navButton(root, 'purchased').click();
  navButton(root, 'course', 'History').click();
  navButton(root, 'loans').click();
  navButton(root, 'planned').click();
  assert.deepEqual(cardTitles(root), ['Target Match', 'Second Match Author']);

  const search = root.querySelector('input[type="search"]');
  search.value = 'herodotus';
  fire(search, 'input');
  assert.deepEqual(cardTitles(root), ['Target Match']);
  assert.match(root.querySelector('[aria-live="polite"]').textContent, /\b1 book\b/);

  const clearAll = clearAllButton(root);
  assert.ok(clearAll, 'expected Clear All button inside .os-nav');
  assert.equal(isDisabled(clearAll), false);
  clearAll.click();

  assert.equal(search.value, '');
  assert.equal(root.querySelector('h1').textContent, 'My library');
  assert.equal(navButton(root, '').getAttribute('aria-pressed'), 'true');
  assert.equal(navButton(root, 'queued').getAttribute('aria-pressed'), 'false');
  assert.equal(navButton(root, 'purchased').getAttribute('aria-pressed'), 'false');
  assert.equal(navButton(root, 'loans').getAttribute('aria-pressed'), 'false');
  assert.equal(navButton(root, 'planned').getAttribute('aria-pressed'), 'false');
  assert.equal(navButton(root, 'course', 'History').getAttribute('aria-pressed'), 'false');
  assert.equal(navButton(root, 'course', 'Biology').getAttribute('aria-pressed'), 'false');
  assert.equal(isDisabled(navButton(root, 'course', 'Biology')), false);
  assert.equal(root.querySelectorAll('.os-book').length, 48);
  assert.match(root.querySelector('[aria-live="polite"]').textContent, /\b56 books\b/);
});

const {starterBooks,mountShelf}=new Function('module','require',fs.readFileSync(mainUrl,'utf8')+'\nreturn {starterBooks,mountShelf}')({},()=>({Plugin:class{},Modal:class{},PluginSettingTab:class{}}));
test('Ten independent examples never add notes, shops or real statistics',()=>{
 const {root}=createRoot();
 const rows=[];
 const refresh=mountShelf(root,{books:()=>rows,stats:()=>assert.fail(),save:()=>assert.fail()});
 assert.equal(root.querySelectorAll('.os-book').length,10);
 assert.equal(new Set(starterBooks().map(x=>x.title)).size,10);
 assert(root.querySelector('.os-practice'));
 assert(!root.textContent.includes('Stats'));
 root.querySelector('[data-key="queued"]').click();
 assert.equal(root.querySelectorAll('.os-book').length,4);
 root.querySelector('header button').click();
 assert.equal(root.querySelectorAll('.os-book').length,0);
 refresh();assert(!root.querySelector('.os-practice'));
 assert.equal(rows.length,0);
});
test('Personal shelf remains separate and sample edits reset on return',async()=>{
 const {root}=createRoot();
 const rows=[{title:'My own book',author:'Me',file:{},status:'reading'}];
 mountShelf(root,{books:()=>rows,save:()=>assert.fail()});
 const select=name=>[...root.querySelectorAll('button')].find(b=>b.textContent===name).click();
 assert.equal(root.querySelectorAll('.os-book').length,1);
 select('Sample books');
 assert(!root.textContent.includes('My own book'));
 root.querySelector('.os-book').click();
 const form=root.querySelector('dialog form');
 form.querySelector('select').value='finished';
 await form.onsubmit({preventDefault(){}});
 assert.equal(rows[0].status,'reading');
 select('My library');select('Sample books');
 assert.equal(root.querySelector('[data-key="reading"] small').textContent,'2');
});
test('A first real capture takes precedence over an empty vault demo',()=>{
 const {root}=createRoot(),rows=[];
 const refresh=mountShelf(root,{books:()=>rows});
 rows.push({title:'First book',file:{},status:'wishlist'});
 refresh();
 assert(!root.querySelector('.os-practice'));
 assert.equal(root.querySelectorAll('.os-book').length,1);
});
