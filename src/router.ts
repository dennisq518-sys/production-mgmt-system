// ============================================================
// 簡易 Hash 路由器
// ============================================================

export type RouteHandler = (params: Record<string, string>) => void | Promise<void>;

interface Route {
  pattern: RegExp;
  keys: string[];
  handler: RouteHandler;
}

const routes: Route[] = [];
let notFoundHandler: RouteHandler = () => {
  console.warn('No route matched');
};

function compile(path: string): { pattern: RegExp; keys: string[] } {
  const keys: string[] = [];
  const pattern = path
    .replace(/\/+$/, '')
    .split('/')
    .map((segment) => {
      if (segment.startsWith(':')) {
        keys.push(segment.slice(1));
        return '([^/]+)';
      }
      return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { pattern: new RegExp(`^${pattern}$`), keys };
}

export function registerRoute(path: string, handler: RouteHandler): void {
  const { pattern, keys } = compile(path);
  routes.push({ pattern, keys, handler });
}

export function setNotFound(handler: RouteHandler): void {
  notFoundHandler = handler;
}

export function navigate(path: string): void {
  window.location.hash = path;
}

async function resolve(): Promise<void> {
  const hash = window.location.hash.replace(/^#/, '') || '/';
  const [rawPath] = hash.split('?');
  const path = rawPath.replace(/\/+$/, '') || '/';

  for (const route of routes) {
    const match = path.match(route.pattern);
    if (match) {
      const params: Record<string, string> = {};
      route.keys.forEach((key, i) => {
        params[key] = decodeURIComponent(match[i + 1]);
      });
      await route.handler(params);
      return;
    }
  }
  await notFoundHandler({});
}

export function startRouter(): void {
  window.addEventListener('hashchange', resolve);
  resolve();
}

export function currentPath(): string {
  const hash = window.location.hash.replace(/^#/, '') || '/';
  return hash.split('?')[0].replace(/\/+$/, '') || '/';
}
