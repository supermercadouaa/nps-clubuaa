'use client';

import { useState, useMemo, useDeferredValue, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  TrendingUp, TrendingDown, Minus, MessageSquare, BarChart3, MapPin, Send, Search,
  CalendarDays, Users, Download, X, Info, UserCog, FilterX,
} from 'lucide-react';
import { Bar, CartesianGrid, ComposedChart, Line, XAxis, YAxis, ReferenceLine } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { cn } from '@/lib/utils';
import AutoRefresh from './AutoRefresh';
import LogoutButton from './LogoutButton';
import MultiSelect from './MultiSelect';

const UAA_PURPLE = '#3b1f8c';
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

/* ─── Types ─── */
export type Row = {
  score: number; clasificacion: string; comentario: string | null; canal: string;
  cliente_id: number; ticket_id: number; respondido_at: string;
  score_experiencia: number | null; score_productos: number | null;
  score_precios: number | null; score_atencion: number | null;
  aspectos_mejorar: string | null;
  fecha_compra: string | null; hora_compra: string | null;
  c_sucursal: string | null; sucursal_nombre: string | null; nombre_cliente: string | null;
  /** cliente_relacion.x_tiporelacion (SQL Server): SOCIO, PROVEEDOR, TERCERO, OTROS */
  tipo_cliente: string | null;
};

/* ─── Tipo de cliente ─── */
const SIN_TIPO = 'SIN_TIPO';
const TIPO_META: Record<string, { label: string; color: string }> = {
  SOCIO:     { label: 'Socio',     color: '#3b1f8c' },
  PROVEEDOR: { label: 'Proveedor', color: '#0ea5e9' },
  TERCERO:   { label: 'Tercero',   color: '#d97706' },
  OTROS:     { label: 'Otros',     color: '#64748b' },
  [SIN_TIPO]: { label: 'Sin tipo', color: '#a1a1aa' },
};
const tipoKey = (r: Row) => r.tipo_cliente?.trim().toUpperCase() || SIN_TIPO;
function tipoMeta(key: string) {
  return TIPO_META[key] ?? { label: key.charAt(0) + key.slice(1).toLowerCase(), color: '#71717a' };
}

/* ─── Helpers ─── */
function getDateKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
}
function fmtAt(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getUTCDate()).padStart(2,'0')}/${String(d.getUTCMonth()+1).padStart(2,'0')}/${d.getUTCFullYear()} ${String(d.getUTCHours()).padStart(2,'0')}:${String(d.getUTCMinutes()).padStart(2,'0')}`;
}
function fmtDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return `${String(d).padStart(2,'0')}/${String(m).padStart(2,'0')}/${y}`;
}
function avgOf(nums: (number|null)[]): number | null {
  const vals = nums.filter(n => n != null) as number[];
  return vals.length > 0 ? Math.round((vals.reduce((a,b) => a+b, 0) / vals.length) * 10) / 10 : null;
}
const pctOf = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
const fmtNps = (n: number) => (n > 0 ? `+${n}` : String(n));
const npsTone = (n: number) => (n >= 50 ? 'text-green-600' : n >= 0 ? 'text-amber-600' : 'text-red-500');

/* ─── Metric helpers ─── */
type Metrics = {
  total: number; promotores: number; pasivos: number; detractores: number; nps: number;
  avgExp: number|null; avgProd: number|null; avgPrec: number|null; avgAten: number|null;
};

function calcMetrics(rows: Row[]): Metrics {
  let promotores = 0, pasivos = 0, detractores = 0;
  for (const r of rows) {
    if      (r.clasificacion === 'promotor')  promotores++;
    else if (r.clasificacion === 'pasivo')    pasivos++;
    else if (r.clasificacion === 'detractor') detractores++;
  }
  const total = rows.length;
  const nps   = total > 0 ? Math.round(((promotores - detractores) / total) * 100) : 0;
  return {
    total, promotores, pasivos, detractores, nps,
    avgExp:  avgOf(rows.map(r => r.score_experiencia)),
    avgProd: avgOf(rows.map(r => r.score_productos)),
    avgPrec: avgOf(rows.map(r => r.score_precios)),
    avgAten: avgOf(rows.map(r => r.score_atencion)),
  };
}

function calcAspectos(rows: Row[], total: number) {
  const counts: Record<string, number> = {};
  for (const r of rows) {
    if (!r.aspectos_mejorar) continue;
    for (const a of r.aspectos_mejorar.split(',')) {
      const t = a.trim();
      if (t) counts[t] = (counts[t] ?? 0) + 1;
    }
  }
  return Object.entries(counts)
    .map(([aspecto, n]) => ({ aspecto, n, pct: pctOf(n, total) }))
    .sort((a, b) => b.n - a.n);
}

function groupMetrics<K extends string>(rows: Row[], keyOf: (r: Row) => K | null) {
  const map = new Map<K, Row[]>();
  for (const r of rows) {
    const k = keyOf(r);
    if (k == null) continue;
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(r);
  }
  return map;
}

function calcBySucursal(rows: Row[]) {
  const names = new Map<string, string>();
  for (const r of rows) if (r.c_sucursal && r.sucursal_nombre) names.set(r.c_sucursal, r.sucursal_nombre);
  const groups = groupMetrics(rows, r => (r.c_sucursal && r.sucursal_nombre ? r.c_sucursal : null));
  return Array.from(groups.entries()).map(([code, gRows]) => {
    const m = calcMetrics(gRows);
    return { code, name: names.get(code)!, ...m, avgScore: avgOf(gRows.map(r => r.score)) };
  }).sort((a, b) => b.total - a.total);
}

function calcByTipo(rows: Row[]) {
  const groups = groupMetrics(rows, tipoKey);
  return Array.from(groups.entries()).map(([key, gRows]) => ({ key, ...tipoMeta(key), ...calcMetrics(gRows) }))
    .sort((a, b) => b.total - a.total);
}

/* ─── Historical grouping ─── */
function getWeekAnchor(iso: string): string {
  const d = new Date(iso);
  const day = d.getUTCDay();
  const back = day === 0 ? 6 : day - 1;
  const dt = new Date(d.getTime() - back * 86400000);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth()+1).padStart(2,'0')}-${String(dt.getUTCDate()).padStart(2,'0')}`;
}
function weekLabel(anchor: string): string {
  const [y, m, d] = anchor.split('-').map(Number);
  const monday = new Date(Date.UTC(y, m - 1, d));
  const sunday = new Date(monday.getTime() + 6 * 86400000);
  const fmt = (dt: Date) => `${String(dt.getUTCDate()).padStart(2,'0')}/${String(dt.getUTCMonth()+1).padStart(2,'0')}`;
  return `Lun ${fmt(monday)} — Dom ${fmt(sunday)}/${y}`;
}
function weekShort(anchor: string): string {
  const [, m, d] = anchor.split('-').map(Number);
  return `${String(d).padStart(2,'0')}/${String(m).padStart(2,'0')}`;
}
function calcByWeek(rows: Row[]) {
  const groups = groupMetrics(rows, r => getWeekAnchor(r.respondido_at));
  return Array.from(groups.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([anchor, wRows]) => ({ anchor, ...calcMetrics(wRows) }));
}

