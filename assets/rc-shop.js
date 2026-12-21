/* Ronald Cigar shop: checkout, thank-you, login/register and account dashboard.
 *
 * PROTOTYPE STORAGE. Everything below the "Adapter" line keeps data in this browser (localStorage),
 * so the flow can be reviewed on a static host. Nothing reaches Ronald Cigar until the adapter is
 * swapped for real API calls (e.g. WooCommerce REST + a payment gateway). Pages only talk to the
 * RCShop object, so that swap touches this one section.
 */
(() => {
'use strict';
const S = window.RC_S || {};                       // strings for the current language (set by the page)
const root = document.querySelector('[data-shop]');
if (!root) return;
const BASE = root.dataset.root || '../';          // relative path to /<lang>/
const WA = '6281130888810';

/* ------------------------------------------------------------------ Adapter (prototype) */
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const wait = (v) => new Promise(r => setTimeout(() => r(v), 450));
const fail = (code) => new Promise((_, j) => setTimeout(() => j(Object.assign(new Error(code), { code })), 450));
async function sha(str) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const RCShop = {
  cart: {
    items() { return ls.get('rc-cart-items', []); },
    clear() { ls.set('rc-cart-items', []); }
  },
  auth: {
    current() { const e = ls.get('rc-session', null); const u = e && ls.get('rc-users', {})[e]; return u ? strip(u) : null; },
    async register(d) {
      const users = ls.get('rc-users', {}); const email = d.email.toLowerCase();
      if (users[email]) return fail('exists');
      const salt = crypto.getRandomValues(new Uint32Array(2)).join('');
      users[email] = { name: d.name, email, phone: d.phone, birth: d.birth, salt, hash: await sha(salt + d.password), addr: null, created: new Date().toISOString() };
      ls.set('rc-users', users); ls.set('rc-session', email);
      // attach earlier guest orders placed with the same email
      ls.set('rc-orders', ls.get('rc-orders', []).map(o => (!o.account && o.contact && o.contact.email.toLowerCase() === email) ? Object.assign(o, { account: email }) : o));
      return wait(strip(users[email]));
    },
    async login(email, pw) {
      const u = ls.get('rc-users', {})[email.toLowerCase()];
      if (!u || u.hash !== await sha(u.salt + pw)) return fail('badlogin');
      ls.set('rc-session', u.email); return wait(strip(u));
    },
    logout() { ls.del('rc-session'); },
    async update(patch) {
      const users = ls.get('rc-users', {}), e = ls.get('rc-session', null);
      if (!e || !users[e]) return fail('nosession');
      Object.assign(users[e], patch); ls.set('rc-users', users); return wait(strip(users[e]));
    },
    async password(oldPw, newPw) {
      const users = ls.get('rc-users', {}), u = users[ls.get('rc-session', '')];
      if (!u || u.hash !== await sha(u.salt + oldPw)) return fail('badpass');
      u.hash = await sha(u.salt + newPw); ls.set('rc-users', users); return wait(true);
    }
  },
  orders: {
    async create(o) {
      const all = ls.get('rc-orders', []);
      const d = new Date(), p = n => String(n).padStart(2, '0');
      o.id = 'RC' + String(d.getFullYear()).slice(2) + p(d.getMonth() + 1) + p(d.getDate()) + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
      o.date = d.toISOString(); o.status = 'review'; o.history = [{ s: 'review', at: o.date }];
      all.unshift(o); ls.set('rc-orders', all); return wait(o);
    },
    get(id) { return ls.get('rc-orders', []).find(o => o.id === id) || null; },
    mine(email) { return ls.get('rc-orders', []).filter(o => o.account === email); }
  }
};
function strip(u) { const { salt, hash, ...rest } = u; return rest; }
window.RCShop = RCShop;

/* ------------------------------------------------------------------ helpers */
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const rp = v => 'Rp ' + Number(v).toLocaleString('id-ID');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const fmtDate = iso => new Date(iso).toLocaleDateString(S.locale || 'id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const normPhone = v => v.replace(/[\s\-().]/g, '');
const RX = {
  email: v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v),
  phone: v => /^(\+62|62|0)8\d{7,12}$/.test(normPhone(v)),
  zip: v => /^\d{5}$/.test(v.trim()),
  pw: v => v.length >= 8
};
function age(birth) {
  const b = new Date(birth), n = new Date(); if (isNaN(b)) return -1;
  let a = n.getFullYear() - b.getFullYear(); const m = n.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && n.getDate() < b.getDate())) a--; return a;
}
function setErr(input, msg) {
  const f = input.closest('.f'); if (!f) return;
  let e = $('.err', f);
  if (!e) { e = el('p', 'err'); e.id = (input.id || input.name) + '-err'; f.appendChild(e); }
  e.textContent = msg || ''; e.hidden = !msg;
  input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  if (msg) input.setAttribute('aria-describedby', e.id); else input.removeAttribute('aria-describedby');
}
function check(form, rules) {
  let first = null;
  for (const [name, fn] of Object.entries(rules)) {
    const i = form.elements[name]; if (!i) continue;
    const msg = fn(i.type === 'checkbox' ? i.checked : i.value.trim(), i);
    setErr(i, msg); if (msg && !first) first = i;
  }
  if (first) { first.focus(); first.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  return !first;
}
function busy(btn, on) {
  if (on) { btn.dataset.label = btn.textContent; btn.textContent = S.wait; btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
  else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; btn.removeAttribute('aria-busy'); }
}
const req = m => v => (v ? '' : m);
const STATUS = s => (S.status && S.status[s]) || s;
function waOrder(o) {
  const lines = [S.waHi, S.waOrder + ' ' + o.id, ...o.items.map(x => '- ' + x.q + '× ' + x.n + (x.v ? ' (' + x.v + ')' : '') + ' = ' + rp(x.p * x.q)), S.subtotal + ': ' + rp(o.subtotal)];
  return 'https://wa.me/' + WA + '?text=' + encodeURIComponent(lines.join('\n'));
}
function itemsList(items, ul) {
  ul.innerHTML = '';
  items.forEach(x => {
    const li = el('li'); const l = el('div');
    l.appendChild(el('b', null, x.n));
    if (x.v) l.appendChild(el('span', 'v', x.v));
    l.appendChild(el('span', 'v', x.q + ' × ' + rp(x.p)));
    li.appendChild(l); li.appendChild(el('span', 'p', rp(x.p * x.q))); ul.appendChild(li);
  });
}

/* ------------------------------------------------------------------ checkout */
function checkout() {
  const items = RCShop.cart.items();
  const form = $('#co-form'), empty = $('#co-empty');
  if (!items.length) { form.hidden = true; empty.hidden = false; return; }
  const sub = items.reduce((a, x) => a + x.p * x.q, 0);
  itemsList(items, $('#co-items'));
  $('#co-sub').textContent = rp(sub); $('#co-total').textContent = rp(sub);
  $('#co-count').textContent = items.reduce((a, x) => a + x.q, 0);
  const u = RCShop.auth.current();
  if (u) {
    $('#co-guest').hidden = true; $('#co-who').hidden = false; $('#co-who-name').textContent = u.email;
    form.elements.name.value = u.name || ''; form.elements.email.value = u.email; form.elements.phone.value = u.phone || '';
    if (u.addr) for (const k of ['street', 'city', 'prov', 'zip']) form.elements[k].value = u.addr[k] || '';
    $('#co-save').hidden = false; form.elements.age.checked = age(u.birth) >= 21;
  }
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const ok = check(form, {
      name: req(S.e.name), email: v => !v ? S.e.email : RX.email(v) ? '' : S.e.emailBad,
      phone: v => !v ? S.e.phone : RX.phone(v) ? '' : S.e.phoneBad,
      street: req(S.e.street), city: req(S.e.city), prov: req(S.e.prov), zip: v => RX.zip(v) ? '' : S.e.zip,
      age: req(S.e.age), terms: req(S.e.terms)
    });
    if (!ok) return;
    const btn = $('#co-go'); busy(btn, true);
    const F = form.elements;
    const addr = { street: F.street.value.trim(), city: F.city.value.trim(), prov: F.prov.value.trim(), zip: F.zip.value.trim() };
    try {
      const o = await RCShop.orders.create({
        account: u ? u.email : null,
        contact: { name: F.name.value.trim(), email: F.email.value.trim(), phone: normPhone(F.phone.value) },
        addr, note: F.note.value.trim(), items, subtotal: sub, lang: document.documentElement.lang
      });
      if (u && F.saveaddr && F.saveaddr.checked) await RCShop.auth.update({ addr });
      RCShop.cart.clear();
      location.href = BASE + 'thank-you/?order=' + encodeURIComponent(o.id);
    } catch (err) { busy(btn, false); $('#co-fail').hidden = false; }
  });
}

