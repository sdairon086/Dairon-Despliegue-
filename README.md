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
- Login local: en **Administración**, usa `admin@dairon.local` y `DaironLocal2026!`.

Las credenciales y el secreto JWT predeterminados son solo para desarrollo local. El backend rechaza estos valores en producción. Antes de desplegar configura un correo, una contraseña exclusiva (12-72 bytes) y un secreto JWT aleatorio de al menos 32 bytes:

```powershell
$env:ADMIN_EMAIL = "tu-correo-de-admin@example.com"
$env:ADMIN_PASSWORD = "usa-una-contrasena-larga-y-unica"
$env:JWT_SECRET = "reemplaza-por-un-secreto-aleatorio-de-32-bytes-o-mas"
docker compose up --build -d
```

Los productos de ejemplo se insertan automáticamente la primera vez y quedan guardados en el volumen de PostgreSQL `navidad-db`. Reiniciar o recrear los contenedores conserva los datos; `docker compose down -v` elimina explícitamente el volumen y la base local.

## CRUD y API REST

| Operación | Método y ruta | Acceso |
| --- | --- | --- |
| Listar camisetas | `GET /api/products` | Público |
| Consultar una camiseta | `GET /api/products/:id` | Público |
| Iniciar sesión de administrador | `POST /api/auth/login` | Credenciales |
| Registrar una camiseta | `POST /api/products` | Bearer JWT |
| Actualizar una camiseta | `PUT /api/products/:id` | Bearer JWT |
| Eliminar una camiseta | `DELETE /api/products/:id` | Bearer JWT |
| Inspiración de imágenes | `GET /api/inspiration` | Público |

El panel visual incluye un login exclusivo para administración, sin registro público de clientes. El backend verifica la contraseña con bcrypt y entrega un JWT con una vigencia de ocho horas. El token se guarda únicamente en la sesión actual del navegador; las operaciones de escritura lo envían como `Authorization: Bearer <JWT>`. Configura las credenciales en variables del backend, no en Vercel ni en el código público. CORS permite dominios `*.vercel.app` y los dominios locales.

Los productos iniciales usan fotografías de referencia de Unsplash. La sección **Inspiración** consulta `https://dummyjson.com/products/category/mens-shirts?limit=6` desde el backend y muestra imágenes de camisetas; sus resultados son referencias visuales y no se agregan automáticamente al inventario. Puedes copiar una URL de imagen y pegarla al registrar o editar un producto.

## Integración continua en GitHub Actions

El workflow `.github/workflows/ci.yml` se ejecuta en cada push a `main` y en cada pull request hacia `main`. Inicia PostgreSQL temporal y ejecuta diez pruebas de integración HTTP contra la API y la base de datos. También compila el frontend, valida Docker Compose y construye las imágenes. Los resultados aparecen en **Actions**. El job de despliegue AWS se omite hasta que se habilite en los ajustes de GitHub.

Para ejecutar las pruebas desde una terminal, apunta `TEST_DATABASE_URL` a una base de datos PostgreSQL desechable y ejecuta:

```powershell
$env:TEST_DATABASE_URL = "postgres://navidad:navidad_local@localhost:5432/navidad"
npm run test:integration --prefix backend
```

En local, ejecuta primero `docker compose up -d db`. Las pruebas crean y eliminan su propio producto; la ejecución de GitHub usa una base PostgreSQL temporal aislada.

### Despliegue automático de la API a AWS

No hace falta crear una máquina EC2. La arquitectura usa RDS para guardar datos, ECR para almacenar la imagen Docker y App Runner para ejecutar la API. Crear estos recursos de AWS es un paso inicial; después, el workflow los actualiza en cada push a `main`.

1. **Elige una región AWS** y crea RDS: abre **RDS → Create database**, elige PostgreSQL, una configuración de desarrollo adecuada, base `navidad` y acceso público **No**. Guarda el usuario y contraseña de base de datos en AWS Secrets Manager. Revisa los costos antes de crear recursos; RDS y la conectividad de red pueden generar cargos.
2. **Crea un repositorio privado ECR** llamado, por ejemplo, `navidad-api`.
3. **Publica la imagen inicial** para que App Runner tenga una imagen que desplegar. Instala AWS CLI, inicia sesión con AWS IAM Identity Center/SSO (`aws configure sso` y luego `aws sso login`) y, desde PowerShell en la carpeta del proyecto, ejecuta reemplazando región y número de cuenta:

   ```powershell
   $region = "us-east-1"
   $accountId = "TU_ID_DE_CUENTA_AWS"
   $repository = "navidad-api"
   $registry = "$accountId.dkr.ecr.$region.amazonaws.com"
   aws ecr get-login-password --region $region | docker login --username AWS --password-stdin $registry
   docker build --platform linux/amd64 -t "$registry/${repository}:latest" .\backend
   docker push "$registry/${repository}:latest"
   ```

