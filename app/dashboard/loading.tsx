import { Skeleton } from '@/components/ui/skeleton';

const UAA_PURPLE = '#3b1f8c';

export default function Loading() {
  return (
    <div className="min-h-screen bg-surface">
      <div className="w-full shadow-md" style={{ background: `linear-gradient(90deg, ${UAA_PURPLE} 0%, #4c2bb0 100%)` }}>
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-4">
            <Skeleton className="h-[38px] w-[104px] bg-white/20" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-44 bg-white/25" />
              <Skeleton className="h-3 w-56 bg-white/15" />
            </div>
          </div>
          <Skeleton className="h-8 w-40 bg-white/15" />
        </div>
      </div>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        <Skeleton className="h-[60px] w-full rounded-xl bg-white" />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="space-y-3 rounded-xl border border-border/60 bg-white p-5 shadow-sm">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-8 w-16" />
              <Skeleton className="h-1.5 w-full" />
            </div>
          ))}
        </div>
        <Skeleton className="h-10 w-96 max-w-full" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-4 rounded-xl border border-border/60 bg-white p-5 shadow-sm">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-40 w-full" />
            </div>
          ))}
        </div>
        <p className="animate-pulse text-center text-sm text-muted-foreground">Cargando datos…</p>
      </div>
    </div>
  );
}
