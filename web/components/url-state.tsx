"use client";
/**
 * Filters, selections and drill-downs live in the URL. Changing one navigates to the same page with
 * new search parameters; the server recomputes the page (Server Components) and React updates it in
 * place, so charts animate to their new values and nothing else on the page resets. A thin progress
 * line shows while the server works.
 */
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useTransition, type ReactNode } from "react";

type Mutate = (p: URLSearchParams) => void;
const PendingCtx = createContext<(fn: () => void) => void>((fn) => fn());

export function UrlStateProvider({ children }: { children: ReactNode }) {
  const [pending, start] = useTransition();
  return (
    <PendingCtx.Provider value={start}>
      {pending && <div className="cb-pending" role="progressbar" aria-label="Updating" />}
      {children}
    </PendingCtx.Provider>
  );
}

export function useUrlState() {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const start = useContext(PendingCtx);
  const update = useCallback((mutate: Mutate, opts: { replace?: boolean } = {}) => {
    const p = new URLSearchParams(sp.toString());
    mutate(p);
    p.sort();
    const qs = p.toString();
    const href = qs ? `${path}?${qs}` : path;
    start(() => (opts.replace ? router.replace(href, { scroll: false }) : router.push(href, { scroll: false })));
  }, [router, path, sp, start]);
  return { params: sp, update };
}

/**
 * The same update, without subscribing to the URL: it reads the query string when called. For
 * components on static pages (tables, clickable charts), so they never block prerendering.
 */
export function useUrlUpdate() {
  const router = useRouter();
  const path = usePathname();
  const start = useContext(PendingCtx);
  return useCallback((mutate: Mutate, opts: { replace?: boolean } = {}) => {
    const p = new URLSearchParams(window.location.search);
    mutate(p);
    p.sort();
    const qs = p.toString();
    const href = qs ? `${path}?${qs}` : path;
    start(() => (opts.replace ? router.replace(href, { scroll: false }) : router.push(href, { scroll: false })));
  }, [router, path, start]);
}

export function setList(p: URLSearchParams, key: string, values: string[]) {
  p.delete(key);
  for (const v of values) p.append(key, v);
}
