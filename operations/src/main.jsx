function MenuEditor({ menu, onSaved, onMessage }) {

  const empty = { name: "", description: "", price: "", category: "", image: "", isVeg: true, isAvailable: true };

  const [form, setForm] = useState(empty);

  const [editing, setEditing] = useState(null);

  const [saving, setSaving] = useState(false);

  const setField = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const chooseImage = (event) => {

    const file = event.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/") || file.size > 1000000) {

      onMessage("Choose an image smaller than 1 MB.");

      return;

    }

    const reader = new FileReader();

    reader.onload = () => setField("image", reader.result);

    reader.readAsDataURL(file);

  };

  const edit = (item) => { setEditing(item._id); setForm({ ...item, price: item.price.toString() }); window.scrollTo({ top: 0, behavior: "smooth" }); };

  const submit = async (event) => {

    event.preventDefault(); setSaving(true);

    try {

      const payload = { ...form, price: Number(form.price) };

      if (editing) await api.patch(`/restaurants/manage/menu/${editing}`, payload);

      else await api.post("/restaurants/manage/menu", payload);

      setForm(empty); setEditing(null); await onSaved(); onMessage(editing ? "Menu item updated." : "Menu item added.");

    } catch (error) { onMessage(errorText(error)); } finally { setSaving(false); }

  };

  const remove = async (id) => {

    if (!window.confirm("Delete this menu item permanently?")) return;

    try { await api.delete(`/restaurants/manage/menu/${id}`); await onSaved(); onMessage("Menu item deleted."); } catch (error) { onMessage(errorText(error)); }

  };

  return <div className="menu-manager">

    <form className="panel menu-form" onSubmit={submit}>

      <div className="panel-head"><div><h3>{editing ? "Edit menu item" : "Add a new dish"}</h3><small>Give customers the details they need to order confidently.</small></div>{editing && <button type="button" className="text-button" onClick={() => { setEditing(null); setForm(empty); }}>Cancel edit</button>}</div>

      <div className="menu-form-grid">

        <label>Dish name<input required value={form.name} onChange={(e) => setField("name", e.target.value)} placeholder="e.g. Butter Chicken" /></label>

        <label>Category<input required value={form.category} onChange={(e) => setField("category", e.target.value)} placeholder="e.g. Main Course" /></label>

        <label>Price (₹)<input required min="0" step="1" type="number" value={form.price} onChange={(e) => setField("price", e.target.value)} placeholder="299" /></label>

        <label>Dish image<input type="url" value={form.image?.startsWith("data:") ? "" : form.image} onChange={(e) => setField("image", e.target.value)} placeholder="Paste image URL (optional)" /></label>

      </div>

      <label>Description<textarea value={form.description || ""} onChange={(e) => setField("description", e.target.value)} placeholder="Ingredients, portion size, spice level..." /></label>

      <div className="form-actions"><label className="file-button">Choose image file<input type="file" accept="image/*" onChange={chooseImage} /></label>{form.image && <img className="image-preview" src={form.image} alt="Dish preview" />}<label className="check"><input type="checkbox" checked={form.isVeg} onChange={(e) => setField("isVeg", e.target.checked)} /> Vegetarian</label><label className="check"><input type="checkbox" checked={form.isAvailable} onChange={(e) => setField("isAvailable", e.target.checked)} /> Available to order</label><button className="primary small" disabled={saving}>{saving ? "Saving..." : editing ? "Save item" : "Add item"}</button></div>

    </form>

    <div className="panel"><div className="panel-head"><h3>Your menu <small>{menu.length} items</small></h3><button onClick={onSaved}>↻ Refresh</button></div>{menu.map((item) => <div className="menu-row rich-menu-row" key={item._id}>{item.image ? <img src={item.image} alt="" /> : <span className="menu-placeholder">🍽</span>}<span className={item.isVeg ? "veg" : "nonveg"}>●</span><div><b>{item.name}</b><small>{item.category} · {money(item.price)} · {item.isAvailable ? "Visible" : "Hidden"}</small></div><button className="outline" onClick={() => edit(item)}>Edit</button><button className="danger-button" onClick={() => remove(item._id)}>Delete</button></div>)}{!menu.length && <Empty text="Your menu is empty. Add your first dish above." />}</div>

  </div>;

}

