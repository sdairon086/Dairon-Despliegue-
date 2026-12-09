import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Gift,
  Heart,
  LoaderCircle,
  LockKeyhole,
  Menu,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

type Product = {
  id: number;
  name: string;
  description: string;
  price: string | number;
  image_url: string;
  stock: number;
  category: string;
};

type Inspiration = {
  id: number;
  name: string;
  image_url: string;
  price: number;
};

type ProductForm = {
  name: string;
  description: string;
  price: string;
  image_url: string;
  stock: string;
};

const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:3001").replace(/\/$/, "");
const emptyForm: ProductForm = {
  name: "",
  description: "",
  price: "",
  image_url: "",
  stock: "0",
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, init);
  } catch {
    throw new Error("No pudimos conectar con la API. Revisa que el backend esté disponible.");
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || `La solicitud falló (${response.status}).`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [inspiration, setInspiration] = useState<Inspiration[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState("");
  const [inspirationError, setInspirationError] = useState("");
  const [query, setQuery] = useState("");
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminKey, setAdminKey] = useState("");
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  async function loadProducts() {
    setLoading(true);
    try {
      const data = await request<Product[]>("/api/products");
      setProducts(data);
      setApiError("");
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "No se pudieron cargar los productos.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadProducts();
    request<Inspiration[]>("/api/inspiration")
      .then(setInspiration)
      .catch((error: unknown) => {
        setInspirationError(
          error instanceof Error ? error.message : "No se pudo cargar el catálogo de inspiración.",
        );
      });
  }, []);

  const filteredProducts = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("es");
    if (!normalizedQuery) return products;
    return products.filter((product) =>
      `${product.name} ${product.description}`.toLocaleLowerCase("es").includes(normalizedQuery),
    );
  }, [products, query]);

  function updateForm(field: keyof ProductForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function editProduct(product: Product) {
    setEditingId(product.id);
    setForm({
      name: product.name,
      description: product.description,
      price: String(product.price),
      image_url: product.image_url,
      stock: String(product.stock),
    });
    document.getElementById("admin")?.scrollIntoView({ behavior: "smooth" });
  }

  function clearForm() {
    setForm(emptyForm);
    setEditingId(null);
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setNotice("");
    try {
      const product = {
        ...form,
        price: Number(form.price),
        stock: Number(form.stock),
      };
      const updated = await request<Product>(
        editingId ? `/api/products/${editingId}` : "/api/products",
        {
          method: editingId ? "PUT" : "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${adminKey}`,
          },
          body: JSON.stringify(product),
        },
      );
      setProducts((current) =>
        editingId ? current.map((item) => (item.id === editingId ? updated : item)) : [updated, ...current],
      );
      setNotice(editingId ? "Producto actualizado." : "Producto registrado.");
      clearForm();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo guardar el producto.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteProduct(product: Product) {
    if (!window.confirm(`¿Eliminar "${product.name}" de la tienda?`)) return;
    setNotice("");
    try {
      await request<void>(`/api/products/${product.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminKey}` },
      });
      setProducts((current) => current.filter((item) => item.id !== product.id));
      setNotice("Producto eliminado.");
      if (editingId === product.id) clearForm();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo eliminar el producto.");
    }
  }

  const formatter = new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  });

  return (
    <>
      <div className="announcement">
        <Sparkles size={14} aria-hidden="true" />
        <span>El regalo más alegre de la temporada</span>
        <span className="announcement-divider">·</span>
        <span>Envíos a todo el país</span>
      </div>

      <header className="site-header">
        <a className="brand" href="#" aria-label="Noche Buena, inicio">
          <span className="brand-mark"><Gift size={19} strokeWidth={1.8} /></span>
          <span>NOCHE <b>BUENA</b><small>CAMISETAS PARA CELEBRAR</small></span>
        </a>
        <nav className="main-nav" aria-label="Navegación principal">
          <a href="#coleccion">La colección</a>
          <a href="#inspiracion">Inspiración</a>
          <button className="nav-admin" onClick={() => setAdminOpen((open) => !open)}>
            <LockKeyhole size={15} /> Administración <ChevronDown size={14} />
          </button>
        </nav>
        <a className="header-cta" href="#coleccion">
          Encuentra la tuya <ArrowRight size={16} />
        </a>
        <button className="mobile-menu" onClick={() => setAdminOpen((open) => !open)} aria-label="Abrir administración">
          <Menu size={21} />
        </button>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> COLECCIÓN DE TEMPORADA · 2026</div>
            <h1>Un poco más<br />de <em>Navidad</em><br />para llevar.</h1>
            <p className="hero-description">
              Diseños hechos para regalar, compartir y guardar en cada foto familiar.
              Esta temporada, celebremos juntos.
            </p>
            <a className="button button-dark" href="#coleccion">
              Descubre la colección <ArrowDown size={16} />
            </a>
            <div className="hero-note">
              <span className="avatar-stack" aria-hidden="true"><i>J</i><i>M</i><i>A</i></span>
              <span>Hechas para compartir <b>momentos felices</b></span>
            </div>
          </div>
          <div className="hero-art">
            <div className="hero-image" role="img" aria-label="Colección de camisetas para Navidad" />
            <div className="hero-sticker"><span>HECHO CON</span><Heart size={16} fill="currentColor" /><span>ESPÍRITU</span></div>
            <div className="hero-caption"><span>01 / 06</span><span>LA TEMPORADA SE VISTE DE ALEGRÍA</span></div>
            <span className="hero-sparkle sparkle-one">✳</span>
            <span className="hero-sparkle sparkle-two">✳</span>
          </div>
          <div className="hero-vertical">UNA TEMPORADA PARA RECORDAR</div>
        </section>

        <section className="benefits" aria-label="Beneficios">
          <div><span className="benefit-icon"><Gift size={18} /></span><span><b>Regalos con intención</b><small>Para quienes hacen especial tu Navidad</small></span></div>
          <div><span className="benefit-icon"><Heart size={18} /></span><span><b>Suaves para compartir</b><small>Comodidad para todas tus celebraciones</small></span></div>
          <div><span className="benefit-icon"><ShieldCheck size={18} /></span><span><b>Compra con confianza</b><small>Atención cercana en cada pedido</small></span></div>
        </section>

        <section className="collection section-wrap" id="coleccion">
          <div className="section-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> NUESTRA SELECCIÓN</div>
              <h2>Pequeños detalles,<br /><em>grandes recuerdos.</em></h2>
            </div>
            <p>Un diseño para cada plan, cada persona y cada recuerdo que está por nacer.</p>
          </div>

          <div className="collection-toolbar">
            <div className="result-count">{products.length} diseños <span>·</span> colección navideña</div>
            <label className="search-box">
              <span className="sr-only">Buscar productos</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar un diseño..." />
              <span className="search-icon">⌕</span>
            </label>
          </div>

          {apiError && (
            <div className="error-banner" role="alert">
              <span>{apiError}</span>
              <button onClick={() => void loadProducts()}><RefreshCw size={15} /> Reintentar</button>
            </div>
          )}

          {loading ? (
            <div className="loading-state"><LoaderCircle className="spin" /> Cargando la colección...</div>
          ) : !apiError && filteredProducts.length === 0 ? (
            <div className="empty-state">No encontramos diseños para “{query}”. Prueba con otra búsqueda.</div>
          ) : (
            <div className="product-grid">
              {filteredProducts.map((product, index) => (
                <article className="product-card" key={product.id}>
                  <div className="product-image-wrap">
                    <img src={product.image_url} alt={product.name} loading={index > 2 ? "lazy" : "eager"} />
                    <span className="product-label">{index === 0 ? "FAVORITO DE LA TEMPORADA" : "EDICIÓN NAVIDEÑA"}</span>
                    <button className="heart-button" aria-label={`Guardar ${product.name}`} onClick={() => setNotice("¡Qué buen gusto! Guárdala en tu lista de favoritos.")}>
                      <Heart size={17} />
                    </button>
                    {product.stock === 0 && <span className="sold-out">AGOTADA</span>}
                    <a className="quick-view" href="#admin" onClick={() => setNotice(`¿Te interesa ${product.name}? Escríbenos para conocer tallas y disponibilidad.`)}>
                      Consultar disponibilidad <ArrowUpRight size={15} />
                    </a>
                  </div>
                  <div className="product-details">
                    <div className="product-title-row"><h3>{product.name}</h3><span>{formatter.format(Number(product.price))}</span></div>
                    <p>{product.description}</p>
                    <div className="product-meta"><span>CAMISETA · UNISEX</span><span>{product.stock > 0 ? `${product.stock} disponibles` : "Sin existencias"}</span></div>
                  </div>
                </article>
              ))}
            </div>
          )}
          <div className="collection-bottom">
            <span>DISEÑADO PARA VIVIR Y REGALAR</span>
            <a href="#inspiracion">Encuentra tu inspiración <ArrowRight size={15} /></a>
          </div>
        </section>

        <section className="story">
          <div className="story-image" role="img" aria-label="Una camiseta especial para compartir en familia" />
          <div className="story-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> LA ALEGRÍA ESTÁ EN LOS DETALLES</div>
            <h2>Lo bonito de<br />la Navidad es<br /><em>compartirla.</em></h2>
            <p>Una camiseta puede ser el comienzo de una tradición, la sorpresa bajo el árbol o ese detalle que hace reír a todos en la foto.</p>
            <a href="#coleccion" className="text-link">Encuentra un regalo especial <ArrowRight size={16} /></a>
            <span className="story-decoration">✳</span>
          </div>
        </section>

        <section className="inspiration section-wrap" id="inspiracion">
          <div className="inspiration-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> MÁS IDEAS PARA VESTIR</div>
              <h2>Un mundo de <em>camisetas.</em></h2>
            </div>
            <p>Explora referencias de camisetas traídas en vivo desde DummyJSON.</p>
          </div>
          {inspirationError ? (
            <div className="inspiration-error">{inspirationError}</div>
          ) : inspiration.length === 0 ? (
            <div className="loading-state"><LoaderCircle className="spin" /> Buscando inspiración...</div>
          ) : (
            <div className="inspiration-grid">
              {inspiration.slice(0, 4).map((item) => (
                <a className="inspiration-card" key={item.id} href="https://dummyjson.com/products/category/mens-shirts" target="_blank" rel="noreferrer">
                  <div className="inspiration-image"><img src={item.image_url} alt={item.name} loading="lazy" /></div>
                  <span>{item.name}<ArrowUpRight size={14} /></span>
                </a>
              ))}
            </div>
          )}
          <div className="api-source"><span className="api-dot" /> Imágenes de referencia servidas por DummyJSON <a href="https://dummyjson.com/products/category/mens-shirts" target="_blank" rel="noreferrer">Ver API <ArrowUpRight size={13} /></a></div>
        </section>

        <section className="closing-banner">
          <div className="closing-star">✳</div>
          <p>LOS MEJORES RECUERDOS NO VIENEN ENVUELTOS.</p>
          <h2>Pero pueden venir<br /><em>con una camiseta.</em></h2>
          <a href="#coleccion" className="button button-light">Elige tu favorita <ArrowRight size={16} /></a>
        </section>

        <section className={`admin-section section-wrap ${adminOpen ? "is-open" : ""}`} id="admin">
          <button className="admin-toggle" onClick={() => setAdminOpen((open) => !open)} aria-expanded={adminOpen}>
            <span><LockKeyhole size={17} /> PANEL DE ADMINISTRACIÓN <small>CRUD de productos</small></span>
            <span className="admin-toggle-right">{adminOpen ? "Cerrar panel" : "Gestionar productos"} <ChevronDown size={16} /></span>
          </button>
          {adminOpen && (
            <div className="admin-content">
              <div className="admin-intro">
                <div><div className="eyebrow"><span className="eyebrow-line" /> GESTIÓN DE CATÁLOGO</div><h2>Tu tienda,<br /><em>siempre al día.</em></h2></div>
                <p>Los cambios se guardan en la base de datos PostgreSQL del backend. La clave solo se mantiene en esta sesión del navegador.</p>
              </div>
              <label className="admin-key">
                <LockKeyhole size={16} />
                <input
                  type="password"
                  placeholder="Clave de administrador (ADMIN_API_KEY)"
                  value={adminKey}
                  onChange={(event) => setAdminKey(event.target.value)}
                  autoComplete="new-password"
                />
                <span>NO SE GUARDA</span>
              </label>
              {notice && <div className={notice.toLowerCase().includes("no se pudo") || notice.toLowerCase().includes("válida") || notice.toLowerCase().includes("ingresa") ? "notice error-notice" : "notice"} role="status">{notice}<button onClick={() => setNotice("")} aria-label="Cerrar aviso"><X size={15} /></button></div>}
              <div className="admin-layout">
                <form className="product-form" onSubmit={saveProduct}>
                  <div className="form-heading"><h3>{editingId ? "Editar diseño" : "Registrar un diseño"}</h3><span>{editingId ? `PRODUCTO #${editingId}` : "NUEVO PRODUCTO"}</span></div>
                  <label>Nombre del diseño<input required maxLength={120} value={form.name} onChange={(event) => updateForm("name", event.target.value)} placeholder="Ej. Navidad en familia" /></label>
                  <label>Descripción<textarea maxLength={1000} rows={3} value={form.description} onChange={(event) => updateForm("description", event.target.value)} placeholder="Cuenta qué hace especial este diseño" /></label>
                  <div className="form-row">
                    <label>Precio (USD)<input required type="number" min="0" step="0.01" value={form.price} onChange={(event) => updateForm("price", event.target.value)} placeholder="24.90" /></label>
                    <label>Existencias<input required type="number" min="0" step="1" value={form.stock} onChange={(event) => updateForm("stock", event.target.value)} /></label>
                  </div>
                  <label>URL de imagen<input required type="url" value={form.image_url} onChange={(event) => updateForm("image_url", event.target.value)} placeholder="https://..." /></label>
                  <div className="form-actions">
                    <button className="button button-dark" type="submit" disabled={saving || !adminKey}>
                      {saving ? <LoaderCircle className="spin" size={16} /> : editingId ? <Check size={16} /> : <Plus size={16} />}
                      {saving ? "Guardando..." : editingId ? "Guardar cambios" : "Registrar producto"}
                    </button>
                    {editingId && <button className="cancel-button" type="button" onClick={clearForm}>Cancelar</button>}
                  </div>
                  {!adminKey && <p className="form-help">Ingresa la clave para habilitar las operaciones de escritura.</p>}
                </form>

                <div className="admin-products">
                  <div className="form-heading"><h3>Productos registrados</h3><span>{products.length} EN TOTAL</span></div>
                  <div className="admin-list">
                    {products.map((product) => (
                      <div className="admin-product" key={product.id}>
                        <img src={product.image_url} alt="" />
                        <div className="admin-product-info"><b>{product.name}</b><span>#{product.id} · {formatter.format(Number(product.price))} · {product.stock} uds.</span></div>
                        <button className="icon-action" onClick={() => editProduct(product)} aria-label={`Editar ${product.name}`} title="Editar"><Pencil size={15} /></button>
                        <button className="icon-action delete-action" onClick={() => void deleteProduct(product)} disabled={!adminKey} aria-label={`Eliminar ${product.name}`} title="Eliminar"><Trash2 size={15} /></button>
                      </div>
                    ))}
                    {products.length === 0 && !loading && <p className="empty-admin">Aún no hay productos registrados.</p>}
                  </div>
                  <div className="api-methods">
                    <span>API REST <code>{API_URL}</code></span>
                    <div><b className="method get">GET</b> Consultar productos</div>
                    <div><b className="method post">POST</b> Registrar producto</div>
                    <div><b className="method put">PUT</b> Actualizar producto</div>
                    <div><b className="method delete">DELETE</b> Eliminar producto</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </main>

      <footer className="site-footer">
        <a className="brand footer-brand" href="#"><span className="brand-mark"><Gift size={18} /></span><span>NOCHE <b>BUENA</b><small>CAMISETAS PARA CELEBRAR</small></span></a>
        <span>HECHO PARA COMPARTIR · © 2026 NOCHE BUENA</span>
        <a href="#coleccion">Volver arriba ↑</a>
      </footer>

      <div className="sr-only" aria-live="polite">{notice}</div>
    </>
  );
}

export default App;
