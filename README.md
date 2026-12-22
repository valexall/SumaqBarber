# Sumaq Barber

Aplicación de reservas y operación para una barbería en Lima. El proyecto está dividido en:

- `frontend`: React + Vite.
- `admin-frontend`: portal administrativo independiente con React + Vite.
- `backend`: Express + TypeScript + Prisma + PostgreSQL.

El antiguo microservicio de IA y el espejo virtual fueron retirados. La landing utiliza fotografías WebP optimizadas y las reservas tienen una página propia en `/reservar`. Los clientes acceden a `/cuenta` y los barberos a `/barbero`.

## Desarrollo local

1. Copia `backend/.env.example` a `backend/.env` y configura PostgreSQL.
2. Copia `frontend/.env.example` a `frontend/.env` sólo si la API no estará bajo `/api/v1`.
3. Instala las dependencias de cada paquete.
4. Genera Prisma y aplica migraciones:

```bash
cd backend
npx prisma generate
npx prisma migrate deploy
npm run dev
```

En otra terminal:

```bash
cd frontend
npm run dev
```

Vite redirige `/api` a `http://localhost:4000` durante el desarrollo.

Para abrir el panel administrativo en `http://localhost:4174`:

```bash
cd admin-frontend
npm run dev
```

Configura `ADMIN_FRONTEND_URL` en el backend y `VITE_PUBLIC_URL` en el portal administrativo con las direcciones de sus despliegues. Los clientes inician sesión en `/cuenta`, los barberos en `/barbero/login` y los administradores en `/login` del portal administrativo. Las tres sesiones son independientes.

## Base de datos existente

La primera migración versionada en este repositorio endurece una base que originalmente fue creada con `prisma db push`. Antes de aplicarla a una base con datos:

1. Crea un backup verificable.
2. Ensaya la migración en una copia de staging.
3. Comprueba que las citas históricas tengan servicios válidos; la migración usa esos servicios para completar duración, precio y hora final.
4. Marca el esquema histórico como aplicado con `npx prisma migrate resolve --applied 20261112150000_baseline`.
5. Ejecuta `npx prisma migrate deploy` en una ventana controlada para aplicar `20261112160000_harden_appointments`.

La migración conserva cancelaciones, añade precios/duraciones históricas, usa `timestamptz` y crea una restricción PostgreSQL que impide intervalos activos solapados para un mismo barbero.

## Seguridad

- Cada portal utiliza una cookie independiente `HttpOnly`, `SameSite=Lax` y `Secure` en producción. La API valida el rol, el estado de la cuenta y la vigencia de la sesión en la base de datos.
- El registro público siempre crea clientes; los roles no se aceptan desde el navegador.
- Sólo `OWNER` y `ADMIN` pueden gestionar el equipo, los clientes, los servicios, las citas y los reembolsos. La desactivación conserva el historial y exige resolver las citas vigentes.
- Las reservas públicas no pueden seleccionar un `customerId` ni iniciar sesión en una cuenta existente.
- Los cuerpos se validan con Zod y las rutas sensibles tienen límites de solicitudes.

## Pagos de prueba

El cliente puede pagar presencialmente tras reservar. Para habilitar el checkout alojado de Mercado Pago en sandbox, configura las siguientes variables en el backend:

| Variable | Valor |
| --- | --- |
| `PAYMENTS_MODE` | `sandbox` |
| `MERCADO_PAGO_TEST_ACCESS_TOKEN` | Access Token del entorno Prueba (prefijo `APP_USR-` en Orders; `TEST-` en credenciales anteriores) |
| `MERCADO_PAGO_TEST_PAYER_EMAIL` | Correo de comprador de prueba con dominio `testuser.com` |
| `MERCADO_PAGO_WEBHOOK_SECRET` | Clave de firma del webhook |
| `PAYMENTS_RETURN_URL` | URL HTTPS de la web pública |

Configura las notificaciones de órdenes (`orders_v2`) en Mercado Pago para la URL HTTPS de la API seguida de `/api/v1/payments/webhook/mercadopago`. La API consulta la orden y verifica su referencia, importe, moneda y estado antes de confirmar la cita. Las cancelaciones de citas pagadas requieren revisión administrativa y el reembolso se solicita desde Pagos.

El valor predeterminado de `PAYMENTS_MODE` es `disabled`. Esta integración admite exclusivamente el entorno sandbox. Las credenciales deben mantenerse en el backend.

Los tokens `APP_USR-` se validan contra la cuenta de Mercado Pago antes de enviar solicitudes de órdenes. La cuenta debe tener la etiqueta `test_user`. Las órdenes deben tener un identificador sandbox.

## Verificación

```bash
cd backend && npm run check
cd frontend && npm run lint && npm run build
cd admin-frontend && npm run check
```

Configura `VITE_API_URL=https://api.sumaqbarber.pe/api/v1` en Vercel cuando frontend y backend se desplieguen en orígenes distintos.

## Publicación gratuita en Render

El archivo `render.yaml` define una API de Node.js en el plan Free y dos sitios estáticos. Conecta el repositorio de GitHub como Blueprint en Render, selecciona el plan gratuito y proporciona las variables marcadas como `sync: false` en el panel de Render. Usa las direcciones HTTPS asignadas a los servicios si difieren de las previstas en el archivo.

- Web de reservas y barberos: `https://sumaqbarber.onrender.com`.
- Administración: `https://sumaqbarber-admin.onrender.com`.
- API y webhook: `https://sumaqbarber-api.onrender.com`.

Ambos frontends envían las solicitudes a `/api/v1` de su propio origen. Las reglas de Render las reenvían a la API para que las cookies de sesión sigan funcionando en cada portal. `VITE_WAIT_FOR_API=true` permite esperar hasta 90 segundos a que la instancia gratuita se reactive, sin reenviar automáticamente reservas, pagos ni otras operaciones de escritura.

### Base de datos y secretos

Conserva el proyecto PostgreSQL de Supabase. Configura `DATABASE_URL` con el pool transaccional, `DIRECT_URL` con el pool de sesión y `RUNTIME_DATABASE_URL` con el pool de sesión y `connection_limit=3`. Guarda las tres conexiones en Render; mantén el archivo `backend/.env` local.

Antes de desplegar una versión del backend, comprueba el historial con `prisma migrate status`, crea una copia de seguridad verificable y aplica únicamente migraciones pendientes mediante `prisma migrate deploy`. El despliegue automático del backend está desactivado para permitir este paso previo. Despliega después la versión comprobada desde el panel de Render.

Para activar los pagos sandbox, define las credenciales de prueba existentes y la clave de firma de webhook, configura `PAYMENTS_MODE=sandbox` y registra en Mercado Pago la notificación de órdenes `orders_v2` en `https://sumaqbarber-api.onrender.com/api/v1/payments/webhook/mercadopago`. Configura `PAYMENTS_RETURN_URL` con la URL real de la web pública.

Render Free entra en reposo tras 15 minutos sin tráfico y puede suspender servicios al agotar las cuotas gratuitas. Supabase Free puede pausar proyectos con poca actividad. Mantén el alojamiento dentro de las cuotas gratuitas.
