require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
if (!process.env.DATABASE_URL) throw new Error('กรุณากำหนด DATABASE_URL ใน .env');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false });
(async () => {
  try {
    const sql = fs.readFileSync(path.join(__dirname, '../db/schema.sql'), 'utf8');
    await pool.query(sql);
    const defaults = ['ทั่วไป','วิทยาศาสตร์และเทคโนโลยี','วิศวกรรมศาสตร์','บริหารธุรกิจ','ภาษาและมนุษยศาสตร์','วิทยานิพนธ์'];
    for (const name of defaults) await pool.query('INSERT INTO categories(name) VALUES($1) ON CONFLICT(name) DO NOTHING', [name]);
    console.log('สร้างตารางและหมวดหมู่เริ่มต้นเรียบร้อย');
  } catch (e) { console.error(e); process.exitCode = 1; }
  finally { await pool.end(); }
})();
