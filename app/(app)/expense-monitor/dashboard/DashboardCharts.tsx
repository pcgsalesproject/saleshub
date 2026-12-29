"use client";

import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

interface TrendPoint { label: string; expense: number; excess: number; overPhones: number }
interface StatusPoint { name: string; value: number; amount: number; color: string }

const fmt = (v: unknown) => Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 });

export function ExpenseTrendChart({ data }: { data: TrendPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={data} margin={{ left: 8, right: 8 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 12 }} />
        <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : String(v))} />
        <Tooltip formatter={(v) => `${fmt(v)} บาท`} />
        <Legend />
        <Bar dataKey="expense" name="ค่าใช้จ่ายรวม" fill="#102E5A" radius={[4, 4, 0, 0]} />
        <Bar dataKey="excess" name="ส่วนเกินวงเงิน" fill="#f0665c" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function OverBudgetTrendChart({ data }: { data: TrendPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={data} margin={{ left: 8, right: 8 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 12 }} />
        <YAxis yAxisId="n" allowDecimals={false} tick={{ fontSize: 12 }} />
        <YAxis yAxisId="b" orientation="right" tick={{ fontSize: 12 }} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : String(v))} />
        <Tooltip formatter={(v, name) => (name === "จำนวนเบอร์ที่เกิน" ? `${v} เบอร์` : `${fmt(v)} บาท`)} />
        <Legend />
        <Line yAxisId="n" type="monotone" dataKey="overPhones" name="จำนวนเบอร์ที่เกิน" stroke="#102E5A" strokeWidth={2} dot />
        <Line yAxisId="b" type="monotone" dataKey="excess" name="ยอดส่วนเกิน" stroke="#f0665c" strokeWidth={2} dot />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function CollectionStatusChart({ data }: { data: StatusPoint[] }) {
  if (data.length === 0) return <p className="py-16 text-center text-sm text-gray-400">ยังไม่มีรายการเรียกเก็บ</p>;
  return (
    <ResponsiveContainer width="100%" height={280}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius="52%" outerRadius="80%" paddingAngle={1}>
          {data.map((d) => <Cell key={d.name} fill={d.color} />)}
        </Pie>
        <Tooltip formatter={(v, _n, item) => [`${v} รายการ (${fmt((item.payload as StatusPoint).amount)} บาท)`, ""]} />
        <Legend />
      </PieChart>
    </ResponsiveContainer>
  );
}
