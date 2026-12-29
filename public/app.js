const $ = s => document.querySelector(s);
let currentUser = null, categories = [], books = [], searchTimer;
async function api(url, options={}) {
  const res = await fetch('/api'+url,{credentials:'same-origin',headers:{'Content-Type':'application/json',...(options.headers||{})},...options});
  const data = await res.json().catch(()=>({}));
  if(!res.ok) throw new Error(data.error||'เกิดข้อผิดพลาด');
  return data;
}
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2800)}
function escapeHtml(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function showAuth(mode){$('#modal').classList.remove('hidden');$('#modalContent').innerHTML=`
<h2>${mode==='login'?'เข้าสู่ระบบสมาชิก':'สมัครสมาชิก'}</h2>
<form id="authForm">${mode==='register'?'<div class="field"><label>ชื่อ-นามสกุล</label><input name="fullName" required></div>':''}
<div class="field"><label>อีเมล</label><input name="email" type="email" required></div>
<div class="field"><label>รหัสผ่าน ${mode==='register'?'(อย่างน้อย 8 ตัวอักษร)':''}</label><input name="password" type="password" minlength="${mode==='register'?8:1}" required></div>
<button class="btn btn-primary" type="submit">${mode==='login'?'เข้าสู่ระบบ':'สร้างบัญชีสมาชิก'}</button></form>
<p style="font-size:13px;text-align:center;color:#788"> ${mode==='login'?'ยังไม่มีบัญชี?':'มีบัญชีแล้ว?'} <a href="#" id="switchAuth">${mode==='login'?'สมัครสมาชิก':'เข้าสู่ระบบ'}</a></p>`;
$('#switchAuth').onclick=e=>{e.preventDefault();showAuth(mode==='login'?'register':'login')};
$('#authForm').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));try{const d=await api('/auth/'+(mode==='login'?'login':'register'),{method:'POST',body:JSON.stringify(f)});currentUser=d.user;closeModal();renderAccount();toast('เข้าสู่ระบบเรียบร้อย');await refreshPrivate()}catch(err){toast(err.message)}};
}
function closeModal(){$('#modal').classList.add('hidden')}
function renderAccount(){const a=$('#accountArea');if(!currentUser){a.innerHTML=`<button class="btn btn-outline" onclick="showAuth('login')">เข้าสู่ระบบ</button><button class="btn btn-primary" onclick="showAuth('register')">สมัครสมาชิก</button>`;$('#myLoansLink').classList.add('hidden');$('#adminLink').classList.add('hidden');$('#myloans').classList.add('hidden');return}
$('#myloans').classList.remove('hidden');
a.innerHTML=`<span style="font-size:13px;align-self:center">สวัสดี ${escapeHtml(currentUser.full_name||currentUser.name)}</span><button class="btn btn-outline" onclick="logout()">ออกจากระบบ</button>`;$('#myLoansLink').classList.remove('hidden');if(currentUser.role==='admin')$('#adminLink').classList.remove('hidden');}
async function logout(){await api('/auth/logout',{method:'POST'});currentUser=null;renderAccount();$('#myloans').classList.add('hidden');toast('ออกจากระบบแล้ว')}
async function loadCategories(){categories=await api('/categories');$('#categoryFilter').innerHTML='<option value="">ทุกหมวดหมู่</option>'+categories.map(c=>`<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}
function debouncedLoad(){clearTimeout(searchTimer);searchTimer=setTimeout(loadBooks,300)}
async function loadBooks(){try{const q=encodeURIComponent($('#searchInput').value||''),c=encodeURIComponent($('#categoryFilter').value||'');books=await api(`/books?q=${q}&category=${c}`);$('#bookCount').textContent=books.length.toLocaleString('th-TH');$('#bookGrid').innerHTML=books.length?books.map(b=>`<article class="book-card"><div class="cover">${b.cover_url?`<img src="${escapeHtml(b.cover_url)}" alt="ปก ${escapeHtml(b.title)}" onerror="this.remove()">`:'📚'}</div><div class="book-info"><h3>${escapeHtml(b.title)}</h3><p>ผู้แต่ง: ${escapeHtml(b.author)}</p><p>${escapeHtml(b.category_name||'ไม่ระบุหมวด')}</p><div class="book-meta"><span>${b.isbn?'ISBN '+escapeHtml(b.isbn):'หนังสือทั่วไป'}</span><span class="${b.available_copies>0?'available':'unavailable'}">${b.available_copies>0?'ว่าง '+b.available_copies+' เล่ม':'ถูกยืมหมด'}</span></div><button class="btn btn-primary" onclick="borrowBook(${b.id})" ${b.available_copies<1?'disabled':''}>ขอยืมหนังสือ</button></div></article>`).join(''):'<div class="empty">ไม่พบหนังสือที่ค้นหา</div>'}catch(e){$('#bookGrid').innerHTML='<div class="empty">ยังโหลดข้อมูลไม่ได้ กรุณาตรวจสอบการเชื่อมต่อฐานข้อมูล</div>'}}
async function borrowBook(id){if(!currentUser){showAuth('login');return}try{await api('/loans',{method:'POST',body:JSON.stringify({bookId:id})});toast('ส่งคำขอยืมสำเร็จ กำหนดคืน 14 วัน');await loadBooks();await loadMyLoans()}catch(e){toast(e.message)}}
async function refreshPrivate(){if(!currentUser)return;await loadMyLoans()}
async function loadMyLoans(){if(!currentUser)return;try{const rows=await api('/loans/mine');$('#myLoansList').innerHTML=rows.length?rows.map(l=>`<div class="loan-row"><div><b>${escapeHtml(l.title)}</b><br><small>ยืมเมื่อ ${new Date(l.borrowed_at).toLocaleDateString('th-TH')} · กำหนดคืน ${new Date(l.due_at).toLocaleDateString('th-TH')}</small></div><span class="${l.status==='returned'?'available':'unavailable'}">${l.status==='returned'?'คืนแล้ว '+new Date(l.returned_at).toLocaleDateString('th-TH'):new Date(l.due_at)<new Date()?'เกินกำหนด':'กำลังยืม'}</span></div>`).join(''):'<div class="empty">ยังไม่มีประวัติการยืม</div>'}catch(e){toast(e.message)}}
async function init(){try{await loadCategories();await loadBooks();try{const d=await api('/auth/me');currentUser=d.user;renderAccount();await refreshPrivate()}catch{renderAccount()}}catch(e){toast(e.message)}}
init();
