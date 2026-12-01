import fs from 'fs';
import path from 'path';
import { safeStorage } from 'electron';

export interface ApiKeyStatus {
  configured: boolean;
  source: 'custom' | 'env' | 'none';
}

interface StoredSecrets {
  youtubeApiKeyEnc?: string;
}

/**
 * Load key=value pairs from a .env file into process.env if not already set.
 * Runs strictly in the Electron main process.
 */
export function loadEnvFile(searchDirs: string[]): void {
  for (const dir of searchDirs) {
    const envPath = path.join(dir, '.env');
    try {
      if (!fs.existsSync(envPath)) continue;
      const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (key && !(key in process.env)) {
          process.env[key] = val;
        }
      }
    } catch {
      // Ignore unreadable .env
    }
  }
}

/**
 * Main-process-only encrypted secret storage using Electron's safeStorage (Windows DPAPI).
 * Raw API keys are never written in plaintext to settings JSON or sent to the renderer.
 */
export class SecretStore {
  private readonly filePath: string;
  private customYouTubeKey = '';

  constructor(filePath: string) {
    this.filePath = filePath;
    this.load();
  }

  private getEnvKey(): string {
    return (process.env.LYRA_YOUTUBE_API_KEY || '').trim();
  }

  public getYouTubeApiKey(): string {
    return this.customYouTubeKey || this.getEnvKey();
  }

  public getStatus(): ApiKeyStatus {
    if (this.customYouTubeKey) {
      return { configured: true, source: 'custom' };
    }
    if (this.getEnvKey()) {
      return { configured: true, source: 'env' };
    }
    return { configured: false, source: 'none' };
  }

  public setCustomYouTubeApiKey(rawKey: string): ApiKeyStatus {
    const trimmed = rawKey.trim();
    this.customYouTubeKey = trimmed;
    this.save();
    return this.getStatus();
  }

  public migratePlaintextKey(legacyKey?: string): boolean {
    const trimmed = typeof legacyKey === 'string' ? legacyKey.trim() : '';
    if (!trimmed) return false;
    if (!this.customYouTubeKey && trimmed !== this.getEnvKey()) {
      this.customYouTubeKey = trimmed;
      this.save();
    }
    return true;
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as StoredSecrets;
      if (parsed.youtubeApiKeyEnc && safeStorage.isEncryptionAvailable()) {
        const buf = Buffer.from(parsed.youtubeApiKeyEnc, 'base64');
        this.customYouTubeKey = safeStorage.decryptString(buf).trim();
      }
    } catch {
      this.customYouTubeKey = '';
    }
  }

  private save(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      if (!this.customYouTubeKey) {
        if (fs.existsSync(this.filePath)) {
          fs.unlinkSync(this.filePath);
        }
        return;
      }
      if (!safeStorage.isEncryptionAvailable()) {
        throw new Error('OS encryption unavailable');
      }
      const encrypted = safeStorage.encryptString(this.customYouTubeKey);
      const payload: StoredSecrets = {
        youtubeApiKeyEnc: encrypted.toString('base64'),
      };
      fs.writeFileSync(this.filePath, JSON.stringify(payload), 'utf8');
    } catch {
      // Ignore write failures
    }
  }
}
