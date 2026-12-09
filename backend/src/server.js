import "dotenv/config";
import bcrypt from "bcryptjs";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import jwt from "jsonwebtoken";
import pg from "pg";

const { Pool } = pg;
const port = Number(process.env.PORT || 3001);
const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD;
const jwtSecret = process.env.JWT_SECRET;
const localAdminEmail = "admin@dairon.local";
const localAdminPassword = "DaironLocal2026!";
const localJwtSecret = "local-only-change-this-jwt-secret-2026-please-change";

if (
  !adminEmail ||
  !adminEmail.includes("@") ||
  !adminPassword ||
  adminPassword.length < 12 ||
  Buffer.byteLength(adminPassword, "utf8") > 72 ||
  !jwtSecret ||
  Buffer.byteLength(jwtSecret, "utf8") < 32
) {
  throw new Error("Set a valid ADMIN_EMAIL, an ADMIN_PASSWORD of 12-72 bytes, and a 32-byte JWT_SECRET.");
}

if (
  process.env.NODE_ENV === "production" &&
  (adminEmail === localAdminEmail ||
    adminPassword === localAdminPassword ||
    jwtSecret === localJwtSecret)
) {
  throw new Error("Replace the local demo login and JWT secret before running in production.");
}

const adminPasswordHash = await bcrypt.hash(adminPassword, 12);
const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: true } : undefined,
});

const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)
      ) {
        callback(null, true);
        return;
      }
      callback(new Error("Origin is not allowed by CORS."));
    },
  }),
);
app.use(express.json({ limit: "32kb" }));

const seedProducts = [
  {
    name: "Noche de renos",
    description: "Algodón suave con un estampado festivo para compartir la temporada.",
    price: 24.9,
    image_url:
      "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",
    stock: 18,
  },
  {
    name: "Dulce Navidad",
    description: "Un clásico navideño, cómodo para la cena y todos los planes de diciembre.",
    price: 27.5,
    image_url:
      "https://images.unsplash.com/photo-1583743814966-8936f37f4678?auto=format&fit=crop&w=900&q=85",
    stock: 12,
  },
  {
    name: "Espíritu festivo",
    description: "Corte relajado y tela ligera para llevar el espíritu navideño a todas partes.",
    price: 22,
    image_url:
      "https://images.unsplash.com/photo-1576566588028-4147f3842f27?auto=format&fit=crop&w=900&q=85",
    stock: 21,
  },
  {
    name: "Invierno acogedor",
    description: "Una camiseta versátil para regalar, combinar y repetir durante todo el año.",
    price: 29,
    image_url:
      "https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&w=900&q=85",
    stock: 9,
  },
  {
    name: "Brindis de diciembre",
    description: "Diseño casual con el toque alegre que merece tu celebración favorita.",
    price: 25.5,
    image_url:
      "https://images.unsplash.com/photo-1618354691373-d851c5c3a990?auto=format&fit=crop&w=900&q=85",
    stock: 15,
  },
  {
    name: "Navidad en familia",
    description: "Una idea de regalo cómoda y sencilla para crear recuerdos juntos.",
    price: 26,
    image_url:
      "https://images.unsplash.com/photo-1523381210434-271e8be1f52b?auto=format&fit=crop&w=900&q=85",
    stock: 7,
  },
];

async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS products (
      id SERIAL PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      description VARCHAR(1000) NOT NULL,
      price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
      image_url TEXT NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
      category VARCHAR(80) NOT NULL DEFAULT 'Camisetas navideñas',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const { rowCount } = await pool.query("SELECT id FROM products LIMIT 1");
  if (rowCount === 0) {
    for (const product of seedProducts) {
      await pool.query(
        `INSERT INTO products (name, description, price, image_url, stock)
         VALUES ($1, $2, $3, $4, $5)`,
        [product.name, product.description, product.price, product.image_url, product.stock],
      );
    }
  }
}

function requireAdmin(req, res, next) {
  const authorization = req.get("authorization") || "";
  const [scheme, token] = authorization.split(" ");

  if (scheme !== "Bearer" || !token) {
    res.status(401).json({ error: "Inicia sesión como administrador para modificar productos." });
    return;
  }

  try {
    const payload = jwt.verify(token, jwtSecret, {
      algorithms: ["HS256"],
      audience: "noche-buena-admin",
      issuer: "noche-buena-api",
    });
    if (typeof payload === "string" || payload.role !== "admin") {
      res.status(401).json({ error: "La sesión de administrador no es válida." });
      return;
    }
    next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      res.status(401).json({ error: "La sesión venció o no es válida. Inicia sesión nuevamente." });
      return;
    }
    next(error);
  }
}

