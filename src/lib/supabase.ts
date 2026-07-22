import { createClient, processLock, type Session } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';
import type { Database } from '../types/database';

const supabaseUrl =
  process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();

const supabasePublishableKey =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

let parsedSupabaseUrl: URL;

try {
  parsedSupabaseUrl = new URL(supabaseUrl ?? '');
} catch {
  throw new Error(
    'EXPO_PUBLIC_SUPABASE_URL was not loaded as a valid URL'
  );
}

const isLocalSupabaseUrl =
  parsedSupabaseUrl.protocol === 'http:' &&
  (
    parsedSupabaseUrl.hostname === 'localhost' ||
    parsedSupabaseUrl.hostname === '127.0.0.1' ||
    parsedSupabaseUrl.hostname.startsWith('192.168.') ||
    parsedSupabaseUrl.hostname.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(parsedSupabaseUrl.hostname)
  );

if (
  (parsedSupabaseUrl.protocol !== 'https:' && !isLocalSupabaseUrl) ||
  !parsedSupabaseUrl.hostname
) {
  throw new Error(
    'EXPO_PUBLIC_SUPABASE_URL must be a valid HTTPS project URL, or a localhost/private-network URL for local development'
  );
}

if (!supabasePublishableKey) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in the root .env.local file'
  );
}

// Secure storage adapter for auth tokens
const ExpoSecureStoreAdapter = {
  getItem: async (key: string): Promise<string | null> => {
    if (Platform.OS === 'web') {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    }
    return SecureStore.getItemAsync(key);
  },
  setItem: async (key: string, value: string): Promise<void> => {
    if (Platform.OS === 'web') {
      try {
        localStorage.setItem(key, value);
      } catch {}
      return;
    }
    await SecureStore.setItemAsync(key, value);
  },
  removeItem: async (key: string): Promise<void> => {
    if (Platform.OS === 'web') {
      try {
        localStorage.removeItem(key);
      } catch {}
      return;
    }
    await SecureStore.deleteItemAsync(key);
  },
};

export const supabase = createClient<Database>(supabaseUrl, supabasePublishableKey, {
  auth: {
    storage: ExpoSecureStoreAdapter,
    flowType: 'pkce',
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    lock: processLock,
  },
});

// Native apps do not have browser visibility events, so refresh tokens only
// while the application is active. Register this once with the shared client.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}

export class AuthenticationRequiredError extends Error {
  readonly code = 'AUTHENTICATION_REQUIRED';

  constructor(message: string) {
    super(message);
    this.name = 'AuthenticationRequiredError';
  }
}

async function readFunctionError(error: unknown, functionName = 'edge-function'): Promise<Error> {
  const fallbackMessage = error instanceof Error ? error.message : 'Edge function request failed';
  const errorContext = (error as { context?: Response | Error } | null)?.context;
  const status =
    (error as { status?: number } | null)?.status ??
    (errorContext instanceof Response ? errorContext.status : undefined);

  if (status === 401) {
    return new Error('Your session is not authenticated for this function. Sign in and try again.');
  }
  if (status === 403) {
    return new Error('You do not have permission to access this translation feature.');
  }
  if (status === 404) {
    return new Error(`The ${functionName} Edge Function is not deployed or not reachable.`);
  }
  if (status === 429) {
    return new Error('Too many translation requests. Please wait a moment and try again.');
  }

  if (!(errorContext instanceof Response) || typeof errorContext.clone !== 'function') {
    if (fallbackMessage.includes('Failed to send a request to the Edge Function')) {
      return new Error(
        `Could not reach the ${functionName} Edge Function. The request was blocked before the function returned a response. Check the function deployment and CORS/preflight handling in Supabase.`,
      );
    }
    return new Error(fallbackMessage);
  }

  try {
    const response = errorContext.clone();
    const payload = await response.json() as { error?: string; message?: string };
    const providerMessage = payload.error || payload.message;
    if (providerMessage) {
      const normalizedProviderMessage = providerMessage.toLowerCase();
      if (normalizedProviderMessage.includes('voice services are not configured')) {
        return new Error('Voice services are not configured in Supabase yet. Add the voice service secret key and try again.');
      }
      if (normalizedProviderMessage.includes('translation services are not configured')) {
        return new Error('Translation services are not configured in Supabase yet. Add the Gemini secret and try again.');
      }
      if (providerMessage.includes('high demand') || providerMessage.includes('status 503')) {
        return new Error('Gemini is temporarily busy. Please try the translation again.');
      }
      return new Error(providerMessage);
    }
  } catch {
    // Keep the SDK fallback when the function did not return JSON.
  }

    return new Error(fallbackMessage);
}

async function getOrCreateFunctionSession(): Promise<Session> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (sessionData.session) return sessionData.session;

  throw new AuthenticationRequiredError('Please sign in to continue.');
}

/**
 * Call an authenticated Supabase Edge Function
 */
export async function callEdgeFunction<T = unknown>(
  functionName: string,
  body?: Record<string, unknown> | FormData,
  options?: { headers?: Record<string, string>; timeoutMs?: number }
): Promise<{ data: T | null; error: Error | null }> {
  try {
    const session = await getOrCreateFunctionSession();

    const controller = new AbortController();
    const timeoutMs = options?.timeoutMs ?? 20000;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const { data, error } = await supabase.functions.invoke(functionName, {
      body,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        ...options?.headers,
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (error) {
      return { data: null, error: await readFunctionError(error, functionName) };
    }

    return { data: data as T, error: null };
  } catch (err: any) {
    return {
      data: null,
      error: err?.name === 'AbortError' 
        ? new Error('Request timed out. Try a shorter recording or retry in a moment.') 
        : (err instanceof Error ? err : new Error('Edge function call failed')),
    };
  }
}

export async function callEdgeFunctionResponse(
  functionName: string,
  body?: Record<string, unknown> | FormData,
  options?: { headers?: Record<string, string>; timeoutMs?: number }
): Promise<Response> {
  const session = await getOrCreateFunctionSession();
  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? 20000;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/${functionName}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        apikey: supabasePublishableKey,
        ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...options?.headers,
      },
      body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw await readFunctionError({ context: response, message: response.statusText }, functionName);
    }

    return response;
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('Request timed out. Try a shorter recording or retry in a moment.');
    }
    throw err instanceof Error ? err : new Error('Edge function call failed');
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Upload a file to private storage
 */
export async function uploadPrivateFile(
  bucket: string,
  filePath: string,
  file: Blob | ArrayBuffer,
  contentType: string
): Promise<{ path: string | null; error: Error | null }> {
  const { data, error } = await supabase.storage
    .from(bucket)
    .upload(filePath, file, {
      contentType,
      upsert: false,
    });

  if (error) {
    return { path: null, error };
  }

  return { path: data.path, error: null };
}

/**
 * Get a signed URL for a private file
 */
export async function getSignedUrl(
  bucket: string,
  path: string,
  expiresIn: number = 3600
): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, expiresIn);

  if (error) return null;
  return data.signedUrl;
}
