import { API_URL } from "./config";

/**
 * Small helper for calling the backend.
 * Returns { ok, status, data }. Throws only when the server can't be reached
 * (no internet, server asleep, etc.) so callers can fall back to offline mode.
 */
export async function apiFetch(path, { method = "GET", body, headers = {} } = {}) {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  const response = await fetch(`${API_URL}/api${path}`, {
    method,
    headers: {
      Accept: "application/json",
      ...(body && !isForm ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${localStorage.getItem("authToken")}`,
      ...headers,
    },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  return { ok: response.ok, status: response.status, data };
}

/** Turns a Laravel error response into one readable sentence. */
export function errorMessage(data, fallback = "Something went wrong.") {
  if (data && data.errors) {
    return Object.values(data.errors).flat().join(" ");
  }
  return (data && data.message) || fallback;
}

/**
 * Web address of a saved photo.
 * New photos are full Cloudinary addresses (https://...); older ones are paths on the backend.
 */
export function imageSrc(stored) {
  if (!stored) return null;
  return /^https?:\/\//.test(stored) ? stored : `${API_URL}/storage/${stored}`;
}

export const isAdmin = () => localStorage.getItem("role") === "Admin";

export const peso = (n) =>
  "₱" +
  (Number(n) || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** Log out without wiping offline data that hasn't been synced yet. */
export function clearLogin() {
  ["authToken", "token", "username", "userId", "role", "storeName"].forEach((k) =>
    localStorage.removeItem(k)
  );
}

/** Units: pc = per piece, kg = per kilo, L = per liter. */
export const UNITS = [
  { value: "pc", label: "Piece" },
  { value: "kg", label: "Kilo (kg)" },
  { value: "L", label: "Liter (L)" },
];

export const isLoose = (product) => product?.unit === "kg" || product?.unit === "L";

/** 3 → "3", 1.5 + kg → "1.5 kg", 0.25 + L → "0.25 L" */
export function formatQty(qty, unit) {
  const n = Math.round(Number(qty || 0) * 1000) / 1000;
  const text = n.toLocaleString("en-PH", { maximumFractionDigits: 3 });
  return unit && unit !== "pc" ? `${text} ${unit}` : text;
}

export const hasBundle = (p) =>
  !isLoose(p) && Number(p?.bundle_qty) >= 2 && p?.bundle_price != null;

/** "3 for ₱5.00" */
export const bundleLabel = (p) => (hasBundle(p) ? `${p.bundle_qty} for ${peso(p.bundle_price)}` : "");

/** What the customer pays for this many (same rule as the backend). */
export function lineTotal(product, qty) {
  const q = Number(qty || 0);
  if (hasBundle(product)) {
    const bq = Number(product.bundle_qty);
    const bundles = Math.floor(q / bq);
    const singles = Math.round(q) % bq;
    return Math.round((bundles * Number(product.bundle_price) + singles * Number(product.price)) * 100) / 100;
  }
  return Math.round(Number(product.price) * q * 100) / 100;
}

/** "₱58.00 / kg", "₱2.00" */
export const priceLabel = (p) => (isLoose(p) ? `${peso(p.price)} / ${p.unit}` : peso(p.price));
