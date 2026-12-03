import { useEffect, useMemo, useState } from "react";
import footerLogo from "./assets/logo-footer.png";

const paymentOptions = [
  { value: "cash", label: "Cash on pickup" },
  { value: "online", label: "Online payment" },
];

const menuCategories = [
  { value: "all", label: "All Menu" },
  { value: "plates", label: "Lunch Plates" },
  { value: "bowls", label: "Warm Bowls" },
  { value: "bites", label: "Quick Bites" },
];

const defaultOrder = {
  customerName: "",
  phone: "",
  office: "",
  pickupTime: "",
  note: "",
  paymentMethod: "cash",
};

const routes = {
  home: "#home",
  menu: "#menu",
  work: "#work",
  order: "#order",
  location: "#location",
  about: "#about",
  login: "#login",
  admin: "#admin",
  adminOrders: "#admin-orders",
  confirmation: "#confirmation",
};

function formatMoney(value) {
  return `Rs ${Number(value).toLocaleString("en-NP")}`;
}

function formatDateLabel(value) {
  return new Intl.DateTimeFormat("en-NP", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function buildInitialQuantities(menuDays) {
  const next = {};

  menuDays.forEach((day) => {
    day.items.forEach((item) => {
      next[item.id] = 0;
    });
  });

  return next;
}

function buildDefaultBanners(menuDays) {
  const featuredDay = menuDays[0] || null;

  return [
    {
      id: "banner-1",
      eyebrow: "Chiya, comfort, and office breaks",
      title: "चिया भूत IS POURING WARM ENERGY",
      copy:
        "A Nepali-English fusion cafe vibe with rotating comfort food, chai-time warmth, and quick weekday ordering for office teams around Lalitpur.",
      cta: "Order now",
      image:
        "https://images.unsplash.com/photo-1565299624946-b28f40a0ca4b?auto=format&fit=crop&w=1600&q=80",
    },
    {
      id: "banner-2",
      eyebrow: "This week at चिया भूत",
      title: featuredDay ? `${featuredDay.dayLabel.toUpperCase()} MENU READY` : "TODAY'S MENU READY",
      copy:
        "Fast plates, warm bowls, and a simple online flow that gets lunch to the kitchen without the back-and-forth.",
      cta: "Explore menu",
      image:
        "https://images.unsplash.com/photo-1498654896293-37aacf113fd9?auto=format&fit=crop&w=1600&q=80",
    },
    {
      id: "banner-3",
      eyebrow: "Lunch for work",
      title: "ORDER FAST. PICK UP EASY.",
      copy:
        "Built for office teams that want chiya, comfort, and lunch sorted quickly, with cash or online payment and WhatsApp-ready order routing.",
      cta: "For work",
      image:
        "https://images.unsplash.com/photo-1565299507177-b0ac66763828?auto=format&fit=crop&w=1600&q=80",
    },
  ];
}

function mergeBannerSettings(savedBanners, menuDays) {
  const defaults = buildDefaultBanners(menuDays);
  const saved = Array.isArray(savedBanners) ? savedBanners : [];

  return defaults.map((banner, index) => ({
    ...banner,
    ...(saved.find((candidate) => candidate.id === banner.id) || saved[index] || {}),
    id: banner.id,
  }));
}

function getApiErrorMessage(error, fallback) {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallback;
}

function inferCategory(name) {
  const label = name.toLowerCase();

  if (
    label.includes("bowl") ||
    label.includes("biryani") ||
    label.includes("noodles") ||
    label.includes("chowmein")
  ) {
    return "bowls";
  }

  if (label.includes("momo") || label.includes("roll")) {
    return "bites";
  }

  return "plates";
}

function buildItemTheme(category) {
  if (category === "bowls") {
    return "theme-bowl";
  }

  if (category === "bites") {
    return "theme-bite";
  }

  return "theme-plate";
}

function readRouteFromHash() {
  const hash = window.location.hash || routes.home;

  if (hash.startsWith(`${routes.confirmation}/`)) {
    return routes.confirmation;
  }

  if (Object.values(routes).includes(hash)) {
    return hash;
  }

  const legacyHash = hash.replace(/^#\//, "#").replaceAll("/", "-");
  if (legacyHash === "#") {
    return routes.home;
  }

  return Object.values(routes).includes(legacyHash) ? legacyHash : routes.home;
}

function readConfirmationOrderNumber() {
  const prefix = `${routes.confirmation}/`;
  if (!window.location.hash.startsWith(prefix)) return "";

  try {
    return decodeURIComponent(window.location.hash.slice(prefix.length));
  } catch {
    return "";
  }
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);

  const text = await response.text();

  // Try to parse JSON, otherwise throw helpful error including the returned text.
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch (err) {
    throw new Error(`Expected JSON response but received: ${text.slice(0, 200)}`);
  }

  if (!response.ok) {
    throw new Error(data.error || "Request failed.");
  }

  return data;
}

function App() {
  const [menuDays, setMenuDays] = useState([]);
  const [settings, setSettings] = useState(null);
  const [quantities, setQuantities] = useState({});
  const [order, setOrder] = useState(defaultOrder);
  const [adminPasscode, setAdminPasscode] = useState("");
  const [adminDraft, setAdminDraft] = useState([]);
  const [adminSettings, setAdminSettings] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [isReviewingOrder, setIsReviewingOrder] = useState(false);
  const [adminMessage, setAdminMessage] = useState("");
  const [adminError, setAdminError] = useState("");
  const [loading, setLoading] = useState(true);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [activeCategory, setActiveCategory] = useState("all");
  const [activeBannerIndex, setActiveBannerIndex] = useState(0);
  const [currentRoute, setCurrentRoute] = useState(() => readRouteFromHash());
  const [user, setUser] = useState(null);
  const [authMode, setAuthMode] = useState("login");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupConfirm, setSignupConfirm] = useState("");
  const [signupError, setSignupError] = useState("");
  const [signupSuccess, setSignupSuccess] = useState("");
  const [signupLoading, setSignupLoading] = useState(false);
  const [uploadingPhotoFor, setUploadingPhotoFor] = useState(null);
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState("");
  const [ordersActionError, setOrdersActionError] = useState("");
  const [ordersActionMessage, setOrdersActionMessage] = useState("");
  const [orderAction, setOrderAction] = useState(null);

  useEffect(() => {
    async function loadOrdersIfAdmin() {
      if (currentRoute !== routes.adminOrders || !user?.isAdmin) return;
      setOrdersLoading(true);
      setOrdersError("");

      try {
        const data = await fetchJson("/api/orders", {
          headers: { Authorization: `Bearer ${user.token}` },
        });
        setOrders(Array.isArray(data.orders) ? data.orders : []);
      } catch (err) {
        setOrdersError(getApiErrorMessage(err, "Unable to load orders."));
      } finally {
        setOrdersLoading(false);
      }
    }

    loadOrdersIfAdmin();
  }, [currentRoute, user]);

  useEffect(() => {
    async function loadData() {
      try {
        const data = await fetchJson("/api/menu");
        const nextSettings = {
          ...data.settings,
          banners: mergeBannerSettings(data.settings?.banners, data.menuDays),
        };
        setMenuDays(data.menuDays);
        setSettings(nextSettings);
        setAdminSettings(nextSettings);
        setAdminDraft(data.menuDays);
        setQuantities(buildInitialQuantities(data.menuDays));
      } catch (error) {
        setErrorMessage(getApiErrorMessage(error, "Unable to load the menu."));
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, []);

  useEffect(() => {
    function syncRoute() {
      setCurrentRoute(readRouteFromHash());
    }

    syncRoute();
    window.addEventListener("hashchange", syncRoute);
    window.addEventListener("popstate", syncRoute);
    return () => {
      window.removeEventListener("hashchange", syncRoute);
      window.removeEventListener("popstate", syncRoute);
    };
  }, []);

  useEffect(() => {
    if (currentRoute !== routes.confirmation) return undefined;

    const frameId = window.requestAnimationFrame(() => window.scrollTo(0, 0));
    return () => window.cancelAnimationFrame(frameId);
  }, [currentRoute]);

  const allMenuItems = useMemo(
    () =>
      menuDays.flatMap((day) =>
        day.items.map((item) => ({
          ...item,
          dayId: day.id,
          dayLabel: day.dayLabel,
          date: day.date,
          note: day.note,
          category: inferCategory(item.name),
        })),
      ),
    [menuDays],
  );

  const featuredDay = menuDays[0] || null;
  const featuredItem = featuredDay?.items?.[0] || null;

  const filteredMenuItems = useMemo(() => {
    if (activeCategory === "all") {
      return allMenuItems;
    }

    return allMenuItems.filter((item) => item.category === activeCategory);
  }, [activeCategory, allMenuItems]);

  const selectedItems = useMemo(
    () =>
      allMenuItems
        .filter((item) => (quantities[item.id] || 0) > 0)
        .map((item) => ({
          ...item,
          quantity: quantities[item.id],
          lineTotal: quantities[item.id] * item.price,
        })),
    [allMenuItems, quantities],
  );

  const orderTotal = selectedItems.reduce((sum, item) => sum + item.lineTotal, 0);
  const itemCount = selectedItems.reduce((sum, item) => sum + item.quantity, 0);

  const heroBanners = useMemo(() => {
    const defaults = [
      {
        id: "banner-1",
        eyebrow: "Chiya, comfort, and office breaks",
        title: "चिया भूत IS POURING WARM ENERGY",
        copy:
          "A Nepali-English fusion cafe vibe with rotating comfort food, chai-time warmth, and quick weekday ordering for office teams around Lalitpur.",
        cta: "Order now",
        anchor: routes.order,
        accent: featuredItem?.name || "Kitchen pick",
        detail: featuredItem?.description || "Comfort food and chiya energy built for quick lunch breaks.",
        theme: "banner-theme-one",
        image:
          "https://images.unsplash.com/photo-1565299624946-b28f40a0ca4b?auto=format&fit=crop&w=1600&q=80",
      },
      {
        id: "banner-2",
        eyebrow: "This week at चिया भूत",
        title: featuredDay ? `${featuredDay.dayLabel.toUpperCase()} MENU READY` : "TODAY'S MENU READY",
        copy:
          "Fast plates, warm bowls, and a simple online flow that gets lunch to the kitchen without the back-and-forth.",
        cta: "Explore menu",
        anchor: routes.menu,
        accent: featuredDay ? formatDateLabel(featuredDay.date) : "Fresh rotation",
        detail: featuredDay?.note || "Fresh daily menu planning for repeat office orders.",
        theme: "banner-theme-two",
        image:
          "https://images.unsplash.com/photo-1498654896293-37aacf113fd9?auto=format&fit=crop&w=1600&q=80",
      },
      {
        id: "banner-3",
        eyebrow: "Lunch for work",
        title: "ORDER FAST. PICK UP EASY.",
        copy:
          "Built for office teams that want chiya, comfort, and lunch sorted quickly, with cash or online payment and WhatsApp-ready order routing.",
        cta: "For work",
        anchor: routes.work,
        accent: settings?.pickupWindow || "Pickup window",
        detail: "Simple ordering for teams, repeat customers, and weekday office routines.",
        theme: "banner-theme-three",
        image:
          "https://images.unsplash.com/photo-1565299507177-b0ac66763828?auto=format&fit=crop&w=1600&q=80",
      },
    ];
    const configuredBanners = settings?.banners || [];

    return defaults.map((banner, index) => ({
      ...banner,
      ...configuredBanners[index],
      id: banner.id,
      anchor: banner.anchor,
      accent: banner.accent,
      detail: banner.detail,
      theme: banner.theme,
    }));
  }, [featuredDay, featuredItem, settings]);

  const activeBanner = heroBanners[activeBannerIndex] || heroBanners[0];

  useEffect(() => {
    if (heroBanners.length < 2 || currentRoute !== routes.home) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      setActiveBannerIndex((current) => (current + 1) % heroBanners.length);
    }, 6000);

    return () => window.clearInterval(intervalId);
  }, [heroBanners, currentRoute]);

  function updateQuantity(itemId, delta) {
    setQuantities((current) => {
      const nextValue = Math.min(25, Math.max(0, (current[itemId] || 0) + delta));
      return { ...current, [itemId]: nextValue };
    });
  }

  function handleOrderFieldChange(event) {
    const { name, value } = event.target;
    setOrder((current) => ({ ...current, [name]: value }));
  }

  function handleSubmitOrder(event) {
    event.preventDefault();
    setErrorMessage("");

    if (!selectedItems.length) {
      setErrorMessage("Add at least one item before placing your lunch order.");
      return;
    }

    if (!order.customerName.trim() || !order.phone.trim()) {
      setErrorMessage("Name and phone number are required.");
      return;
    }

    setIsReviewingOrder(true);
  }

  async function handleConfirmOrder() {
    setErrorMessage("");
    setSubmittingOrder(true);

    try {
      const data = await fetchJson("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: order,
          items: selectedItems,
          total: orderTotal,
        }),
      });

      const orderNumber = data.order?.id;
      if (!orderNumber) {
        throw new Error("Your order was saved, but its confirmation number was not returned.");
      }

      setOrder(defaultOrder);
      setQuantities(buildInitialQuantities(menuDays));
      setIsReviewingOrder(false);
      window.history.pushState(null, "", `${routes.confirmation}/${encodeURIComponent(orderNumber)}`);
      setCurrentRoute(routes.confirmation);
    } catch (error) {
      setErrorMessage(getApiErrorMessage(error, "Unable to send order right now."));
    } finally {
      setSubmittingOrder(false);
    }
  }

  function handleAdminItemChange(dayId, itemId, field, value) {
    setAdminDraft((current) =>
      current.map((day) => {
        if (day.id !== dayId) {
          return day;
        }

        return {
          ...day,
          items: day.items.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  [field]: field === "price" ? Number(value) : value,
                }
              : item,
          ),
        };
      }),
    );
  }

  function handleAdminDayChange(dayId, field, value) {
    setAdminDraft((current) =>
      current.map((day) => (day.id === dayId ? { ...day, [field]: value } : day)),
    );
  }

  function handleAdminSettingsChange(event) {
    const { name, value } = event.target;
    setAdminSettings((current) => ({ ...current, [name]: value }));
  }

  function handleAdminBannerChange(bannerId, field, value) {
    setAdminSettings((current) => ({
      ...current,
      banners: current.banners.map((banner) =>
        banner.id === bannerId ? { ...banner, [field]: value } : banner,
      ),
    }));
  }

  async function handleBannerPhotoUpload(event, bannerId) {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploadingPhotoFor(bannerId);
    setAdminError("");

    try {
      const formData = new FormData();
      formData.append("photo", file);

      const response = await fetch("/api/upload-photo", {
        method: "POST",
        headers: { Authorization: `Bearer ${user?.token || ""}` },
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Banner photo upload failed.");
      }

      handleAdminBannerChange(bannerId, "image", data.url);
    } catch (error) {
      setAdminError(getApiErrorMessage(error, "Banner photo upload failed."));
    } finally {
      setUploadingPhotoFor(null);
      event.target.value = "";
    }
  }

  async function handleAdminSave(event) {
    event.preventDefault();
    setAdminMessage("");
    setAdminError("");

    if (!adminPasscode.trim()) {
      setAdminError("Enter the admin passcode to update the menu.");
      return;
    }

    setSavingAdmin(true);

    try {
      const data = await fetchJson("/api/admin/menu", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user?.token || ""}`,
        },
        body: JSON.stringify({
          passcode: adminPasscode,
          menuDays: adminDraft,
          settings: adminSettings,
        }),
      });

      setAdminMessage(data.message || "Menu updated.");
      setMenuDays(data.menuDays);
      setSettings(data.settings);
      setAdminDraft(data.menuDays);
      setAdminSettings(data.settings);
      setQuantities(buildInitialQuantities(data.menuDays));
    } catch (error) {
      setAdminError(getApiErrorMessage(error, "Unable to save admin changes."));
    } finally {
      setSavingAdmin(false);
    }
  }

  function renderHero() {
    return (
      <section className={`hero-banner ${activeBanner.theme}`}>
        <div
          className="hero-banner-media"
          aria-hidden="true"
          style={{ backgroundImage: `url(${activeBanner.image})` }}
        >
          <span className="banner-plate plate-one" />
          <span className="banner-plate plate-two" />
          <span className="banner-garnish garnish-one" />
          <span className="banner-garnish garnish-two" />
        </div>
        <div className="hero-banner-overlay">
          <div className="hero-copy-panel">
            <p className="eyebrow light">{activeBanner.eyebrow}</p>
            <h1>{activeBanner.title}</h1>
            <p className="hero-text">{activeBanner.copy}</p>
            <a className="hero-cta" href={activeBanner.anchor}>{activeBanner.cta}</a>
            <div className="hero-highlight">
              <span>{activeBanner.accent}</span>
              <p>{activeBanner.detail}</p>
            </div>
          </div>
          <div className="hero-banner-controls" aria-label="Banner slides">
            {heroBanners.map((banner, index) => (
              <button
                key={banner.id}
                className={index === activeBannerIndex ? "active" : ""}
                type="button"
                onClick={() => setActiveBannerIndex(index)}
                aria-label={`Show banner ${index + 1}`}
              />
            ))}
          </div>
        </div>
      </section>
    );
  }

  function renderPromoGrid() {
    return (
      <section className="promo-grid">
        <article className="promo-card">
          <p>Our menu</p>
          <strong>Fresh rotation</strong>
          <span>Lunch plates, warm bowls, and quick bites.</span>
        </article>
        <article className="promo-card">
          <p>Office-friendly pickup</p>
          <strong>11:00 AM - 8:00 PM</strong>
          <span>Fast handoff for lunch breaks.</span>
        </article>
        <a className="promo-card location-promo-card" href={routes.location} aria-label="View Chiya Bhoot location and map">
          <p>Location</p>
          <strong>Sanepa, Lalitpur</strong>
          <span>View our location and map.</span>
        </a>
      </section>
    );
  }

  function renderMenuSection() {
    return (
      <section className="menu-section page-shell">
        <div className="section-heading">
          <p className="eyebrow">Our menu</p>
          <h2>Lunch plates, warm bowls, and quick bites.</h2>
        </div>
        <div className="category-strip">
          {menuCategories.map((category) => (
            <button
              key={category.value}
              className={activeCategory === category.value ? "active" : ""}
              type="button"
              onClick={() => setActiveCategory(category.value)}
            >
              {category.label}
            </button>
          ))}
        </div>

        <div className="menu-grid">
          {filteredMenuItems.map((item) => {
            const quantity = quantities[item.id] || 0;

            return (
              <article className="menu-card" key={item.id}>
                <div className={`menu-card-art ${buildItemTheme(item.category)}`} aria-hidden={!item.photo}>
                  {item.photo ? (
                    <img src={item.photo} alt={item.name} />
                  ) : (
                    <span />
                  )}
                </div>
                <div className="menu-card-body">
                  <h2>{item.name}</h2>
                  <p>{item.description}</p>
                  {item.category !== "plates" && (
                    <div className="menu-card-tags">
                      <span>{item.category === "bowls" ? "Warm bowl" : "Quick bite"}</span>
                    </div>
                  )}
                  <div className="menu-card-footer">
                    <strong>{formatMoney(item.price)}</strong>
                    <div className="card-order-row">
                      <button type="button" onClick={() => updateQuantity(item.id, -1)}>
                        -
                      </button>
                      <b>{quantity}</b>
                      <button type="button" onClick={() => updateQuantity(item.id, 1)}>
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  function renderWorkSection() {
    return (
      <section className="work-section page-shell">
        <div className="section-heading">
          <p className="eyebrow">चिया भूत for work</p>
          <h2>All the ways we keep your workplace working.</h2>
        </div>
        <div className="work-grid">
          <article>
            <h3>Team pickup</h3>
            <p>Pre-order lunch for small teams and pick it up on one clean timetable.</p>
          </article>
          <article>
            <h3>Weekly rotation</h3>
            <p>Keep repeat lunch plans fresh with a rotating six-day menu cycle.</p>
          </article>
          <article>
            <h3>Fast checkout</h3>
            <p>Cash or online payment, then order details move straight to WhatsApp.</p>
          </article>
        </div>
      </section>
    );
  }

  function renderOrderSection() {
    if (isReviewingOrder) {
      return (
        <section className="order-review page-shell" aria-labelledby="order-review-heading">
          <div className="section-heading">
            <p className="eyebrow">Almost there</p>
            <h2 id="order-review-heading">Review your order</h2>
            <p>Are you done with your selection? Check the details before sending it to the kitchen.</p>
          </div>

          <div className="order-review-card">
            <div className="order-review-items">
              <h3>Your selection</h3>
              {selectedItems.map((item) => (
                <div className="order-review-row" key={item.id}>
                  <span>{item.quantity} × {item.name}</span>
                  <strong>{formatMoney(item.lineTotal)}</strong>
                </div>
              ))}
              <div className="order-review-total">
                <span>{itemCount} items · Total</span>
                <strong>{formatMoney(orderTotal)}</strong>
              </div>
            </div>

            <div className="order-review-customer">
              <h3>Pickup details</h3>
              <dl>
                <div><dt>Name</dt><dd>{order.customerName}</dd></div>
                <div><dt>Phone</dt><dd>{order.phone}</dd></div>
                {order.office ? <div><dt>Office or pickup</dt><dd>{order.office}</dd></div> : null}
                {order.pickupTime ? <div><dt>Pickup time</dt><dd>{order.pickupTime}</dd></div> : null}
                <div><dt>Payment</dt><dd>{paymentOptions.find((option) => option.value === order.paymentMethod)?.label}</dd></div>
                {order.note ? <div><dt>Kitchen note</dt><dd>{order.note}</dd></div> : null}
              </dl>
            </div>

            {errorMessage ? <p className="status error" role="alert">{errorMessage}</p> : null}

            <div className="order-review-actions">
              <button
                className="secondary-button"
                type="button"
                onClick={() => setIsReviewingOrder(false)}
                disabled={submittingOrder}
              >
                Add more
              </button>
              <button
                className="primary-button"
                type="button"
                onClick={handleConfirmOrder}
                disabled={submittingOrder}
              >
                {submittingOrder ? "Sending order..." : "Place order"}
              </button>
            </div>
          </div>
        </section>
      );
    }

    return (
      <section className="order-layout page-shell" id="order-panel">
        <div className="order-copy">
          <p className="eyebrow">Order online</p>
          <h2>Built for quick weekday checkout.</h2>
          <p>
            Add what you want, leave a pickup note, and send your lunch order in one flow.
          </p>
          <div className="order-feature-list">
            <span>Cash or online payment</span>
            <span>WhatsApp-ready order routing</span>
            <span>Pickup-friendly for office teams</span>
          </div>
          <div className="order-summary-panel">
            <div>
              <span>Selected items</span>
              <strong>{itemCount}</strong>
            </div>
            <div>
              <span>Total</span>
              <strong>{formatMoney(orderTotal)}</strong>
            </div>
          </div>
          <div className="selected-list">
            {selectedItems.length ? (
              selectedItems.map((item) => (
                <div className="selected-item" key={item.id}>
                  <div className="selected-item-info">
                    <strong>{item.name}</strong>
                    <p>{item.dayLabel}</p>
                    <span>{formatMoney(item.lineTotal)}</span>
                  </div>
                  <div className="selected-item-actions">
                    <div className="order-quantity-control" role="group" aria-label={`Quantity for ${item.name}`}>
                      <button
                        type="button"
                        aria-label={`Decrease ${item.name} quantity`}
                        onClick={() => updateQuantity(item.id, -1)}
                        disabled={item.quantity <= 1}
                      >
                        −
                      </button>
                      <span className="order-quantity" aria-live="polite">{item.quantity}</span>
                      <button
                        type="button"
                        aria-label={`Increase ${item.name} quantity`}
                        onClick={() => updateQuantity(item.id, 1)}
                        disabled={item.quantity >= 25}
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      className="remove-order-item"
                      onClick={() => updateQuantity(item.id, -item.quantity)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <p className="empty-state">Your order is empty.</p>
            )}
          </div>
        </div>

        <div className="order-form-card">
          <form className="order-form" onSubmit={handleSubmitOrder}>
            <label>
              Your name
              <input
                name="customerName"
                value={order.customerName}
                onChange={handleOrderFieldChange}
                placeholder="Aayush"
              />
            </label>
            <label>
              Phone number
              <input
                name="phone"
                value={order.phone}
                onChange={handleOrderFieldChange}
                placeholder="98XXXXXXXX"
              />
            </label>
            <label>
              Office or pickup detail
              <input
                name="office"
                value={order.office}
                onChange={handleOrderFieldChange}
                placeholder="Sanepa Heights, Gate 2"
              />
            </label>
            <label>
              Preferred pickup time
              <input
                name="pickupTime"
                value={order.pickupTime}
                onChange={handleOrderFieldChange}
                placeholder="12:30 PM"
              />
            </label>

            <fieldset className="payment-group">
              <legend>Payment method</legend>
              {paymentOptions.map((option) => (
                <label className="payment-option" key={option.value}>
                  <input
                    type="radio"
                    name="paymentMethod"
                    value={option.value}
                    checked={order.paymentMethod === option.value}
                    onChange={handleOrderFieldChange}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </fieldset>

            <label>
              Kitchen note
              <textarea
                name="note"
                rows="3"
                value={order.note}
                onChange={handleOrderFieldChange}
                placeholder="Less spicy, extra achar, ordering for two..."
              />
            </label>

            {errorMessage ? <p className="status error" role="alert">{errorMessage}</p> : null}

            <button className="primary-button" type="submit" disabled={submittingOrder}>
              {submittingOrder ? "Sending order..." : "Place order"}
            </button>
          </form>
        </div>
      </section>
    );
  }

  function renderConfirmationSection() {
    const orderNumber = readConfirmationOrderNumber();

    return (
      <section className="order-confirmation page-shell" aria-labelledby="confirmation-heading">
        <div className="confirmation-mark" aria-hidden="true">✓</div>
        <p className="eyebrow">Order received</p>
        <h2 id="confirmation-heading">Your order is confirmed.</h2>
        <p className="confirmation-copy">Your order has been saved. Keep this number handy if you need to ask about it.</p>
        <div className="confirmation-number">
          <span>Order number</span>
          <strong>{orderNumber || "Unavailable"}</strong>
        </div>
        <a className="hero-cta" href={routes.menu}>Order something else</a>
      </section>
    );
  }

  function renderLocationSection() {
    return (
      <section className="location-page page-shell">
        <div className="section-heading">
          <p className="eyebrow">Visit us</p>
          <h2>चिया भूत in Sanepa, Lalitpur.</h2>
        </div>
        <section className="location-band">
          <div>
            <p>A cozy Nepali-English fusion stop for weekday chai, bowls, plates, and quick office pickup.</p>
            <p>Pickup window: {settings?.pickupWindow}</p>
            <p>WhatsApp orders: {settings?.whatsAppNumber}</p>
          </div>
          <a className="hero-cta" href={routes.order}>Start your order</a>
        </section>
        <section className="location-map-section" aria-labelledby="location-map-heading">
          <div className="location-map-heading">
            <div>
              <p className="eyebrow">Find us</p>
              <h3 id="location-map-heading">CHIYA BHOOT, Sanepa</h3>
            </div>
            <a href="https://share.google/WYFS1fs4RVgo8bvut" target="_blank" rel="noreferrer">
              Open in Google Maps
            </a>
          </div>
          <iframe
            className="location-map"
            title="Map showing CHIYA BHOOT in Sanepa, Lalitpur"
            src="https://www.google.com/maps?q=CHIYA%20BHOOT%2C%20Sanepa%2C%20Lalitpur&output=embed"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
          />
        </section>
      </section>
    );
  }

  function renderAboutSection() {
    return (
      <section className="about-page page-shell">
        <div className="section-heading">
          <p className="eyebrow">About चिया भूत</p>
          <h2>Comfort lunch for busy weekdays.</h2>
        </div>
        <div className="about-card">
          <p>
            चिया भूत is a cozy Nepali-English fusion food and chai concept in Sanepa, Lalitpur focused on office-friendly
            meals, rotating daily variety, and a fast digital ordering experience.
          </p>
          <p>
            The site is built to keep decisions simple: browse the current menu, place an order
            quickly, and send the kitchen the exact details it needs through WhatsApp-ready
            routing.
          </p>
        </div>
      </section>
    );
  }

  async function handleLoginSubmit(event) {
    event.preventDefault();
    setLoginError("");
    setLoginLoading(true);

    try {
      const isAdmin = loginEmail.trim().toLowerCase() === "admin";
      const payload = isAdmin
        ? { username: "admin", passcode: loginPassword }
        : { email: loginEmail, password: loginPassword };

      const data = await fetchJson("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      setUser({
        email: data.email || loginEmail,
        isAdmin: !!data.isAdmin,
        token: data.token,
      });
      setCurrentRoute(routes.home);
      window.location.hash = routes.home;
    } catch (error) {
      setLoginError(getApiErrorMessage(error, "Login failed."));
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleSignupSubmit(event) {
    event.preventDefault();
    setSignupError("");
    setSignupSuccess("");

    if (signupPassword !== signupConfirm) {
      setSignupError("Passwords do not match.");
      return;
    }

    setSignupLoading(true);

    try {
      const data = await fetchJson("/api/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: signupEmail,
          password: signupPassword,
        }),
      });

      setSignupSuccess(
        data.message || "Check your email for verification."
      );

      if (data.verificationUrl) {
        setSignupSuccess((prev) => `${prev} Verification URL: ${data.verificationUrl}`);
      }
    } catch (error) {
      setSignupError(getApiErrorMessage(error, "Signup failed."));
    } finally {
      setSignupLoading(false);
    }
  }

  async function handlePhotoUpload(event, dayId, itemId) {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploadingPhotoFor(`${dayId}-${itemId}`);

    try {
      const formData = new FormData();
      formData.append("photo", file);

      const response = await fetch("/api/upload-photo", {
        method: "POST",
        headers: { Authorization: `Bearer ${user?.token || ""}` },
        body: formData,
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Photo upload failed.");
      }

      // Update the admin draft with the new photo URL
      setAdminDraft((current) =>
        current.map((day) =>
          day.id === dayId
            ? {
                ...day,
                items: day.items.map((item) =>
                  item.id === itemId ? { ...item, photo: data.url } : item,
                ),
              }
            : day,
        ),
      );
    } catch (error) {
      setAdminError(getApiErrorMessage(error, "Photo upload failed."));
    } finally {
      setUploadingPhotoFor(null);
    }
  }

  function renderLoginSection() {
    const isLoginMode = authMode === "login";

    return (
      <section className="login-page page-shell">
        <div className="section-heading">
          <p className="eyebrow">Sign in or create an account</p>
          <h2>Use a verified email to place orders.</h2>
        </div>

        {isLoginMode ? (
          <form className="login-form" onSubmit={handleLoginSubmit}>
            <label>
              Email or username
              <input
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="admin or your email"
              />
            </label>
            <label>
              Password / passcode
              <input
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Your password or admin passcode"
              />
            </label>
            {loginError ? <p className="status error">{loginError}</p> : null}
            <button
              className="primary-button"
              type="submit"
              disabled={loginLoading}
            >
              {loginLoading ? "Signing in..." : "Login"}
            </button>
            <p className="auth-switch-text">
              Not registered yet?{" "}
              <button
                type="button"
                className="link-button"
                onClick={() => setAuthMode("signup")}
              >
                Signup Now!!
              </button>
            </p>
          </form>
        ) : (
          <form className="login-form" onSubmit={handleSignupSubmit}>
            <label>
              Email
              <input
                value={signupEmail}
                onChange={(e) => setSignupEmail(e.target.value)}
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={signupPassword}
                onChange={(e) => setSignupPassword(e.target.value)}
              />
            </label>
            <label>
              Confirm password
              <input
                type="password"
                value={signupConfirm}
                onChange={(e) => setSignupConfirm(e.target.value)}
              />
            </label>
            {signupError ? <p className="status error">{signupError}</p> : null}
            {signupSuccess ? (
              <p className="status success">{signupSuccess}</p>
            ) : null}
            <button
              className="primary-button"
              type="submit"
              disabled={signupLoading}
            >
              {signupLoading ? "Signing up..." : "Sign Up"}
            </button>
            <p className="auth-switch-text">
              Already registered?{" "}
              <button
                type="button"
                className="link-button"
                onClick={() => setAuthMode("login")}
              >
                Login here
              </button>
            </p>
          </form>
        )}
      </section>
    );
  }

  function renderAdminSection() {
    return (
      <section className="admin-shell page-shell">
        <div className="section-heading">
          <p className="eyebrow">Admin</p>
          <h2>Edit the live menu and order settings.</h2>
        </div>

        <form className="admin-form" onSubmit={handleAdminSave}>
          <label>
            Admin passcode
            <input
              type="password"
              value={adminPasscode}
              onChange={(event) => setAdminPasscode(event.target.value)}
              placeholder="Enter passcode"
            />
          </label>

          <div className="admin-settings-grid">
            <label>
              Pickup window
              <input
                name="pickupWindow"
                value={adminSettings?.pickupWindow || ""}
                onChange={handleAdminSettingsChange}
              />
            </label>
            <label>
              WhatsApp number
              <input
                name="whatsAppNumber"
                value={adminSettings?.whatsAppNumber || ""}
                onChange={handleAdminSettingsChange}
              />
            </label>
            <label className="full-width">
              Webhook URL
              <input
                name="webhookUrl"
                value={adminSettings?.webhookUrl || ""}
                onChange={handleAdminSettingsChange}
                placeholder="https://your-automation.example/webhook"
              />
            </label>
          </div>

          <section className="admin-banner-section" aria-labelledby="admin-banner-heading">
            <div>
              <p className="eyebrow">Homepage</p>
              <h3 id="admin-banner-heading">Hero banners</h3>
              <p>Update each banner&apos;s copy and photo. Changes appear on the homepage after saving.</p>
            </div>
            <div className="admin-banner-list">
              {(adminSettings?.banners || []).map((banner, index) => (
                <article className="admin-banner-card" key={banner.id}>
                  <div className="admin-banner-heading">
                    <h4>Banner {index + 1}</h4>
                    <img className="admin-banner-preview" src={banner.image} alt={`Preview of banner ${index + 1}`} />
                  </div>
                  <div className="admin-banner-fields">
                    <label>
                      Eyebrow
                      <input
                        value={banner.eyebrow}
                        maxLength={100}
                        onChange={(event) => handleAdminBannerChange(banner.id, "eyebrow", event.target.value)}
                      />
                    </label>
                    <label>
                      Headline
                      <input
                        value={banner.title}
                        maxLength={180}
                        onChange={(event) => handleAdminBannerChange(banner.id, "title", event.target.value)}
                      />
                    </label>
                    <label className="full-width">
                      Description
                      <textarea
                        value={banner.copy}
                        rows="3"
                        maxLength={500}
                        onChange={(event) => handleAdminBannerChange(banner.id, "copy", event.target.value)}
                      />
                    </label>
                    <label>
                      Button text
                      <input
                        value={banner.cta}
                        maxLength={50}
                        onChange={(event) => handleAdminBannerChange(banner.id, "cta", event.target.value)}
                      />
                    </label>
                    <label className="full-width">
                      Banner photo
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        onChange={(event) => handleBannerPhotoUpload(event, banner.id)}
                        disabled={uploadingPhotoFor === banner.id}
                      />
                      <span className="admin-banner-help">JPEG, PNG, WebP, or AVIF; maximum 8 MB.</span>
                      {uploadingPhotoFor === banner.id ? <span role="status">Uploading photo...</span> : null}
                    </label>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <div className="admin-day-list">
            {adminDraft.map((day) => (
              <article className="admin-day-card" key={day.id}>
                <div className="admin-day-head">
                  <label>
                    Day label
                    <input
                      value={day.dayLabel}
                      onChange={(event) =>
                        handleAdminDayChange(day.id, "dayLabel", event.target.value)
                      }
                    />
                  </label>
                  <label>
                    Date
                    <input
                      type="date"
                      value={day.date}
                      onChange={(event) => handleAdminDayChange(day.id, "date", event.target.value)}
                    />
                  </label>
                </div>
                <label>
                  Day note
                  <input
                    value={day.note}
                    onChange={(event) => handleAdminDayChange(day.id, "note", event.target.value)}
                  />
                </label>

                <div className="admin-item-list">
                  {day.items.map((item) => (
                    <div className="admin-item-row" key={item.id}>
                      <label>
                        Dish
                        <input
                          value={item.name}
                          onChange={(event) =>
                            handleAdminItemChange(day.id, item.id, "name", event.target.value)
                          }
                        />
                      </label>
                      <label>
                        Price
                        <input
                          type="number"
                          min="0"
                          value={item.price}
                          onChange={(event) =>
                            handleAdminItemChange(day.id, item.id, "price", event.target.value)
                          }
                        />
                      </label>
                      <label className="full-width">
                        Description
                        <input
                          value={item.description}
                          onChange={(event) =>
                            handleAdminItemChange(day.id, item.id, "description", event.target.value)
                          }
                        />
                      </label>
                      <label className="full-width">
                        Photo
                        <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/avif"
                            onChange={(event) => handlePhotoUpload(event, day.id, item.id)}
                            disabled={uploadingPhotoFor === `${day.id}-${item.id}`}
                          />
                          {item.photo && (
                            <img
                              src={item.photo}
                              alt={item.name}
                              style={{ width: "60px", height: "60px", objectFit: "cover", borderRadius: "8px" }}
                            />
                          )}
                          {uploadingPhotoFor === `${day.id}-${item.id}` && <p>Uploading...</p>}
                        </div>
                      </label>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>

          {adminMessage ? <p className="status success">{adminMessage}</p> : null}
          {adminError ? <p className="status error">{adminError}</p> : null}

          <button className="primary-button" type="submit" disabled={savingAdmin}>
            {savingAdmin ? "Saving menu..." : "Save menu changes"}
          </button>
        </form>
      </section>
    );
  }

  async function handleOrderAction(order, action) {
    if (action === "delete") {
      const customerName = order.customer?.customerName || "this customer";
      if (!window.confirm(`Delete the unpaid order for ${customerName}? This cannot be undone.`)) return;
    }

    setOrdersActionError("");
    setOrdersActionMessage("");
    setOrderAction({ id: order.id, action });

    const markPaid = action === "paid";
    try {
      const data = await fetchJson("/api/orders", {
        method: markPaid ? "PATCH" : "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user?.token || ""}`,
        },
        body: JSON.stringify(markPaid ? { id: order.id, paid: true } : { id: order.id }),
      });

      setOrders((current) =>
        markPaid
          ? current.map((currentOrder) =>
              currentOrder.id === order.id ? { ...currentOrder, paid: true } : currentOrder,
            )
          : current.filter((currentOrder) => currentOrder.id !== order.id),
      );
      setOrdersActionMessage(data.message || (markPaid ? "Order marked as paid." : "Unpaid order deleted."));
    } catch (error) {
      setOrdersActionError(
        getApiErrorMessage(error, markPaid ? "Unable to update payment status." : "Unable to delete order."),
      );
    } finally {
      setOrderAction(null);
    }
  }

  function renderAdminOrdersSection() {
    return (
      <section className="admin-shell page-shell">
        <div className="section-heading">
          <p className="eyebrow">Orders</p>
          <h2>Orders received</h2>
        </div>

        <div className="admin-orders">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3>Orders</h3>
            <button
              type="button"
              className="link-button"
              onClick={async () => {
                setOrdersLoading(true);
                try {
                  const data = await fetchJson("/api/orders", {
                    headers: { Authorization: `Bearer ${user?.token || ""}` },
                  });
                  setOrders(Array.isArray(data.orders) ? data.orders : []);
                } catch (err) {
                  setOrdersError(getApiErrorMessage(err, "Unable to load orders."));
                } finally {
                  setOrdersLoading(false);
                }
              }}
            >
              Refresh
            </button>
          </div>

          {ordersLoading ? (
            <p>Loading orders...</p>
          ) : ordersError ? (
            <p className="status error">{ordersError}</p>
          ) : (
            <>
              {ordersActionMessage ? <p className="status success" role="status">{ordersActionMessage}</p> : null}
              {ordersActionError ? <p className="status error" role="alert">{ordersActionError}</p> : null}
              <h4>Today&apos;s orders</h4>
              <div
                className="orders-table-scroll"
                role="region"
                aria-label="Today's orders; scroll horizontally to see all columns"
                tabIndex={0}
              >
                <table className="orders-table orders-table-detail">
                  <thead>
                    <tr>
                      <th scope="col">Time</th>
                      <th scope="col">Customer</th>
                      <th scope="col">Phone</th>
                      <th scope="col">Items ordered</th>
                      <th scope="col">Customer note</th>
                      <th scope="col">Total</th>
                      <th scope="col">Payment status</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const todayKey = new Date().toISOString().slice(0, 10);
                      const todays = orders.filter((o) => o.createdAt && o.createdAt.slice(0, 10) === todayKey);

                      if (!todays.length) {
                        return (
                          <tr>
                            <td colSpan={8}>No orders received today.</td>
                          </tr>
                        );
                      }

                      return todays.map((o) => (
                        <tr key={o.id}>
                          <td>{new Date(o.createdAt).toLocaleTimeString("en-NP", { hour: "2-digit", minute: "2-digit" })}</td>
                          <td>{o.customer?.customerName}</td>
                          <td>{o.customer?.phone}</td>
                          <td>
                            {o.items?.length ? (
                              <ul className="order-items-list">
                                {o.items.map((item, index) => (
                                  <li key={`${item.id || item.name}-${index}`}>
                                    <span>{item.name}</span>
                                    <strong>× {item.quantity}</strong>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="order-customer-note">{o.customer?.note || "No note"}</td>
                          <td>{formatMoney(o.total)}</td>
                          <td>
                            {o.paid ? (
                              <span className="order-payment-badge is-paid">Paid</span>
                            ) : (
                              <div className="order-payment-controls">
                                <span className="order-payment-badge is-unpaid">Unpaid</span>
                                <button
                                  type="button"
                                  className="order-action-button"
                                  onClick={() => handleOrderAction(o, "paid")}
                                  disabled={Boolean(orderAction)}
                                  aria-label={`Mark ${o.customer?.customerName || "order"} as paid`}
                                >
                                  {orderAction?.id === o.id && orderAction.action === "paid" ? "Saving…" : "Mark paid"}
                                </button>
                              </div>
                            )}
                          </td>
                          <td>
                            {o.paid ? (
                              <span className="order-action-note">Paid orders are retained</span>
                            ) : (
                              <button
                                type="button"
                                className="order-action-button order-delete-button"
                                onClick={() => handleOrderAction(o, "delete")}
                                disabled={Boolean(orderAction)}
                                aria-label={`Delete unpaid order for ${o.customer?.customerName || "customer"}`}
                              >
                                {orderAction?.id === o.id && orderAction.action === "delete" ? "Deleting…" : "Delete"}
                              </button>
                            )}
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>

              <h4 style={{ marginTop: 16 }}>Daily summary</h4>
              <table className="orders-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Orders</th>
                    <th>Total earned</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    if (!orders.length) {
                      return (
                        <tr>
                          <td colSpan={3}>No orders yet.</td>
                        </tr>
                      );
                    }

                    const grouped = orders.reduce((acc, o) => {
                      const key = o.createdAt ? o.createdAt.slice(0, 10) : "unknown";
                      acc[key] = acc[key] || { count: 0, total: 0 };
                      acc[key].count += 1;
                      acc[key].total += Number(o.total || 0);
                      return acc;
                    }, {});

                    return Object.keys(grouped)
                      .sort((a, b) => b.localeCompare(a))
                      .map((dateKey) => (
                        <tr key={dateKey}>
                          <td>{formatDateLabel(dateKey)}</td>
                          <td>{grouped[dateKey].count}</td>
                          <td>{formatMoney(grouped[dateKey].total)}</td>
                        </tr>
                      ));
                  })()}
                </tbody>
              </table>
            </>
          )}
        </div>
      </section>
    );
  }

  function renderFooter() {
    return (
      <footer className="site-footer">
        <div className="footer-brand">
          <img src={footerLogo} alt="चिया भूत logo" className="footer-logo" />
          <p>Cozy Nepali-English fusion comfort for Sanepa office hours.</p>
        </div>
        <nav className="footer-links">
          <a href={routes.home}>Home</a>
          <a href={routes.menu}>Menu</a>
          <a href={routes.work}>For Work</a>
          <a href={routes.order}>Order</a>
          <a href={routes.location}>Location</a>
          <a href={routes.about}>About</a>
        </nav>
      </footer>
    );
  }

  function renderCurrentPage() {
    switch (currentRoute) {
      case routes.menu:
        return renderMenuSection();
      case routes.work:
        return renderWorkSection();
      case routes.order:
        return renderOrderSection();
      case routes.confirmation:
        return renderConfirmationSection();
      case routes.location:
        return renderLocationSection();
      case routes.about:
        return renderAboutSection();
      case routes.login:
        return renderLoginSection();
      case routes.adminOrders:
        return renderAdminOrdersSection();
      case routes.admin:
        return renderAdminSection();
      case routes.home:
      default:
        return (
          <>
            {renderHero()}
            {renderPromoGrid()}
            {renderMenuSection()}
          </>
        );
    }
  }

  if (loading) {
    return (
      <main className="app-shell loading-screen">
        <p>Loading today&apos;s lunch plan...</p>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="site-header">
        <nav className="nav-left">
          <a className="brand" href={routes.home}>
            <span className="brand-mark" aria-hidden="true">
              <img src={footerLogo} alt="चिया भूत logo" className="brand-logo" />
            </span>
            <span className="brand-text">
              <strong>चिया भूत</strong>
              <small>एक sip डर skip !</small>
            </span>
          </a>
        </nav>
        <div className="nav-right">
          <a href={routes.menu}>Our Menu</a>
          <a href={routes.work}>For Work</a>
          <a href={routes.order}>Order</a>
          <a href={routes.location}>Location</a>
          {user?.isAdmin ? <>
            <a href={routes.admin}>Admin</a>
            <a href={routes.adminOrders}>Orders</a>
          </> : null}
          {user ? (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setUser(null);
                window.location.hash = routes.home;
              }}
            >
              Logout
            </button>
          ) : (
            <a href={routes.login}>Login</a>
          )}
        </div>
      </header>

      {currentRoute !== routes.confirmation && currentRoute !== routes.adminOrders ? (
        <a className="cart-link" href={routes.order} aria-label={`Shopping cart, ${itemCount} items`}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h8.9a2 2 0 0 0 1.9-1.4L22 8H6" />
            <circle cx="10" cy="20" r="1" />
            <circle cx="18" cy="20" r="1" />
          </svg>
          <span>Cart</span>
          <span className="cart-count" aria-hidden="true">{itemCount}</span>
        </a>
      ) : null}

      {renderCurrentPage()}
      {renderFooter()}
    </main>
  );
}

export default App;
