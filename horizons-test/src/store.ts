export interface KV {
  get(key: string): Promise<unknown | null>;
  set(key: string, value: unknown): Promise<void>;
}

export class MemoryKV implements KV {
  data = new Map<string, unknown>();
  async get(k: string) { return this.data.has(k) ? structuredClone(this.data.get(k)) : null; }
  async set(k: string, v: unknown) { this.data.set(k, structuredClone(v)); }
}

export async function netlifyKV(): Promise<KV> {
  const { getStore } = await import("@netlify/blobs");
  const store = getStore({ name: "music-discovery", consistency: "strong" });
  return {
    get: (k) => store.get(k, { type: "json" }),
    set: async (k, v) => { await store.setJSON(k, v); },
  };
}
