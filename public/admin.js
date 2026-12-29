const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const day = v => v ? new Date(v).toLocaleDateString('th-TH') : '—';
let tab = 'books', rows = [], refs = {}, me;
async function api(url, method = 'GET', body) {
  const res = await fetch('/api' + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด');
  return data;
}
function toast(m) { $('#toast').textContent = m; $('#toast').classList.add('show'); setTimeout(() => $('#toast').classList.remove('show'), 2800); }
const options = (list, label) => list.map(x => [x.id, label(x)]);
// แต่ละแท็บ: ฟิลด์ฟอร์มคือ [ชื่อ, ป้าย, ชนิดหรือตัวเลือก, บังคับกรอก]
const tabs = {
  books: { name: 'หนังสือ', url: '/books', save: '/books', cols: { 'ชื่อ': r => r.title, 'ผู้แต่ง': r => r.author, 'ว่าง/ทั้งหมด': r => `${r.available_copies}/${r.total_copies}` },
    fields: () => [['title','ชื่อหนังสือ','text',1],['author','ผู้แต่ง','text',1],['isbn','ISBN'],['publisher','สำนักพิมพ์'],['publicationYear','ปีที่พิมพ์','number'],['categoryId','หมวดหมู่',[['','ไม่ระบุ'],...options(refs.categories, c => c.name)]],['totalCopies','จำนวนเล่ม (อย่างน้อย 1 เมื่อเพิ่มใหม่)','number',1],['coverUrl','URL รูปปก'],['description','รายละเอียด']],
    fill: r => ({ ...r, publicationYear: r.publication_year, categoryId: r.category_id, totalCopies: r.total_copies ?? 1, coverUrl: r.cover_url }) },
  categories: { name: 'หมวดหมู่', url: '/categories', cols: { 'ชื่อหมวดหมู่': r => r.name }, fields: () => [['name','ชื่อหมวดหมู่','text',1]] },
  users: { name: 'สมาชิก', url: '/admin/users', cols: { 'ชื่อ': r => r.full_name, 'อีเมล': r => r.email, 'สิทธิ์': r => r.role },
    fields: id => [['full_name','ชื่อ-นามสกุล','text',1],['email','อีเมล','email',1],['role','สิทธิ์',[['member','สมาชิก'],['admin','แอดมิน']]],['password', id ? 'รหัสผ่านใหม่ (เว้นว่างถ้าไม่เปลี่ยน)' : 'รหัสผ่าน','password',!id]] },
  loans: { name: 'ยืม-คืน', url: '/loans', save: '/admin/loans', cols: { 'ผู้ยืม': r => `${r.full_name} (${r.email})`, 'หนังสือ': r => r.title, 'ยืม': r => day(r.borrowed_at), 'กำหนดคืน': r => day(r.due_at), 'คืนเมื่อ': r => day(r.returned_at), 'สถานะ': r => r.status === 'returned' ? 'คืนแล้ว' : new Date(r.due_at) < new Date() ? 'เกินกำหนด' : 'กำลังยืม' },
    fields: id => id ? [['due_at','กำหนดคืน','date',1],['status','สถานะ',[['borrowed','กำลังยืม'],['returned','คืนแล้ว']]]]
      : [['user_id','ผู้ยืม',options(refs.users, u => `${u.full_name} (${u.email})`)],['book_id','หนังสือ',options(refs.books, b => `${b.title} (ว่าง ${b.available_copies})`)],['due_at','กำหนดคืน','date',1]],
    fill: r => ({ ...r, due_at: r.due_at ? new Date(r.due_at).toLocaleDateString('en-CA') : '' }) }
};
const saveUrl = () => tabs[tab].save || (tab === 'categories' ? '/admin/categories' : tabs[tab].url);
async function load() {
  const current = tab, t = tabs[current], data = await api(t.url);
  if (current !== tab) return;
  rows = data;
  $('#tabs').innerHTML = Object.entries(tabs).map(([k, v]) => `<button data-tab="${k}" class="${k === tab ? 'active' : ''}">${v.name}</button>`).join('');
  $('#add').textContent = '+ เพิ่ม' + t.name;
  $('#list').innerHTML = `<table><tr>${Object.keys(t.cols).map(c => `<th>${c}</th>`).join('')}<th>จัดการ</th></tr>${rows.map(r => `<tr>${Object.values(t.cols).map(f => `<td>${esc(f(r))}</td>`).join('')}<td><button class="btn btn-outline" data-edit="${r.id}">แก้ไข</button> <button class="btn btn-outline" data-del="${r.id}">ลบ</button></td></tr>`).join('')}</table>${rows.length ? '' : '<div class="empty">ยังไม่มีข้อมูล กดปุ่มเพิ่มด้านบน</div>'}`;
}
async function openForm(id) {
  if (tab === 'books') refs.categories = await api('/categories');
  if (tab === 'loans' && !id) { refs.users = await api('/admin/users'); refs.books = await api('/books'); }
  const t = tabs[tab], row = rows.find(r => r.id == id) || {}, value = t.fill ? t.fill(row) : row;
  $('#form').innerHTML = `<h2>${id ? 'แก้ไข' : 'เพิ่ม'}${t.name}</h2>` + t.fields(id).map(([n, label, type = 'text', req]) => `<div class="field"><label>${label}</label>${Array.isArray(type)
    ? `<select name="${n}">${type.map(([v, l]) => `<option value="${v}" ${String(value[n] ?? '') === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
    : `<input name="${n}" type="${type}" value="${esc(value[n])}" ${req ? 'required' : ''}>`}</div>`).join('') + '<button class="btn btn-primary">บันทึก</button>';
  $('#form').onsubmit = async e => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    if (body.due_at) body.due_at += 'T23:59:59+07:00';
    try { await api(saveUrl() + (id ? '/' + id : ''), id ? 'PUT' : 'POST', body); $('#modal').classList.add('hidden'); toast('บันทึกแล้ว'); await load(); }
    catch (err) { toast(err.message); }
  };
  $('#modal').classList.remove('hidden');
}
document.addEventListener('click', async e => {
  const d = e.target.dataset;
  try {
    if (d.tab) { tab = d.tab; await load(); }
    if (d.edit) await openForm(d.edit);
    if (d.del && confirm('ยืนยันการลบรายการนี้?')) { await api(saveUrl() + '/' + d.del, 'DELETE'); toast('ลบแล้ว'); await load(); }
  } catch (err) { toast(err.message); }
});
$('#add').onclick = () => openForm().catch(e => toast(e.message));
$('#import').onclick = async e => {
  if (!confirm('นำเข้าหนังสือสูงสุด 400 เล่มจาก Open Library?')) return;
  const button = e.target; button.disabled = true; button.textContent = 'กำลังนำเข้า รอ 1-3 นาที...';
  try { const r = await api('/admin/import', 'POST'); alert(`เพิ่มหนังสือแล้ว ${r.added} เล่ม`); await load(); }
  catch (err) { toast(err.message); }
  button.disabled = false; button.textContent = 'นำเข้าหนังสือพร้อมรูป 400 เล่ม';
};
$('#close').onclick = () => $('#modal').classList.add('hidden');
$('#logout').onclick = async () => { await api('/auth/logout', 'POST'); location.reload(); };
async function start() {
  try { me = (await api('/auth/me')).user; } catch { me = null; }
  $('#login').classList.toggle('hidden', me?.role === 'admin');
  $('#panel').classList.toggle('hidden', me?.role !== 'admin');
  $('#logout').classList.toggle('hidden', !me);
  if (me?.role === 'admin') await load(); else if (me) toast('บัญชีนี้ไม่ใช่แอดมิน');
}
$('#login').onsubmit = async e => { e.preventDefault(); try { await api('/auth/login', 'POST', Object.fromEntries(new FormData(e.target))); await start(); } catch (err) { toast(err.message); } };
start().catch(e => toast(e.message));
