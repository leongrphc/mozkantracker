import { invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "./platform";

/**
 * İşletim sisteminin anahtar zinciri (Windows Credential Manager, macOS/iOS
 * Keychain). Tarayıcıda, Linux'ta ve Android'de yoktur: o zaman çağıran
 * eskisi gibi local storage'a yazar.
 */
let availability: Promise<boolean> | null = null;

export function secretStoreAvailable(): Promise<boolean> {
  if (!isTauriRuntime()) return Promise.resolve(false);
  availability ??= invoke<boolean>("secret_available").catch(() => false);
  return availability;
}

export async function getSecret(account: string): Promise<string | null> {
  if (!(await secretStoreAvailable())) return null;
  try {
    return await invoke<string | null>("secret_get", { account });
  } catch {
    return null;
  }
}

/** Saklayabildiyse true; anahtar zinciri yoksa ya da reddederse false. */
export async function setSecret(account: string, value: string): Promise<boolean> {
  if (!(await secretStoreAvailable())) return false;
  try {
    await invoke("secret_set", { account, value });
    return true;
  } catch {
    return false;
  }
}

export async function deleteSecret(account: string): Promise<boolean> {
  if (!(await secretStoreAvailable())) return false;
  try {
    await invoke("secret_delete", { account });
    return true;
  } catch {
    return false;
  }
}

/** Yalnızca testler için. */
export function resetSecretStoreForTests() {
  availability = null;
}