function validateProduct(req, res, next) {
  const { name, description, price, image_url: imageUrl, stock } = req.body ?? {};
  const parsedPrice =
    typeof price === "number" || (typeof price === "string" && price.trim())
      ? Number(price)
      : Number.NaN;
  const parsedStock =
    typeof stock === "number" || (typeof stock === "string" && stock.trim())
      ? Number(stock)
      : Number.NaN;

  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.trim().length > 120 ||
    typeof description !== "string" ||
    description.trim().length > 1000 ||
    !Number.isFinite(parsedPrice) ||
    parsedPrice < 0 ||
    parsedPrice > 99999999.99 ||
    !Number.isInteger(parsedStock) ||
    parsedStock < 0 ||
    parsedStock > 2147483647 ||
    typeof imageUrl !== "string" ||
    imageUrl.length > 2048 ||
    !/^https?:\/\/\S+$/i.test(imageUrl)
  ) {
    res.status(400).json({
      error: "Revisa nombre, descripción, precio, existencias y URL de imagen.",
    });
    return;
  }

  req.product = {
    name: name.trim(),
    description: description.trim(),
    price: parsedPrice,
    image_url: imageUrl,
    stock: parsedStock,
  };
  next();
}

function parseId(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    res.status(400).json({ error: "El identificador del producto no es válido." });
    return;
  }
  req.productId = id;
  next();
}

app.post("/api/auth/login", async (req, res, next) => {
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const passwordMatches =
      Buffer.byteLength(password, "utf8") <= 72 &&
      await bcrypt.compare(password, adminPasswordHash);

    if (email !== adminEmail || !passwordMatches) {
      res.status(401).json({ error: "Correo o contraseña incorrectos." });
      return;
    }

    const token = jwt.sign(
      { role: "admin" },
      jwtSecret,
      {
        algorithm: "HS256",
        audience: "noche-buena-admin",
        expiresIn: "8h",
        issuer: "noche-buena-api",
        subject: adminEmail,
      },
    );
    res.json({ token, token_type: "Bearer", expires_in: 28800 });
  } catch (error) {
    next(error);
  }
});

app.get("/api/health", async (_req, res, next) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", database: "connected" });
  } catch (error) {
    next(error);
  }
});

app.get("/api/products", async (_req, res, next) => {
  try {
    const { rows } = await pool.query("SELECT * FROM products ORDER BY id DESC");
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

app.get("/api/products/:id", parseId, async (req, res, next) => {
  try {
    const { rows } = await pool.query("SELECT * FROM products WHERE id = $1", [req.productId]);
    if (!rows[0]) {
      res.status(404).json({ error: "No encontramos ese producto." });
      return;
    }
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

app.post("/api/products", requireAdmin, validateProduct, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `INSERT INTO products (name, description, price, image_url, stock)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [
        req.product.name,
        req.product.description,
        req.product.price,
        req.product.image_url,
        req.product.stock,
      ],
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    next(error);
  }
});

app.put("/api/products/:id", requireAdmin, parseId, validateProduct, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE products
       SET name = $1, description = $2, price = $3, image_url = $4, stock = $5
       WHERE id = $6 RETURNING *`,
      [
        req.product.name,
        req.product.description,
        req.product.price,
        req.product.image_url,
        req.product.stock,
        req.productId,
      ],
    );
    if (!rows[0]) {
      res.status(404).json({ error: "No encontramos ese producto." });
      return;
    }
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

app.delete("/api/products/:id", requireAdmin, parseId, async (req, res, next) => {
  try {
    const { rowCount } = await pool.query("DELETE FROM products WHERE id = $1", [req.productId]);
    if (rowCount === 0) {
      res.status(404).json({ error: "No encontramos ese producto." });
      return;
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.get("/api/inspiration", async (_req, res, next) => {
  try {
    const response = await fetch(
      "https://dummyjson.com/products/category/mens-shirts?limit=6",
      { signal: AbortSignal.timeout(8000) },
    );
    if (!response.ok) {
      throw new Error(`DummyJSON returned HTTP ${response.status}`);
    }
    const data = await response.json();
    res.json(
      (data.products || []).map((product) => ({
        id: product.id,
        name: product.title,
        image_url: product.thumbnail,
        price: product.price,
      })),
    );
  } catch (error) {
    next(error);
  }
});

app.use((error, _req, res, _next) => {
  if (error.message === "Origin is not allowed by CORS.") {
    res.status(403).json({ error: error.message });
    return;
  }
  console.error(error);
  res.status(error.name === "AbortError" || error.name === "TimeoutError" ? 502 : 500).json({
    error: "Ocurrió un error al procesar la solicitud.",
  });
});

await initializeDatabase();
const server = app.listen(port, "0.0.0.0", () => {
  console.log(`API lista en el puerto ${port}`);
});

async function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
