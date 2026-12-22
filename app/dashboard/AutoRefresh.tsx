'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function AutoRefresh({ intervalMs = 60000 }: { intervalMs?: number }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  // null hasta montar: evita que la hora del servidor no coincida con la del navegador (hydration)
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  useEffect(() => { setLastUpdate(new Date()); }, []);

  useEffect(() => {
    function tick() {
      router.refresh();
      setLastUpdate(new Date());
    }
    // No refrescar mientras la pestaña está oculta; al volver, actualizar si pasó el intervalo
    let last = Date.now();
    const t = setInterval(() => {
      if (document.hidden) return;
      last = Date.now();
      tick();
    }, intervalMs);
    function onVisible() {
      if (!document.hidden && Date.now() - last >= intervalMs) { last = Date.now(); tick(); }
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, [router, intervalMs]);

  function handleManual() {
    setLoading(true);
    router.refresh();
    setLastUpdate(new Date());
    setTimeout(() => setLoading(false), 800);
  }

  const fmt = lastUpdate?.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  return (
    <div className="flex items-center gap-2">
      <span className="hidden text-xs text-purple-200 md:inline tabular-nums">
        {fmt ? `Actualizado ${fmt}` : ''}
      </span>
      <Button
        size="sm"
        variant="ghost"
        onClick={handleManual}
        disabled={loading}
        className="h-8 text-xs text-white hover:bg-white/15 hover:text-white"
      >
        <RefreshCw className={loading ? 'animate-spin' : ''} />
        <span className="hidden sm:inline">{loading ? 'Actualizando…' : 'Actualizar'}</span>
      </Button>
    </div>
  );
}