function OwnerAccount({ user, onSaved, onMessage }) {

  const [form, setForm] = useState({ name: user.name || "", phone: user.phone || "" });

  const [saving, setSaving] = useState(false);

  const submit = async (event) => {

    event.preventDefault();

    setSaving(true);

    try {

      const { data } = await api.patch("/auth/me", { name: form.name, ...(form.phone ? { phone: form.phone } : {}) });

      onSaved(data.user);

      onMessage("Account details saved.");

    } catch (error) {

      onMessage(errorText(error));

    } finally {

      setSaving(false);

    }

  };

  return <form className="panel profile-form" onSubmit={submit}>

    <div className="panel-head"><div><p className="eyebrow">ACCOUNT MANAGEMENT</p><h3>Owner profile</h3></div><button className="primary small" disabled={saving}>{saving ? "Saving..." : "Save details"}</button></div>

    <label>Full name<input required minLength="2" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>

    <label>Email address<input value={user.email} disabled /></label>

    <label>Phone number<input required type="tel" inputMode="tel" minLength="10" maxLength="20" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>

    <p className="muted">Your email is used for sign-in and cannot be changed here.</p>

  </form>;

}

function OwnerApp({ user, onUser }) {

  const [tab, setTab] = useState("overview");

  const [restaurant, setRestaurant] = useState(null);

  const [menu, setMenu] = useState([]);

  const [orders, setOrders] = useState([]);

  const [analytics, setAnalytics] = useState(null);

  const [message, setMessage] = useState("");

  const load = async () => {

    try {

      const [r, m, o, a] = await Promise.all([api.get("/restaurants/manage"), api.get("/restaurants/manage/menu"), api.get("/orders"), api.get("/restaurants/manage/analytics")]);

      setRestaurant(r.data.restaurant); setMenu(m.data.menu); setOrders(o.data.orders); setAnalytics(a.data);

    } catch (e) { setMessage(errorText(e)); }

  };

  useEffect(() => { load(); }, []);

  useEffect(() => {

    if (!restaurant?._id) return undefined;

    const socket = io(socketUrl, {

      withCredentials: true,

      auth: { appRole: "operations" }

    });

    socket.on("connect", () => {

      socket.emit("restaurant:join", restaurant._id);

    });

    socket.on("order:created", () => {

      load();

      setMessage("New order received!");

    });

    socket.on("order:status", () => load());

    socket.on("order:assigned", () => load());

    return () => socket.disconnect();

  }, [restaurant?._id]);

  const updateOrder = async (id, status) => { try { await api.patch(`/orders/${id}/status`, { status }); await load(); setMessage("Order status updated."); } catch (e) { setMessage(errorText(e)); } };

  const saveRestaurant = async (event) => {

    event.preventDefault();

    const data = Object.fromEntries(new FormData(event.currentTarget));

    try {

      const r = await api.patch("/restaurants/manage", {

        ...data,

        location: { type: "Point", coordinates: [Number(data.longitude), Number(data.latitude)] },

        isOpen: data.isOpen === "on",

        prepTimeMins: Number(data.prepTimeMins),

        deliveryFee: Number(data.deliveryFee),

        cuisines: data.cuisines.split(",").map((x) => x.trim()).filter(Boolean)

      });

      setRestaurant(r.data.restaurant);

      setMessage("Restaurant profile saved");

    } catch (e) { setMessage(errorText(e)); }

  };

  const toggleMenu = async (item) => { try { await api.patch(`/restaurants/manage/menu/${item._id}`, { isAvailable: !item.isAvailable }); await load(); } catch (e) { setMessage(errorText(e)); } };

  const liveOrders = orders.filter((o) => !["delivered", "cancelled", "rejected"].includes(o.status));

  return <div className="workspace">

    <aside><p className="side-label">WORKSPACE</p>{[["overview", "◈", "Overview"], ["orders", "◷", "Orders"], ["menu", "◇", "Menu"], ["restaurant", "⌂", "Restaurant"], ["account", "◎", "Account"]].map(([id, icon, label]) => <button key={id} className={tab === id ? "current" : ""} onClick={() => setTab(id)}><b>{icon}</b>{label}{id === "orders" && liveOrders.length > 0 && <i>{liveOrders.length}</i>}</button>)}</aside>

    <section className="content"><div className="page-title"><div><p className="eyebrow">GOOD MORNING, {restaurant?.name?.toUpperCase() || "OWNER"}</p><h2>{tab === "overview" ? "Your restaurant, at a glance." : tab[0].toUpperCase() + tab.slice(1)}</h2></div><span className={restaurant?.isOpen ? "open-pill" : "closed-pill"}>{restaurant?.isOpen ? "● Open now" : "● Closed"}</span></div>

      {message && <div className="notice">{message}<button onClick={() => setMessage("")}>×</button></div>}

      {tab === "overview" && <><div className="stats"><Stat label="30-DAY REVENUE" value={money(analytics?.summary?.revenue)} note="Across all orders" /><Stat label="TOTAL ORDERS" value={analytics?.summary?.orders || 0} note="Last 30 days" /><Stat label="AVG. ORDER VALUE" value={money(analytics?.summary?.averageOrder)} note="Per successful order" /><Stat label="LIVE ORDERS" value={liveOrders.length} note="Needs attention now" /></div><div className="grid-two"><div className="panel"><div className="panel-head"><h3>Orders needing attention</h3><button onClick={() => setTab("orders")}>View all →</button></div>{liveOrders.slice(0, 5).map((o) => <OwnerOrderRow key={o._id} order={o} onStatusChange={updateOrder} />)}{!liveOrders.length && <Empty text="No live orders. You’re all caught up." />}</div><div className="panel accent-panel"><p className="eyebrow">THIS MONTH</p><h3>Keep the momentum.</h3><div className="big-number">{money(analytics?.summary?.revenue)}</div><p className="muted">Revenue from the last 30 days. Fast prep and accurate menus keep customers coming back.</p></div></div></>}

      {tab === "orders" && <div className="panel"><div className="panel-head"><h3>Order queue <small>{orders.length} total</small></h3><button onClick={load}>↻ Refresh</button></div>{orders.map((o) => <OwnerOrderRow key={o._id} order={o} onStatusChange={updateOrder} />)}{!orders.length && <Empty text="Orders will appear here as customers check out." />}</div>}

      {tab === "menu" && <MenuEditor menu={menu} onSaved={load} onMessage={setMessage} />}

      {tab === "restaurant" && restaurant && <form className="panel profile-form" onSubmit={saveRestaurant}><div className="panel-head"><h3>Restaurant profile</h3><button className="primary small">Save changes</button></div><label>Name<input name="name" defaultValue={restaurant.name} required /></label><label>Address<input name="address" defaultValue={restaurant.address} required /></label><label>Cover image URL<input name="coverImage" defaultValue={restaurant.coverImage} placeholder="https://..." /></label>{restaurant.coverImage && <img className="cover-preview" src={restaurant.coverImage} alt="Restaurant cover preview" />}<label>Description<textarea name="description" defaultValue={restaurant.description} /></label><label>Cuisines <small>comma separated</small><input name="cuisines" defaultValue={restaurant.cuisines?.join(", ")} /></label><div className="form-grid"><label>Longitude<input name="longitude" type="number" min="-180" max="180" step="any" defaultValue={restaurant.location?.coordinates?.[0] ?? 0} required /></label><label>Latitude<input name="latitude" type="number" min="-90" max="90" step="any" defaultValue={restaurant.location?.coordinates?.[1] ?? 0} required /></label></div><div className="form-grid"><label>Prep time (mins)<input name="prepTimeMins" type="number" defaultValue={restaurant.prepTimeMins} /></label><label>Delivery fee<input name="deliveryFee" type="number" defaultValue={restaurant.deliveryFee} /></label></div><label className="check"><input name="isOpen" type="checkbox" defaultChecked={restaurant.isOpen} /> Accepting orders</label></form>}

      {tab === "account" && <OwnerAccount user={user} onSaved={onUser} onMessage={setMessage} />}

    </section>

  </div>;

}

function OwnerOrderRow({ order, onStatusChange }) {

  const allowed = allowedOwnerStatusOptions[order.status] || [];

  return <div className="order-row"><div className="order-id"><b>#{order.orderNumber}</b><small>{new Date(order.createdAt).toLocaleString()} · {order.items?.length || 0} items</small></div><div><span className={`status ${order.status}`}>{order.status.replaceAll("_", " ")}</span><small>{order.address?.line1 || "Customer delivery"}</small>{order.customerId?.phone && <a className="customer-phone" href={`tel:${order.customerId.phone}`}>Call customer · {order.customerId.phone}</a>}</div><strong>{money(order.amountBreakup?.grandTotal)}</strong>{allowed.length > 0 && <select className="status-select" aria-label={`Change status for order ${order.orderNumber}`} value="" onChange={(event) => event.target.value && onStatusChange(order._id, event.target.value)}><option value="">Change status</option>{ownerStatusOptions.map((status) => <option value={status} key={status} disabled={!allowed.includes(status)}>{status.replaceAll("_", " ")}</option>)}</select>}</div>;

}