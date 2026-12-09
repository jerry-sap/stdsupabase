# Supabase MCP Server

โปรเจค MCP Server สำหรับเชื่อมต่อกับ Supabase ผ่าน `@modelcontextprotocol/sdk` และ `@supabase/supabase-js`

## การติดตั้งและตั้งค่า

1. คัดลอกไฟล์ `.env.example` เป็น `.env` แล้วใส่ค่าจาก Supabase Project Settings > API:
   ```env
   SUPABASE_URL=https://your-project-id.supabase.co
   SUPABASE_KEY=your-anon-or-service-role-key
   ```

2. ทดสอบรันเซิร์ฟเวอร์:
   ```bash
   node src/index.js
   ```

## Tools ที่รองรับ
- `query_table`: ดึงข้อมูลจากตาราง พร้อมตัวเลือก `select`, `filters`, และ `limit`
- `insert_row`: เพิ่มข้อมูลแถวใหม่ลงในตาราง
- `update_row`: อัปเดตข้อมูลในตารางตามเงื่อนไขที่ระบุ
- `delete_row`: ลบข้อมูลในตารางตามเงื่อนไขที่ระบุ
