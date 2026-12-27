require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
(async () => {
  if (!process.env.DATABASE_URL) throw new Error('กรุณากำหนด DATABASE_URL');
  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) {
    throw new Error('กำหนด ADMIN_NAME, ADMIN_EMAIL และ ADMIN_PASSWORD (อย่างน้อย 12 ตัวอักษร) ใน .env ก่อน');
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false });
  try {
    const hash = await bcrypt.hash(ADMIN_PASSWORD, 12);
    await pool.query(
      `INSERT INTO users(full_name,email,password_hash,role) VALUES($1,LOWER($2),$3,'admin')
       ON CONFLICT(email) DO UPDATE SET full_name=EXCLUDED.full_name,password_hash=EXCLUDED.password_hash,role='admin'`,
      [ADMIN_NAME, ADMIN_EMAIL, hash]
    );
    console.log('สร้าง/ปรับปรุงบัญชีผู้ดูแลระบบเรียบร้อย');
  } finally { await pool.end(); }
})();
