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

El workflow `.github/workflows/ci.yml` se ejecuta en cada push a `main` y en cada pull request hacia `main`. Inicia PostgreSQL temporal y ejecuta diez pruebas de integración HTTP contra la API y la base de datos. También compila el frontend, valida Docker Compose y construye las imágenes. Los resultados aparecen en **Actions**. El job de despliegue AWS se omite hasta que se habilite en los ajustes de GitHub.

Para ejecutar las pruebas desde una terminal, apunta `TEST_DATABASE_URL` a una base de datos PostgreSQL desechable y ejecuta:

```powershell
$env:TEST_DATABASE_URL = "postgres://postgres:postgres@localhost:5432/navidad_test"
npm run test:integration --prefix backend
```

### Despliegue automático de la API a AWS

El job de AWS publica la imagen Docker del backend a Amazon ECR, ordena a App Runner desplegar la etiqueta `latest` y comprueba `/api/health`. Para habilitarlo:

1. Crea una base RDS PostgreSQL y un repositorio ECR. Crea un servicio App Runner que use la imagen `latest` de ese repositorio, escuche en el puerto `3001` y use un VPC connector para llegar a RDS. Configura el health check en `/api/health`, deja desactivados los despliegues automáticos de ECR y configura en el servicio `DATABASE_URL`, `ADMIN_API_KEY`, `DB_SSL=true` y `CORS_ORIGIN`.
2. En IAM crea el proveedor OIDC `https://token.actions.githubusercontent.com` y un rol que permita asumirlo solo a `repo:sdairon086/Dairon-Despliegue-:ref:refs/heads/main`, con audiencia `sts.amazonaws.com`. No uses access keys permanentes de AWS en GitHub.
3. Otorga a ese rol permisos para subir imágenes al repositorio ECR (`ecr:GetAuthorizationToken`, `ecr:BatchCheckLayerAvailability`, `ecr:InitiateLayerUpload`, `ecr:UploadLayerPart`, `ecr:CompleteLayerUpload`, `ecr:PutImage`) y para iniciar/describir/listar operaciones del servicio App Runner (`apprunner:StartDeployment`, `apprunner:DescribeService`, `apprunner:ListOperations`).
4. En GitHub abre **Settings → Secrets and variables → Actions**. Crea el secret `AWS_ROLE_TO_ASSUME` con el ARN del rol y estas variables:

   | Variable | Valor |
   | --- | --- |
   | `AWS_REGION` | Región AWS del ECR y App Runner, por ejemplo `us-east-1` |
   | `ECR_REPOSITORY` | Nombre del repositorio ECR |
   | `APP_RUNNER_SERVICE_ARN` | ARN del servicio App Runner |
   | `AWS_DEPLOY_ENABLED` | `true` |

Con esto, cada push a `main` ejecuta primero las diez pruebas y la compilación. Solo si pasan se publica y despliega la API. Pull requests ejecutan las pruebas y compilaciones, pero nunca despliegan a producción.

Después de crear App Runner, copia su URL HTTPS y configúrala como `VITE_API_URL` en **Vercel → Project Settings → Environment Variables**. Configura también en el backend `CORS_ORIGIN` con el dominio de Vercel.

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
