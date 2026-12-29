const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const day = v => new Date(v).toLocaleDateString('th-TH');
let me = null, books = [], categories = [], popular = [], page = 'home', tab = 'all', category = '', slide = 0;
async function api(url, method = 'GET', body) {
  const res = await fetch('/api' + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด');
  return data;
}
function toast(m) { $('#toast').textContent = m; $('#toast').classList.add('show'); setTimeout(() => $('#toast').classList.remove('show'), 2800); }
const savedKey = () => 'saved-' + me.id;
const saved = () => { try { return JSON.parse(localStorage.getItem(savedKey())) || []; } catch { return []; } };
const input = (name, label, type = 'text', value = '', required = true) => `<div class="field"><label>${label}</label><input name="${name}" type="${type}" value="${esc(value)}" ${required ? 'required' : ''}></div>`;
const cover = b => `<div class="thumb">${b.cover_url ? `<img src="${esc(b.cover_url)}" alt="ปก ${esc(b.title)}">` : esc(b.title)}</div>`;
const card = b => `<article class="item">${cover(b)}<div><h4>${esc(b.title)}</h4><p>ผู้แต่ง: ${esc(b.author)}</p><p>สำนักพิมพ์: ${esc(b.publisher || '-')}</p><p>${esc(b.category_name || 'ไม่ระบุหมวด')}</p><span class="stock ${b.available_copies ? '' : 'out'}">ว่าง ${b.available_copies}/${b.total_copies} เล่ม</span>
<div class="actions"><button class="btn btn-primary" data-borrow="${b.id}" ${b.available_copies ? '' : 'disabled'}>ยืมหนังสือ</button><button class="btn btn-outline" data-save="${b.id}">${me && saved().includes(b.id) ? '★ เลิกบันทึก' : '☆ บันทึก'}</button><button class="btn btn-outline" data-detail="${b.id}">รายละเอียด</button></div></div></article>`;
const grid = list => list.length ? `<div class="grid">${list.map(card).join('')}</div>` : '<div class="empty">ยังไม่มีหนังสือในรายการนี้</div>';
function filtered() {
  const has = (v, q) => String(v ?? '').toLowerCase().includes(q.trim().toLowerCase());
  let list = books.filter(b => has([b.title, b.author, b.publisher, b.isbn].join(' '), $('#q').value) && has(b.author, $('#fAuthor').value) && has(b.publisher, $('#fPublisher').value) && has(b.publication_year, $('#fYear').value) && (!$('#fFree').checked || b.available_copies > 0) && inCategory(b, category));
  // แนะนำ = ถูกยืมบ่อย, ใหม่ = 8 เล่มล่าสุด
  if (tab === 'top') list = popular.map(p => list.find(b => b.id == p.id)).filter(Boolean);
  if (tab === 'new') list = list.slice(0, 8);
  return list;
}
// หมวดหลัก (เช่น 600) นับรวมหมวดย่อย (610, 620, ...)
function inCategory(b, id) {
  const name = categories.find(c => c.id == id)?.name || '';
  return !id || b.category_id == id || (/^\d00 /.test(name) && String(b.category_name).startsWith(name[0]) && /^\d{3} /.test(b.category_name));
}
async function render() {
  document.querySelectorAll('.menu button').forEach(b => b.classList.toggle('active', b.dataset.page === page));
  $('#userBox').innerHTML = me ? `<p>สวัสดี <b>${esc(me.full_name)}</b></p><button class="btn btn-primary" data-logout>ออกจากระบบ</button>`
    : `<form id="loginForm">${input('email', 'อีเมล', 'email')}${input('password', 'รหัสผ่าน', 'password')}<button class="btn btn-primary">เข้าสู่ระบบ</button></form><p><a href="#" data-register>สมัครสมาชิก</a> | <a href="#" data-forgot>ลืมรหัสผ่าน</a></p>`;
  $('#cats').innerHTML = [{ id: '', name: 'ทั้งหมด' }, ...categories].map(c => `<button class="row ${category == c.id ? 'active' : ''}" data-cat="${c.id}"><span>${esc(c.name)}</span><span>(${books.filter(b => inCategory(b, c.id)).length})</span></button>`).join('');
  $('#popular').innerHTML = popular.map(p => `<button class="row" data-detail="${p.id}"><span>${esc(p.title)}</span><span>ยืม ${p.loans}</span></button>`).join('') || '<p>ยังไม่มีข้อมูลการยืม</p>';
  const c = $('#content');
  if (['saved', 'loans', 'profile'].includes(page) && !me) c.innerHTML = '<div class="empty">กรุณาเข้าสู่ระบบก่อน ที่กล่องระบบผู้ใช้</div>';
  else if (page === 'home') c.innerHTML = `<div class="tabs">${[['top', 'หนังสือแนะนำ'], ['new', 'แนะนำหนังสือใหม่'], ['all', 'หนังสือทั้งหมด']].map(([k, n]) => `<button data-tab="${k}" class="${tab === k ? 'active' : ''}">${n}</button>`).join('')}</div>${grid(filtered())}`;
  else if (page === 'saved') c.innerHTML = '<h2>รายการบันทึก</h2>' + grid(books.filter(b => saved().includes(b.id)));
  else if (page === 'loans') {
    const rows = await api('/loans/mine');
    if (page !== 'loans') return;
    c.innerHTML = '<h2>ประวัติการยืมของฉัน</h2>' + (rows.map(l => `<div class="loan-row"><div><b>${esc(l.title)}</b><br><small>ยืม ${day(l.borrowed_at)} กำหนดคืน ${day(l.due_at)}</small></div><span>${l.status === 'returned' ? 'คืนแล้ว ' + day(l.returned_at) : new Date(l.due_at) < new Date() ? 'เกินกำหนด' : 'กำลังยืม'}</span></div>`).join('') || '<div class="empty">ยังไม่มีประวัติการยืม</div>');
  }
  else if (page === 'profile') c.innerHTML = `<h2>ข้อมูลส่วนตัว</h2><form id="profileForm"><p>อีเมล: ${esc(me.email)}</p>${input('fullName', 'ชื่อ-นามสกุล', 'text', me.full_name)}${input('password', 'รหัสผ่านใหม่ (เว้นว่างถ้าไม่เปลี่ยน)', 'password', '', false)}<button class="btn btn-primary">บันทึกข้อมูล</button></form>`;
  else if (page === 'guide') c.innerHTML = '<h2>คู่มือการใช้</h2><ol><li>สมัครสมาชิกหรือเข้าสู่ระบบ</li><li>ค้นหาหนังสือ แล้วกดยืมหนังสือ</li><li>ดูกำหนดคืนที่เมนูรายการยืมหนังสือ (ยืมได้ 14 วัน สูงสุด 5 รายการ)</li><li>นำหนังสือมาคืน แอดมินจะบันทึกการคืน</li></ol>';
  else c.innerHTML = '<h2>ติดต่อเรา</h2><p>หอสมุด มหาวิทยาลัยเทคโนโลยีราชมงคลสุวรรณภูมิ กรุณาติดต่อเจ้าหน้าที่ที่เคาน์เตอร์บริการ</p>';
}
async function load() { [books, categories, popular] = await Promise.all([api('/books'), api('/categories'), api('/popular')]); await render(); }
function open(html) { $('#modalContent').innerHTML = html; $('#modal').classList.remove('hidden'); }
document.addEventListener('click', async e => {
  const el = e.target.closest('button,a'); if (!el) return;
  const d = el.dataset;
  try {
    if (d.page) { page = d.page; await render(); }
    if (d.tab) { tab = d.tab; await render(); }
    if (d.cat !== undefined) { category = d.cat; page = 'home'; await render(); }
    if (d.slide) showSlide(+d.slide);
    if ('register' in d) { e.preventDefault(); open(`<h2>สมัครสมาชิก</h2><form id="registerForm">${input('fullName', 'ชื่อ-นามสกุล')}${input('email', 'อีเมล', 'email')}${input('password', 'รหัสผ่าน (อย่างน้อย 8 ตัว)', 'password')}<button class="btn btn-primary">สร้างบัญชี</button></form>`); }
    if ('forgot' in d) { e.preventDefault(); open('<h2>ลืมรหัสผ่าน</h2><p>กรุณาติดต่อเจ้าหน้าที่หอสมุดเพื่อตั้งรหัสผ่านใหม่</p>'); }
    if ('logout' in d) { await api('/auth/logout', 'POST'); me = null; page = 'home'; await render(); }
    if (d.detail) { const b = books.find(x => x.id == d.detail); if (b) open(`<h2>${esc(b.title)}</h2>${cover(b)}<p>ผู้แต่ง: ${esc(b.author)}</p><p>สำนักพิมพ์: ${esc(b.publisher || '-')} ปีที่พิมพ์: ${esc(b.publication_year || '-')}</p><p>ISBN: ${esc(b.isbn || '-')}</p><p>${esc(b.description || 'ไม่มีรายละเอียดเพิ่มเติม')}</p>`); }
    if ((d.borrow || d.save) && !me) return toast('กรุณาเข้าสู่ระบบก่อน');
    if (d.borrow) { await api('/loans', 'POST', { bookId: d.borrow }); toast('ยืมสำเร็จ กำหนดคืนใน 14 วัน'); await load(); }
    if (d.save) { const id = books.find(x => x.id == d.save).id, list = saved(); localStorage.setItem(savedKey(), JSON.stringify(list.includes(id) ? list.filter(x => x !== id) : [...list, id])); await render(); }
  } catch (err) { toast(err.message); }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, body = Object.fromEntries(new FormData(f));
  try {
    if (f.id === 'find') { page = 'home'; tab = 'all'; }
    if (f.id === 'loginForm' || f.id === 'registerForm') { me = (await api('/auth/' + (f.id === 'loginForm' ? 'login' : 'register'), 'POST', body)).user; $('#modal').classList.add('hidden'); toast('เข้าสู่ระบบแล้ว'); }
    if (f.id === 'profileForm') { me = (await api('/auth/profile', 'PUT', body)).user; toast('บันทึกแล้ว'); }
    await render();
  } catch (err) { toast(err.message); }
});
const slides = [['คลังหนังสือและยืม-คืนออนไลน์', 'ค้นหาง่าย ยืมได้ทันที'], ['ยืมได้นาน 14 วัน', 'สมาชิกยืมพร้อมกันได้สูงสุด 5 รายการ'], ['เปิดโลกความรู้ได้ทุกที่', 'สมัครสมาชิกแล้วเริ่มค้นคว้าได้เลย']];
function showSlide(n) { slide = n; $('#slideTitle').textContent = slides[n][0]; $('#slideText').textContent = slides[n][1]; $('#dots').innerHTML = slides.map((_, i) => `<button data-slide="${i}" class="${i === n ? 'active' : ''}">${i + 1}</button>`).join(''); }
$('#more').onclick = () => $('#advanced').classList.toggle('hidden');
$('#close').onclick = () => $('#modal').classList.add('hidden');
showSlide(0); setInterval(() => showSlide((slide + 1) % slides.length), 6000);
(async () => { try { me = (await api('/auth/me')).user; } catch { me = null; } try { await load(); } catch (e) { toast(e.message); } })();
