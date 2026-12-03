"use client";

import Link from "next/link";
import type { Employee, Department, Position, SalesArea, EmployeeOption } from "@/lib/types";
import SubmitButton from "@/components/SubmitButton";

interface Props {
  action: (formData: FormData) => Promise<void>;
  departments: Department[];
  positions: Position[];
  salesAreas: SalesArea[];
  managers: EmployeeOption[];
  employee?: Employee;
}

const PREFIX_TH_OPTIONS = ["นาย", "นาง", "นางสาว"];
const PREFIX_EN_OPTIONS = ["Mr.", "Mrs.", "Miss", "Ms."];

function SectionTitle({ children, iconPath }: { children: React.ReactNode; iconPath: string }) {
  return (
    <div className="flex items-center gap-3 mb-5">
      <span className="flex items-center gap-2 text-sm font-semibold text-[#102E5A] uppercase tracking-wide whitespace-nowrap">
        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d={iconPath} />
        </svg>
        {children}
      </span>
      <div className="flex-1 h-px bg-gray-200" />
    </div>
  );
}

function Label({ text, required }: { text: string; required?: boolean }) {
  return (
    <label className="block text-sm font-medium text-gray-700 mb-1.5">
      {text}{required && <span className="text-red-500 ml-0.5">*</span>}
    </label>
  );
}

const inputCls = "input";

