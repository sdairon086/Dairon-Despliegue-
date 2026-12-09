#!/bin/bash
set -Eeuo pipefail

for name in AWS_REGION AWS_SECRET_ID ECR_REGISTRY ECR_REPOSITORY IMAGE_TAG; do
  if [[ -z "${!name:-}" ]]; then
    echo "Missing required deployment value: $name"
    exit 1
  fi
done

secret_json="$(aws secretsmanager get-secret-value \
  --secret-id "$AWS_SECRET_ID" \
  --query SecretString \
  --output text)"

db_password="$(jq -er '.DB_PASSWORD | strings | select(test("^[A-Za-z0-9_-]{16,128}$"))' <<< "$secret_json")"
admin_email="$(jq -er '.ADMIN_EMAIL | strings | select(contains("@") and (contains("\n") | not) and (contains("\r") | not))' <<< "$secret_json")"
admin_password="$(jq -er '.ADMIN_PASSWORD | strings | select(length >= 12 and length <= 72 and (contains("\n") | not) and (contains("\r") | not))' <<< "$secret_json")"
jwt_secret="$(jq -er '.JWT_SECRET | strings | select(test("^[A-Za-z0-9_-]{32,}$"))' <<< "$secret_json")"

install -d -m 700 /opt/navidad
umask 077
printf 'POSTGRES_DB=navidad\nPOSTGRES_USER=navidad\nPOSTGRES_PASSWORD=%s\n' \
  "$db_password" > /opt/navidad/db.env
printf 'NODE_ENV=production\nPORT=3001\nDATABASE_URL=postgres://navidad:%s@navidad-db:5432/navidad\nDB_SSL=false\nADMIN_EMAIL=%s\nADMIN_PASSWORD=%s\nJWT_SECRET=%s\n' \
  "$db_password" "$admin_email" "$admin_password" "$jwt_secret" > /opt/navidad/api.env

docker network inspect navidad >/dev/null 2>&1 || docker network create navidad

if docker container inspect navidad-db >/dev/null 2>&1; then
  docker start navidad-db >/dev/null
else
  docker run -d \
    --name navidad-db \
    --restart unless-stopped \
    --network navidad \
    --env-file /opt/navidad/db.env \
    --mount source=navidad-db,target=/var/lib/postgresql/data \
    postgres:16-alpine
fi

database_ready=false
for attempt in $(seq 1 30); do
  if docker exec navidad-db pg_isready -U navidad -d navidad >/dev/null 2>&1; then
    database_ready=true
    break
  fi
  sleep 2
done
if [[ "$database_ready" != true ]]; then
  echo "PostgreSQL did not become ready."
  docker logs --tail 50 navidad-db
  exit 1
fi

aws ecr get-login-password --region "$AWS_REGION" |
  docker login --username AWS --password-stdin "$ECR_REGISTRY"
docker pull "$ECR_REGISTRY/$ECR_REPOSITORY:$IMAGE_TAG"
docker rm -f navidad-api >/dev/null 2>&1 || true
docker run -d \
  --name navidad-api \
  --restart unless-stopped \
  --network navidad \
  --env-file /opt/navidad/api.env \
  -p 3001:3001 \
  "$ECR_REGISTRY/$ECR_REPOSITORY:$IMAGE_TAG"

for attempt in $(seq 1 30); do
  if curl --fail --silent http://127.0.0.1:3001/api/health; then
    echo "API health check passed."
    exit 0
  fi
  sleep 2
done

echo "API health check failed."
docker logs --tail 100 navidad-api
exit 1
