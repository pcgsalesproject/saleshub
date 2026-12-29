# PCG Sales Hub

เว็บแอปภายในสำหรับจัดการข้อมูลพนักงานฝ่ายขาย ทรัพย์สิน IT การมอบ/คืน และการตรวจนับประจำปี ติดตั้งเป็น PWA ได้

## ฟีเจอร์

| โมดูล | เส้นทาง | ความสามารถ |
|---|---|---|
| Dashboard | `/dashboard` | สรุปจำนวนพนักงานและทรัพย์สิน (เฉพาะ admin) |
| พนักงาน | `/employees` | ภาพรวม รายชื่อ โปรไฟล์ รูปถ่าย ประวัติการย้ายฝ่าย/เขต/ตำแหน่ง/เบอร์โทร แก้ไขทีละหลายคน ส่งออก CSV |
| ทรัพย์สิน | `/assets` | ทะเบียนทรัพย์สิน นำเข้า CSV ค้นตาม asset tag แจ้งประกันใกล้หมด |
| มอบ/คืน | `/assignments` | บันทึกการรับและคืน ออกเอกสาร PDF พร้อมเลขที่เอกสาร พิมพ์ซ้ำได้ |
| ประวัติทรัพย์สิน | `/asset-history` | ประวัติการถือครอง |
| ตรวจนับ | `/inspection` | เปิด/ปิดรอบตรวจ (หนึ่งรอบต่อปี) บันทึกผล สรุปผล ส่งออก CSV |
| Sales Admin | `/sales-admin` | ผังองค์กรและรายชื่อทีม TT, MT, CLM, System Admin (ยังไม่มีลิงก์ใน sidebar) |
| ตั้งค่า | `/settings/users` | จัดการผู้ใช้ สิทธิ์ และเมนู (เฉพาะ admin) |

## เทคโนโลยี