export default function EmployeeForm({ action, departments, positions, salesAreas, managers, employee }: Props) {
  return (
    <form action={action} className="space-y-8">

      {/* ════════════════ ข้อมูลพนักงาน ════════════════ */}
      <section>
        <SectionTitle iconPath="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z">ข้อมูลพนักงาน</SectionTitle>

        {/* Row 1 — รหัสพนักงาน + วันที่เริ่มงาน + สถานะ + วันที่ลาออก */}
        <div className="grid grid-cols-4 gap-5 mb-5">
          <div>
            <Label text="รหัสพนักงาน" required />
            <input
              name="employee_id"
              required
              defaultValue={employee?.employee_id}
              placeholder="เช่น EMP001"
              className={inputCls}
            />
          </div>
          <div>
            <Label text="วันที่เริ่มงาน" />
            <input
              type="date"
              name="start_date"
              defaultValue={employee?.start_date ? new Date(employee.start_date).toISOString().slice(0, 10) : ""}
              className={inputCls}
            />
          </div>
          <div>
            <Label text="สถานะ" />
            <div className="flex gap-5 mt-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="is_active"
                  value="true"
                  defaultChecked={employee?.is_active !== false}
                  className="accent-[#102E5A] w-4 h-4"
                />
                <span className="text-sm text-gray-700">Active</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="is_active"
                  value="false"
                  defaultChecked={employee?.is_active === false}
                  className="accent-[#102E5A] w-4 h-4"
                />
                <span className="text-sm text-gray-700">Inactive</span>
              </label>
            </div>
          </div>
          <div>
            <Label text="วันที่ลาออก" />
            <input
              type="date"
              name="resigned_at"
              defaultValue={employee?.resigned_at ? new Date(employee.resigned_at).toISOString().slice(0, 10) : ""}
              className={inputCls}
            />
          </div>
        </div>

        {/* Row 2 — คำนำหน้า (TH) | ชื่อ | นามสกุล */}
        <div className="grid grid-cols-4 gap-4 mb-5">
          <div>
            <Label text="คำนำหน้าชื่อ" />
            <select
              name="prefix_th"
              defaultValue={employee?.prefix_th ?? ""}
              className={inputCls}
            >
              <option value="">— เลือก —</option>
              {PREFIX_TH_OPTIONS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div>
            <Label text="ชื่อ" required />
            <input
              name="first_name"
              required
              defaultValue={employee?.first_name}
              placeholder="ชื่อจริง"
              className={inputCls}
            />
          </div>
          <div className="col-span-2">
            <Label text="นามสกุล" required />
            <input
              name="last_name"
              required
              defaultValue={employee?.last_name}
              placeholder="นามสกุล"
              className={inputCls}
            />
          </div>
        </div>

        {/* Row 3 — Prefix (EN) | First Name | Last Name */}
        <div className="grid grid-cols-4 gap-4 mb-5">
          <div>
            <Label text="Prefix" />
            <select
              name="prefix_en"
              defaultValue={employee?.prefix_en ?? ""}
              className={inputCls}
            >
              <option value="">— Select —</option>
              {PREFIX_EN_OPTIONS.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
          <div>
            <Label text="First Name" />
            <input
              name="first_name_en"
              defaultValue={employee?.first_name_en ?? ""}
              placeholder="First name"
              className={inputCls}
            />
          </div>
          <div className="col-span-2">
            <Label text="Last Name" />
            <input
              name="last_name_en"
              defaultValue={employee?.last_name_en ?? ""}
              placeholder="Last name"
              className={inputCls}
            />
          </div>
        </div>

        {/* Row 4 — วันเกิด | เพศ | เลขบัตรประชาชน */}
        <div className="grid grid-cols-4 gap-4">
          <div>
            <Label text="วัน / เดือน / ปีเกิด" />
            <input
              type="date"
              name="date_of_birth"
              defaultValue={employee?.date_of_birth ? new Date(employee.date_of_birth).toISOString().slice(0, 10) : ""}
              className={inputCls}
            />
          </div>
          <div>
            <Label text="เพศ" />
            <select
              name="gender"
              defaultValue={employee?.gender ?? ""}
              className={inputCls}
            >
              <option value="">— เลือก —</option>
              <option value="male">ชาย</option>
              <option value="female">หญิง</option>
            </select>
          </div>
          <div className="col-span-2">
            <Label text="เลขบัตรประชาชน" />
            <input
              name="national_id"
              defaultValue={employee?.national_id ?? ""}
              maxLength={13}
              placeholder="x-xxxx-xxxxx-xx-x"
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* ════════════════ ข้อมูลการติดต่อ ════════════════ */}
      <section>
        <SectionTitle iconPath="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z">ข้อมูลการติดต่อ</SectionTitle>
        <div className="grid grid-cols-2 gap-5">
          <div>
            <Label text="เบอร์โทรศัพท์" />
            <input
              name="phone"
              type="tel"
              defaultValue={employee?.phone ?? ""}
              placeholder="0xx-xxx-xxxx"
              className={inputCls}
            />
          </div>
          <div>
            <Label text="อีเมล" />
            <input
              name="email"
              type="email"
              defaultValue={employee?.email ?? ""}
              placeholder="example@company.com"
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* ════════════════ ข้อมูลการทำงาน ════════════════ */}
      <section>
        <SectionTitle iconPath="M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 00.75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 00-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0112 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 01-.673-.38m0 0A2.18 2.18 0 013 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 013.413-.387m7.5 0V5.25A2.25 2.25 0 0013.5 3h-3a2.25 2.25 0 00-2.25 2.25v.894m7.5 0a48.667 48.667 0 00-7.5 0M12 12.75h.008v.008H12v-.008z">ข้อมูลการทำงาน</SectionTitle>
        <div className="grid grid-cols-2 gap-5">
          <div>
            <Label text="ฝ่าย" />
            <select
              name="department_id"
              defaultValue={employee?.department_id ?? ""}
              className={inputCls}
            >
              <option value="">— เลือกฝ่าย —</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div>
            <Label text="ตำแหน่ง" />
            <select
              name="position_id"
              defaultValue={employee?.position_id ?? ""}
              className={inputCls}
            >
              <option value="">— เลือกตำแหน่ง —</option>
              {positions.map((p) => (
                <option key={p.id} value={p.id}>{p.position}</option>
              ))}
            </select>
          </div>
          <div>
            <Label text="เขตการขาย" />
            <select
              name="sales_area_id"
              defaultValue={employee?.sales_area_id ?? ""}
              className={inputCls}
            >
              <option value="">— เลือกเขต —</option>
              {salesAreas.map((sa) => (
                <option key={sa.id} value={sa.id}>{sa.name}</option>
              ))}
            </select>
          </div>
          <div>
            <Label text="ผู้บังคับบัญชา" />
            <select
              name="manager_id"
              defaultValue={employee?.manager_id ?? ""}
              className={inputCls}
            >
              <option value="">— ไม่มี —</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* ════════════════ Actions ════════════════ */}
      <div className="flex items-center justify-end gap-3 pt-1 border-t border-gray-100">
        <SubmitButton
          label={employee ? "บันทึกการเปลี่ยนแปลง" : "เพิ่มพนักงาน"}
          pendingLabel="กำลังบันทึก…"
        />
        <Link
          href="/employees/information"
          className="rounded-lg border border-gray-200 px-5 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
        >
          ยกเลิก
        </Link>
      </div>

    </form>
  );
}
