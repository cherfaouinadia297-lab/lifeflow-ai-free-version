import { Capacitor, CapacitorHttp } from '@capacitor/core';

export const NATIVE_BACKEND = 'https://lifeflow-ai-free-version.lovable.app';
export function nativeRpcUrl(input: string): string {
  const url = new URL(input, NATIVE_BACKEND);
  return `${NATIVE_BACKEND}${url.pathname}${url.search}`;
}

// Keep TanStack's serialized RPC body/headers intact. Native HTTP avoids
// WebView cross-origin restrictions; no provider credentials enter the APK.
export async function nativeRpcRequest(input: Parameters<typeof fetch>[0], init?: RequestInit, send = CapacitorHttp.request): Promise<Response> {
  const request = new Request(new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, NATIVE_BACKEND), init);
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => { headers[key] = value; });
  headers["accept"] = "application/json";
  const response = await send({
    url: nativeRpcUrl(request.url), method: request.method, headers,
    ...(request.method === 'GET' || request.method === 'HEAD' ? {} : { data: await request.text() }),
    responseType: 'text', connectTimeout: 15000, readTimeout: 60000,
  });
  return new Response(response.status === 204 ? null : typeof response.data === 'string' ? response.data : JSON.stringify(response.data), {
    status: response.status, headers: response.headers,
  });
}

export const nativeRpcFetch: typeof fetch = (input, init) =>
  Capacitor.isNativePlatform() ? nativeRpcRequest(input, init) : fetch(input, init);