/* ------------------------------------------------------------------ thank you */
function thanks() {
  const id = new URLSearchParams(location.search).get('order'); const o = id && RCShop.orders.get(id);
  if (!o) { $('#ty-ok').hidden = true; $('#ty-none').hidden = false; return; }
  $('#ty-id').textContent = o.id; $('#ty-date').textContent = fmtDate(o.date);
  $('#ty-email').textContent = o.contact.email; $('#ty-phone').textContent = o.contact.phone;
  itemsList(o.items, $('#ty-items')); $('#ty-sub').textContent = rp(o.subtotal);
  $('#ty-addr').textContent = [o.contact.name, o.addr.street, o.addr.city + ', ' + o.addr.prov + ' ' + o.addr.zip].join('\n');
  $('#ty-wa').href = waOrder(o);
  const u = RCShop.auth.current();
  $(u ? '#ty-acct-in' : '#ty-acct-out').hidden = false;
}

/* ------------------------------------------------------------------ login / register */
function auth() {
  const next = new URLSearchParams(location.search).get('next');
  const go = () => { location.href = next && /^[a-z0-9\-\/]+$/i.test(next) ? BASE + next : BASE + 'account/dashboard/'; };
  if (RCShop.auth.current()) { go(); return; }
  const tabs = $$('[role=tab]', root);
  const show = k => tabs.forEach(t => { const on = t.dataset.k === k; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; $('#' + t.getAttribute('aria-controls')).hidden = !on; });
  tabs.forEach(t => {
    t.addEventListener('click', () => { show(t.dataset.k); history.replaceState(null, '', '#' + t.dataset.k); });
    t.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const o = tabs[(tabs.indexOf(t) + 1) % 2]; o.click(); o.focus(); } });
  });
  show(location.hash === '#register' ? 'register' : 'login');
  $$('.pwt', root).forEach(b => b.addEventListener('click', () => {
    const i = b.previousElementSibling, on = i.type === 'password'; i.type = on ? 'text' : 'password';
    b.textContent = on ? S.hide : S.show; b.setAttribute('aria-pressed', on);
  }));
  const lf = $('#login-form');
  lf.addEventListener('submit', async e => {
    e.preventDefault(); $('#login-fail').hidden = true;
    if (!check(lf, { email: v => RX.email(v) ? '' : S.e.emailBad, password: req(S.e.pw) })) return;
    const b = $('button[type=submit]', lf); busy(b, true);
    try { await RCShop.auth.login(lf.elements.email.value.trim(), lf.elements.password.value); go(); }
    catch (err) { busy(b, false); $('#login-fail').hidden = false; lf.elements.password.value = ''; lf.elements.password.focus(); }
  });
  const rf = $('#reg-form');
  rf.addEventListener('submit', async e => {
    e.preventDefault(); $('#reg-fail').hidden = true;
    const ok = check(rf, {
      name: req(S.e.name), email: v => !v ? S.e.email : RX.email(v) ? '' : S.e.emailBad,
      phone: v => !v ? S.e.phone : RX.phone(v) ? '' : S.e.phoneBad,
      birth: v => !v ? S.e.birth : age(v) >= 21 ? '' : S.e.under,
      password: v => RX.pw(v) ? '' : S.e.pwShort, terms: req(S.e.terms)
    });
    if (!ok) return;
    const b = $('button[type=submit]', rf); busy(b, true); const F = rf.elements;
    try { await RCShop.auth.register({ name: F.name.value.trim(), email: F.email.value.trim(), phone: normPhone(F.phone.value), birth: F.birth.value, password: F.password.value }); go(); }
    catch (err) { busy(b, false); const f = $('#reg-fail'); f.textContent = err.code === 'exists' ? S.e.exists : S.e.generic; f.hidden = false; }
  });
}

