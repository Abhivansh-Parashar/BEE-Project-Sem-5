import React, { useEffect, useRef, useState } from "react";

import { createRoot } from "react-dom/client";

import axios from "axios";

import { io } from "socket.io-client";

import L from "leaflet";

import "leaflet/dist/leaflet.css";

import "./styles.css";

const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const socketUrl = import.meta.env.VITE_SOCKET_URL || apiUrl.replace(/\/api\/?$/, "");

const api = axios.create({

  baseURL: apiUrl,

  withCredentials: true,

  headers: { "X-App-Role": "operations" }

});

const errorText = (error) => error.response?.data?.message

  || (error.response ? `Request failed (${error.response.status}). Please try again.` : "Cannot reach Nibble. Check that the API is running on port 5000.");

const money = (value) => `₹${Math.round(value || 0).toLocaleString("en-IN")}`;

const ownerStatuses = ["placed", "accepted", "preparing", "ready_for_pickup"];

const nextStatus = { placed: "accepted", accepted: "preparing", preparing: "ready_for_pickup" };

const riderStatuses = { ready_for_pickup: "picked_up", picked_up: "out_for_delivery", out_for_delivery: "delivered" };

const ownerStatusOptions = ["accepted", "preparing", "ready_for_pickup", "rejected"];

const allowedOwnerStatusOptions = {

  placed: ["accepted", "preparing", "ready_for_pickup", "rejected"],

  accepted: ["preparing", "ready_for_pickup"],

  preparing: ["ready_for_pickup"]

};

function DeliveryMap({ order, courier }) {

  const mapRef = React.useRef(null);

  const containerRef = React.useRef(null);

  const [tracking, setTracking] = useState(null);

  useEffect(() => {

    api.get(`/orders/${order._id}/tracking`).then(({ data }) => setTracking(data.tracking)).catch(() => setTracking(null));

  }, [order._id, order.status]);

  useEffect(() => {

    if (!containerRef.current || mapRef.current || !tracking?.route?.coordinates?.length) return undefined;

    const map = L.map(containerRef.current, { scrollWheelZoom: false }).setView([20, 0], 2);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "\© OpenStreetMap contributors" }).addTo(map);

    const points = tracking.route.coordinates.map(([lng, lat]) => [lat, lng]);

    L.polyline(points, { color: "#ff5b1f", weight: 5 }).addTo(map);

    L.marker(points[0]).addTo(map).bindPopup("Restaurant");

    L.marker(points[points.length - 1]).addTo(map).bindPopup("Customer");

    if (courier?.length === 2) L.marker([courier[1], courier[0]]).addTo(map).bindPopup("You");

    map.fitBounds(L.latLngBounds(points), { padding: [24, 24] });

    mapRef.current = map;

    setTimeout(() => map.invalidateSize(), 100);

    return () => { map.remove(); mapRef.current = null; };

  }, [tracking, courier]);

  return tracking?.route?.coordinates?.length ? <div className="driver-map" ref={containerRef} aria-label="Delivery route map" /> : <div className="driver-map-empty">Map will appear when pickup and delivery locations are available.</div>;

}

