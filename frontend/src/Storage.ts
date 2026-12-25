import type { Site } from "./domain";
const memory = new Map<string, string>();
export function get(key: string) {
  try {
    return localStorage.getItem("solar:" + key);
  } catch {
    return memory.get(key);
  }
}
export function put(key: string, value: string) {
  try {
    localStorage.setItem("solar:" + key, value);
    return true;
  } catch {
    memory.set(key, value);
    return false;
  }
}
export function readSaved(): Site[] {
  try {
    const data = JSON.parse(get("sites") || "[]");
    return Array.isArray(data)
      ? data.filter((s) => s?.provenance?.provider && s?.parts && s?.summary)
      : [];
  } catch {
    return [];
  }
}
