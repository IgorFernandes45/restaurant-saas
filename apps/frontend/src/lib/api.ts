import axios from 'axios';

function resolveApiBaseUrl() {
  const configured = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
  if (typeof window === 'undefined') return configured;

  try {
    const url = new URL(configured, window.location.origin);
    const isLocalConfiguredHost =
      url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1';
    const currentHost = window.location.hostname;
    const isLocalCurrentHost =
      currentHost === 'localhost' || currentHost === '127.0.0.1' || currentHost === '::1';

    // When frontend is opened from another device (LAN IP), replace localhost API host with current host.
    if (isLocalConfiguredHost && !isLocalCurrentHost) {
      url.hostname = currentHost;
      if (!url.port) url.port = '4000';
      return url.toString();
    }
  } catch {}

  return configured;
}

export const api = axios.create({
  baseURL: resolveApiBaseUrl(),
});

let refreshInFlight: Promise<string | null> | null = null;

export interface PublicMenuExtra {
  id: string;
  name: string;
  price: number | string;
}

export interface PublicMenuProduct {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  price: number | string;
  extras: PublicMenuExtra[];
}

export interface PublicMenuCategory {
  id: string;
  name: string;
  description?: string | null;
  customizations?: {
    meatPoints?: string[];
    sauces?: string[];
    ingredientAddons?: Array<{ name: string; price: number | string }>;
    flavorOptions?: Array<{ name: string; price: number | string }>;
    volumeOptions?: Array<{ name: string; price: number | string }>;
    sizeOptions?: Array<{ name: string; price: number | string }>;
    drinkOptions?: {
      allowIce?: boolean;
      allowLemon?: boolean;
      allowSugar?: boolean;
    };
  };
  products: PublicMenuProduct[];
}

export interface PublicMenuResponse {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  primaryColor: string | null;
  deliveryFee: number | string | null;
  settings: Record<string, unknown> | null;
  categories: PublicMenuCategory[];
}

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const platformToken = localStorage.getItem('platformToken');
    const tenantToken = localStorage.getItem('token');

    const isPlatformRoute =
      config.url?.startsWith('/saas') ||
      config.url?.startsWith('/platform-auth');

    const token = isPlatformRoute ? platformToken : tenantToken;

    if (token) {
      config.headers = config.headers ?? {};
      config.headers.Authorization = `Bearer ${token}`;
    }
  }

  return config;
});

function clearTenantSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('token');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('user');
  localStorage.removeItem('restaurant');
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalConfig = (error?.config ?? {}) as any;
    const status = error?.response?.status;
    const url = String(originalConfig?.url || '');
    const isPlatformRoute = url.startsWith('/saas') || url.startsWith('/platform-auth');

    if (
      status === 401 &&
      typeof window !== 'undefined' &&
      !isPlatformRoute &&
      !url.startsWith('/auth/refresh') &&
      !originalConfig._retry
    ) {
      const refreshToken = localStorage.getItem('refreshToken');
      if (refreshToken) {
        originalConfig._retry = true;
        try {
          if (!refreshInFlight) {
            refreshInFlight = (async () => {
              try {
                const { data } = await api.post('/auth/refresh', { refreshToken });
                return data?.accessToken ? String(data.accessToken) : null;
              } catch {
                return null;
              } finally {
                refreshInFlight = null;
              }
            })();
          }

          const nextToken = await refreshInFlight;
          if (nextToken) {
            localStorage.setItem('token', String(nextToken));
            originalConfig.headers = originalConfig.headers ?? {};
            originalConfig.headers.Authorization = `Bearer ${nextToken}`;
            return api(originalConfig);
          }
        } catch {
          // falls through to session cleanup
        }
      }

      clearTenantSession();
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }

    if (!error?.response) {
      const target = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
      error.message = `Servidor indisponivel. Verifique se o backend esta rodando em ${target}.`;
    }
    return Promise.reject(error);
  },
);

export async function loginRequest(payload: {
  restaurantSlug: string;
  email: string;
  password: string;
}) {
  const { data } = await api.post('/auth/login', payload);
  return data;
}

export async function platformLoginRequest(payload: {
  email: string;
  password: string;
}) {
  const { data } = await api.post('/platform-auth/login', payload);
  return data;
}

export async function fetchPublicMenu(slug: string, options?: { mode?: 'default' | 'waiter' }) {
  const { data } = await api.get<PublicMenuResponse | null>(`/public/restaurants/${slug}/menu`, {
    params: options?.mode ? { mode: options.mode } : undefined,
  });
  return data;
}
