import { apiBaseUrl, supabase, supabaseAnonKey } from './client';

export const getAccessToken = async () => {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token || supabaseAnonKey;
};

export const authHeaders = async (extra?: HeadersInit): Promise<HeadersInit> => {
  const token = await getAccessToken();
  return {
    ...extra,
    Authorization: `Bearer ${token}`,
  };
};

export const apiFetch = async (path: string, init: RequestInit = {}) => {
  const headers = await authHeaders(init.headers);
  return fetch(`${apiBaseUrl}${path.startsWith('/') ? path : `/${path}`}`, {
    ...init,
    headers,
  });
};
