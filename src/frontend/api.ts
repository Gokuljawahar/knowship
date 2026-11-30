import { invoke } from '@forge/bridge';

/**
 * Typed wrapper around invoke(). Resolvers in this app never request response
 * metadata, so the body is always the resolver's return value.
 */
export async function call<T>(functionKey: string, payload?: Record<string, unknown>): Promise<T> {
  return (await invoke(functionKey, payload)) as T;
}
