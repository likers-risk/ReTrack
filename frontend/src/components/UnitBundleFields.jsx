import { UNITS, lineTotal, peso } from "../api";

/**
 * "Sold by" (piece / kilo / liter) and an optional bundle price ("3 for ₱5").
 * Used by Add Item and the Update pop-up.
 *
 * value: { unit, bundle_qty, bundle_price, price }
 * onChange(changes): called with only the fields that changed
 */
export default function UnitBundleFields({ value, onChange, idPrefix = "" }) {
  const unit = value.unit || "pc";
  const loose = unit === "kg" || unit === "L";
  const bundleOn = !loose && value.bundle_qty !== "" && value.bundle_qty != null;

  const bq = Number(value.bundle_qty);
  const bp = Number(value.bundle_price);
  const exampleQty = bq >= 2 ? bq * 2 + 1 : null;
  const example =
    bundleOn && exampleQty && value.bundle_price !== "" && value.price !== ""
      ? lineTotal({ unit, bundle_qty: bq, bundle_price: bp, price: value.price }, exampleQty)
      : null;

  return (
    <div className="text-start">
      <label className="form-label small fw-semibold mb-1" htmlFor={`${idPrefix}unit`}>
        Sold by
      </label>
      <select
        id={`${idPrefix}unit`}
        className="form-select mb-1"
        value={unit}
        onChange={(e) => {
          const next = e.target.value;
          // Bundles are for pieces only.
          onChange(next === "pc" ? { unit: next } : { unit: next, bundle_qty: "", bundle_price: "" });
        }}
      >
        {UNITS.map((u) => (
          <option key={u.value} value={u.value}>{u.label}</option>
        ))}
      </select>
      <small className="text-muted d-block mb-2">
        {loose
          ? `Price, cost and stock are per ${unit === "kg" ? "kilo" : "liter"}. At the counter you can sell any amount, like 0.5 or 1.25 ${unit}.`
          : "Counted per piece (whole numbers)."}
      </small>

      {!loose && (
        <>
          <div className="form-check form-switch mb-1">
            <input
              className="form-check-input"
              type="checkbox"
              role="switch"
              id={`${idPrefix}bundle_on`}
              checked={bundleOn}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? { bundle_qty: 3, bundle_price: "" }
                    : { bundle_qty: "", bundle_price: "" }
                )
              }
            />
            <label className="form-check-label" htmlFor={`${idPrefix}bundle_on`}>
              Bundle price (e.g. 3 for ₱5)
            </label>
          </div>

          {bundleOn && (
            <>
              <div className="row g-2 mb-1">
                <div className="col-6">
                  <label className="form-label small mb-1" htmlFor={`${idPrefix}bundle_qty`}>
                    Pieces
                  </label>
                  <input
                    id={`${idPrefix}bundle_qty`}
                    type="number"
                    inputMode="numeric"
                    min="2"
                    step="1"
                    className="form-control text-center"
                    aria-label="Pieces in a bundle"
                    value={value.bundle_qty}
                    onChange={(e) => onChange({ bundle_qty: e.target.value })}
                    required
                  />
                </div>
                <div className="col-6">
                  <label className="form-label small mb-1" htmlFor={`${idPrefix}bundle_price`}>
                    For (₱)
                  </label>
                  <input
                    id={`${idPrefix}bundle_price`}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    className="form-control text-center"
                    aria-label="Bundle price"
                    placeholder="5"
                    value={value.bundle_price}
                    onChange={(e) => onChange({ bundle_price: e.target.value })}
                    required
                  />
                </div>
              </div>
              <small className="text-muted d-block mb-2">
                {example !== null
                  ? `Applied automatically at checkout. Example: ${exampleQty} pieces = ${peso(example)}. One piece still costs the selling price.`
                  : "Applied automatically at checkout. One piece still costs the selling price."}
              </small>
            </>
          )}
        </>
      )}
    </div>
  );
}
