import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTheme } from "../context/ThemeContext";
import { API_URL } from "../config";
import BarcodeScanner from "./BarcodeScanner";
import ImagePicker from "./ImagePicker";
import StockModal from "./StockModal";
import { apiFetch, errorMessage, peso, imageSrc, formatQty, isLoose, lineTotal, bundleLabel, priceLabel, hasBundle } from "../api";
import UnitBundleFields from "./UnitBundleFields";
import WeighModal from "./WeighModal";
import { getSavedProducts, isNetworkError, queueSale, saveProducts } from "../offline";

const ProductView = () => {
  const { isDarkMode } = useTheme();
  const [products, setProducts] = useState([]);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [successText, setSuccessText] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [stockProduct, setStockProduct] = useState(null);
  const [offlineNotice, setOfflineNotice] = useState("");
  const [cartItems, setCartItems] = useState([]);
  const [scanCode, setScanCode] = useState("");
  const [scanMessage, setScanMessage] = useState(null);
  const [showScanner, setShowScanner] = useState(false);
  const [viewMode, setViewMode] = useState(
    () => localStorage.getItem("retrack_shop_view") || "grid"
  );
  const [categoryFilter, setCategoryFilter] = useState("");
  // Item sold by kilo/liter waiting for its amount: { product, initial }
  const [weighItem, setWeighItem] = useState(null);
  const scanInputRef = useRef(null);

  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);

  const [showLowStockModal, setShowLowStockModal] = useState(false);
  const [lowStockMessages, setLowStockMessages] = useState([]);

  const [isVisible, setIsVisible] = useState(false);

  const navigate = useNavigate();
  const isAdmin = localStorage.getItem("role") === "Admin";

  // lineTotal applies bundle prices (3 for ₱5) and kilo/liter amounts.
  const totalPrice = cartItems.reduce(
    (sum, item) => sum + lineTotal(item, item.quantity),
    0
  );

  const changeView = (mode) => {
    setViewMode(mode);
    localStorage.setItem("retrack_shop_view", mode);
  };

  // Categories present in the current product list, A-Z.
  const categoryOptions = [
    ...new Set(products.map((p) => p.category_name || "Uncategorized")),
  ].sort((a, b) => a.localeCompare(b));
  if (categoryFilter && !categoryOptions.includes(categoryFilter)) {
    categoryOptions.push(categoryFilter);
  }

  const shownProducts = products.filter(
    (p) => !categoryFilter || (p.category_name || "Uncategorized") === categoryFilter
  );

  // List view: grouped by category, then product name A-Z.
  const listGroups = Object.entries(
    shownProducts.reduce((groups, p) => {
      const cat = p.category_name || "Uncategorized";
      (groups[cat] = groups[cat] || []).push(p);
      return groups;
    }, {})
  )
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cat, items]) => [
      cat,
      [...items].sort((a, b) => (a.product_name || "").localeCompare(b.product_name || "")),
    ]);

  const fetchProducts = async () => {
    try {
      const { ok, status, data } = await apiFetch("/products");
      if (!ok) throw new Error(data.message || `Error ${status}`);
      setProducts(data.products || []);
      saveProducts(data.products || []);
      setOfflineNotice("");
      setError("");
    } catch (err) {
      if (isNetworkError(err)) {
        // No internet: show the list saved on this device.
        const saved = getSavedProducts();
        setProducts(saved.products);
        setOfflineNotice(
          saved.savedAt
            ? `Offline: showing products saved on this device (${new Date(saved.savedAt).toLocaleString()}).`
            : "Offline and no products saved on this device yet. Open this page once while online."
        );
      } else {
        setError(err.message || "Failed to fetch products");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const searchProducts = async (term) => {
    if (!term.trim()) {
      fetchProducts();
      return;
    }

    try {
      setIsSearching(true);
      setError("");
      const { ok, data } = await apiFetch(`/search-product?query=${encodeURIComponent(term)}`);
      if (!ok) throw new Error("Failed to search products");
      setProducts(data.products || []);
    } catch (err) {
      if (isNetworkError(err)) {
        const t = term.toLowerCase();
        setProducts(
          getSavedProducts().products.filter(
            (p) =>
              p.product_name?.toLowerCase().includes(t) ||
              p.description?.toLowerCase().includes(t) ||
              p.barcode === term.trim()
          )
        );
      } else {
        setError(err.message);
        setProducts([]);
      }
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    fetchProducts();
    const refresh = () => fetchProducts();
    window.addEventListener("retrack:synced", refresh);
    window.addEventListener("online", refresh);
    return () => {
      window.removeEventListener("retrack:synced", refresh);
      window.removeEventListener("online", refresh);
    };
  }, []);

  const handleSearchChange = (e) => {
    const term = e.target.value;
    setSearchTerm(term);
    term.trim() ? searchProducts(term) : fetchProducts();
  };

  // Put an amount of a product in the cart (adds to what's already there).
  const addToCart = useCallback((product, amount = 1) => {
    setCartItems((prevCart) => {
      const existing = prevCart.find((item) => item.id === product.id);
      if (existing) {
        return prevCart.map((item) =>
          item.id === product.id
            ? { ...item, quantity: Math.round((item.quantity + amount) * 1000) / 1000 }
            : item
        );
      }
      return [...prevCart, { ...product, quantity: amount }];
    });
  }, []);

  // Pieces go straight in; kilos/liters ask "how many?" first.
  const handleAddToCart = useCallback(
    (product) => {
      if (isLoose(product)) setWeighItem({ product, initial: null });
      else addToCart(product, 1);
    },
    [addToCart]
  );

  const confirmWeigh = (qty) => {
    const { product, initial } = weighItem;
    if (initial) {
      setCartItems((prev) => prev.map((i) => (i.id === product.id ? { ...i, quantity: qty } : i)));
    } else {
      addToCart(product, qty);
    }
    setWeighItem(null);
  };

  // Look up a scanned barcode and put that product in the cart.
  const addByBarcode = useCallback(async (rawCode) => {
    const code = (rawCode || "").trim();
    if (!code) return;
    setScanMessage(null);
    try {
      const response = await fetch(
        `${API_URL}/api/products/barcode/${encodeURIComponent(code)}`,
        {
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${localStorage.getItem("authToken")}`,
          },
        }
      );
      const data = await response.json();
      if (!response.ok) {
        setScanMessage({ type: "danger", text: `No product with barcode ${code}.` });
        return;
      }
      handleAddToCart(data.product);
      setScanMessage({
        type: "success",
        text: isLoose(data.product)
          ? `Found ${data.product.product_name}. Enter the amount.`
          : `Added ${data.product.product_name} to cart.`,
      });
    } catch {
      // Offline: look in the products saved on this device.
      const product = getSavedProducts().products.find((p) => p.barcode === code);
      if (!product) {
        setScanMessage({ type: "danger", text: `Offline: no saved product with barcode ${code}.` });
      } else {
        handleAddToCart(product);
        setScanMessage({ type: "success", text: `Added ${product.product_name} to cart (offline).` });
      }
    } finally {
      setScanCode("");
      scanInputRef.current?.focus();
    }
  }, [handleAddToCart]);

  const handleCameraScan = useCallback(
    (code) => {
      setShowScanner(false);
      addByBarcode(code);
    },
    [addByBarcode]
  );

  const deleteProduct = async (productId) => {
    const authToken = localStorage.getItem("authToken");

    try {
      const response = await fetch(
        `${API_URL}/api/products/${productId}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${authToken}` },
        }
      );

      if (!response.ok) throw new Error("Failed to delete product");

      setProducts((currentProducts) =>
        currentProducts.filter((product) => product.id !== productId)
      );
    } catch (err) {
      setError(err.message);
    }
  };

  const showSuccess = (text) => {
    setSuccessText(text);
    setIsSuccess(true);
    setTimeout(() => setIsSuccess(false), 3000);
  };

  const saveSaleOffline = () => {
    queueSale(cartItems, paymentMethod);
    setCartItems([]);
    setProducts(getSavedProducts().products);
    showSuccess("No internet — sale saved on this device. Press “Sync now” when you're back online.");
  };

  const buyProductsInCart = async () => {
    if (!localStorage.getItem("authToken")) {
      setError("Authentication token missing. Please log in.");
      navigate("/");
      return;
    }

    if (cartItems.length === 0) {
      setError("Your cart is empty.");
      return;
    }

    if (!navigator.onLine) {
      saveSaleOffline();
      return;
    }

    const payload = {
      cart_items: cartItems.map((item) => ({
        product_id: item.id,
        quantity: item.quantity,
      })),
      payment_method: paymentMethod,
    };

    try {
      const { ok, data } = await apiFetch("/purchase", { method: "POST", body: payload });
      if (!ok) {
        setError(errorMessage(data, "Failed to purchase products."));
        return;
      }

      setError("");
      setCartItems([]);
      fetchProducts();
      showSuccess(`Sale recorded — ${peso(data.order?.total_price)} (${paymentMethod.toUpperCase()}).`);

      if (data.low_stock_notifications?.length) {
        setLowStockMessages(data.low_stock_notifications);
        setShowLowStockModal(true);
      }
    } catch (err) {
      if (isNetworkError(err)) saveSaleOffline();
      else setError(err.message);
    }
  };

  const handleQuantityChange = (productId, value) => {
    // Pieces only (kilos/liters are changed with the "how many" pop-up).
    const newQuantity = Math.max(1, parseInt(value) || 1);
    setCartItems((prevCart) =>
      prevCart.map((item) =>
        item.id === productId ? { ...item, quantity: newQuantity } : item
      )
    );
  };

  const handleRemoveFromCart = (productId) => {
    setCartItems((prevCart) =>
      prevCart.filter((item) => item.id !== productId)
    );
  };

  const updateProduct = async (product) => {
    const authToken = localStorage.getItem("authToken");

    if (!authToken) {
      setError("Authentication required.");
      navigate("/");
      return;
    }

    try {
      const formData = new FormData();
      formData.append("product_name", product.product_name || "");
      formData.append("barcode", product.barcode || "");
      formData.append("supplier", product.supplier || "");
      formData.append("auto_price", product.auto_price ? "1" : "0");
      formData.append("category_name", product.category_name || "");
      formData.append("description", product.description || "");
      formData.append("price", product.price || 0);
      formData.append("cost", product.cost || 0);
      formData.append("stocks[quantity]", product.stocks?.quantity || 0);
      formData.append("unit", product.unit || "pc");
      // Always sent, so turning the bundle off removes it.
      const bundle = !isLoose(product) && product.bundle_qty !== "" && product.bundle_qty != null;
      formData.append("bundle_qty", bundle ? product.bundle_qty : "");
      formData.append("bundle_price", bundle ? product.bundle_price ?? "" : "");
      formData.append("expiration_date", product.expiration_date || "");

      if (product.imageFile) {
        formData.append("image", product.imageFile);
      }

      formData.append("_method", "PUT");

      const response = await fetch(
        `${API_URL}/api/products/${product.id}`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${authToken}` },
          body: formData,
        }
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || "Failed to update product");
      }

      const updatedData = await response.json();

      setProducts((prev) =>
        prev.map((p) =>
          p.id === product.id ? updatedData.product ?? updatedData : p
        )
      );

      setIsSuccess(true);
      setError("");
      setIsLoading(false);
      setIsVisible(true);
      setTimeout(() => setIsSuccess(false), 2000);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsVisible(false);
      setShowUpdateModal(false);
      setTimeout(() => window.location.reload(), 2000);
    }
  };

  const FullScreenLoader = ({ message = "Loading..." }) => (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0,0,0,0.7)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "column",
        zIndex: 9999,
        color: "#fff",
        backdropFilter: "blur(5px)",
        transition: "opacity 0.3s ease",
      }}
    >
      <div
        className="spinner-border text-light"
        role="status"
        style={{ width: "4rem", height: "4rem" }}
      >
        <span className="visually-hidden">Loading...</span>
      </div>
      <p className="mt-3 fs-5 fw-semibold">{message}</p>
    </div>
  );

  if (isLoading) return <FullScreenLoader message="Loading products.." />;

  return (
    <div
      className="container-fluid py-4 rounded"
      style={{
        backgroundColor: isDarkMode ? "#1f2937" : "white",
        color: isDarkMode ? "#f9fafb" : "#1f2937",
      }}
    >
      {isVisible && (
        <div
          className="modal fade show"
          style={{ display: "block" }}
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header border-0 pb-0 justify-content-center">
                <h5 className="modal-title fs-4 fw-bold text-success">
                  Success!
                </h5>
              </div>
              <div className="modal-body text-center pt-2">
                <p>Item added successfully.</p>
              </div>
            </div>
          </div>
        </div>
      )}
      {isSuccess && (
        <div
          className="modal fade show"
          style={{ display: "block" }}
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
          aria-labelledby="successTitle"
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header border-0 pb-0 justify-content-center">
                <h5
                  className="modal-title fs-4 fw-bold text-success"
                  id="successTitle"
                >
                  Success!
                </h5>
              </div>
              <div className="modal-body text-center pt-2">
                <p id="successDesc">{successText || "Purchase completed."}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {showLowStockModal && (
        <div className="modal fade show" style={{ display: "block" }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header bg-warning">
                <h5 className="modal-title fw-bold text-dark">
                  ⚠️ Low Stock Notice
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setShowLowStockModal(false)}
                ></button>
              </div>
              <div className="modal-body">
                <ul>
                  {lowStockMessages.map((msg, i) => (
                    <li key={i}>{msg}</li>
                  ))}
                </ul>
              </div>
              <div className="modal-footer">
                <button
                  className="btn btn-secondary"
                  onClick={() => setShowLowStockModal(false)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <div className="row">
        <div className="col-md-9">
          <h2
            className="mb-4 text-left"
            style={{ color: isDarkMode ? "#f9fafb" : "#1f2937" }}
          >
            Products
          </h2>
          {offlineNotice && (
            <div className="alert alert-secondary py-2 small">
              <i className="fa-solid fa-plane me-2"></i>
              {offlineNotice}
            </div>
          )}
          {error && (
            <div className="alert alert-danger d-flex align-items-center py-2">
              <span>{error}</span>
              <button className="btn-close ms-auto" onClick={() => setError("")} aria-label="Close" />
            </div>
          )}
          <div className="mb-3" style={{ maxWidth: "400px" }}>
            <form
              className="input-group"
              onSubmit={(e) => {
                e.preventDefault();
                addByBarcode(scanCode);
              }}
            >
              <span className="input-group-text">
                <i className="fa-solid fa-barcode"></i>
              </span>
              <input
                ref={scanInputRef}
                type="text"
                className="form-control"
                placeholder="Scan barcode to add to cart"
                value={scanCode}
                onChange={(e) => setScanCode(e.target.value)}
                autoFocus
              />
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={() => setShowScanner(true)}
                title="Scan with camera"
              >
                <i className="fa-solid fa-camera"></i>
              </button>
            </form>
            {scanMessage && (
              <div className={`alert alert-${scanMessage.type} py-1 px-2 mt-2 mb-0 small`}>
                {scanMessage.text}
              </div>
            )}
          </div>
          {stockProduct && (
            <StockModal
              product={stockProduct}
              onClose={() => setStockProduct(null)}
              onDone={(text, updated) => {
                setStockProduct(null);
                if (updated) {
                  setProducts((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)));
                } else {
                  setProducts(getSavedProducts().products);
                }
                showSuccess(text);
              }}
            />
          )}
          {weighItem && (
            <WeighModal
              product={weighItem.product}
              initial={weighItem.initial}
              isDarkMode={isDarkMode}
              onConfirm={confirmWeigh}
              onClose={() => setWeighItem(null)}
            />
          )}
          {showScanner && (
            <BarcodeScanner
              onDetected={handleCameraScan}
              onClose={() => setShowScanner(false)}
            />
          )}
          <div className="d-flex flex-wrap align-items-center gap-2 mb-4">
            <div className="input-group" style={{ maxWidth: "400px", flex: "1 1 240px" }}>
              <input
                type="text"
                className="form-control"
                placeholder="Search products..."
                value={searchTerm}
                onChange={handleSearchChange}
                style={{
                  backgroundColor: isDarkMode ? "#4b5563" : "white",
                  color: isDarkMode ? "#f9fafb" : "#1f2937",
                  borderColor: isDarkMode ? "#6b7280" : "#dee2e6",
                  borderRight: "none",
                }}
              />
              <span
                className="input-group-text"
                style={{
                  backgroundColor: isDarkMode ? "#4b5563" : "white",
                  color: isDarkMode ? "#9ca3af" : "#6b7280",
                  borderColor: isDarkMode ? "#6b7280" : "#dee2e6",
                  borderLeft: "none",
                }}
              >
                <i className="fa-solid fa-search"></i>
              </span>
            </div>

            <select
              className="form-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              style={{
                maxWidth: "220px",
                flex: "1 1 160px",
                backgroundColor: isDarkMode ? "#4b5563" : "white",
                color: isDarkMode ? "#f9fafb" : "#1f2937",
                borderColor: isDarkMode ? "#6b7280" : "#dee2e6",
              }}
            >
              <option value="">All categories</option>
              {categoryOptions.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <div className="btn-group" role="group" aria-label="Product view">
              <button
                type="button"
                className={`btn ${viewMode === "grid" ? "btn-primary" : "btn-outline-secondary"}`}
                onClick={() => changeView("grid")}
                title="Show with pictures"
              >
                <i className="fa-solid fa-table-cells-large me-1"></i>Pictures
              </button>
              <button
                type="button"
                className={`btn ${viewMode === "list" ? "btn-primary" : "btn-outline-secondary"}`}
                onClick={() => changeView("list")}
                title="Show as a list without pictures"
              >
                <i className="fa-solid fa-list me-1"></i>List
              </button>
            </div>
          </div>

          {!isLoading && !isSearching && products.length > 0 && (
            <p className="small mb-3" style={{ color: isDarkMode ? "#9ca3af" : "#6b7280" }}>
              Showing {shownProducts.length} of {products.length} product
              {products.length === 1 ? "" : "s"}
              {categoryFilter && <> in <strong>{categoryFilter}</strong></>}
            </p>
          )}

          {(isLoading || isSearching) && (
            <div className="flex justify-center items-center py-5 text-lg text-blue-500">
              <h4
                className="text-center"
                style={{ color: isDarkMode ? "#f9fafb" : "#1f2937" }}
              >
                Loading....
              </h4>
            </div>
          )}

          {!isLoading && !isSearching && shownProducts.length === 0 && !error && (
            <div className="text-center py-5">
              <h4 style={{ color: isDarkMode ? "#9ca3af" : "#6b7280" }}>
                No products found
              </h4>
            </div>
          )}

          {viewMode === "list" && shownProducts.length > 0 && (
            <ProductList
              groups={listGroups}
              isDarkMode={isDarkMode}
              isAdmin={isAdmin}
              onAdd={handleAddToCart}
              onStock={setStockProduct}
              onUpdate={(p) => {
                setSelectedProduct(p);
                setShowUpdateModal(true);
              }}
              onDelete={(p) => {
                if (window.confirm(`Remove ${p.product_name} from the list? Its sales history is kept.`)) {
                  deleteProduct(p.id);
                }
              }}
            />
          )}

          {viewMode === "grid" && (
          <div className="row row-cols-1 row-cols-sm-2 row-cols-md-3 g-4">
            {shownProducts.map((p) => (
              <div className="col" key={p.id}>
                <div
                  className="card h-100 shadow-sm border-0 rounded-3 cursor-pointer"
                  onClick={() => handleAddToCart(p)}
                  style={{
                    cursor: "pointer",
                    backgroundColor: isDarkMode ? "#374151" : "white",
                    color: isDarkMode ? "#f9fafb" : "#1f2937",
                    maxHeight: "420px",
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  {/* Product Image */}
                  {p.image ? (
                    <img
                      src={imageSrc(p.image)}
                      className="card-img-top"
                      alt={p.product_name}
                      style={{
                        height: "180px",
                        objectFit: "cover",
                        borderRadius: "12px 12px 0 0",
                      }}
                    />
                  ) : (
                    <div
                      className="d-flex align-items-center justify-content-center"
                      style={{
                        height: "180px",
                        backgroundColor: isDarkMode ? "#4b5563" : "#f3f4f6",
                        color: isDarkMode ? "#9ca3af" : "#6b7280",
                        borderRadius: "12px 12px 0 0",
                      }}
                    >
                      <i
                        className="fa-solid fa-image"
                        style={{ fontSize: "48px" }}
                      ></i>
                    </div>
                  )}

                  {/* Product Details */}
                  <div
                    className="card-body d-flex flex-column p-3"
                    style={{ flex: 1 }}
                  >
                    <h6
                      className="card-title fw-bold mb-2"
                      style={{ fontSize: "15px" }}
                    >
                      {p.product_name}
                    </h6>
                    {p.barcode && (
                      <small
                        className="d-block mb-2"
                        style={{ color: isDarkMode ? "#9ca3af" : "#6b7280" }}
                      >
                        <i className="fa-solid fa-barcode me-1"></i>
                        {p.barcode}
                      </small>
                    )}

                    {p.description && (
                      <p
                        className="small mb-2"
                        style={{
                          color: isDarkMode ? "#d1d5db" : "#6c757d",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          fontSize: "13px",
                        }}
                      >
                        {p.description}
                      </p>
                    )}

                    <div className="mt-auto">
                      <p
                        className="fw-bold mb-1"
                        style={{ fontSize: "18px", color: "#4f46e5" }}
                      >
                        {priceLabel(p)}
                      </p>
                      {hasBundle(p) && (
                        <span className="badge text-bg-success mb-2 align-self-start">
                          <i className="fa-solid fa-tags me-1"></i>
                          {bundleLabel(p)}
                        </span>
                      )}

                      <div className="d-flex justify-content-between align-items-center mb-2">
                        <span
                          className="small"
                          style={{
                            color: isDarkMode ? "#9ca3af" : "#6c757d",
                            fontSize: "12px",
                          }}
                        >
                          Stock:{" "}
                          <span className="fw-semibold">
                            {formatQty(p.stocks?.quantity, p.unit)}
                          </span>
                        </span>
                        <span
                          className="small"
                          style={{
                            color: isDarkMode ? "#9ca3af" : "#6c757d",
                            fontSize: "12px",
                          }}
                        >
                          {p.expiration_date
                            ? `Exp: ${new Date(p.expiration_date).toLocaleDateString(
                                "en-US",
                                { month: "short", year: "numeric" }
                              )}`
                            : "No expiry"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div
                    className="card-footer d-flex gap-2 p-2"
                    style={{
                      backgroundColor: isDarkMode ? "#4b5563" : "#f8f9fa",
                      borderTop: `1px solid ${
                        isDarkMode ? "#6b7280" : "#dee2e6"
                      }`,
                      borderRadius: "0 0 12px 12px",
                    }}
                  >
                    <button
                      className="btn btn-sm btn-outline-success flex-grow-1"
                      onClick={(e) => {
                        e.stopPropagation();
                        setStockProduct(p);
                      }}
                      style={{ fontSize: "13px", padding: "6px" }}
                      title="Restock, or remove expired/damaged items"
                    >
                      <i className="fa-solid fa-boxes-stacked me-1"></i>
                      Stock
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          className="btn btn-sm btn-outline-primary flex-grow-1"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedProduct(p);
                            setShowUpdateModal(true);
                          }}
                          style={{ fontSize: "13px", padding: "6px" }}
                        >
                          <i className="fa-solid fa-pen me-1"></i>
                          Update
                        </button>
                        <button
                          className="btn btn-sm btn-outline-danger flex-grow-1"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(`Remove ${p.product_name} from the list? Its sales history is kept.`)) {
                              deleteProduct(p.id);
                            }
                          }}
                          style={{ fontSize: "13px", padding: "6px" }}
                        >
                          <i className="fa-solid fa-trash me-1"></i>
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          )}
        </div>

        <div className="col-md-3">
          <div
            className="card shadow-sm border-0"
            style={{
              borderRadius: "12px",
              backgroundColor: isDarkMode ? "#374151" : "white",
              position: "sticky",
              top: "20px",
            }}
          >
            <div className="card-body p-4">
              {/* Cart Header */}
              <div className="d-flex align-items-center justify-content-between mb-4">
                <h5
                  className="mb-0 fw-bold d-flex align-items-center gap-2"
                  style={{ color: isDarkMode ? "#f9fafb" : "#1f2937" }}
                >
                  <i className="fa-solid fa-cart-shopping"></i>
                  Cart
                </h5>
                <span
                  className="badge rounded-pill"
                  style={{
                    backgroundColor: "#4f46e5",
                    fontSize: "14px",
                    padding: "6px 12px",
                  }}
                >
                  {cartItems.length}
                </span>
              </div>

              {/* Cart Items */}
              {cartItems.length === 0 ? (
                <div className="text-center py-4">
                  <i
                    className="fa-solid fa-cart-shopping mb-3"
                    style={{
                      fontSize: "48px",
                      color: isDarkMode ? "#6b7280" : "#d1d5db",
                    }}
                  ></i>
                  <p
                    className="mb-0"
                    style={{ color: isDarkMode ? "#9ca3af" : "#6b7280" }}
                  >
                    Your cart is empty
                  </p>
                </div>
              ) : (
                <>
                  <div
                    className="cart-items mb-3"
                    style={{ maxHeight: "400px", overflowY: "auto" }}
                  >
                    {cartItems.map((item, index) => (
                      <div
                        key={item.id}
                        className="mb-3 pb-3"
                        style={{
                          borderBottom:
                            index !== cartItems.length - 1
                              ? `1px solid ${
                                  isDarkMode ? "#4b5563" : "#e5e7eb"
                                }`
                              : "none",
                        }}
                      >
                        {/* Item Name and Price */}
                        <div className="d-flex justify-content-between align-items-start mb-2">
                          <h6
                            className="mb-0 fw-semibold"
                            style={{
                              color: isDarkMode ? "#f9fafb" : "#1f2937",
                              fontSize: "14px",
                              flex: 1,
                            }}
                          >
                            {item.product_name}
                            <small
                              className="d-block fw-normal"
                              style={{ color: isDarkMode ? "#9ca3af" : "#6b7280", fontSize: "12px" }}
                            >
                              {priceLabel(item)}
                              {hasBundle(item) && (
                                <>
                                  {" · "}
                                  <span className="text-success">{bundleLabel(item)}</span>
                                </>
                              )}
                            </small>
                          </h6>
                          <span
                            className="fw-bold ms-2"
                            style={{
                              color: isDarkMode ? "#f9fafb" : "#1f2937",
                              fontSize: "14px",
                            }}
                          >
                            {peso(lineTotal(item, item.quantity))}
                          </span>
                        </div>

                        {/* Quantity Controls */}
                        <div className="d-flex align-items-center justify-content-between">
                          {isLoose(item) ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-primary"
                              onClick={() => setWeighItem({ product: item, initial: item.quantity })}
                              title="Change the amount"
                            >
                              {formatQty(item.quantity, item.unit)}
                              <i className="fa-solid fa-pen ms-2" style={{ fontSize: "10px" }}></i>
                            </button>
                          ) : (
                          <div className="d-flex align-items-center gap-2">
                            <button
                              className="btn btn-sm d-flex align-items-center justify-content-center"
                              style={{
                                width: "28px",
                                height: "28px",
                                padding: "0",
                                backgroundColor: isDarkMode
                                  ? "#4b5563"
                                  : "#f3f4f6",
                                border: "none",
                                borderRadius: "6px",
                                color: isDarkMode ? "#f9fafb" : "#374151",
                              }}
                              onClick={() =>
                                handleQuantityChange(item.id, item.quantity - 1)
                              }
                              disabled={item.quantity <= 1}
                            >
                              <i
                                className="fa-solid fa-minus"
                                style={{ fontSize: "10px" }}
                              ></i>
                            </button>

                            <span
                              className="fw-semibold"
                              style={{
                                color: isDarkMode ? "#f9fafb" : "#1f2937",
                                minWidth: "30px",
                                textAlign: "center",
                                fontSize: "14px",
                              }}
                            >
                              {item.quantity}
                            </span>

                            <button
                              className="btn btn-sm d-flex align-items-center justify-content-center"
                              style={{
                                width: "28px",
                                height: "28px",
                                padding: "0",
                                backgroundColor: isDarkMode
                                  ? "#4b5563"
                                  : "#f3f4f6",
                                border: "none",
                                borderRadius: "6px",
                                color: isDarkMode ? "#f9fafb" : "#374151",
                              }}
                              onClick={() =>
                                handleQuantityChange(item.id, item.quantity + 1)
                              }
                            >
                              <i
                                className="fa-solid fa-plus"
                                style={{ fontSize: "10px" }}
                              ></i>
                            </button>
                          </div>
                          )}

                          <button
                            className="btn btn-sm d-flex align-items-center gap-1"
                            style={{
                              backgroundColor: "transparent",
                              border: "none",
                              color: "#dc2626",
                              fontSize: "12px",
                            }}
                            onClick={() => handleRemoveFromCart(item.id)}
                          >
                            <i className="fa-solid fa-trash"></i>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Total and Checkout */}
                  <div
                    className="pt-3 mt-3"
                    style={{
                      borderTop: `2px solid ${
                        isDarkMode ? "#4b5563" : "#e5e7eb"
                      }`,
                    }}
                  >
                    <div className="d-flex justify-content-between align-items-center mb-3">
                      <span
                        className="fw-semibold"
                        style={{
                          color: isDarkMode ? "#d1d5db" : "#6b7280",
                          fontSize: "14px",
                        }}
                      >
                        Subtotal
                      </span>
                      <span
                        className="fw-bold"
                        style={{
                          color: isDarkMode ? "#f9fafb" : "#1f2937",
                          fontSize: "18px",
                        }}
                      >
                        {peso(totalPrice)}
                      </span>
                    </div>

                    <label className="form-label small mb-1" htmlFor="payment_method">
                      Payment method
                    </label>
                    <select
                      id="payment_method"
                      className="form-select form-select-sm mb-3"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    >
                      <option value="cash">Cash</option>
                      <option value="gcash">GCash</option>
                      <option value="card">Card</option>
                      <option value="other">Other</option>
                    </select>

                    <button
                      className="btn btn-primary w-100 fw-semibold d-flex align-items-center justify-content-center gap-2"
                      onClick={buyProductsInCart}
                      style={{
                        backgroundColor: "#4f46e5",
                        border: "none",
                        borderRadius: "8px",
                        padding: "12px",
                        fontSize: "15px",
                      }}
                    >
                      <i className="fa-solid fa-credit-card"></i>
                      Purchase
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {showUpdateModal && selectedProduct && (
        <div
          className="modal fade show"
          style={{ display: "block", background: "rgba(0,0,0,0.5)" }}
          tabIndex="-1"
        >
          <div className="modal-dialog">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">Update Product</h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setShowUpdateModal(false)}
                ></button>
              </div>

              <div className="modal-body">
                <input
                  type="text"
                  className="form-control mb-2"
                  placeholder="Product Name"
                  value={selectedProduct.product_name || ""}
                  onChange={(e) =>
                    setSelectedProduct((prev) => ({
                      ...prev,
                      product_name: e.target.value,
                    }))
                  }
                />

                <input
                  type="text"
                  className="form-control mb-2"
                  placeholder="Barcode (optional)"
                  value={selectedProduct.barcode || ""}
                  onChange={(e) =>
                    setSelectedProduct((prev) => ({
                      ...prev,
                      barcode: e.target.value,
                    }))
                  }
                />

                <input
                  type="text"
                  className="form-control mb-2"
                  placeholder="Category"
                  value={selectedProduct.category_name || ""}
                  onChange={(e) =>
                    setSelectedProduct((prev) => ({
                      ...prev,
                      category_name: e.target.value,
                    }))
                  }
                />

                <textarea
                  className="form-control mb-2"
                  placeholder="Description"
                  value={selectedProduct.description || ""}
                  onChange={(e) =>
                    setSelectedProduct((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                />

                <input
                  type="text"
                  className="form-control mb-2"
                  placeholder="Supplier (optional)"
                  value={selectedProduct.supplier || ""}
                  onChange={(e) =>
                    setSelectedProduct((prev) => ({
                      ...prev,
                      supplier: e.target.value,
                    }))
                  }
                />

                <UnitBundleFields
                  idPrefix="update_"
                  value={{
                    unit: selectedProduct.unit || "pc",
                    bundle_qty: selectedProduct.bundle_qty ?? "",
                    bundle_price: selectedProduct.bundle_price ?? "",
                    price: selectedProduct.price ?? "",
                  }}
                  onChange={(changes) => setSelectedProduct((prev) => ({ ...prev, ...changes }))}
                />

                <div className="form-check form-switch mb-1">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    role="switch"
                    id="update_auto_price"
                    checked={!!selectedProduct.auto_price}
                    onChange={(e) =>
                      setSelectedProduct((prev) => ({
                        ...prev,
                        auto_price: e.target.checked,
                      }))
                    }
                  />
                  <label className="form-check-label" htmlFor="update_auto_price">
                    Automatic price (cost + markup from Settings)
                  </label>
                </div>
                {selectedProduct.auto_price && (
                  <small className="text-muted d-block mb-2">
                    The price is recalculated from the cost when you save.
                  </small>
                )}

                <label className="form-label small fw-semibold mb-1" htmlFor="update_price">
                  Selling price (₱{isLoose(selectedProduct) ? ` per ${selectedProduct.unit}` : ""})
                </label>
                <input
                  id="update_price"
                  type="number"
                  step="0.01"
                  className="form-control mb-2"
                  placeholder="Price"
                  disabled={!!selectedProduct.auto_price}
                  value={selectedProduct.price ?? ""}
                  onChange={(e) =>
                    setSelectedProduct((prev) => ({
                      ...prev,
                      price: Number(e.target.value),
                    }))
                  }
                />

                <label className="form-label small fw-semibold mb-1" htmlFor="update_cost">
                  Cost (₱{isLoose(selectedProduct) ? ` per ${selectedProduct.unit}` : ""})
                </label>
                <input
                  id="update_cost"
                  type="number"
                  step="0.01"
                  className="form-control mb-2"
                  placeholder="Cost"
                  value={selectedProduct.cost ?? ""}
                  onChange={(e) =>
                    setSelectedProduct((prev) => ({
                      ...prev,
                      cost: Number(e.target.value),
                    }))
                  }
                />

                <label className="form-label small fw-semibold mb-1" htmlFor="update_quantity">
                  {isLoose(selectedProduct) ? `Stock (${selectedProduct.unit})` : "Quantity"}
                </label>
                <input
                  id="update_quantity"
                  type="number"
                  min="0"
                  step={isLoose(selectedProduct) ? "0.001" : "1"}
                  className="form-control mb-2"
                  placeholder="Quantity"
                  value={selectedProduct.stocks?.quantity ?? 0}
                  onChange={(e) =>
                    setSelectedProduct((prev) => ({
                      ...prev,
                      stocks: {
                        ...prev.stocks,
                        quantity: Number(e.target.value),
                      },
                    }))
                  }
                />

                <label className="form-label small fw-semibold mb-1" htmlFor="update_expiration">
                  Expiration date (optional — leave empty if it doesn't expire)
                </label>
                <input
                  id="update_expiration"
                  type="date"
                  className="form-control mb-2"
                  value={(selectedProduct.expiration_date || "").slice(0, 10)}
                  onChange={(e) =>
                    setSelectedProduct((prev) => ({
                      ...prev,
                      expiration_date: e.target.value,
                    }))
                  }
                />

                <ImagePicker
                  value={selectedProduct.imageFile || null}
                  currentUrl={
                    selectedProduct.image
                      ? imageSrc(selectedProduct.image)
                      : null
                  }
                  onChange={(file) =>
                    setSelectedProduct((prev) => ({
                      ...prev,
                      imageFile: file,
                    }))
                  }
                />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowUpdateModal(false)}
                >
                  Cancel
                </button>

                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => updateProduct(selectedProduct)}
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProductView;

function ProductList({ groups, isDarkMode, isAdmin, onAdd, onStock, onUpdate, onDelete }) {
  const text = isDarkMode ? "#f9fafb" : "#1f2937";
  const muted = isDarkMode ? "#9ca3af" : "#6b7280";
  const bg = isDarkMode ? "#374151" : "white";
  const headBg = isDarkMode ? "#4b5563" : "#eef2ff";
  const cell = { backgroundColor: bg, color: text, verticalAlign: "middle", fontSize: "14px" };

  return (
    <div className="card shadow-sm border-0" style={{ backgroundColor: bg }}>
      <div className="table-responsive">
        <table className="table table-hover mb-0">
          <thead>
            <tr>
              {["Product", "Price", "Stock", "Expiry", ""].map((h, i) => (
                <th
                  key={i}
                  style={{ ...cell, color: muted, fontSize: "12px", textTransform: "uppercase" }}
                  className={i === 4 ? "text-end" : i === 3 ? "d-none d-sm-table-cell" : ""}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map(([category, items]) => (
              <Fragment key={category}>
                <tr>
                  <td
                    colSpan={5}
                    className="fw-bold"
                    style={{ ...cell, backgroundColor: headBg, color: isDarkMode ? "#f9fafb" : "#4338ca" }}
                  >
                    <i className="fa-solid fa-tag me-2"></i>
                    {category}
                    <span className="fw-normal ms-2" style={{ color: muted, fontSize: "12px" }}>
                      ({items.length})
                    </span>
                  </td>
                </tr>
                {items.map((p) => {
                  const qty = p.stocks?.quantity ?? 0;
                  return (
                    <tr key={p.id} onClick={() => onAdd(p)} style={{ cursor: "pointer" }} title="Tap to add to cart">
                      <td style={cell}>
                        <div className="fw-semibold">{p.product_name}</div>
                        {p.barcode && (
                          <small className="d-block" style={{ color: muted }}>
                            <i className="fa-solid fa-barcode me-1"></i>
                            {p.barcode}
                          </small>
                        )}
                        {p.expiration_date && (
                          <small className="d-block d-sm-none" style={{ color: muted }}>
                            Exp:{" "}
                            {new Date(p.expiration_date).toLocaleDateString("en-US", {
                              month: "short",
                              year: "numeric",
                            })}
                          </small>
                        )}
                      </td>
                      <td style={{ ...cell, color: "#4f46e5", fontWeight: 600, whiteSpace: "nowrap" }}>
                        {priceLabel(p)}
                        {hasBundle(p) && (
                          <small className="d-block text-success fw-normal">{bundleLabel(p)}</small>
                        )}
                      </td>
                      <td style={{ ...cell, color: qty <= 0 ? "#dc2626" : text, fontWeight: qty <= 0 ? 600 : 400 }}>
                        {qty <= 0 ? "Out" : formatQty(qty, p.unit)}
                      </td>
                      <td className="d-none d-sm-table-cell" style={{ ...cell, color: muted, whiteSpace: "nowrap", fontSize: "13px" }}>
                        {p.expiration_date
                          ? new Date(p.expiration_date).toLocaleDateString("en-US", {
                              month: "short",
                              year: "numeric",
                            })
                          : "None"}
                      </td>
                      <td style={cell} className="text-end">
                        <div className="d-inline-flex flex-column flex-sm-row gap-1">
                          <button
                            className="btn btn-sm btn-outline-success"
                            title="Stock"
                            aria-label={`Stock for ${p.product_name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onStock(p);
                            }}
                          >
                            <i className="fa-solid fa-boxes-stacked"></i>
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                className="btn btn-sm btn-outline-primary"
                                title="Update"
                                aria-label={`Update ${p.product_name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onUpdate(p);
                                }}
                              >
                                <i className="fa-solid fa-pen"></i>
                              </button>
                              <button
                                className="btn btn-sm btn-outline-danger"
                                title="Delete"
                                aria-label={`Delete ${p.product_name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDelete(p);
                                }}
                              >
                                <i className="fa-solid fa-trash"></i>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
