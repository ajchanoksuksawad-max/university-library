require('dotenv').config();
const express = require('express');
const path = require('path');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) console.warn('คำเตือน: ยังไม่ได้กำหนด DATABASE_URL');
if (!process.env.JWT_SECRET) console.warn('คำเตือน: ยังไม่ได้กำหนด JWT_SECRET');
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
  max: 10,
  idleTimeoutMillis: 30000
});
const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });

function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role, name: user.full_name }, process.env.JWT_SECRET, { expiresIn: '7d' });
}
function setAuthCookie(res, token) {
  res.cookie('library_token', token, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000, path: '/'
  });
}
function auth(req, res, next) {
  const token = req.cookies.library_token;
  if (!token) return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อน' });
  let data;
  try { data = jwt.verify(token, process.env.JWT_SECRET); }
  catch { res.clearCookie('library_token'); return res.status(401).json({ error: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' }); }
  // อ่านสิทธิ์ล่าสุดจากฐานข้อมูล เผื่อบัญชีถูกลบหรือเปลี่ยนสิทธิ์
  pool.query('SELECT id,role FROM users WHERE id=$1', [data.id]).then(({ rows }) => {
    if (!rows[0]) return res.status(401).json({ error: 'ไม่พบบัญชีผู้ใช้' });
    req.user = rows[0]; next();
  }).catch(next);
}
function admin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'เฉพาะผู้ดูแลระบบเท่านั้น' });
  next();
}
const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);

app.get('/api/health', asyncRoute(async (_req,res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok', database: 'connected' });
}));

