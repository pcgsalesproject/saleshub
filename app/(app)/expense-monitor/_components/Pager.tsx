import Link from "next/link";

/** Server-rendered pagination that keeps the other query-string filters. */
export default function Pager({
  path, params, page, totalPages, total,
}: { path: string; params: Record<string, string>; page: number; totalPages: number; total: number }) {
  const href = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, page: String(p) })) if (v) q.set(k, v);
    return `${path}?${q.toString()}`;
  };
  const cls = "rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50";
  const off = "rounded-lg border border-gray-100 px-3 py-1.5 text-sm text-gray-300 pointer-events-none";
  return (
    <div className="flex flex-col gap-3 border-t border-gray-100 px-5 py-4 text-sm text-gray-500 sm:flex-row sm:items-center sm:justify-between">
      <p>ทั้งหมด {total.toLocaleString()} รายการ</p>
      <div className="flex items-center gap-2">
        <Link href={href(page - 1)} className={page > 1 ? cls : off} aria-disabled={page <= 1}>ก่อนหน้า</Link>
        <span className="text-xs text-gray-400">หน้า {page.toLocaleString()} / {totalPages.toLocaleString()}</span>
        <Link href={href(page + 1)} className={page < totalPages ? cls : off} aria-disabled={page >= totalPages}>ถัดไป</Link>
      </div>
    </div>
  );
}
