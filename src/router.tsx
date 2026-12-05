// Minimal hash router: "#/study" -> "/study". Patterns may contain
// ":params", e.g. "/gapfill/:level/:block".

import { useEffect, useState, type ReactNode } from 'react';

export type RouteParams = Record<string, string>;

export interface RouteDef {
  path: string;
  render: (params: RouteParams) => ReactNode;
}

export function currentPath(): string {
  const h = window.location.hash.replace(/^#/, '');
  return h.startsWith('/') ? h : '/' + h;
}

export function navigate(path: string): void {
  window.location.hash = path;
}

/** Returns params if `path` matches `pattern`, else null. */
export function matchPath(pattern: string, path: string): RouteParams | null {
  const p = pattern.split('/').filter(Boolean);
  const s = path.split('?')[0].split('/').filter(Boolean);
  if (p.length !== s.length) return null;
  const params: RouteParams = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(s[i]);
    else if (p[i] !== s[i]) return null;
  }
  return params;
}

export function useHashPath(): string {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const onChange = () => {
      setPath(currentPath());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return path;
}

export function Router({ routes, fallback }: { routes: RouteDef[]; fallback: ReactNode }) {
  const path = useHashPath();
  for (const r of routes) {
    const params = matchPath(r.path, path);
    if (params) return <>{r.render(params)}</>;
  }
  return <>{fallback}</>;
}

export function Link({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  return (
    <a href={'#' + to} className={className}>
      {children}
    </a>
  );
}