4. **Crea el servicio App Runner** desde **App Runner → Create service**. Elige ECR y `navidad-api:latest`, crea/selecciona el rol de acceso ECR, configura puerto `3001` y health check `/api/health`. Adjunta un VPC connector hacia RDS; en el security group de RDS permite el puerto `5432` desde el security group del connector, no desde todo Internet. Desactiva el auto-deploy de ECR: el workflow lo inicia después de probar el código. Para que `/api/inspiration` salga a Internet desde subredes privadas hace falta salida NAT, que puede tener costo adicional.
5. **Configura variables/secretos del servicio App Runner**: `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `JWT_SECRET`, `DB_SSL=true` y `CORS_ORIGIN`. Usa Secrets Manager para la contraseña, la URL de base de datos y el secreto JWT. La contraseña debe tener entre 12 y 72 bytes y el secreto JWT al menos 32 bytes. No uses las credenciales de demostración locales.
6. **Prepara GitHub OIDC**: en IAM crea el proveedor OIDC `https://token.actions.githubusercontent.com` y un rol cuya confianza permita solo `repo:sdairon086/Dairon-Despliegue-:ref:refs/heads/main`, audiencia `sts.amazonaws.com`. Otorga al rol permisos de subida ECR (`ecr:GetAuthorizationToken`, `ecr:BatchCheckLayerAvailability`, `ecr:InitiateLayerUpload`, `ecr:UploadLayerPart`, `ecr:CompleteLayerUpload`, `ecr:PutImage`) y de despliegue (`apprunner:StartDeployment`, `apprunner:DescribeService`, `apprunner:ListOperations`) limitados a los recursos necesarios.
7. En GitHub abre **Settings → Secrets and variables → Actions**. Crea el secret `AWS_ROLE_TO_ASSUME` con el ARN del rol y estas variables:

   | Variable | Valor |
   | --- | --- |
   | `AWS_REGION` | Región AWS del ECR y App Runner, por ejemplo `us-east-1` |
   | `ECR_REPOSITORY` | Nombre del repositorio ECR |
   | `APP_RUNNER_SERVICE_ARN` | ARN del servicio App Runner |
   | `AWS_DEPLOY_ENABLED` | `true` |

Al guardar estas variables, el próximo push a `main` ejecuta primero las diez pruebas y la compilación. Solo si pasan se publica la imagen en ECR, App Runner recibe la orden de desplegar y Actions verifica `/api/health`. Pull requests ejecutan las pruebas y compilaciones, pero nunca despliegan a producción. No copies credenciales de AWS a GitHub ni las compartas por chat: GitHub usa el rol temporal OIDC.

Después de crear App Runner, copia su URL HTTPS y configúrala como `VITE_API_URL` en **Vercel → Project Settings → Environment Variables**. Configura también en el backend `CORS_ORIGIN` con el dominio de Vercel.

## Despliegue

### 1. Backend y base de datos en AWS

Arquitectura sugerida: imagen Docker en **Amazon ECR**, API en **AWS App Runner** y base persistente **Amazon RDS for PostgreSQL**. Configura RDS en una red privada y un VPC connector de App Runner con acceso desde la API; no expongas PostgreSQL a todo Internet.

Variables de entorno del servicio de API:

```text
PORT=3001
DATABASE_URL=postgres://USUARIO:CLAVE@HOST_RDS:5432/navidad
ADMIN_EMAIL=tu-correo-de-admin@example.com
ADMIN_PASSWORD=<secreto único de 12-72 bytes>
JWT_SECRET=<secreto aleatorio de al menos 32 bytes>
CORS_ORIGIN=https://TU-TIENDA.vercel.app
DB_SSL=true
```

Guarda `DATABASE_URL`, `ADMIN_PASSWORD` y `JWT_SECRET` como secretos de AWS, no en Git ni en el frontend. Configura el health check de App Runner como `/api/health`. El servicio debe escuchar en el puerto `3001`. La configuración de red de App Runner debe permitirle conectarse al puerto `5432` de RDS.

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
