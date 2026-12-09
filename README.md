# Noche Buena — tienda de camisetas navideñas

Proyecto listo para ejecutar localmente con Docker y desplegar por separado: frontend React/Vite en Vercel y API Node/Express con PostgreSQL en AWS. La tienda consulta el inventario real de la API; el panel de administración crea, actualiza y elimina productos.

## Probar con Docker

Necesitas Docker Desktop con Docker Compose habilitado. Desde esta carpeta ejecuta:

```powershell
docker compose up --build
```

- Tienda: http://localhost:8080
- API: http://localhost:3001/api/products
- Salud del backend y conexión a base de datos: http://localhost:3001/api/health
- Admin local: al abrir **Administración**, usa la clave `local-only-change-this-admin-key-2026`.

La clave predeterminada es únicamente para desarrollo local. Antes de desplegar, configura una clave aleatoria de al menos 24 caracteres en `ADMIN_API_KEY`. Por ejemplo, en PowerShell:

```powershell
$env:ADMIN_API_KEY = "reemplaza-por-una-clave-aleatoria-larga"
docker compose up --build
```

Los productos de ejemplo se insertan automáticamente la primera vez y quedan guardados en el volumen de PostgreSQL `navidad-db`.

## CRUD y API REST

| Operación | Método y ruta | Acceso |
| --- | --- | --- |
| Listar camisetas | `GET /api/products` | Público |
| Consultar una camiseta | `GET /api/products/:id` | Público |
| Registrar una camiseta | `POST /api/products` | Bearer admin |
| Actualizar una camiseta | `PUT /api/products/:id` | Bearer admin |
| Eliminar una camiseta | `DELETE /api/products/:id` | Bearer admin |
| Inspiración de imágenes | `GET /api/inspiration` | Público |

El panel visual muestra estos métodos y rutas. Para las operaciones de escritura envía `Authorization: Bearer <ADMIN_API_KEY>`. La clave se escribe en el panel para esta sesión y no se incluye en el JavaScript público de Vercel. El backend valida los datos y la clave; CORS permite dominios `*.vercel.app` y los dominios locales.

Los productos iniciales usan fotografías de referencia de Unsplash. La sección **Inspiración** consulta `https://dummyjson.com/products/category/mens-shirts?limit=6` desde el backend y muestra imágenes de camisetas; sus resultados son referencias visuales y no se agregan automáticamente al inventario. Puedes copiar una URL de imagen y pegarla al registrar o editar un producto.

## Integración continua en GitHub Actions

El workflow `.github/workflows/ci.yml` se ejecuta en cada push a `main` y en cada pull request hacia `main`. Instala las dependencias, compila el frontend, comprueba la sintaxis de la API, valida Docker Compose y construye las imágenes del backend y el frontend. Los resultados aparecen en la pestaña **Actions** del repositorio. Este workflow valida y construye; no despliega a AWS.

## Despliegue

### 1. Backend y base de datos en AWS

Arquitectura sugerida: imagen Docker en **Amazon ECR**, API en **AWS App Runner** y base persistente **Amazon RDS for PostgreSQL**. Configura RDS en una red privada y un VPC connector de App Runner con acceso desde la API; no expongas PostgreSQL a todo Internet.

Variables de entorno del servicio de API:

```text
PORT=3001
DATABASE_URL=postgres://USUARIO:CLAVE@HOST_RDS:5432/navidad
ADMIN_API_KEY=<secreto aleatorio de al menos 24 caracteres>
CORS_ORIGIN=https://TU-TIENDA.vercel.app
DB_SSL=true
```

Guarda `DATABASE_URL` y `ADMIN_API_KEY` como secretos de AWS, no en Git ni en el frontend. Configura el health check de App Runner como `/api/health`. El servicio debe escuchar en el puerto `3001`. La configuración de red de App Runner debe permitirle conectarse al puerto `5432` de RDS.

Para preparar la imagen en AWS, crea un repositorio ECR y publica la carpeta `backend` como imagen Docker. El flujo de publicación requiere una identidad de AWS con permisos para ECR; usa un rol de IAM o AWS CloudShell con inicio de sesión de AWS, nunca pegues claves de AWS en el código o en esta conversación. La URL HTTPS asignada a App Runner será la URL de la API.

### 2. Frontend en Vercel

1. Sube este proyecto a un repositorio Git y conéctalo a Vercel.
2. Selecciona `frontend` como **Root Directory**. Vercel detectará Vite; el comando de compilación es `npm run build` y la carpeta de salida `dist`.
3. En **Settings → Environment Variables**, agrega `VITE_API_URL` con la URL HTTPS de la API de App Runner, sin `/` al final.
4. Vuelve a desplegar para que la URL de API quede incluida en el build.
5. Si asignas un dominio propio a la tienda, agrega su origen a `CORS_ORIGIN` en el backend y despliega nuevamente la API.

## Qué necesito de AWS para acompañarte con el despliegue

No me envíes contraseñas, access keys, tokens ni credenciales. Para definir los pasos exactos basta con que me indiques:

1. La región AWS donde quieres alojar el backend y la base de datos (por ejemplo, `us-east-1`).
2. Si ya tienes una cuenta AWS y acceso para crear ECR, App Runner y RDS; **no** compartas la contraseña.
3. Si tienes un dominio propio o usarás el dominio gratuito de Vercel.
4. Tu URL final de Vercel cuando esté creada, para restringir el origen de CORS.
5. La moneda deseada para mostrar precios (la plantilla muestra USD).

Si prefieres otra opción de alojamiento de contenedores en AWS, indícame cuál; App Runner + RDS es la ruta recomendada para empezar con esta estructura.
