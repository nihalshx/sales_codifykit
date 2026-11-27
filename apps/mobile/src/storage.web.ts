// iPhone web app: an installed Home Screen app has its own storage.
const ls = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

export const secret = {
  get: async (k: string) => ls()?.getItem(`ck.${k}`) ?? null,
  set: async (k: string, v: string) => ls()?.setItem(`ck.${k}`, v),
  del: async (k: string) => ls()?.removeItem(`ck.${k}`),
};

export const store = {
  async get<T>(k: string, fallback: T): Promise<T> {
    try {
      const v = ls()?.getItem(`ck.${k}`);
      return v == null ? fallback : (JSON.parse(v) as T);
    } catch {
      return fallback;
    }
  },
  set: async (k: string, v: unknown) => ls()?.setItem(`ck.${k}`, JSON.stringify(v)),
  del: async (k: string) => ls()?.removeItem(`ck.${k}`),
};
