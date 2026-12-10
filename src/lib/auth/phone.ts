export interface CountryDialOption {
  code: string;
  country: string;
  placeholder: string;
}

export const COUNTRY_DIAL_OPTIONS: CountryDialOption[] = [
  { code: "+90", country: "TR (+90)", placeholder: "5XX XXX XX XX" },
  { code: "+994", country: "AZ (+994)", placeholder: "50 XXX XX XX" },
  { code: "+49", country: "DE (+49)", placeholder: "151 XXXX XXXX" },
  { code: "+44", country: "UK (+44)", placeholder: "7XXX XXXXXX" },
  { code: "+31", country: "NL (+31)", placeholder: "6 XXXX XXXX" },
  { code: "+33", country: "FR (+33)", placeholder: "6 XX XX XX XX" },
  { code: "+1", country: "US (+1)", placeholder: "555 XXX XXXX" },
];

/**
 * Normalizes a country code + local phone input (or full +... input) to strict E.164.
 * For Turkey (+90), strips any leading '0' and enforces 10-digit mobile format (5XXXXXXXXX).
 */
export function normalizeE164Phone(
  dialCode: string,
  rawInput: string
): { e164: string | null; error?: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { e164: null, error: "Cep telefonu numarası zorunludur." };
  }

  // If user pasted full international number starting with +
  if (trimmed.startsWith("+")) {
    const digitsOnly = `+${trimmed.slice(1).replace(/\D/g, "")}`;
    if (digitsOnly.startsWith("+90")) {
      const local = digitsOnly.slice(3).replace(/^0+/, "");
      if (!/^5\d{9}$/.test(local)) {
        return {
          e164: null,
          error:
            "Türkiye cep telefonu numarası 5 ile başlayan 10 hane olmalıdır (örn: 532 123 45 67).",
        };
      }
      return { e164: `+90${local}` };
    }
    if (!/^\+[1-9]\d{7,14}$/.test(digitsOnly)) {
      return {
        e164: null,
        error: "Lütfen geçerli bir uluslararası telefon numarası gir.",
      };
    }
    return { e164: digitsOnly };
  }

  const cleanCode = `+${dialCode.replace(/\D/g, "")}`;
  let localDigits = trimmed.replace(/\D/g, "");

  // Strip leading trunk '0' (e.g. 0532... -> 532...)
  if (localDigits.startsWith("0")) {
    localDigits = localDigits.replace(/^0+/, "");
  }

  if (cleanCode === "+90") {
    // Also handle if user typed 90532... without '+'
    if (localDigits.length === 12 && localDigits.startsWith("905")) {
      localDigits = localDigits.slice(2);
    }
    if (!/^5\d{9}$/.test(localDigits)) {
      return {
        e164: null,
        error:
          "Türkiye cep telefonu numarası 5 ile başlayan 10 hane olmalıdır (örn: 532 123 45 67).",
      };
    }
    return { e164: `+90${localDigits}` };
  }

  const combined = `${cleanCode}${localDigits}`;
  if (!/^\+[1-9]\d{7,14}$/.test(combined)) {
    return {
      e164: null,
      error: "Lütfen ülke koduyla birlikte geçerli bir cep telefonu gir.",
    };
  }

  return { e164: combined };
}

export function isUserPhoneVerified(
  user:
    | {
        phone?: string | null;
        phone_confirmed_at?: string | null;
        user_metadata?: Record<string, unknown> | null;
      }
    | null
    | undefined
): boolean {
  if (!user) return false;
  if (user.phone_confirmed_at) return true;
  if (user.user_metadata?.phone_verified === true) return true;
  return false;
}
