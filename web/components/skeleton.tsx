/** Placeholder while a page's data is computed (shown for the first, possibly cold, request). */
export function PageSkeleton({ tiles = 4, cards = 2 }: { tiles?: number; cards?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="cb-skel-card" style={{ height: 64, marginBottom: 14 }} />
      <div className="cb-kpis" style={{ ["--cols" as string]: tiles, marginBottom: 14 }}>
        {Array.from({ length: tiles }, (_, i) => <div key={i} className="cb-skel-tile" />)}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {Array.from({ length: cards }, (_, i) => <div key={i} className="cb-skel-card" />)}
      </div>
    </div>
  );
}