/* ─── NPS Gauge ─── */
function Gauge({ nps, total }: { nps: number; total: number }) {
  const cx = 130, cy = 148, R = 100, sw = 18;
  const clamped = Math.max(-100, Math.min(100, nps));
  const toRad = (d: number) => (d * Math.PI) / 180;
  const pt = (deg: number, r: number): [number, number] => [cx + r*Math.cos(toRad(deg)), cy - r*Math.sin(toRad(deg))];
  const arc = (a: number, b: number, r: number) => {
    const [x1,y1]=pt(a,r); const [x2,y2]=pt(b,r);
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${Math.abs(a-b)>180?1:0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  };
  const needleDeg = 180 - ((clamped+100)/200)*180;
  const [nx,ny] = pt(needleDeg, R-12);
  const color = nps >= 50 ? '#16a34a' : nps >= 0 ? '#d97706' : '#ef4444';
  const [lx,ly]=pt(180,R+sw+4); const [mx,my]=pt(90,R+sw+4); const [rx,ry]=pt(0,R+sw+4);
  return (
    <svg width="100%" height={176} viewBox="0 0 260 176" className="mx-auto max-w-[280px]">
      <path d={arc(180,0,R)} fill="none" stroke="hsl(var(--muted))" strokeWidth={sw} strokeLinecap="round"/>
      {total > 0 && <path d={arc(180,needleDeg,R)} fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round"/>}
      <line x1={cx} y1={cy} x2={nx.toFixed(2)} y2={ny.toFixed(2)} stroke={UAA_PURPLE} strokeWidth={3} strokeLinecap="round"/>
      <circle cx={cx} cy={cy} r={7} fill={UAA_PURPLE}/><circle cx={cx} cy={cy} r={2.5} fill="white"/>
      <text x={lx.toFixed(2)} y={(ly+14).toFixed(2)} textAnchor="middle" fontSize={10} fill="#a1a1aa">−100</text>
      <text x={mx.toFixed(2)} y={(my-2).toFixed(2)} textAnchor="middle" fontSize={10} fill="#a1a1aa">0</text>
      <text x={rx.toFixed(2)} y={(ry+14).toFixed(2)} textAnchor="middle" fontSize={10} fill="#a1a1aa">+100</text>
      {total > 0 ? (
        <text x={cx} y={cy-28} textAnchor="middle" fontSize={40} fontWeight={700} fill={color}>{fmtNps(nps)}</text>
      ) : (
        <text x={cx} y={cy-28} textAnchor="middle" fontSize={14} fill="#a1a1aa">Sin datos</text>
      )}
    </svg>
  );
}

/* ─── Small presentational pieces ─── */
function SectionCard({ title, description, action, children, className, contentClassName }: {
  title: ReactNode; description?: ReactNode; action?: ReactNode; children: ReactNode;
  className?: string; contentClassName?: string;
}) {
  return (
    <Card className={cn('border-border/60 shadow-sm', className)}>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 p-5 pb-3">
        <div className="space-y-1">
          <CardTitle className="text-sm font-semibold tracking-tight">{title}</CardTitle>
          {description && <CardDescription className="text-xs">{description}</CardDescription>}
        </div>
        {action}
      </CardHeader>
      <CardContent className={cn('p-5 pt-0', contentClassName)}>{children}</CardContent>
    </Card>
  );
}

function Kpi({ label, value, sub, icon, color, pct, hint }: {
  label: string; value: string; sub: string; icon: ReactNode; color: string; pct?: number; hint?: string;
}) {
  return (
    <Card className="border-border/60 shadow-sm">
      <CardContent className="p-5">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
            {label}
            {hint && (
              <Tooltip>
                <TooltipTrigger asChild><Info className="h-3 w-3 cursor-help opacity-60" /></TooltipTrigger>
                <TooltipContent className="max-w-[220px] text-xs">{hint}</TooltipContent>
              </Tooltip>
            )}
          </p>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg [&_svg]:h-4 [&_svg]:w-4"
            style={{ background: `${color}14`, color }}>{icon}</span>
        </div>
        <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums" style={{ color }}>{value}</p>
        {pct != null && (
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
          </div>
        )}
        <p className="mt-2 text-xs text-muted-foreground">{sub}</p>
      </CardContent>
    </Card>
  );
}

/** Barra apilada promotores / pasivos / detractores */
function MixBar({ m, className }: { m: Metrics; className?: string }) {
  if (m.total === 0) return <div className={cn('h-2 rounded-full bg-muted', className)} />;
  return (
    <div className={cn('flex h-2 w-full overflow-hidden rounded-full bg-muted', className)}>
      <div className="bg-green-500" style={{ width: `${(m.promotores / m.total) * 100}%` }} />
      <div className="bg-amber-400" style={{ width: `${(m.pasivos / m.total) * 100}%` }} />
      <div className="bg-red-500" style={{ width: `${(m.detractores / m.total) * 100}%` }} />
    </div>
  );
}

function ScoreBar({ label, value }: { label: string; value: number | null }) {
  const v = value ?? 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold tabular-nums">{v > 0 ? `${v} / 5` : '—'}</span>
      </div>
      <Progress value={(v / 5) * 100} className="h-2 bg-muted" />
    </div>
  );
}

function ClasifBadge({ c }: { c: string }) {
  const map: Record<string, string> = {
    promotor:  'bg-green-50 text-green-700 ring-green-600/20',
    pasivo:    'bg-amber-50 text-amber-700 ring-amber-600/20',
    detractor: 'bg-red-50 text-red-700 ring-red-600/20',
  };
  const label = c.charAt(0).toUpperCase() + c.slice(1);
  return (
    <Badge variant="outline" className={cn('border-0 px-2 py-0 text-[11px] font-medium ring-1 ring-inset', map[c])}>
      {label}
    </Badge>
  );
}

function TipoBadge({ r }: { r: Row }) {
  const meta = tipoMeta(tipoKey(r));
  return (
    <Badge variant="outline" className="gap-1.5 px-2 py-0 text-[11px] font-normal">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: meta.color }} />
      {meta.label}
    </Badge>
  );
}

