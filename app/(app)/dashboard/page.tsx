import { redirect } from "next/navigation";
import sql from "@/lib/db";
import { getAllowedMenus, homePathFor } from "@/lib/menu-access";
import { getCurrentRole } from "@/lib/roles";

export const dynamic = "force-dynamic";

interface DashboardStats {
  employees: number;
  active_employees: number;
  assets: number;
  assigned_assets: number;
  inactive_assets: number;
  expiring_soon: number;
  new_employees: number;
  new_assets: number;
}

interface CountRow {
  label: string;
  count: number;
}

async function getDashboardData() {
  const [[stats], departments, categories] = await Promise.all([
    sql<DashboardStats[]>`
      SELECT
        (SELECT COUNT(*) FROM employees)::int AS employees,
        (SELECT COUNT(*) FROM employees WHERE is_active)::int AS active_employees,
        (SELECT COUNT(*) FROM assets)::int AS assets,
        (SELECT COUNT(DISTINCT asset_id) FROM asset_assignments WHERE returned_at IS NULL)::int AS assigned_assets,
        (SELECT COUNT(*) FROM assets WHERE status IN ('damaged', 'retired', 'lost'))::int AS inactive_assets,
        (SELECT COUNT(*) FROM assets WHERE warranty_expiry IS NOT NULL AND warranty_expiry >= CURRENT_DATE AND warranty_expiry <= CURRENT_DATE + INTERVAL '30 days')::int AS expiring_soon,
        (SELECT COUNT(*) FROM employees WHERE is_active AND start_date >= date_trunc('month', CURRENT_DATE))::int AS new_employees,
        (SELECT COUNT(*) FROM assets WHERE COALESCE(purchase_date, created_at::date) >= date_trunc('month', CURRENT_DATE))::int AS new_assets
    `,
    sql<CountRow[]>`
      SELECT COALESCE(d.name, 'ไม่ระบุ') AS label, COUNT(*)::int AS count
      FROM employees e
      LEFT JOIN departments d ON d.id = e.department_id
      WHERE e.is_active
      GROUP BY d.name
      ORDER BY count DESC, label
    `,
    sql<CountRow[]>`
      SELECT COALESCE(t.name, 'ไม่ระบุ') AS label, COUNT(*)::int AS count
      FROM assets a
      LEFT JOIN asset_types t ON t.id = a.asset_type_id
      GROUP BY t.name
      ORDER BY count DESC, label
    `,
  ]);

  return { stats, departments, categories };
}

const CATEGORY_COLORS = ["#0B3D91", "#3B82F6", "#5EC9C0", "#6366B8", "#9CA3AF", "#D1D5DB"];
const MAX_DEPARTMENTS = 10;
const MAX_CATEGORIES = 5;

// Keep the top rows and fold the rest into one "Others" row.
function topWithOthers(rows: CountRow[], max: number, othersLabel: string): CountRow[] {
  if (rows.length <= max) return rows;
  const rest = rows.slice(max).reduce((sum, r) => sum + r.count, 0);
  return [...rows.slice(0, max), { label: othersLabel, count: rest }];
}

function StatCard({ label, value, delta, icon }: { label: string; value: number; delta: number; icon: React.ReactNode }) {
  return (
    <div className="flex items-center gap-5 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-[#0B3D91]">{icon}</div>
      <div>
        <p className="text-sm font-medium text-gray-600">{label}</p>
        <div className="mt-1 flex items-baseline gap-3">
          <p className="text-4xl font-bold text-gray-900">{value.toLocaleString()}</p>
          <p className="text-xs font-medium text-green-600">▲ +{delta.toLocaleString()} <span className="text-gray-400">(เดือนนี้)</span></p>
        </div>
      </div>
    </div>
  );
}