app.post('/api/auth/register', authLimiter, asyncRoute(async (req,res) => {
  const { fullName, email, password } = req.body || {};
  if (!fullName?.trim() || !email?.trim() || !/^\S+@\S+\.\S+$/.test(email) || !password || password.length < 8)
    return res.status(400).json({ error: 'กรอกชื่อ อีเมลให้ถูกต้อง และรหัสผ่านอย่างน้อย 8 ตัวอักษร' });
  const hash = await bcrypt.hash(password, 12);
  try {
    const { rows } = await pool.query(
      'INSERT INTO users(full_name,email,password_hash) VALUES($1,LOWER($2),$3) RETURNING id,full_name,email,role',
      [fullName.trim(), email.trim(), hash]);
    const user = rows[0]; setAuthCookie(res, signToken(user)); res.status(201).json({ user });
  } catch (e) { if (e.code === '23505') return res.status(409).json({ error: 'อีเมลนี้ถูกใช้งานแล้ว' }); throw e; }
}));
app.post('/api/auth/login', authLimiter, asyncRoute(async (req,res) => {
  const { email, password } = req.body || {};
  const { rows } = await pool.query('SELECT * FROM users WHERE email=LOWER($1)', [email || '']);
  if (!rows[0] || !(await bcrypt.compare(password || '', rows[0].password_hash)))
    return res.status(401).json({ error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' });
  const u = rows[0], user = { id:u.id, full_name:u.full_name, email:u.email, role:u.role };
  setAuthCookie(res, signToken(user)); res.json({ user });
}));
app.post('/api/auth/logout', (_req,res) => { res.clearCookie('library_token', { path: '/' }); res.json({ ok:true }); });
app.get('/api/auth/me', auth, asyncRoute(async (req,res) => {
  const { rows } = await pool.query('SELECT id,full_name,email,role,created_at FROM users WHERE id=$1', [req.user.id]);
  if (!rows[0]) return res.status(401).json({ error:'ไม่พบบัญชีผู้ใช้' });
  res.json({ user: rows[0] });
}));

app.get('/api/categories', asyncRoute(async (_req,res) => {
  const { rows } = await pool.query('SELECT id,name FROM categories ORDER BY name');
  res.json(rows);
}));
app.get('/api/books', asyncRoute(async (req,res) => {
  const q = (req.query.q || '').trim();
  const category = req.query.category || '';
  const params = [];
  let where = 'WHERE 1=1';
  if (q) { params.push(`%${q}%`); where += ` AND (b.title ILIKE $${params.length} OR b.author ILIKE $${params.length} OR COALESCE(b.isbn,'') ILIKE $${params.length})`; }
  if (category) { params.push(category); where += ` AND b.category_id=$${params.length}`; }
  const { rows } = await pool.query(
    `SELECT b.*, c.name AS category_name FROM books b LEFT JOIN categories c ON c.id=b.category_id ${where} ORDER BY b.created_at DESC LIMIT 2000`, params);
  res.json(rows);
}));
app.get('/api/books/:id', asyncRoute(async (req,res) => {
  const { rows } = await pool.query('SELECT b.*,c.name AS category_name FROM books b LEFT JOIN categories c ON c.id=b.category_id WHERE b.id=$1',[req.params.id]);
  if (!rows[0]) return res.status(404).json({error:'ไม่พบหนังสือ'});
  res.json(rows[0]);
}));
app.post('/api/books', auth, admin, asyncRoute(async (req,res) => {
  const { isbn,title,author,publisher,publicationYear,description,coverUrl,categoryId,totalCopies } = req.body || {};
  if (!title?.trim() || !author?.trim()) return res.status(400).json({error:'กรุณาระบุชื่อหนังสือและผู้แต่ง'});
  const copies = Math.max(0, Number.parseInt(totalCopies,10) || 1);
  try {
    const { rows } = await pool.query(
      `INSERT INTO books(isbn,title,author,publisher,publication_year,description,cover_url,category_id,total_copies,available_copies)
       VALUES(NULLIF($1,''),$2,$3,$4,$5,$6,$7,$8,$9,$9) RETURNING *`,
      [isbn||'',title.trim(),author.trim(),publisher||null,publicationYear||null,description||null,coverUrl||null,categoryId||null,copies]);
    res.status(201).json(rows[0]);
  } catch(e) { if(e.code==='23505') return res.status(409).json({error:'ISBN นี้มีในระบบแล้ว'}); throw e; }
}));
app.put('/api/books/:id', auth, admin, asyncRoute(async (req,res) => {
  const { isbn,title,author,publisher,publicationYear,description,coverUrl,categoryId,totalCopies } = req.body || {};
  if (!title?.trim() || !author?.trim()) return res.status(400).json({error:'กรุณาระบุชื่อหนังสือและผู้แต่ง'});
  const { rows: old } = await pool.query('SELECT * FROM books WHERE id=$1',[req.params.id]);
  if(!old[0]) return res.status(404).json({error:'ไม่พบหนังสือ'});
  const borrowed = old[0].total_copies - old[0].available_copies;
  const total = Math.max(borrowed, Number.parseInt(totalCopies,10) || 0);
  const { rows } = await pool.query(
    `UPDATE books SET isbn=NULLIF($1,''),title=$2,author=$3,publisher=$4,publication_year=$5,description=$6,cover_url=$7,category_id=$8,total_copies=$9,available_copies=$9-$10,updated_at=NOW()
     WHERE id=$11 RETURNING *`,
    [isbn||'',title.trim(),author.trim(),publisher||null,publicationYear||null,description||null,coverUrl||null,categoryId||null,total,borrowed,req.params.id]);
  res.json(rows[0]);
}));
app.delete('/api/books/:id', auth, admin, asyncRoute(async (req,res) => {
  const { rowCount } = await pool.query('DELETE FROM books WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM loans WHERE book_id=$1)',[req.params.id]);
  if(!rowCount) return res.status(409).json({error:'ลบไม่ได้: ไม่พบหนังสือหรือมีประวัติการยืมอยู่'});
  res.json({ok:true});
}));

app.get('/api/loans/mine', auth, asyncRoute(async (req,res) => {
  const { rows } = await pool.query(
    `SELECT l.*,b.title,b.author,b.cover_url FROM loans l JOIN books b ON b.id=l.book_id WHERE l.user_id=$1 ORDER BY l.created_at DESC`,[req.user.id]);
  res.json(rows);
}));
app.post('/api/loans', auth, asyncRoute(async (req,res) => {
  const bookId = Number(req.body?.bookId);
  if(!Number.isInteger(bookId) || bookId<1) return res.status(400).json({error:'เลือกหนังสือไม่ถูกต้อง'});
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT * FROM books WHERE id=$1 FOR UPDATE',[bookId]);
    if(!rows[0]) { await client.query('ROLLBACK'); return res.status(404).json({error:'ไม่พบหนังสือ'}); }
    if(rows[0].available_copies<1) { await client.query('ROLLBACK'); return res.status(409).json({error:'หนังสือเล่มนี้ถูกยืมหมดแล้ว'}); }
    const active = await client.query("SELECT COUNT(*)::int AS n FROM loans WHERE user_id=$1 AND status='borrowed'",[req.user.id]);
    if(active.rows[0].n>=5) { await client.query('ROLLBACK'); return res.status(409).json({error:'ยืมพร้อมกันได้สูงสุด 5 รายการ'}); }
    const due = new Date(Date.now()+14*24*60*60*1000);
    const loan = await client.query("INSERT INTO loans(user_id,book_id,due_at) VALUES($1,$2,$3) RETURNING *",[req.user.id,bookId,due]);
    await client.query('UPDATE books SET available_copies=available_copies-1 WHERE id=$1',[bookId]);
    await client.query('COMMIT'); res.status(201).json(loan.rows[0]);
  } catch(e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}));
app.get('/api/loans', auth, admin, asyncRoute(async (_req,res) => {
  const { rows } = await pool.query(
    `SELECT l.*,u.full_name,u.email,b.title,b.author FROM loans l JOIN users u ON u.id=l.user_id JOIN books b ON b.id=l.book_id ORDER BY l.created_at DESC LIMIT 500`);
  res.json(rows);
}));
app.post('/api/loans/:id/return', auth, admin, asyncRoute(async (req,res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query("SELECT * FROM loans WHERE id=$1 FOR UPDATE",[req.params.id]);
    if(!rows[0] || rows[0].status==='returned') { await client.query('ROLLBACK'); return res.status(409).json({error:'ไม่พบรายการหรือคืนแล้ว'}); }
    await client.query("UPDATE loans SET status='returned',returned_at=NOW() WHERE id=$1",[req.params.id]);
    await client.query('UPDATE books SET available_copies=LEAST(total_copies,available_copies+1) WHERE id=$1',[rows[0].book_id]);
    await client.query('COMMIT'); res.json({ok:true});
  } catch(e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}));

require('./admin-routes')(app, { pool, auth, admin, asyncRoute });
require('./import-books')(app, { pool, auth, admin, asyncRoute });
app.get('*', (_req,res) => res.sendFile(path.join(__dirname,'public','index.html')));
app.use((err,_req,res,_next) => {
  console.error(err);
  if (err.code === '23503') return res.status(400).json({error:'ข้อมูลที่เลือกไม่ถูกต้อง'});
  res.status(500).json({error: process.env.NODE_ENV==='production' ? 'เกิดข้อผิดพลาดในระบบ กรุณาลองใหม่' : err.message});
});
const port = process.env.PORT || 3000;
// สร้างตาราง หมวดหมู่ และแอดมินคนแรกอัตโนมัติ (ไม่ต้องใช้ Shell)
async function setup() {
  await pool.query(require('fs').readFileSync(path.join(__dirname, 'db/schema.sql'), 'utf8'));
  await pool.query('ALTER TABLE books ADD COLUMN IF NOT EXISTS recommended BOOLEAN NOT NULL DEFAULT false');
  // หมวดหมู่ระบบดิวอี้ ใส่ครั้งแรกครั้งเดียว และลบหมวดเริ่มต้นเดิมที่ไม่มีหนังสือ
  const { rows } = await pool.query("SELECT 1 FROM categories WHERE name LIKE '000 %'");
  if (!rows[0]) {
    await pool.query('DELETE FROM categories c WHERE name=ANY($1) AND NOT EXISTS(SELECT 1 FROM books WHERE category_id=c.id)',
      [['ทั่วไป','วิทยาศาสตร์และเทคโนโลยี','วิศวกรรมศาสตร์','บริหารธุรกิจ','ภาษาและมนุษยศาสตร์','วิทยานิพนธ์']]);
    for (const name of ['000 ความรู้ทั่วไป','100 ปรัชญาและจิตวิทยา','200 ศาสนา','300 สังคมศาสตร์','400 ภาษา','500 วิทยาศาสตร์','600 เทคโนโลยี (วิทยาศาสตร์ประยุกต์)','610 แพทยศาสตร์','620 วิศวกรรม','630 เกษตรศาสตร์','650 การจัดการธุรกิจ','670 อุตสาหกรรม','700 ศิลปะและนันทนาการ','800 วรรณคดี','900 ประวัติศาสตร์และภูมิศาสตร์'])
      await pool.query('INSERT INTO categories(name) VALUES($1) ON CONFLICT DO NOTHING', [name]);
  }
  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD?.length >= 12)
    await pool.query("INSERT INTO users(full_name,email,password_hash,role) VALUES($1,LOWER($2),$3,'admin') ON CONFLICT(email) DO NOTHING",
      [ADMIN_NAME || 'ผู้ดูแลระบบ', ADMIN_EMAIL, await bcrypt.hash(ADMIN_PASSWORD, 12)]);
}
setup().then(() => app.listen(port, () => console.log(`University Library running on port ${port}`)))
  .catch(e => { console.error(e); process.exit(1); });