- Next.js 16 (App Router, Server Actions), React 19, TypeScript
- Tailwind CSS 4
- Supabase: Auth, PostgreSQL, Storage
- [`postgres`](https://github.com/porsager/postgres) สำหรับ query ฐานข้อมูลโดยตรง (ไม่ใช้ ORM)
- `@react-pdf/renderer` (PDF), `recharts` (กราฟ), `react-organizational-chart` (ผังองค์กร)

> Next.js เวอร์ชันนี้มี breaking changes จากเวอร์ชันก่อน ให้อ่านเอกสารใน `node_modules/next/dist/docs/` ก่อนแก้โค้ด เช่น middleware ใช้ชื่อไฟล์ `proxy.ts`

## เริ่มต้นใช้งาน

ต้องมี Node.js 20.9 ขึ้นไป และโปรเจกต์ Supabase

```bash
npm install
# สร้างไฟล์ .env.local ตามหัวข้อถัดไป
npm run dev
```

เปิด http://localhost:3000

### Environment variables

| ตัวแปร | จำเป็น | ใช้ทำอะไร |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ใช่ | URL ของโปรเจกต์ Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ใช่ | anon key |
| `DATABASE_URL` | ใช่ | connection string แบบ **session pooler (พอร์ต 5432)** |
| `NEXT_PUBLIC_SITE_URL` | สำหรับรีเซ็ตรหัสผ่าน | URL ของแอป เช่น `http://localhost:3000` |
| `SUPABASE_SERVICE_ROLE_KEY` | แนะนำ | สร้างบัญชีผู้ใช้จากหน้าตั้งค่า ใช้ฝั่ง server เท่านั้น ห้ามเปิดเผย |

ห้ามใช้ transaction pooler (พอร์ต 6543) เพราะหน้าที่ยิงหลาย query พร้อมกันจะค้าง

## ฐานข้อมูล

รัน SQL ใน Supabase SQL Editor โปรเจกต์นี้ยังไม่มีเครื่องมือติดตามว่า migration ไหนรันแล้ว

### ติดตั้งใหม่

> ⚠️ `database/schema.sql` ขึ้นต้นด้วย `DROP TABLE` ใช้กับฐานข้อมูลเปล่าเท่านั้น **ห้ามรันบน production**

1. `database/schema.sql`
2. `database/migrations/017_employee_change_history.sql`
3. `database/migrations/018_employee_change_history_cascade.sql`
4. `database/migrations/023_employee_change_history_phone.sql`

ข้อมูลตั้งต้นที่ต้องใส่เอง: `positions`, `sales_areas`, `asset_types` (`departments` มีตัวอย่างให้แล้ว)

`002`–`015` เป็นโครงสร้างและเนื้อหาผังองค์กรของจริง ซึ่งอ้างอิงข้อมูลพนักงาน `schema.sql` สร้างไว้เพียงโครงผังเริ่มต้น

### อัปเดตฐานข้อมูลเดิม

รันเฉพาะไฟล์ใน `database/migrations/` ที่ยังไม่ได้รัน เรียงตามหมายเลข และสำรองข้อมูลก่อน

### Storage

สร้าง bucket ชื่อ `employee-photos` แบบ public และกำหนด policy ให้ผู้ใช้ที่ล็อกอินแล้วอัปโหลดได้

### ความปลอดภัยของ Supabase

- เปิด Row Level Security ให้ทุกตารางใน schema `public` เพราะ `schema.sql` ยังไม่ได้เปิดให้ครบ
- เมื่อตั้ง `SUPABASE_SERVICE_ROLE_KEY` แล้ว ให้ปิด "Allow new users to sign up"
- ถ้าไม่ตั้ง key นี้ การสร้างผู้ใช้จะต้องเปิด sign up และปิด "Confirm email" ซึ่งไม่แนะนำบน production
- เพิ่ม `<URL ของแอป>/auth/callback` ใน Redirect URLs เพื่อให้รีเซ็ตรหัสผ่านได้

## ผู้ใช้และสิทธิ์

รหัสผ่านเก็บใน Supabase Auth ส่วนสิทธิ์เก็บในตาราง `users` จับคู่กันด้วยอีเมล ล็อกอินได้ด้วย username หรืออีเมล

| Role | สิทธิ์ |
|---|---|
| `admin` | ทุกเมนู เพิ่ม แก้ไข ลบ ส่งออกข้อมูลพนักงาน และจัดการผู้ใช้ |
| `viewer` | ดูอย่างเดียว เฉพาะเมนูที่กำหนดใน `menu_keys` |

ค่า `menu_keys`: `sales_admin`, `employees`, `assets`, `assignments`, `asset_history`, `inspection`

### สร้าง admin คนแรก

1. สร้างผู้ใช้ใน Supabase Dashboard → Authentication
2. รัน SQL โดยใช้อีเมลเดียวกัน

```sql
INSERT INTO users (username, email, role)
VALUES ('admin', 'you@example.com', 'admin');
```

ผู้ใช้คนถัดไปสร้างได้จากหน้า `/settings/users`

## โครงสร้างโปรเจกต์

```
app/(app)/        หน้าที่ต้องล็อกอิน แยกตามโมดูล
app/login/        ล็อกอินและ action ด้านบัญชี
app/auth/         callback สำหรับรีเซ็ตรหัสผ่าน
components/       คอมโพเนนต์ที่ใช้ร่วมกัน
lib/actions/      Server Actions (เขียนข้อมูล)
lib/roles.ts      ตรวจ role
lib/menu-access.ts  ตรวจสิทธิ์เมนู
lib/db.ts         การเชื่อมต่อ PostgreSQL
database/         schema.sql และ migrations
public/           ฟอนต์ Sarabun (ใช้ใน PDF), ไอคอน, service worker
proxy.ts          บังคับล็อกอินและรีเฟรช session
```

## คำสั่ง

| คำสั่ง | ใช้ทำอะไร |
|---|---|
| `npm run dev` | รันสำหรับพัฒนา |
| `npm run build` | build สำหรับ production |
| `npm start` | รันจากผลที่ build |
| `npm run lint` | ตรวจด้วย ESLint |
| `npx tsc --noEmit` | ตรวจ type |

ยังไม่มีชุดทดสอบอัตโนมัติ

## ข้อควรรู้สำหรับผู้พัฒนา

- Server Action ที่เขียนข้อมูลต้องเรียก `requireRole("admin")` ทุกตัว
- Route handler (`route.ts`) ไม่ผ่าน `layout.tsx` จึงต้องตรวจสิทธิ์ในตัวเอง
- service worker ทำงานเฉพาะ production และ cache เฉพาะไฟล์ static