export default async function DashboardPage() {
  // The dashboard is Admin-only; a Viewer goes to the first menu they can view.
  const role = await getCurrentRole();
  if (role !== "admin") {
    const home = homePathFor(await getAllowedMenus(role));
    if (home) redirect(home);
    return (
      <div className="py-16 text-center text-sm text-gray-500">
        บัญชีนี้ยังไม่ได้รับสิทธิ์เข้าใช้เมนูใด กรุณาติดต่อผู้ดูแลระบบ
      </div>
    );
  }

  const { stats, departments, categories } = await getDashboardData();

  // Departments folded into one row each, then ranked as usual.
  const DEPT_GROUPS: { label: string; match: RegExp }[] = [
    { label: "MT.", match: /MT\.[123]?$/ },
    { label: "CLM", match: /พม่า|ลาว|กัมพูชา|กัมภูชา/ },
  ];
  const merged: CountRow[] = [];
  const groupTotals = DEPT_GROUPS.map(() => 0);
  for (const r of departments) {
    const g = DEPT_GROUPS.findIndex((grp) => grp.match.test(r.label));
    if (g === -1) merged.push(r);
    else groupTotals[g] += r.count;
  }
  DEPT_GROUPS.forEach((grp, i) => {
    if (groupTotals[i] > 0) merged.push({ label: grp.label, count: groupTotals[i] });
  });
  merged.sort((x, y) => y.count - x.count);
  const deptRows = topWithOthers(merged, MAX_DEPARTMENTS, "Others");
  const deptMax = Math.max(...deptRows.map((r) => r.count), 1);
  const catRows = topWithOthers(categories, MAX_CATEGORIES, "Other");
  const catTotal = catRows.reduce((sum, r) => sum + r.count, 0);
  const donut = catRows
    .map((r, i) => {
      const before = catRows.slice(0, i).reduce((n, x) => n + x.count, 0);
      const from = (before / (catTotal || 1)) * 100;
      const to = ((before + r.count) / (catTotal || 1)) * 100;
      return `${CATEGORY_COLORS[i]} ${from}% ${to}%`;
    })
    .join(", ");

  return (
    <div>
      <div className="mb-6 rounded-3xl bg-gradient-to-r from-blue-50 via-white to-blue-50 px-6 py-8 sm:px-8">
        <h1 className="text-4xl font-bold tracking-tight text-[#102E5A]">SalesHub Overview</h1>
        <p className="mt-2 text-base text-gray-600">ภาพรวมข้อมูลพนักงานและทรัพย์สินขององค์กร</p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <StatCard
          label="Total Employees"
          value={stats.active_employees}
          delta={stats.new_employees}
          icon={
            <svg className="h-9 w-9" fill="none" stroke="currentColor" strokeWidth={1.6} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a4 4 0 00-5-3.87M9 20H4v-2a4 4 0 015-3.87m6-4a4 4 0 11-8 0 4 4 0 018 0zm6 4a2 2 0 100-4 2 2 0 000 4zm-12 0a2 2 0 100-4 2 2 0 000 4z" />
            </svg>
          }
        />
        <StatCard
          label="Total Assets"
          value={stats.assets}
          delta={stats.new_assets}
          icon={
            <svg className="h-9 w-9" fill="none" stroke="currentColor" strokeWidth={1.6} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
          }
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-900">Workforce by Department</h2>
          <p className="text-sm text-gray-500">จำนวนพนักงานแยกตามแผนก</p>
          <div className="mt-4 space-y-2">
            {deptRows.map((r, i) => (
              <div key={r.label} className="flex items-center gap-3 text-sm">
                <span className="w-40 shrink-0 truncate text-right text-gray-700" title={r.label}>{r.label}</span>
                <div className="h-4 flex-1">
                  <div
                    className="h-full rounded-sm bg-blue-600"
                    style={{ width: `${(r.count / deptMax) * 100}%`, opacity: Math.max(1 - i * 0.12, 0.35) }}
                  />
                </div>
                <span className="w-8 font-semibold text-gray-900">{r.count}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-900">Assets by Category</h2>
          <p className="text-sm text-gray-500">จำนวนทรัพย์สินแยกตามประเภท</p>
          <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
            <div
              className="relative h-44 w-44 shrink-0 rounded-full"
              style={{ background: `conic-gradient(${donut || "#E5E7EB 0% 100%"})` }}
            >
              <div className="absolute inset-[22%] flex flex-col items-center justify-center rounded-full bg-white">
                <span className="text-3xl font-bold text-gray-900">{catTotal.toLocaleString()}</span>
                <span className="text-xs text-gray-500">Assets</span>
              </div>
            </div>
            <ul className="w-full flex-1 divide-y divide-gray-100 text-sm">
              {catRows.map((r, i) => (
                <li key={r.label} className="flex items-center gap-3 py-2">
                  <span className="h-3 w-3 rounded-sm" style={{ background: CATEGORY_COLORS[i] }} />
                  <span className="flex-1 truncate text-gray-700">{r.label}</span>
                  <span className="font-semibold text-gray-900">{r.count.toLocaleString()}</span>
                  <span className="w-14 text-right text-gray-400">{((r.count / (catTotal || 1)) * 100).toFixed(1)}%</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