function Highlight({ text, query }: { text: string; query: string }) {
  if (!query.trim()) return <>{text}</>;
  const q = query.trim();
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
  return (
    <>
      {parts.map((p, i) =>
        p.toLowerCase() === q.toLowerCase()
          ? <mark key={i} className="rounded-sm bg-yellow-200 px-0.5 text-yellow-900">{p}</mark>
          : p,
      )}
    </>
  );
}

function Stars({ n }: { n: number }) {
  return (
    <span className="whitespace-nowrap text-sm tracking-tight text-amber-400">
      {'★'.repeat(Math.max(0, n))}<span className="text-muted-foreground/30">{'★'.repeat(Math.max(0, 5 - n))}</span>
    </span>
  );
}

function NpsTrend({ nps }: { nps: number }) {
  if (nps >= 50) return <span className="inline-flex items-center gap-1 text-xs font-medium text-green-600"><TrendingUp className="h-3 w-3"/>Bueno</span>;
  if (nps >= 0)  return <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600"><Minus className="h-3 w-3"/>Neutro</span>;
  return <span className="inline-flex items-center gap-1 text-xs font-medium text-red-500"><TrendingDown className="h-3 w-3"/>Crítico</span>;
}

function ScoreCell({ value }: { value: number | null }) {
  if (value == null) return <span className="text-xs text-muted-foreground">—</span>;
  const color = value >= 4 ? 'text-green-600' : value >= 3 ? 'text-amber-600' : 'text-red-500';
  return <span className={`text-xs font-semibold tabular-nums ${color}`}>{value}</span>;
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-10 text-center text-sm text-muted-foreground">{children}</p>;
}

const weeklyChartConfig = {
  nps:   { label: 'NPS',        color: 'hsl(var(--chart-1))' },
  total: { label: 'Respuestas', color: 'hsl(var(--chart-5))' },
} satisfies ChartConfig;

function WeeklyChart({ data }: { data: { anchor: string; nps: number; total: number }[] }) {
  const points = [...data].reverse().slice(-16).map(w => ({ week: weekShort(w.anchor), nps: w.nps, total: w.total }));
  if (points.length === 0) return <Empty>Sin datos históricos aún</Empty>;
  return (
    <ChartContainer config={weeklyChartConfig} className="aspect-auto h-[300px] w-full">
      <ComposedChart data={points} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="week" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} />
        <YAxis yAxisId="nps" domain={[-100, 100]} ticks={[-100, -50, 0, 50, 100]} tickLine={false} axisLine={false} fontSize={11} />
        <YAxis yAxisId="total" orientation="right" hide />
        <ReferenceLine yAxisId="nps" y={0} stroke="hsl(var(--border))" />
        <ChartTooltip content={<ChartTooltipContent indicator="dot" labelFormatter={(l) => `Semana del ${l}`} />} />
        <Bar yAxisId="total" dataKey="total" fill="var(--color-total)" fillOpacity={0.25} radius={[4, 4, 0, 0]} maxBarSize={28} />
        <Line yAxisId="nps" dataKey="nps" type="linear" stroke="var(--color-nps)" strokeWidth={2.5} dot={{ r: 3, fill: 'var(--color-nps)' }} activeDot={{ r: 5 }} />
      </ComposedChart>
    </ChartContainer>
  );
}

