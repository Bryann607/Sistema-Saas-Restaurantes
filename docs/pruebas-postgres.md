# Pruebas con PostgreSQL

`npm run test:pg` requiere `DB_DRIVER=postgres` y `DATABASE_URL` apuntando a una base PostgreSQL de pruebas desechable. En PowerShell, con Docker instalado y activo:

```powershell
docker run --rm -d --name adobosaas-pg-test -e POSTGRES_USER=adobo -e POSTGRES_PASSWORD=adobo_test_pw_2026 -e POSTGRES_DB=adobosaas -p 127.0.0.1:55432:5432 postgres:16-alpine

$env:DB_DRIVER = "postgres"
$env:DATABASE_URL = "postgres://adobo:adobo_test_pw_2026@127.0.0.1:55432/adobosaas"

try {
  $ready = $false
  for ($i = 0; $i -lt 30; $i++) {
    docker exec adobosaas-pg-test pg_isready -U adobo -d adobosaas *> $null
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Seconds 2
  }
  if (-not $ready) { throw "PostgreSQL no inició correctamente." }
  npm run test:pg
} finally {
  Remove-Item Env:DB_DRIVER -ErrorAction SilentlyContinue
  Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
  docker stop adobosaas-pg-test
}
```

`docker stop` detiene y elimina el contenedor porque se creó con `--rm`; no se monta un volumen persistente.
