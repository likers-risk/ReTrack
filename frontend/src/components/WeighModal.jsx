import { useState } from "react";
import { createPortal } from "react-dom";
import { formatQty, lineTotal, peso } from "../api";

const QUICK = [0.25, 0.5, 1, 2, 5];
const QUICK_LABEL = { 0.25: "¼", 0.5: "½" };

/**
 * "How many kilos?" for items sold by kilo or liter.
 * initial: the amount already in the cart (when editing), or empty for a new one.
 */
export default function WeighModal({ product, initial, isDarkMode, onConfirm, onClose }) {
  const [amount, setAmount] = useState(initial ? String(initial) : "");
  const unit = product.unit;
  const unitWord = unit === "kg" ? "kilos" : "liters";
  const stock = Number(product.stocks?.quantity ?? 0);

  const qty = Math.round(Number(amount) * 1000) / 1000;
  const valid = amount !== "" && qty > 0;
  const overStock = valid && qty > stock + 0.0005;

  const submit = (e) => {
    e.preventDefault();
    if (valid) onConfirm(qty);
  };

  const bg = isDarkMode ? "#374151" : "white";
  const text = isDarkMode ? "#f9fafb" : "#1f2937";

  return createPortal(
    <div
      className="modal d-block"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="weigh-title"
      style={{ backgroundColor: "rgba(0,0,0,0.5)" }}
      onClick={onClose}
    >
      <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: 380 }} onClick={(e) => e.stopPropagation()}>
        <form className="modal-content border-0" style={{ backgroundColor: bg, color: text }} onSubmit={submit}>
          <div className="modal-header border-0 pb-0">
            <h5 className="modal-title" id="weigh-title">
              How many {unitWord}?
            </h5>
            <button type="button" className="btn-close" aria-label="Close" onClick={onClose}></button>
          </div>
          <div className="modal-body pt-2">
            <p className="mb-3" style={{ color: isDarkMode ? "#d1d5db" : "#6b7280" }}>
              <strong style={{ color: text }}>{product.product_name}</strong> · {peso(product.price)} / {unit}
              <br />
              <small>In stock: {formatQty(stock, unit)}</small>
            </p>

            <div className="d-flex flex-wrap gap-2 mb-3">
              {QUICK.map((q) => (
                <button
                  key={q}
                  type="button"
                  className={`btn ${qty === q ? "btn-primary" : "btn-outline-primary"}`}
                  style={{ minWidth: 56 }}
                  onClick={() => setAmount(String(q))}
                >
                  {QUICK_LABEL[q] || q} {unit}
                </button>
              ))}
            </div>

            <label className="form-label small fw-semibold mb-1" htmlFor="weigh-amount">
              Or type the amount
            </label>
            <div className="input-group mb-3">
              <input
                id="weigh-amount"
                type="number"
                inputMode="decimal"
                min="0.001"
                step="0.001"
                className="form-control form-control-lg text-center"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 1.5"
                autoFocus
              />
              <span className="input-group-text">{unit}</span>
            </div>

            <div
              className="d-flex justify-content-between align-items-center p-3 rounded-3"
              style={{ backgroundColor: isDarkMode ? "#4b5563" : "#eef2ff" }}
            >
              <span>{valid ? `${formatQty(qty, unit)} × ${peso(product.price)}` : "Total"}</span>
              <strong style={{ fontSize: 20, color: isDarkMode ? "#f9fafb" : "#4338ca" }}>
                {peso(valid ? lineTotal(product, qty) : 0)}
              </strong>
            </div>
            {overStock && (
              <small className="text-danger d-block mt-2">
                Only {formatQty(stock, unit)} in stock.
              </small>
            )}
          </div>
          <div className="modal-footer border-0 pt-0">
            <button type="button" className="btn btn-outline-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={!valid}>
              {initial ? "Update cart" : "Add to cart"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
