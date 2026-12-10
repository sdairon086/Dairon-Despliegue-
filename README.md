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

### Despliegue automático de la API en EC2

El workflow ejecuta las diez pruebas primero. Si pasan en un push a `main` y `AWS_DEPLOY_ENABLED=true`, crea la imagen Docker, la publica en ECR y la instala en EC2 mediante AWS Systems Manager (SSM). GitHub se autentica con OIDC; no se guardan llaves SSH ni access keys en el repositorio. PostgreSQL corre como contenedor en EC2 y usa el volumen Docker `navidad-db`, que sobrevive a los reinicios y actualizaciones de la API. Si se elimina o reemplaza la instancia, ese volumen no sustituye a una copia de seguridad: conserva snapshots de EBS regularmente.

1. **Crea un repositorio privado de ECR** llamado `navidad-api` en la región elegida (se había indicado `us-east-2`).
2. **Lanza una instancia EC2** con Ubuntu Server 24.04 LTS, arquitectura x86_64, al menos 2 GiB de RAM y disco EBS gp3 de 20 GiB. Asígnale una dirección IPv4 pública y un security group: no abras PostgreSQL (`5432`) ni el puerto de API (`3001`) a Internet; abre `80`/`443` cuando configures HTTPS. Para administrar la instancia, prefiere SSM; si habilitas SSH (`22`), limita el origen a tu IP.
3. **Asigna un instance profile a EC2** que incluya `AmazonSSMManagedInstanceCore` y permisos de solo lectura de ECR (`AmazonEC2ContainerRegistryReadOnly`). Añade una política que permita `secretsmanager:GetSecretValue` únicamente para el secreto de esta aplicación. La instancia debe tener salida a Internet para comunicarse con SSM/ECR. Instala e inicia Docker, y comprueba que `aws`, `jq` y `curl` estén disponibles:

   ```bash
   sudo apt-get update
   sudo apt-get install -y docker.io jq curl awscli
   sudo systemctl enable --now docker
   if ! snap list amazon-ssm-agent >/dev/null 2>&1; then
     sudo snap install amazon-ssm-agent --classic
   fi
   sudo snap start amazon-ssm-agent
   aws --version
   docker --version
   ```

4. **Crea un secreto en AWS Secrets Manager** con nombre, por ejemplo, `navidad/production`, en formato JSON. Usa un `DB_PASSWORD` URL-safe de al menos 16 caracteres (por ejemplo, generado con `openssl rand -hex 32`), un correo de administrador, una contraseña de administrador de 12-72 caracteres y un `JWT_SECRET` aleatorio de al menos 32 caracteres. No uses las credenciales locales de demostración. La instancia necesita permiso para leer este secreto.

   ```json
   {
     "DB_PASSWORD": "REEMPLAZAR_POR_UN_SECRETO_ALEATORIO",
     "ADMIN_EMAIL": "admin@tu-dominio.com",
     "ADMIN_PASSWORD": "REEMPLAZAR_POR_UNA_CLAVE_SEGURA",
     "JWT_SECRET": "REEMPLAZAR_POR_UN_SECRETO_ALEATORIO_DE_32_CARACTERES"
   }
   ```

5. **Configura GitHub OIDC** en IAM: proveedor `https://token.actions.githubusercontent.com` con audiencia `sts.amazonaws.com`, y un rol cuya confianza solo permita `repo:sdairon086/Dairon-Despliegue-:ref:refs/heads/main`. El rol de GitHub requiere permiso para publicar en el repositorio ECR y para `ssm:SendCommand` dirigido a la instancia y al documento `AWS-RunShellScript`, además de `ssm:GetCommandInvocation` para esperar y leer el resultado. Limita los recursos de la política a ese repositorio, instancia y documento cuando AWS permita hacerlo.
6. En GitHub abre **Settings → Secrets and variables → Actions**. Guarda como secreto:

   | Secret | Valor |
   | --- | --- |
   | `AWS_ROLE_TO_ASSUME` | ARN del rol IAM de GitHub OIDC |

   Crea estas variables del repositorio:

   | Variable | Valor |
   | --- | --- |
   | `AWS_REGION` | Región de EC2 y ECR, por ejemplo `us-east-2` |
   | `EC2_INSTANCE_ID` | ID de la instancia, por ejemplo `i-0123456789abcdef0` |
   | `ECR_REPOSITORY` | `navidad-api` |
   | `AWS_SECRET_ID` | Nombre o ARN del secreto en Secrets Manager |
   | `AWS_DEPLOY_ENABLED` | `true` |

Con esto, cada push a `main` prueba, construye y despliega. En **Actions** verás los jobs `Integration tests and build` y `Deploy API to EC2`; el segundo no corre si fallan las pruebas o si el cambio es un pull request. El paso de despliegue verifica `http://localhost:3001/api/health` dentro de la instancia. No compartas contraseñas, access keys ni tokens por chat o en el código.

La API queda escuchando en el puerto `3001` de la instancia. Para conectarla de forma segura desde la tienda HTTPS de Vercel, configura después un dominio y HTTPS delante de EC2 (por ejemplo, Caddy con un dominio propio) y usa esa URL HTTPS como `VITE_API_URL`. El endpoint HTTP directo de EC2 sirve para validar la instancia, pero los navegadores bloquean llamadas desde Vercel HTTPS hacia una API HTTP.

## Despliegue

### 1. Backend y base de datos en AWS

El workflow construye la imagen de `backend`, la almacena en ECR y la despliega por SSM en EC2. PostgreSQL se ejecuta en un contenedor separado y guarda sus datos en el volumen Docker `navidad-db`. El volumen sobrevive al reinicio o recreación de contenedores, pero no protege contra pérdida o eliminación de la instancia; configura snapshots/backups de EBS. Mantén cerrado el puerto `5432`. La conexión local del backend usa `DB_SSL=false`.

Para acceder a la API desde el navegador de Vercel, usa HTTPS con un dominio que apunte a EC2 y configura un proxy TLS (por ejemplo Caddy). Luego configura la URL HTTPS como `VITE_API_URL` en Vercel. No pongas credenciales de producción en variables del frontend.

### 2. Frontend en Vercel

1. Sube este proyecto a un repositorio Git y conéctalo a Vercel.
2. Selecciona `frontend` como **Root Directory**. Vercel detectará Vite; el comando de compilación es `npm run build` y la carpeta de salida `dist`.
3. En **Settings → Environment Variables**, agrega `VITE_API_URL` con la URL HTTPS del dominio configurado delante de EC2, sin `/` al final.
4. Vuelve a desplegar para que la URL de API quede incluida en el build.
5. Si asignas un dominio propio a la tienda, agrega su origen a `CORS_ORIGIN` en el backend y despliega nuevamente la API.

## Qué necesito de AWS para acompañarte con el despliegue

No me envíes contraseñas, access keys, tokens ni credenciales. Para definir los pasos exactos basta con que me indiques:

1. La región AWS de la instancia y ECR (se había indicado `us-east-2`).
2. Si ya lanzaste EC2 y el ID de instancia (no compartas credenciales).
3. Si tienes un dominio propio para configurar HTTPS hacia EC2.
4. Tu URL final de Vercel cuando esté creada, para restringir el origen de CORS.
5. La moneda deseada para mostrar precios (la plantilla muestra USD).

No compartas contraseñas, claves de acceso AWS, tokens ni contenido secreto de Secrets Manager.
