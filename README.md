# ระบบห้องสมุดออนไลน์ — มทร.สุวรรณภูมิ

โปรเจกต์เริ่มต้นระบบห้องสมุดออนไลน์แบบ Full-stack ใช้ Node.js + Express + Render PostgreSQL พร้อมหน้าเว็บภาษาไทย

## ฟังก์ชันในเวอร์ชันเริ่มต้น
- แสดง/ค้นหาหนังสือจากชื่อ ผู้แต่ง ISBN และกรองหมวดหมู่
- สมัครสมาชิก เข้าสู่ระบบ และออกจากระบบ
- สมาชิกขอยืมหนังสือได้ (ยืมพร้อมกันสูงสุด 5 รายการ, กำหนดคืน 14 วัน)
- สมาชิกดูประวัติการยืมของตนเอง
- แอดมินเพิ่ม/แก้ไข/ลบหนังสือ และรับคืนหนังสือ
- ฐานข้อมูล PostgreSQL และหน้าเว็บ responsive

> เป็น MVP สำหรับเริ่มพัฒนาและทดสอบ ก่อนเปิดใช้จริงในมหาวิทยาลัยควรเพิ่มนโยบายข้อมูลส่วนบุคคล, CSRF protection, audit log, การสำรองฐานข้อมูล, การอนุมัติคำขอยืม/ค่าปรับ และตรวจสอบกับระเบียบห้องสมุดจริง

## รันในเครื่อง
1. ติดตั้ง Node.js 20+
2. คัดลอก `.env.example` เป็น `.env` แล้วใส่ `DATABASE_URL` และ `JWT_SECRET`
3. ติดตั้งแพ็กเกจ: `npm install`
4. สร้างตาราง: `npm run db:init`
5. สร้างแอดมิน: ตั้ง `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` ใน `.env` แล้วรัน `npm run admin:create`
6. เริ่มระบบ: `npm start`
7. เปิด `http://localhost:3000`

## Deploy ด้วย Render
1. สร้าง GitHub repository และอัปโหลดไฟล์ทั้งหมดในโฟลเดอร์นี้
2. ใน Render เลือก **New + → Blueprint** แล้วเชื่อม GitHub repository นี้
3. Render อ่าน `render.yaml` เพื่อสร้าง Web Service และ PostgreSQL
4. หลัง deploy เสร็จ เปิด Shell ของ Web Service แล้วรัน `npm run db:init`
5. สร้างบัญชีแอดมิน: ใน Render Dashboard → Environment เพิ่ม `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` แล้วใช้ Shell รัน `npm run admin:create`
6. เปิด URL ของ Web Service แล้วทดสอบสมัครสมาชิก/เข้าสู่ระบบ/เพิ่มหนังสือ

### หมายเหตุสำคัญ
- ตั้งรหัสผ่านแอดมินที่คาดเดายากและห้ามส่ง `.env` หรือรหัสผ่านขึ้น GitHub
- เก็บ `JWT_SECRET` ให้คงเดิม ไม่เช่นนั้นผู้ใช้จะต้องเข้าสู่ระบบใหม่
- แผนฟรีของผู้ให้บริการอาจมีข้อจำกัดด้านการพักบริการ/พื้นที่/การเก็บข้อมูล ควรตรวจสอบเงื่อนไขปัจจุบันก่อนใช้งานจริง
- `render.yaml` สร้างฐานข้อมูลและเว็บเซอร์วิสใหม่ อย่านำไปใช้ทับระบบเดิมที่มีข้อมูลโดยไม่สำรองข้อมูลก่อน

## โครงสร้าง
```text
university-library/
├── db/schema.sql
├── public/index.html
├── public/style.css
├── public/app.js
├── scripts/init-db.js
├── scripts/create-admin.js
├── server.js
├── package.json
├── render.yaml
└── .env.example
```
