import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const backendDirectory = fileURLToPath(new URL("..", import.meta.url));
const databaseUrl = process.env.TEST_DATABASE_URL;
const adminEmail = "admin@example.test";
const adminPassword = "Integration-Dairon-Password-2026";
const jwtSecret = "integration-tests-jwt-secret-value-32chars";
const runId = `${Date.now()}-${process.pid}`;
const newProduct = {
  name: `Integration tee ${runId}`,
  description: "Created by the API integration test suite.",
  price: 18.75,
  image_url: "https://example.com/integration-shirt.jpg",
  stock: 5,
};

let apiProcess;
let apiUrl;
let existingProductId;
let createdProductId;
let adminToken;
let startupLogs = "";

async function getAvailablePort() {
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", resolve);
  });
  const { port } = listener.address();
  await new Promise((resolve, reject) => {
    listener.close((error) => (error ? reject(error) : resolve()));
  });
  return port;
}

async function waitForApi() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (apiProcess.exitCode !== null) {
      throw new Error(`API exited during startup.\n${startupLogs}`);
    }

    try {
      const response = await fetch(`${apiUrl}/api/health`, {
        signal: AbortSignal.timeout(1000),
      });
      if (response.ok) return;
    } catch {
      await delay(250);
    }
  }

  apiProcess.kill("SIGTERM");
  throw new Error(`API did not become healthy in time.\n${startupLogs}`);
}

async function request(path, options) {
  return fetch(`${apiUrl}${path}`, options);
}

function adminHeaders() {
  return {
    Authorization: `Bearer ${adminToken}`,
    "Content-Type": "application/json",
  };
}

before(async () => {
  if (!databaseUrl) {
    throw new Error("Set TEST_DATABASE_URL to a disposable PostgreSQL test database.");
  }

  const port = await getAvailablePort();
  apiUrl = `http://127.0.0.1:${port}`;
  apiProcess = spawn(process.execPath, ["src/server.js"], {
    cwd: backendDirectory,
    env: {
      ...process.env,
      ADMIN_EMAIL: adminEmail,
      ADMIN_PASSWORD: adminPassword,
      CORS_ORIGIN: "http://localhost:5173",
      DATABASE_URL: databaseUrl,
      JWT_SECRET: jwtSecret,
      PORT: String(port),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  apiProcess.stdout.setEncoding("utf8");
  apiProcess.stderr.setEncoding("utf8");
  apiProcess.stdout.on("data", (chunk) => {
    startupLogs += chunk;
  });
  apiProcess.stderr.on("data", (chunk) => {
    startupLogs += chunk;
  });

  await waitForApi();
});

after(async () => {
  if (!apiProcess || apiProcess.exitCode !== null) return;

  const exited = once(apiProcess, "exit");
  apiProcess.kill("SIGTERM");
  await Promise.race([exited, delay(5000)]);

  if (apiProcess.exitCode === null) {
    apiProcess.kill("SIGKILL");
    await exited;
  }
});

test("1. health endpoint confirms the database connection", async () => {
  const response = await request("/api/health");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok", database: "connected" });
});

test("2. product collection returns seeded products with required fields", async () => {
  const response = await request("/api/products");
  assert.equal(response.status, 200);
  const products = await response.json();
  assert.ok(products.length >= 1);
  assert.ok(products.every((product) => (
    Number.isInteger(product.id) &&
    typeof product.name === "string" &&
    typeof product.description === "string" &&
    Number.isFinite(Number(product.price)) &&
    typeof product.image_url === "string" &&
    Number.isInteger(product.stock)
  )));
  existingProductId = products[0].id;
});

test("3. product detail returns a product from the collection", async () => {
  const response = await request(`/api/products/${existingProductId}`);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).id, existingProductId);
});

test("4. missing product detail returns 404", async () => {
  const response = await request("/api/products/2147483647");
  assert.equal(response.status, 404);
});

test("5. login rejects an incorrect administrator password", async () => {
  const response = await request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: adminEmail, password: "wrong-password" }),
  });
  assert.equal(response.status, 401);
});

test("6. login returns a signed administrator token", async () => {
  const response = await request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  assert.equal(response.status, 200);
  const session = await response.json();
  assert.equal(session.token_type, "Bearer");
  assert.equal(session.expires_in, 28800);
  assert.equal(typeof session.token, "string");
  adminToken = session.token;
});

test("7. product creation without a login token returns 401", async () => {
  const response = await request("/api/products", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(newProduct),
  });
  assert.equal(response.status, 401);
});

test("8. product creation rejects an invalid price", async () => {
  const response = await request("/api/products", {
    method: "POST",
    headers: adminHeaders(),
    body: JSON.stringify({ ...newProduct, price: -1 }),
  });
  assert.equal(response.status, 400);
});

test("9. product create and update require and accept the login token", async () => {
  const response = await request("/api/products", {
    method: "POST",
    headers: adminHeaders(),
    body: JSON.stringify(newProduct),
  });
  assert.equal(response.status, 201);
  const product = await response.json();
  assert.equal(product.name, newProduct.name);
  assert.equal(Number(product.price), newProduct.price);
  assert.equal(product.stock, newProduct.stock);
  createdProductId = product.id;

  const unauthorizedUpdate = await request(`/api/products/${createdProductId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(newProduct),
  });
  assert.equal(unauthorizedUpdate.status, 401);

  const updatedProduct = {
    ...newProduct,
    name: `Updated integration tee ${runId}`,
    price: 21.5,
    stock: 8,
  };
  const updateResponse = await request(`/api/products/${createdProductId}`, {
    method: "PUT",
    headers: adminHeaders(),
    body: JSON.stringify(updatedProduct),
  });
  assert.equal(updateResponse.status, 200);
  const updated = await updateResponse.json();
  assert.equal(updated.name, updatedProduct.name);
  assert.equal(Number(updated.price), updatedProduct.price);
  assert.equal(updated.stock, updatedProduct.stock);
});

test("10. product deletion removes the record", async () => {
  const response = await request(`/api/products/${createdProductId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(response.status, 204);

  const detailResponse = await request(`/api/products/${createdProductId}`);
  assert.equal(detailResponse.status, 404);
});