/* ════════════════════════════════════════════
   MAIN CLIENT COMPONENT
═════════════════════════════════════════════ */
export default function DashboardClient({
  rows, email, enviados, sucursalesAll,
}: {
  rows: Row[];
  email: string;
  enviados: number;
  sucursalesAll: { code: string; name: string }[];
}) {
  const [sucursalFilter, setSucursalFilter] = useState<string[]>([]);
  const [tipoFilter, setTipoFilter]         = useState<string[]>([]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo,   setDateTo]   = useState('');
  const [search, setSearch]     = useState('');
  const deferredSearch = useDeferredValue(search);
  const [comLimit, setComLimit] = useState(50);

  const toggleIn = (setter: typeof setSucursalFilter) => (v: string) =>
    setter(prev => (prev.includes(v) ? prev.filter(x => x !== v) : [...prev, v]));
  const toggleSucursal = toggleIn(setSucursalFilter);
  const toggleTipo     = toggleIn(setTipoFilter);

  function clearFilters() { setSucursalFilter([]); setTipoFilter([]); setDateFrom(''); setDateTo(''); }
  const hasFilters = sucursalFilter.length > 0 || tipoFilter.length > 0 || !!dateFrom || !!dateTo;

  /* ── Filtros: cada desglose ignora su propio filtro para mostrar todas las opciones ── */
  const inDate = useMemo(() => {
    if (!dateFrom && !dateTo) return rows;
    return rows.filter(r => {
      const d = getDateKey(r.respondido_at);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo   && d > dateTo)   return false;
      return true;
    });
  }, [rows, dateFrom, dateTo]);

  const matchSuc  = (r: Row) => sucursalFilter.length === 0 || (!!r.c_sucursal && sucursalFilter.includes(r.c_sucursal));
  const matchTipo = (r: Row) => tipoFilter.length === 0 || tipoFilter.includes(tipoKey(r));

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const noTipo   = useMemo(() => inDate.filter(matchSuc),  [inDate, sucursalFilter]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const noSuc    = useMemo(() => inDate.filter(matchTipo), [inDate, tipoFilter]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filtered = useMemo(() => noTipo.filter(matchTipo), [noTipo, tipoFilter]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const histRows = useMemo(() => rows.filter(r => matchSuc(r) && matchTipo(r)), [rows, sucursalFilter, tipoFilter]);

  const metrics   = useMemo(() => calcMetrics(filtered), [filtered]);
  const aspectos  = useMemo(() => calcAspectos(filtered, metrics.total), [filtered, metrics.total]);
  const sucBrkdwn = useMemo(() => calcBySucursal(noSuc), [noSuc]);
  const tipoBrkdwn = useMemo(() => calcByTipo(noTipo), [noTipo]);
  const byWeek    = useMemo(() => calcByWeek(histRows), [histRows]);
  const comentarios = useMemo(() => {
    const withText = filtered.filter(r => r.comentario?.trim());
    if (!deferredSearch.trim()) return withText;
    const q = deferredSearch.trim().toLowerCase();
    return withText.filter(r =>
      r.comentario?.toLowerCase().includes(q) ||
      r.sucursal_nombre?.toLowerCase().includes(q) ||
      String(r.ticket_id).includes(q),
    );
  }, [filtered, deferredSearch]);
  const recientes  = filtered.slice(0, 10);
  const maxAspecto = aspectos.length > 0 ? aspectos[0].n : 1;

  /* ── Opciones de los selectores ── */
  const sucursalOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of noSuc) if (r.c_sucursal) counts.set(r.c_sucursal, (counts.get(r.c_sucursal) ?? 0) + 1);
    const inData = new Set(rows.filter(r => r.c_sucursal).map(r => r.c_sucursal!));
    return sucursalesAll.filter(s => inData.has(s.code))
      .map(s => ({ value: s.code, label: s.name, count: counts.get(s.code) ?? 0 }));
  }, [rows, noSuc, sucursalesAll]);

  const tipoOptions = useMemo(() => {
    const keys = Array.from(new Set(rows.map(tipoKey)));
    const counts = new Map(tipoBrkdwn.map(t => [t.key, t.total]));
    return keys
      .map(k => ({ value: k, label: tipoMeta(k).label, dot: tipoMeta(k).color, count: counts.get(k) ?? 0 }))
      .sort((a, b) => b.count - a.count);
  }, [rows, tipoBrkdwn]);

  const { total, promotores, pasivos, detractores, nps, avgExp, avgProd, avgPrec, avgAten } = metrics;

  // Tasa de respuesta global (todas las respuestas reales / total enviados)
  const tasaNum = rows.filter(r => r.cliente_id > 0).length;
  const tasaPct = pctOf(tasaNum, enviados);

  const scopeLabel = [
    sucursalFilter.length === 0 ? 'Todas las sucursales'
      : sucursalFilter.length === 1 ? (sucursalOptions.find(s => s.value === sucursalFilter[0])?.label ?? sucursalFilter[0])
      : `${sucursalFilter.length} sucursales`,
    tipoFilter.length > 0 ? tipoFilter.map(t => tipoMeta(t).label).join(', ') : null,
    (dateFrom || dateTo) ? `${dateFrom ? fmtDay(dateFrom) : '…'} — ${dateTo ? fmtDay(dateTo) : '…'}` : null,
  ].filter(Boolean).join(' · ');

  async function handleExport() {
    const { utils, writeFile } = await import('xlsx');
    const data = filtered.map(r => ({
      'Ticket ID':           r.ticket_id > 0 ? r.ticket_id : '',
      'Sucursal':            r.sucursal_nombre || '',
      'Tipo de cliente':     tipoMeta(tipoKey(r)).label,
      'Fecha Respuesta':     getDateKey(r.respondido_at),
      'Hora Respuesta':      new Date(r.respondido_at).toISOString().slice(11, 16),
      'Fecha Compra':        r.fecha_compra || '',
      'Hora Compra':         r.hora_compra  || '',
      'Score General':       r.score,
      'Clasificación':       r.clasificacion,
      'Experiencia (1-5)':   r.score_experiencia ?? '',
      'Productos (1-5)':     r.score_productos   ?? '',
      'Precios (1-5)':       r.score_precios     ?? '',
      'Atención (1-5)':      r.score_atencion    ?? '',
      'Aspectos a Mejorar':  r.aspectos_mejorar  || '',
      'Comentario':          r.comentario        || '',
    }));
    const ws = utils.json_to_sheet(data);
    const wb = utils.book_new();
    utils.book_append_sheet(wb, ws, 'NPS Respuestas');
    writeFile(wb, `nps-respuestas-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  const tabTrigger = 'gap-1.5 text-xs data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm';

  return (
    <TooltipProvider delayDuration={150}>
    <div className="min-h-screen bg-surface">

      {/* ── Header ── */}
      <header className="sticky top-0 z-40 w-full shadow-md" style={{ background: `linear-gradient(90deg, ${UAA_PURPLE} 0%, #4c2bb0 100%)` }}>
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex min-w-0 items-center gap-4">
            <Image src="/logo-clubuaa.png" alt="Club UAA" width={104} height={38} style={{ objectFit: 'contain' }} priority/>
            <Separator orientation="vertical" className="hidden h-8 bg-white/20 sm:block"/>
            <div className="min-w-0">
              <h1 className="text-base font-semibold leading-tight text-white">Encuesta de satisfacción</h1>
              <p className="truncate text-xs text-purple-200">{scopeLabel}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-xs text-purple-200 lg:inline">{email}</span>
            {email === 'vmalmiron@uaa.com.ar' && (
              <Button asChild size="sm" variant="ghost" className="h-8 text-xs text-white hover:bg-white/15 hover:text-white">
                <Link href="/dashboard/admin"><UserCog/>Usuarios</Link>
              </Button>
            )}
            <AutoRefresh intervalMs={60000}/>
            <LogoutButton/>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">

        {/* ── Filtros ── */}
        <Card className="border-border/60 shadow-sm">
          <CardContent className="flex flex-wrap items-center gap-2 p-3">
            <MultiSelect
              icon={<MapPin className="h-3.5 w-3.5"/>}
              allLabel="Todas las sucursales" pluralLabel="sucursales"
              options={sucursalOptions} selected={sucursalFilter} onChange={setSucursalFilter}
              searchPlaceholder="Buscar sucursal..." className="w-56"
            />
            <MultiSelect
              icon={<Users className="h-3.5 w-3.5"/>}
              allLabel="Todos los clientes" pluralLabel="tipos"
              options={tipoOptions} selected={tipoFilter} onChange={setTipoFilter}
              className="w-48"
            />
            <Separator orientation="vertical" className="mx-1 hidden h-6 sm:block"/>
            <div className="flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5 text-muted-foreground"/>
              <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
                className="h-9 w-[140px] text-xs tabular-nums" aria-label="Desde"/>
              <span className="text-xs text-muted-foreground">—</span>
              <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
                className="h-9 w-[140px] text-xs tabular-nums" aria-label="Hasta"/>
            </div>
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9 text-xs text-muted-foreground">
                <FilterX/>Limpiar
              </Button>
            )}
            <div className="ml-auto flex items-center gap-3">
              <span className="text-xs text-muted-foreground tabular-nums">
                <span className="font-semibold text-foreground">{total}</span> respuesta{total !== 1 ? 's' : ''}
              </span>
              <Button variant="outline" size="sm" onClick={handleExport} className="h-9 text-xs">
                <Download/>Exportar .xlsx
              </Button>
            </div>
          </CardContent>
          {tipoFilter.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-t border-border/50 px-3 py-2">
              {tipoFilter.map(t => (
                <Badge key={t} variant="secondary" className="gap-1.5 pr-1 font-normal">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: tipoMeta(t).color }}/>
                  {tipoMeta(t).label}
                  <button onClick={() => toggleTipo(t)} className="rounded-full p-0.5 hover:bg-primary/10" aria-label={`Quitar ${tipoMeta(t).label}`}>
                    <X className="h-3 w-3"/>
                  </button>
                </Badge>
              ))}
            </div>
          )}
        </Card>

        {/* ── KPIs ── */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
          <Kpi label="Respuestas" value={String(total)} sub="encuestas en el período" color={UAA_PURPLE} icon={<BarChart3/>}/>
          <Kpi label="Promotores"  value={String(promotores)}  pct={pctOf(promotores, total)}  sub={`${pctOf(promotores, total)}% del total · 4–5 ★`}  color="#16a34a" icon={<TrendingUp/>}/>
          <Kpi label="Pasivos"     value={String(pasivos)}     pct={pctOf(pasivos, total)}     sub={`${pctOf(pasivos, total)}% del total · 3 ★`}       color="#d97706" icon={<Minus/>}/>
          <Kpi label="Detractores" value={String(detractores)} pct={pctOf(detractores, total)} sub={`${pctOf(detractores, total)}% del total · 1–2 ★`} color="#ef4444" icon={<TrendingDown/>}/>
          <Kpi label="Tasa de respuesta" value={`${tasaPct}%`} pct={tasaPct} sub={`${tasaNum} de ${enviados} enviados`} color="#0ea5e9" icon={<Send/>}
            hint="Global: todas las respuestas recibidas sobre todos los WhatsApp enviados. No cambia con los filtros."/>
        </div>

        {/* ── Tabs ── */}
        <Tabs defaultValue="resumen" className="space-y-5">
          <TabsList className="h-10 w-full justify-start overflow-x-auto bg-muted/70 p-1 sm:w-auto">
            <TabsTrigger value="resumen" className={tabTrigger}><BarChart3 className="h-3.5 w-3.5"/>Resumen</TabsTrigger>
            <TabsTrigger value="sucursales" className={tabTrigger}><MapPin className="h-3.5 w-3.5"/>Por sucursal</TabsTrigger>
            <TabsTrigger value="comentarios" className={tabTrigger}>
              <MessageSquare className="h-3.5 w-3.5"/>Comentarios
              {comentarios.length > 0 && (
                <Badge variant="secondary" className="ml-0.5 h-4 px-1.5 text-[10px] tabular-nums">{comentarios.length}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="historico" className={tabTrigger}><CalendarDays className="h-3.5 w-3.5"/>Histórico</TabsTrigger>
          </TabsList>

          {/* ════ RESUMEN ════ */}
          <TabsContent value="resumen" className="mt-0 space-y-5">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <SectionCard title="NPS" description="(promotores − detractores) / total" action={<NpsTrend nps={nps}/>}>
                <Gauge nps={nps} total={total}/>
                <MixBar m={metrics} className="mt-2"/>
                <div className="mt-3 grid grid-cols-3 text-center text-xs">
                  {[
                    { dot: 'bg-red-500',   label: 'Detractores', n: detractores },
                    { dot: 'bg-amber-400', label: 'Pasivos',     n: pasivos },
                    { dot: 'bg-green-500', label: 'Promotores',  n: promotores },
                  ].map(z => (
                    <div key={z.label}>
                      <p className="flex items-center justify-center gap-1.5 text-muted-foreground">
                        <span className={`h-2 w-2 rounded-full ${z.dot}`}/>{z.label}
                      </p>
                      <p className="mt-0.5 font-semibold tabular-nums">{pctOf(z.n, total)}%</p>
                    </div>
                  ))}
                </div>
              </SectionCard>

              <SectionCard title="NPS por tipo de cliente" description="Clic para filtrar · según cliente_relacion">
                {tipoBrkdwn.length === 0 ? <Empty>Sin datos</Empty> : (
                  <div className="space-y-1">
                    {tipoBrkdwn.map(t => {
                      const active = tipoFilter.includes(t.key);
                      return (
                        <button key={t.key} onClick={() => toggleTipo(t.key)}
                          className={cn('w-full rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted/60',
                            active && 'bg-primary/5 ring-1 ring-primary/30')}>
                          <div className="mb-1.5 flex items-center justify-between text-xs">
                            <span className="flex items-center gap-2 font-medium">
                              <span className="h-2 w-2 rounded-full" style={{ background: t.color }}/>{t.label}
                              <span className="font-normal text-muted-foreground tabular-nums">{t.total}</span>
                            </span>
                            <span className={cn('font-bold tabular-nums', npsTone(t.nps))}>{fmtNps(t.nps)}</span>
                          </div>
                          <MixBar m={t} className="h-1.5"/>
                        </button>
                      );
                    })}
                  </div>
                )}
              </SectionCard>

              <SectionCard title="Promedios por dimensión" description="Escala de 1 a 5">
                <div className="space-y-4 pt-1">
                  <ScoreBar label="Experiencia" value={avgExp}/>
                  <ScoreBar label="Productos"   value={avgProd}/>
                  <ScoreBar label="Precios"     value={avgPrec}/>
                  <ScoreBar label="Atención"    value={avgAten}/>
                </div>
              </SectionCard>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
              <SectionCard title="Evolución semanal" description="NPS (línea) y respuestas (barras) · últimas 16 semanas" className="lg:col-span-3">
                <WeeklyChart data={byWeek}/>
              </SectionCard>

              <SectionCard title="Aspectos por mejorar" description="% sobre respuestas del período" className="lg:col-span-2">
                {aspectos.length === 0 ? <Empty>Sin datos</Empty> : (
                  <div className="space-y-3">
                    {aspectos.map(a => {
                      const good = a.aspecto.toLowerCase().includes('conforme');
                      return (
                        <div key={a.aspecto} className="space-y-1">
                          <div className="flex items-center justify-between gap-3 text-xs">
                            <span className="truncate text-muted-foreground" title={a.aspecto}>{a.aspecto}</span>
                            <span className="shrink-0 font-semibold tabular-nums">{a.n} <span className="font-normal text-muted-foreground">· {a.pct}%</span></span>
                          </div>
                          <Progress value={(a.n / maxAspecto) * 100} className="h-1.5 bg-muted" indicatorClassName={good ? 'bg-green-500' : undefined}/>
                        </div>
                      );
                    })}
                  </div>
                )}
              </SectionCard>
            </div>

            <SectionCard title="Últimas respuestas" description="Las 10 más recientes con los filtros aplicados" contentClassName="px-0 pb-1">
              {recientes.length === 0 ? <Empty>Sin respuestas para los filtros seleccionados</Empty> : (
                <div className="divide-y divide-border/50">
                  {recientes.map((r, i) => (
                    <div key={i} className="flex items-start gap-4 px-5 py-3 transition-colors hover:bg-muted/30">
                      <Stars n={r.score}/>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <ClasifBadge c={r.clasificacion}/>
                          <TipoBadge r={r}/>
                          {r.sucursal_nombre && <Badge variant="secondary" className="px-2 py-0 text-[11px] font-normal">{r.sucursal_nombre}</Badge>}
                          {r.cliente_id === 0 && <Badge variant="outline" className="px-2 py-0 text-[11px] font-normal text-muted-foreground">demo</Badge>}
                          <span className="ml-auto text-[11px] text-muted-foreground tabular-nums">{fmtAt(r.respondido_at)}</span>
                        </div>
                        {r.comentario && <p className="mt-1 line-clamp-2 text-xs text-foreground/80">{r.comentario}</p>}
                        {r.fecha_compra && <p className="mt-0.5 text-[11px] text-muted-foreground">Compra: {r.fecha_compra}{r.hora_compra ? ` ${r.hora_compra}` : ''}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </TabsContent>

          {/* ════ POR SUCURSAL ════ */}
          <TabsContent value="sucursales" className="mt-0">
            <SectionCard title="Rendimiento por sucursal"
              description={`${sucBrkdwn.length} sucursales · clic en una fila para filtrar`} contentClassName="px-0 pb-1">
              {sucBrkdwn.length === 0 ? <Empty>Sin datos de sucursal disponibles.</Empty> : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="min-w-[180px] pl-5 text-xs">Sucursal</TableHead>
                        <TableHead className="text-center text-xs">Resp.</TableHead>
                        <TableHead className="text-center text-xs">NPS</TableHead>
                        <TableHead className="min-w-[120px] text-xs">Mix</TableHead>
                        <TableHead className="text-center text-xs">Score ★</TableHead>
                        <TableHead className="text-center text-xs">Experiencia</TableHead>
                        <TableHead className="text-center text-xs">Productos</TableHead>
                        <TableHead className="text-center text-xs">Precios</TableHead>
                        <TableHead className="text-center text-xs">Atención</TableHead>
                        <TableHead className="pr-5 text-xs">Tendencia</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sucBrkdwn.map((s, i) => {
                        const active = sucursalFilter.includes(s.code);
                        return (
                          <TableRow key={s.code} onClick={() => toggleSucursal(s.code)}
                            className={cn('cursor-pointer', active && 'bg-primary/5 hover:bg-primary/10')}>
                            <TableCell className="py-2.5 pl-5">
                              <div className="flex items-center gap-2.5">
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-[10px] font-bold text-primary">{i + 1}</span>
                                <span className="text-sm font-medium">{s.name}</span>
                                {active && <Badge className="px-1.5 py-0 text-[10px]">activa</Badge>}
                              </div>
                            </TableCell>
                            <TableCell className="py-2.5 text-center text-sm font-semibold tabular-nums">{s.total}</TableCell>
                            <TableCell className={cn('py-2.5 text-center text-sm font-bold tabular-nums', npsTone(s.nps))}>{fmtNps(s.nps)}</TableCell>
                            <TableCell className="py-2.5"><MixBar m={s} className="h-1.5"/></TableCell>
                            <TableCell className="py-2.5 text-center"><ScoreCell value={s.avgScore}/></TableCell>
                            <TableCell className="py-2.5 text-center"><ScoreCell value={s.avgExp}/></TableCell>
                            <TableCell className="py-2.5 text-center"><ScoreCell value={s.avgProd}/></TableCell>
                            <TableCell className="py-2.5 text-center"><ScoreCell value={s.avgPrec}/></TableCell>
                            <TableCell className="py-2.5 text-center"><ScoreCell value={s.avgAten}/></TableCell>
                            <TableCell className="py-2.5 pr-5"><NpsTrend nps={s.nps}/></TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </SectionCard>
          </TabsContent>

          {/* ════ COMENTARIOS ════ */}
          <TabsContent value="comentarios" className="mt-0">
            <SectionCard
              title="Comentarios"
              description={`${comentarios.length} resultado${comentarios.length !== 1 ? 's' : ''}`}
              contentClassName="px-0 pb-1"
              action={
                <div className="relative w-72 max-w-full">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"/>
                  <Input value={search} onChange={e => setSearch(e.target.value)}
                    placeholder="Buscar comentario, sucursal o ticket..." className="h-9 pl-8 pr-8 text-xs"/>
                  {search && (
                    <button onClick={() => setSearch('')} aria-label="Limpiar búsqueda"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      <X className="h-3.5 w-3.5"/>
                    </button>
                  )}
                </div>
              }
            >
              {comentarios.length === 0 ? <Empty>Sin comentarios para los filtros seleccionados</Empty> : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-28 pl-5 text-xs">Ticket</TableHead>
                        <TableHead className="w-36 text-xs">Sucursal / tipo</TableHead>
                        <TableHead className="w-28 text-xs">Compra</TableHead>
                        <TableHead className="w-32 text-xs">Respuesta</TableHead>
                        <TableHead className="w-28 text-xs">Score</TableHead>
                        <TableHead className="pr-5 text-xs">Comentario</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {comentarios.slice(0, comLimit).map((r, i) => (
                        <TableRow key={i} className="align-top">
                          <TableCell className="py-3 pl-5 align-top">
                            {r.ticket_id > 0
                              ? <span className="font-mono text-xs font-medium">#{r.ticket_id}</span>
                              : <span className="text-xs italic text-muted-foreground">Demo</span>}
                          </TableCell>
                          <TableCell className="py-3 align-top">
                            <div className="flex flex-col items-start gap-1">
                              {r.sucursal_nombre
                                ? <Badge variant="secondary" className="whitespace-nowrap px-2 py-0 text-[11px] font-normal">{r.sucursal_nombre}</Badge>
                                : <span className="text-xs text-muted-foreground">—</span>}
                              <TipoBadge r={r}/>
                            </div>
                          </TableCell>
                          <TableCell className="py-3 align-top">
                            {r.fecha_compra
                              ? <div className="text-xs"><p>{r.fecha_compra}</p>{r.hora_compra && <p className="text-muted-foreground">{r.hora_compra}</p>}</div>
                              : <span className="text-xs text-muted-foreground">—</span>}
                          </TableCell>
                          <TableCell className="py-3 align-top"><p className="whitespace-nowrap text-xs tabular-nums">{fmtAt(r.respondido_at)}</p></TableCell>
                          <TableCell className="py-3 align-top">
                            <div className="flex flex-col items-start gap-1"><Stars n={r.score}/><ClasifBadge c={r.clasificacion}/></div>
                          </TableCell>
                          <TableCell className="max-w-md py-3 pr-5 align-top">
                            <p className="text-xs leading-relaxed text-foreground"><Highlight text={r.comentario ?? ''} query={deferredSearch}/></p>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {comentarios.length > comLimit && (
                    <div className="flex justify-center py-4">
                      <Button variant="outline" size="sm" className="text-xs" onClick={() => setComLimit(l => l + 50)}>
                        Ver más ({comentarios.length - comLimit} restantes)
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </SectionCard>
          </TabsContent>

          {/* ════ HISTÓRICO ════ */}
          <TabsContent value="historico" className="mt-0 space-y-5">
            <SectionCard title="Evolución semanal" description="Todas las fechas · respeta los filtros de sucursal y tipo de cliente">
              <WeeklyChart data={byWeek}/>
            </SectionCard>
            <SectionCard title="Detalle por semana" description={`${byWeek.length} semana${byWeek.length !== 1 ? 's' : ''}`} contentClassName="px-0 pb-1">
              {byWeek.length === 0 ? <Empty>Sin datos históricos aún</Empty> : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="min-w-[220px] pl-5 text-xs">Semana</TableHead>
                        <TableHead className="text-center text-xs">Resp.</TableHead>
                        <TableHead className="min-w-[80px] text-center text-xs">NPS</TableHead>
                        <TableHead className="min-w-[120px] text-xs">Mix</TableHead>
                        <TableHead className="text-center text-xs">Experiencia</TableHead>
                        <TableHead className="text-center text-xs">Productos</TableHead>
                        <TableHead className="text-center text-xs">Precios</TableHead>
                        <TableHead className="pr-5 text-center text-xs">Atención</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {byWeek.map((w, i) => (
                        <TableRow key={w.anchor} className={cn(i === 0 && 'bg-primary/5')}>
                          <TableCell className="py-2.5 pl-5">
                            <div className="flex items-center gap-2">
                              {i === 0 && <Badge className="px-1.5 py-0 text-[10px]">Última</Badge>}
                              <span className="text-xs font-medium tabular-nums">{weekLabel(w.anchor)}</span>
                            </div>
                          </TableCell>
                          <TableCell className="py-2.5 text-center text-sm font-semibold tabular-nums">{w.total}</TableCell>
                          <TableCell className={cn('py-2.5 text-center text-sm font-bold tabular-nums', npsTone(w.nps))}>{fmtNps(w.nps)}</TableCell>
                          <TableCell className="py-2.5"><MixBar m={w} className="h-1.5"/></TableCell>
                          <TableCell className="py-2.5 text-center"><ScoreCell value={w.avgExp}/></TableCell>
                          <TableCell className="py-2.5 text-center"><ScoreCell value={w.avgProd}/></TableCell>
                          <TableCell className="py-2.5 text-center"><ScoreCell value={w.avgPrec}/></TableCell>
                          <TableCell className="py-2.5 pr-5 text-center"><ScoreCell value={w.avgAten}/></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </SectionCard>
          </TabsContent>
        </Tabs>
      </main>
    </div>
    </TooltipProvider>
  );
}