function Auth({ onUser }) {

  const [role, setRole] = useState("restaurant");

  const [mode, setMode] = useState("login");

  const [form, setForm] = useState({ name: "", email: "", password: "", phone: "" });

  const [busy, setBusy] = useState(false);

  const [error, setError] = useState("");

  const googleButton = useRef(null);

  const roleRef = useRef(role);

  const onUserRef = useRef(onUser);

  roleRef.current = role;

  onUserRef.current = onUser;

  const [googleClientId, setGoogleClientId] = useState("");

  const [googleConfigLoading, setGoogleConfigLoading] = useState(true);

  useEffect(() => {

    let cancelled = false;

    api.get("/auth/google/config")

      .then(({ data }) => {

        if (!cancelled) setGoogleClientId(data.clientId || import.meta.env.VITE_GOOGLE_CLIENT_ID || "");

      })

      .catch(() => {

        if (!cancelled) {

          setGoogleClientId(import.meta.env.VITE_GOOGLE_CLIENT_ID || "");

          if (!import.meta.env.VITE_GOOGLE_CLIENT_ID) {

            setError("Google sign-in is temporarily unavailable.");

          }

        }

      })

      .finally(() => {

        if (!cancelled) setGoogleConfigLoading(false);

      });

    return () => { cancelled = true; };

  }, []);

  useEffect(() => {

    if (!googleClientId) return undefined;

    const renderGoogle = () => {

      if (!window.google || !googleButton.current) return false;

      googleButton.current.replaceChildren();

      window.google.accounts.id.initialize({

        client_id: googleClientId,

        callback: async ({ credential }) => {

          setBusy(true);

          setError("");

          try {

            const { data } = await api.post("/auth/google", { credential, role: roleRef.current });

            onUserRef.current(data.user);

          } catch (e) { setError(errorText(e)); } finally { setBusy(false); }

        }

      });

      window.google.accounts.id.renderButton(googleButton.current, { theme: "outline", size: "large", width: 420 });

      return true;

    };

    if (renderGoogle()) return undefined;

    const timer = window.setInterval(() => { if (renderGoogle()) window.clearInterval(timer); }, 250);

    return () => window.clearInterval(timer);

  }, [googleClientId]);

  const submit = async (event) => {

    event.preventDefault(); setBusy(true); setError("");

    try {

      const payload = mode === "login"

        ? { email: form.email, password: form.password, role }

        : { ...form, phone: form.phone.trim() || undefined, role };

      const { data } = await api.post(`/auth/${mode === "login" ? "login" : "register"}`, payload);

      onUser(data.user);

    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }

  };

  return <main className="auth-page">

    <section className="auth-card">

      <div className="brand"><span>n</span> nibble <small>DRIVER</small></div>

      <p className="eyebrow">ONE CONTROL ROOM · TWO ROLES</p>

      <h1>Run your kitchen.<br /><em>Move every order.</em></h1>

      <p className="muted">Choose what you are to open the right workspace.</p>

      <div className="role-picker">

        {[["restaurant", "▦", "Restaurant owner", "Manage menu & orders"], ["partner", "⌁", "Delivery partner", "Pick up & deliver"], ["admin", "◎", "Administrator", "Review platform activity"]].map(([value, icon, label, description]) => <button key={value} className={role === value ? "selected" : ""} onClick={() => { setRole(value); if (value === "admin") setMode("login"); }}><b>{icon}</b><span>{label}</span><small>{description}</small></button>)}

      </div>

      {role === "admin" ? <p className="admin-login-label">ADMIN ACCESS · SIGN IN ONLY</p> : <div className="auth-tabs"><button className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>Sign in</button><button className={mode === "register" ? "active" : ""} onClick={() => setMode("register")}>Create account</button></div>}

      <form onSubmit={submit}>

        {mode === "register" && <input required placeholder="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}

        <input required type="email" placeholder="Work email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />

        {mode === "register" && <input required type="tel" inputMode="tel" minLength="10" maxLength="20" placeholder="Phone number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />}

        <input required minLength="8" type="password" placeholder="Password (8+ characters)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />

        {error && <div className="error">{error}</div>}

        <button className="primary" disabled={busy}>{busy ? "Opening workspace..." : mode === "login" ? "Open workspace →" : "Create workspace →"}</button>

      </form>

      {role !== "admin" && <div className="google-login" aria-busy={busy || googleConfigLoading}>

        <span>or continue with</span>

        <div ref={googleButton}>

          <button type="button" className="google-fallback" disabled={busy} onClick={() => setError(

            googleConfigLoading

              ? "Google sign-in is still loading. Please try again."

              : googleClientId

                ? "Google sign-in could not load. Check your connection and try again."

                : "Google sign-in is temporarily unavailable."

          )}>

            <span className="google-mark" aria-hidden="true">G</span>

            Continue with Google

          </button>

        </div>

      </div>}

    </section>

  </main>;

}

function Shell({ user, onLogout, children }) {

  const roleLabel = { restaurant: "Restaurant owner", partner: "Delivery partner", admin: "Administrator" }[user.role];

  return <div className="app"><header><div className="brand"><span>n</span> nibble <small>WORKSPACE</small></div><div className="user-chip"><i>{user.name?.[0]}</i><div><b>{user.name}</b><small>{roleLabel}</small></div><button onClick={onLogout}>Sign out</button></div></header>{children}</div>;

}

function Stat({ label, value, note }) { return <div className="stat"><small>{label}</small><strong>{value}</strong>{note && <span>{note}</span>}</div>; }

function OrderRow({ order, action, actionLabel }) { return <div className="order-row"><div className="order-id"><b>#{order.orderNumber}</b><small>{new Date(order.createdAt).toLocaleString()} · {order.items?.length || 0} items</small></div><div><span className={`status ${order.status}`}>{order.status.replaceAll("_", " ")}</span><small>{order.restaurantId?.name || order.address?.line1 || "Delivery order"}</small></div><strong>{money(order.amountBreakup?.grandTotal)}</strong>{action && <button className="outline" onClick={action}>{actionLabel}</button>}</div>; }

function Empty({ text }) { return <div className="empty"><b>✓</b><p>{text}</p></div>; }