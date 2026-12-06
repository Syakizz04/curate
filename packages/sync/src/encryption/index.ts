import { SYNC_SCHEMA_VERSION, type SyncPayloadV1 } from "@curate/domain";
import { CurateError } from "@curate/shared";
import { ENCRYPTED_ENVELOPE_VERSION, type EncryptedSyncEnvelopeV1 } from "../contracts/index.js";

const DEFAULT_PBKDF2_ITERATIONS = 150_000;
const SALT_LENGTH_BYTES = 16;
const IV_LENGTH_BYTES = 12;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getSubtleCrypto(): Crypto {
  if (!globalThis.crypto?.subtle) {
    throw new CurateError("Web Crypto API is unavailable in this environment.", {
      code: "INTERNAL_ERROR",
    });
  }
  return globalThis.crypto;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const cryptoApi = getSubtleCrypto();
  const encoder = new TextEncoder();
  const keyMaterial = await cryptoApi.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );

  return cryptoApi.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Encrypts a SyncPayloadV1 end-to-end using PBKDF2-SHA256 + AES-256-GCM.
 */
export async function encryptSyncPayload(
  payload: SyncPayloadV1,
  passphrase: string,
  iterations = DEFAULT_PBKDF2_ITERATIONS,
): Promise<EncryptedSyncEnvelopeV1> {
  if (passphrase.trim().length < 8) {
    throw new CurateError("Sync passphrase must be at least 8 characters.", {
      code: "VALIDATION_ERROR",
    });
  }

  const cryptoApi = getSubtleCrypto();
  const salt = cryptoApi.getRandomValues(new Uint8Array(SALT_LENGTH_BYTES));
  const iv = cryptoApi.getRandomValues(new Uint8Array(IV_LENGTH_BYTES));
  const key = await deriveAesKey(passphrase, salt, iterations);

  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const encryptedBuffer = await cryptoApi.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    plaintext,
  );

  return {
    envelopeVersion: ENCRYPTED_ENVELOPE_VERSION,
    payloadVersion: SYNC_SCHEMA_VERSION,
    algorithm: "AES-GCM",
    kdf: "PBKDF2-SHA256",
    iterations,
    saltBase64: toBase64(salt),
    ivBase64: toBase64(iv),
    ciphertextBase64: toBase64(new Uint8Array(encryptedBuffer)),
    createdAt: new Date().toISOString(),
  };
}

/**
 * Decrypts and authenticates an EncryptedSyncEnvelopeV1 using the user's passphrase.
 */
export async function decryptSyncPayload(
  envelope: EncryptedSyncEnvelopeV1,
  passphrase: string,
): Promise<SyncPayloadV1> {
  if (envelope.envelopeVersion !== ENCRYPTED_ENVELOPE_VERSION || envelope.algorithm !== "AES-GCM") {
    throw new CurateError("Unsupported encrypted sync envelope format.", {
      code: "VALIDATION_ERROR",
    });
  }

  const cryptoApi = getSubtleCrypto();
  const salt = fromBase64(envelope.saltBase64);
  const iv = fromBase64(envelope.ivBase64);
  const ciphertext = fromBase64(envelope.ciphertextBase64);
  const key = await deriveAesKey(passphrase, salt, envelope.iterations);

  try {
    const decryptedBuffer = await cryptoApi.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      ciphertext as BufferSource,
    );
    const json = new TextDecoder().decode(decryptedBuffer);
    const parsed = JSON.parse(json) as SyncPayloadV1;
    if (parsed.version !== SYNC_SCHEMA_VERSION) {
      throw new CurateError("Unsupported decrypted sync payload version.", {
        code: "VALIDATION_ERROR",
      });
    }
    return parsed;
  } catch (error) {
    if (error instanceof CurateError) {
      throw error;
    }
    throw new CurateError(
      "Failed to decrypt sync payload. Check that the passphrase is correct and data was not altered.",
      { code: "VALIDATION_ERROR", cause: error },
    );
  }
}
