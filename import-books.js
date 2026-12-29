// นำเข้าข้อมูลหนังสือจริงพร้อมรูปปกจาก Open Library (แนะนำ 200 + ใหม่ 200)
const SUBJECTS = { '000': 'computer science', '100': 'psychology', '200': 'religion', '300': 'social sciences', '400': 'language', '500': 'science', '600': 'technology', '610': 'medicine', '620': 'engineering', '630': 'agriculture', '650': 'business management', '670': 'manufacturing', '700': 'art', '800': 'literature', '900': 'history' };
module.exports = (app, { pool, auth, admin, asyncRoute }) => {
  let running = false;
  app.post('/api/admin/import', auth, admin, asyncRoute(async (_req, res) => {
    if (running) return res.status(409).json({ error: 'กำลังนำเข้าอยู่ กรุณารอสักครู่' });
    running = true;
    try {
      const { rows: cats } = await pool.query('SELECT id,name FROM categories');
      const groups = [];
      // ถ้ามีหนังสือแล้ว เติมเฉพาะหมวดที่ยังว่าง หมวดละไม่เกิน 30 เล่ม
      const { rows: used } = await pool.query('SELECT DISTINCT category_id FROM books');
      const filled = new Set(used.map(u => u.category_id));
      for (const [code, subject] of Object.entries(SUBJECTS)) {
        const category = cats.find(c => c.name.startsWith(code + ' '))?.id || null;
        if (used.length && (!category || filled.has(category))) continue;
        const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(`subject:"${subject}"`)}&limit=60&fields=title,author_name,publisher,first_publish_year,isbn,cover_i`;
        const r = await fetch(url, { headers: { 'User-Agent': 'RUS-Library (university-library-kuza.onrender.com)' }, signal: AbortSignal.timeout(20000) }).catch(() => null);
        const docs = r?.ok ? (await r.json()).docs : [];
        groups.push(docs.filter(d => d.title && d.cover_i && d.author_name && d.isbn).slice(0, used.length ? 30 : 60).map(d => ({ ...d, category })));
        await new Promise(done => setTimeout(done, 1100));
      }
      const { rows: [count] } = await pool.query('SELECT COUNT(*) FILTER (WHERE recommended)::int AS rec, COUNT(*)::int AS total FROM books');
      let added = 0, rec = count.rec;
      // สลับหมวด เพื่อให้ทั้งสองรายการมีครบทุกหมวด
      for (let i = 0; i < 60 && added < 400; i++) for (const group of groups) {
        const d = group[i];
        if (!d || added >= 400) continue;
        const result = await pool.query(
          `INSERT INTO books(isbn,title,author,publisher,publication_year,cover_url,category_id,total_copies,available_copies,recommended)
           VALUES($1,$2,$3,$4,$5,$6,$7,3,3,$8) ON CONFLICT(isbn) DO NOTHING`,
          [d.isbn[0].slice(0, 30), d.title.slice(0, 300), d.author_name[0].slice(0, 200), d.publisher?.[0]?.slice(0, 200) || null, d.first_publish_year || null,
            `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`, d.category, rec < 200]);
        if (result.rowCount) { added++; if (rec < 200) rec++; }
      }
      if (!added && groups.length) return res.status(502).json({ error: 'ดึงข้อมูลไม่สำเร็จ ลองใหม่ภายหลัง' });
      res.json({ added });
    } finally { running = false; }
  }));
};
