export const dynamic = 'force-dynamic';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { RowDataPacket } from 'mysql2';
import { verifySession } from '@/lib/auth';
import { getPool } from '@/lib/mssql';
import mysqlPool from '@/lib/mysql';
import { getUserExcludedSucursales } from '@/lib/usuarios';
import DashboardClient, { type Row } from './DashboardClient';

// Normalize sucursal codes: strip leading zeros so '0', '00', '000' all become '0'
function normCode(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const t = String(raw).trim();
  return t.replace(/^0+/, '') || '0';
}

async function fetchData(): Promise<{ rows: Row[]; enviados: number; sucursalesAll: { code: string; name: string }[] }> {
  const pool = await getPool();

  // Parallel: SQL Server rows, enviados count, and MySQL ref_sucursal
  const [npsResult, enviadosResult, [sucursalRows]] = await Promise.all([
    pool.request().query(`
      SELECT r.score, r.clasificacion, r.comentario, r.canal,
             r.cliente_id, r.ticket_id, r.respondido_at,
             r.score_experiencia, r.score_productos, r.score_precios, r.score_atencion,
             r.aspectos_mejorar,
             cr.x_tiporelacion AS tipo_cliente
      FROM nps_respuestas r
      -- cliente_relacion: 1 fila por cliente (PK c_cliente), se recarga cada noche
      LEFT JOIN cliente_relacion cr ON cr.c_cliente = r.cliente_id
      ORDER BY r.respondido_at DESC
    `),
    pool.request().query(`
      SELECT COUNT(*) AS enviados FROM nps_enviar WHERE fh_enviometa IS NOT NULL
    `),
    mysqlPool.query<RowDataPacket[]>(`
      SELECT CAST(C_SUCURSAL AS CHAR) AS code, X_SUCURSAL AS name
      FROM ref_sucursal
      ORDER BY X_SUCURSAL
    `),
  ]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const npsRows: any[] = npsResult.recordset;
  const enviados: number = Number(enviadosResult.recordset[0]?.enviados ?? 0);

  // Build sucursal name map from ref_sucursal (handles code '0', type mismatches, etc.)
  const sucursalesAll = (sucursalRows as RowDataPacket[]).map((r) => ({
    code: normCode(String(r.code))!,
    name: String(r.name).trim(),
  }));
  const sucursalNameMap = new Map(sucursalesAll.map((s) => [s.code, s.name]));

  // MySQL enrichment — needs ticketIds from npsRows
  const ticketIds: number[] = [
    ...new Set<number>(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      npsRows.filter((r: any) => r.ticket_id > 0).map((r: any) => Number(r.ticket_id))
    ),
  ];

  const mysqlMap = new Map<number, {
    fecha_compra: string | null;
    hora_compra: string | null;
    c_sucursal: string | null;
    sucursal_nombre: string | null;
    nombre_cliente: string | null;
  }>();

  if (ticketIds.length > 0) {
    try {
      interface MR extends RowDataPacket {
        ticket_id: number;
        fecha_compra: Date | null;
        hora_compra: string | null;
        c_sucursal: string | null;
        nombre_cliente: string | null;
      }
      const ph = ticketIds.map(() => '?').join(', ');
      const [rows] = await mysqlPool.query<MR[]>(`
        SELECT
          t.c_idticket                                                AS ticket_id,
          t.fechacorta                                                AS fecha_compra,
          t.horaticket                                                AS hora_compra,
          CAST(t.c_sucursal AS CHAR)                                  AS c_sucursal,
          CONCAT(TRIM(COALESCE(c.x_nombres,'')), ' ',
                 TRIM(COALESCE(c.x_apellidocli,'')))                 AS nombre_cliente
        FROM ticket_super t
        LEFT JOIN cliente_clubuaa c ON t.n_codcliente = c.c_cliente
        WHERE t.c_idticket IN (${ph})
      `, ticketIds);

      for (const m of rows) {
        let fecha_compra: string | null = null;
        if (m.fecha_compra) {
          const d = m.fecha_compra instanceof Date ? m.fecha_compra : new Date(String(m.fecha_compra));
          fecha_compra = `${String(d.getUTCDate()).padStart(2,'0')}/${String(d.getUTCMonth()+1).padStart(2,'0')}/${d.getUTCFullYear()}`;
        }
        // Normalize code so '0', '00', '000' all map to the same key
        const cSucursal = normCode(m.c_sucursal);
        const sucursal_nombre = cSucursal ? (sucursalNameMap.get(cSucursal) ?? null) : null;

        mysqlMap.set(Number(m.ticket_id), {
          fecha_compra,
          hora_compra:     m.hora_compra ?? null,
          c_sucursal:      cSucursal,
          sucursal_nombre,
          nombre_cliente:  m.nombre_cliente?.trim() || null,
        });
      }
    } catch (e) {
      console.error('[MySQL enrichment]', e);
    }
  }

  const rows: Row[] = npsRows.map((row) => {
      const m = row.ticket_id > 0 ? mysqlMap.get(Number(row.ticket_id)) : undefined;
      const rawAt = row.respondido_at;
      const FALLBACK_DATE = '2026-06-30T00:00:00.000Z';
      let safeIso: string;
      if (!rawAt) {
        safeIso = FALLBACK_DATE;
      } else {
        const at = rawAt instanceof Date ? rawAt : new Date(String(rawAt));
        safeIso = !isNaN(at.getTime()) ? at.toISOString() : FALLBACK_DATE;
      }
      return {
        score:             Number(row.score),
        clasificacion:     String(row.clasificacion),
        comentario:        row.comentario ?? null,
        canal:             String(row.canal),
        cliente_id:        Number(row.cliente_id),
        ticket_id:         Number(row.ticket_id),
        respondido_at:     safeIso,
        score_experiencia: row.score_experiencia != null ? Number(row.score_experiencia) : null,
        score_productos:   row.score_productos   != null ? Number(row.score_productos)   : null,
        score_precios:     row.score_precios     != null ? Number(row.score_precios)     : null,
        score_atencion:    row.score_atencion    != null ? Number(row.score_atencion)    : null,
        aspectos_mejorar:  row.aspectos_mejorar  ?? null,
        tipo_cliente:      row.tipo_cliente ? String(row.tipo_cliente).trim() : null,
        fecha_compra:      m?.fecha_compra      ?? null,
        hora_compra:       m?.hora_compra       ?? null,
        c_sucursal:        m?.c_sucursal        ?? null,
        sucursal_nombre:   m?.sucursal_nombre   ?? null,
        nombre_cliente:    m?.nombre_cliente    ?? null,
      };
    });

  return { rows, enviados, sucursalesAll };
}

export default async function DashboardPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('nps_session')?.value;
  const email = token ? verifySession(token) : null;
  if (!email) redirect('/dashboard/login');

  const [{ rows, enviados, sucursalesAll }, excluded] = await Promise.all([
    fetchData(),
    getUserExcludedSucursales(email),
  ]);

  const visibleRows = excluded.length > 0
    ? rows.filter(r => !r.c_sucursal || !excluded.includes(r.c_sucursal))
    : rows;
  const visibleSucursales = excluded.length > 0
    ? sucursalesAll.filter(s => !excluded.includes(s.code))
    : sucursalesAll;

  return <DashboardClient rows={visibleRows} email={email} enviados={enviados} sucursalesAll={visibleSucursales} />;
}