/* ------------------------------------------------------------------ dashboard */
function dashboard() {
  let u = RCShop.auth.current();
  if (!u) { location.replace(BASE + 'account/?next=account/dashboard/'); return; }
  root.hidden = false;
  const paint = () => {
    $('#db-name').textContent = (u.name || '').split(' ')[0] || u.email;
    $('#db-email').textContent = u.email;
    const pf = $('#pf-form'); pf.elements.name.value = u.name || ''; pf.elements.phone.value = u.phone || ''; pf.elements.email.value = u.email;
    const af = $('#ad-form'); for (const k of ['street', 'city', 'prov', 'zip']) af.elements[k].value = (u.addr && u.addr[k]) || '';
    $('#ad-none').hidden = !!u.addr;
  };
  paint();
  // orders
  const list = $('#db-orders'), orders = RCShop.orders.mine(u.email);
  $('#db-count').textContent = orders.length;
  if (!orders.length) $('#db-noorders').hidden = false;
  orders.forEach((o, n) => {
    const d = el('details', 'ord'); if (n === 0) d.open = true;
    const s = el('summary');
    const a = el('div'); a.appendChild(el('b', null, o.id)); a.appendChild(el('span', 'v', fmtDate(o.date) + ' · ' + o.items.reduce((t, x) => t + x.q, 0) + ' ' + S.items));
    s.appendChild(a); s.appendChild(el('span', 'pill s-' + o.status, STATUS(o.status))); s.appendChild(el('span', 'p', rp(o.subtotal)));
    d.appendChild(s);
    const body = el('div', 'ord-b'); const ul = el('ul', 'lines'); itemsList(o.items, ul); body.appendChild(ul);
    const tl = el('ol', 'tl2'); o.history.forEach(h => { const li = el('li'); li.appendChild(el('b', null, STATUS(h.s))); li.appendChild(el('span', 'v', fmtDate(h.at))); tl.appendChild(li); });
    body.appendChild(el('p', 'lbl', S.progress)); body.appendChild(tl);
    body.appendChild(el('p', 'lbl', S.shipTo)); body.appendChild(el('p', 'addr', [o.contact.name, o.addr.street, o.addr.city + ', ' + o.addr.prov + ' ' + o.addr.zip].join('\n')));
    const wa = el('a', 'btn btn-g', S.askOrder); wa.href = waOrder(o); wa.target = '_blank'; wa.rel = 'noopener'; body.appendChild(wa);
    d.appendChild(body); list.appendChild(d);
  });
  if (orders[0]) { $('#db-last-id').textContent = orders[0].id; $('#db-last-st').textContent = STATUS(orders[0].status); }
  // tabs (hash based, deep-linkable)
  const panes = $$('.dpane', root), links = $$('.dnav a', root);
  const route = () => {
    const k = (location.hash || '#overview').slice(1); const ok = panes.some(p => p.id === k) ? k : 'overview';
    panes.forEach(p => p.hidden = p.id !== ok); links.forEach(l => l.setAttribute('aria-current', l.hash === '#' + ok ? 'page' : 'false'));
  };
  addEventListener('hashchange', route); route();
  const saved = (form) => { const m = $('.ok', form); m.hidden = false; setTimeout(() => m.hidden = true, 2600); };
  $('#pf-form').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target;
    if (!check(f, { name: req(S.e.name), phone: v => RX.phone(v) ? '' : S.e.phoneBad })) return;
    const b = $('button[type=submit]', f); busy(b, true);
    u = await RCShop.auth.update({ name: f.elements.name.value.trim(), phone: normPhone(f.elements.phone.value) }); busy(b, false); paint(); saved(f);
  });
  $('#ad-form').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target;
    if (!check(f, { street: req(S.e.street), city: req(S.e.city), prov: req(S.e.prov), zip: v => RX.zip(v) ? '' : S.e.zip })) return;
    const b = $('button[type=submit]', f); busy(b, true); const F = f.elements;
    u = await RCShop.auth.update({ addr: { street: F.street.value.trim(), city: F.city.value.trim(), prov: F.prov.value.trim(), zip: F.zip.value.trim() } }); busy(b, false); paint(); saved(f);
  });
  $('#pw-form').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target;
    if (!check(f, { old: req(S.e.pw), password: v => RX.pw(v) ? '' : S.e.pwShort })) return;
    const b = $('button[type=submit]', f); busy(b, true);
    try { await RCShop.auth.password(f.elements.old.value, f.elements.password.value); f.reset(); saved(f); }
    catch (err) { setErr(f.elements.old, S.e.badpass); f.elements.old.focus(); }
    busy(b, false);
  });
  $$('.db-out', root).forEach(b => b.addEventListener('click', () => { RCShop.auth.logout(); location.href = BASE + 'home/'; }));
}

({ checkout, thanks, auth, dashboard })[root.dataset.shop]();
})();
