const bcrypt = require('bcryptjs');
module.exports = (app, { pool, auth, admin, asyncRoute }) => {
  const fail = (status, message) => Object.assign(new Error(message), { status });
  const route = (method, url, fn) => app[method]('/api/admin' + url, auth, admin, asyncRoute(async (req, res) => {
    try { res.json(await fn(req) || { ok: true }); }
    catch (e) {
      if (e.status) return res.status(e.status).json({ error: e.message });
      if (e.code === '23505') return res.status(409).json({ error: 'ข้อมูลซ้ำกับที่มีอยู่' });
      if (e.code === '23503') return res.status(409).json({ error: 'ลบไม่ได้ เพราะมีประวัติการยืมอยู่' });
      throw e;
    }
  }));
  const tx = async fn => {
    const c = await pool.connect();
    try { await c.query('BEGIN'); await fn(c); await c.query('COMMIT'); }
    catch (e) { await c.query('ROLLBACK'); throw e; }
    finally { c.release(); }
  };
  const recount = (c, id) => c.query("UPDATE books SET available_copies=GREATEST(0,total_copies-(SELECT COUNT(*) FROM loans WHERE book_id=$1 AND status='borrowed')) WHERE id=$1", [id]);
  const takeCopy = async (c, id) => {
    const { rows } = await c.query('SELECT available_copies FROM books WHERE id=$1 FOR UPDATE', [id]);
    if (!rows[0] || rows[0].available_copies < 1) throw fail(409, 'หนังสือไม่ว่าง');
  };

  route('get', '/users', async () => (await pool.query('SELECT id,full_name,email,role FROM users ORDER BY id')).rows);
  const saveUser = async req => {
    const { full_name, email, role, password } = req.body;
    const id = req.params.id;
    if (!full_name?.trim() || !/^\S+@\S+\.\S+$/.test(email || '') || !['member', 'admin'].includes(role)) throw fail(400, 'ข้อมูลสมาชิกไม่ถูกต้อง');
    if ((!id || password) && (password || '').length < (role === 'admin' ? 12 : 8)) throw fail(400, 'รหัสผ่านสมาชิกอย่างน้อย 8 ตัว แอดมินอย่างน้อย 12 ตัว');
    if (id == req.user.id && role !== 'admin') throw fail(400, 'ลดสิทธิ์บัญชีตัวเองไม่ได้');
    const hash = password ? await bcrypt.hash(password, 12) : null;
    const values = [full_name.trim(), email.trim().toLowerCase(), role, hash];
    if (id) await pool.query('UPDATE users SET full_name=$1,email=$2,role=$3,password_hash=COALESCE($4,password_hash) WHERE id=$5', [...values, id]);
    else await pool.query('INSERT INTO users(full_name,email,role,password_hash) VALUES($1,$2,$3,$4)', values);
  };
  route('post', '/users', saveUser);
  route('put', '/users/:id', saveUser);
  route('delete', '/users/:id', async req => {
    if (req.params.id == req.user.id) throw fail(400, 'ลบบัญชีตัวเองไม่ได้');
    await pool.query('DELETE FROM users WHERE id=$1', [req.params.id]);
  });

  const catName = req => { const n = req.body.name?.trim(); if (!n) throw fail(400, 'กรุณาระบุชื่อหมวดหมู่'); return n; };
  route('post', '/categories', async req => { await pool.query('INSERT INTO categories(name) VALUES($1)', [catName(req)]); });
  route('put', '/categories/:id', async req => { await pool.query('UPDATE categories SET name=$1 WHERE id=$2', [catName(req), req.params.id]); });
  route('delete', '/categories/:id', async req => { await pool.query('DELETE FROM categories WHERE id=$1', [req.params.id]); });

  route('post', '/loans', req => tx(async c => {
    const { user_id, book_id, due_at } = req.body;
    if (!user_id || !book_id || !due_at) throw fail(400, 'กรอกข้อมูลให้ครบ');
    await takeCopy(c, book_id);
    await c.query('INSERT INTO loans(user_id,book_id,due_at) VALUES($1,$2,$3)', [user_id, book_id, due_at]);
    await recount(c, book_id);
  }));
  route('put', '/loans/:id', req => tx(async c => {
    const { due_at, status } = req.body;
    if (!due_at || !['borrowed', 'returned'].includes(status)) throw fail(400, 'ข้อมูลไม่ถูกต้อง');
    const { rows: [l] } = await c.query('SELECT * FROM loans WHERE id=$1 FOR UPDATE', [req.params.id]);
    if (!l) throw fail(404, 'ไม่พบรายการ');
    if (l.status === 'returned' && status === 'borrowed') await takeCopy(c, l.book_id);
    await c.query("UPDATE loans SET due_at=$1,status=$2::varchar,returned_at=CASE WHEN $2::varchar='returned' THEN COALESCE(returned_at,NOW()) END WHERE id=$3", [due_at, status, l.id]);
    await recount(c, l.book_id);
  }));
  route('delete', '/loans/:id', req => tx(async c => {
    const { rows: [l] } = await c.query('DELETE FROM loans WHERE id=$1 RETURNING book_id', [req.params.id]);
    if (l) await recount(c, l.book_id);
  }));
  app.get('/api/popular', asyncRoute(async (_req, res) => {
    res.json((await pool.query('SELECT b.id,b.title,COUNT(l.id)::int AS loans FROM books b JOIN loans l ON l.book_id=b.id GROUP BY b.id ORDER BY loans DESC LIMIT 5')).rows);
  }));
  app.put('/api/auth/profile', auth, asyncRoute(async (req, res) => {
    const { fullName, password } = req.body || {};
    const min = req.user.role === 'admin' ? 12 : 8;
    if (!fullName?.trim() || (password && password.length < min)) return res.status(400).json({ error: `กรอกชื่อ และรหัสผ่านใหม่อย่างน้อย ${min} ตัว` });
    const hash = password ? await bcrypt.hash(password, 12) : null;
    const { rows } = await pool.query('UPDATE users SET full_name=$1,password_hash=COALESCE($2,password_hash) WHERE id=$3 RETURNING id,full_name,email,role', [fullName.trim(), hash, req.user.id]);
    res.json({ user: rows[0] });
  }));

};
