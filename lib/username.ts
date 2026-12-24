export const USERNAME_MIN = 3
export const USERNAME_MAX = 24
export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128
export const TECHNICAL_EMAIL_DOMAIN = "u.ironix.club"

const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "root",
  "system",
  "support",
  "help",
  "ironix",
  "ironixclub",
  "official",
  "moderator",
  "mod",
  "staff",
  "guest",
  "anonymous",
  "api",
  "auth",
  "login",
  "signin",
  "signup",
  "register",
  "account",
  "profile",
  "settings",
  "null",
  "undefined",
  "me",
])

const USERNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{1,22}[A-Za-z0-9]$/

export function cleanUsernameDisplay(raw: string): string {
  return raw.trim().replace(/^@+/, "")
}

export function normalizeUsername(raw: string): string {
  return cleanUsernameDisplay(raw).toLowerCase()
}

export function isTechnicalAuthEmail(email: string | null | undefined): boolean {
  if (!email) return false
  return email.trim().toLowerCase().endsWith("@" + TECHNICAL_EMAIL_DOMAIN)
}

export function makeTechnicalEmail(uid: string): string {
  const clean = uid.toLowerCase().replace(/[^a-z0-9-]/g, "")
  return `u.${clean}@${TECHNICAL_EMAIL_DOMAIN}`
}

export function validateUsername(
  raw: string,
): { ok: true; username: string; normalized: string } | { ok: false; code: string; message: string } {
  const username = cleanUsernameDisplay(raw)
  const normalized = username.toLowerCase()

  if (!username) {
    return { ok: false, code: "username_required", message: "Введите username." }
  }
  if (username.includes("@") || /\s/.test(username)) {
    return {
      ok: false,
      code: "username_invalid_chars",
      message: "Используйте только латинские буквы, цифры и символы . _ - без пробелов.",
    }
  }
  if (username.length < USERNAME_MIN || username.length > USERNAME_MAX) {
    return {
      ok: false,
      code: "username_length",
      message: `Username должен содержать от ${USERNAME_MIN} до ${USERNAME_MAX} символов.`,
    }
  }
  if (!USERNAME_PATTERN.test(username) || username.includes("..")) {
    return {
      ok: false,
      code: "username_format",
      message:
        "Username должен начинаться и заканчиваться буквой или цифрой (латиница, цифры, . _ -, без двойных точек).",
    }
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return {
      ok: false,
      code: "username_reserved",
      message: "Этот username зарезервирован. Выберите другой.",
    }
  }
  return { ok: true, username, normalized }
}

export function validatePassword(
  password: string,
  confirmPassword?: string,
): { ok: true } | { ok: false; code: string; message: string } {
  if (!password) {
    return { ok: false, code: "password_required", message: "Введите пароль." }
  }
  if (password.length < PASSWORD_MIN) {
    return {
      ok: false,
      code: "password_too_short",
      message: `Пароль должен содержать не менее ${PASSWORD_MIN} символов.`,
    }
  }
  if (password.length > PASSWORD_MAX) {
    return {
      ok: false,
      code: "password_too_long",
      message: `Пароль не должен превышать ${PASSWORD_MAX} символов.`,
    }
  }
  if (!password.trim()) {
    return {
      ok: false,
      code: "password_whitespace",
      message: "Пароль не может состоять только из пробелов.",
    }
  }
  if (confirmPassword !== undefined && password !== confirmPassword) {
    return {
      ok: false,
      code: "password_mismatch",
      message: "Пароли не совпадают.",
    }
  }
  return { ok: true }
}
