import 'dotenv/config';

function req(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') throw new Error(`Falta la variable de entorno ${name}`);
  return v;
}

/** Configuración tipada. Los secretos solo viven en el entorno (Dokploy en producción), nunca en Git. */
export const config = {
  env: process.env['NODE_ENV'] ?? 'development',
  port: Number(process.env['API_PORT'] ?? 3100),
  databaseUrl: req('DATABASE_URL'),
  corsOrigins: (process.env['CORS_ORIGINS'] ?? 'http://localhost:4210,http://localhost:4310')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  cookie: {
    /** Sesión de la plataforma web (admin). */
    name: 'kanimasave_sid',
    /**
     * Sesión de la app de campo (PWA, cabecera `X-Client-App: field`). Es otra cookie para que
     * plataforma y app no se pisen la sesión cuando comparten host (localhost en desarrollo o
     * `COOKIE_DOMAIN` común en subdominios): si compartieran cookie, iniciar sesión en una dejaría
     * a la otra con un token CSRF ajeno y sus envíos (p. ej. incidencias) quedarían rechazados.
     */
    fieldName: 'kanimasave_field_sid',
    secure: process.env['COOKIE_SECURE'] === 'true',
    domain: process.env['COOKIE_DOMAIN'] || undefined,
  },
  session: {
    ttlHours: Number(process.env['SESSION_TTL_HOURS'] ?? 12),
    idleMinutes: Number(process.env['SESSION_IDLE_MINUTES'] ?? 60),
  },
  login: { maxFailures: 5, lockMinutes: 15 },
  s3: {
    endPoint: process.env['S3_ENDPOINT'] ?? 'localhost',
    port: Number(process.env['S3_PORT'] ?? 9010),
    useSSL: process.env['S3_USE_SSL'] === 'true',
    accessKey: process.env['S3_ACCESS_KEY'] ?? '',
    secretKey: process.env['S3_SECRET_KEY'] ?? '',
    bucket: process.env['S3_BUCKET'] ?? 'kanimasave-private',
    region: process.env['S3_REGION'] ?? 'us-east-1',
    publicUrl: process.env['S3_PUBLIC_URL'] ?? 'http://localhost:9010',
  },
  media: {
    maxBytes: Number(process.env['MEDIA_MAX_BYTES'] ?? 10 * 1024 * 1024),
    /** Vídeos de evidencia de incidencias (se guardan tal cual en MinIO, sin transcodificar). */
    maxVideoBytes: Number(process.env['MEDIA_MAX_VIDEO_BYTES'] ?? 200 * 1024 * 1024),
  },
  /** Botón «Reiniciar datos de prueba» (solo ADMIN). Activo salvo `DEMO_RESET_ENABLED=false`. */
  demoResetEnabled: process.env['DEMO_RESET_ENABLED'] !== 'false',
  /**
   * Administrador de despliegue (opcional): se crea o actualiza al arrancar y tras el reinicio demo.
   * Ver `auth/bootstrap-admin.service.ts`. Sin las dos variables no hace nada.
   */
  bootstrapAdmin: {
    username: process.env['BOOTSTRAP_ADMIN_USERNAME']?.trim() || null,
    password: process.env['BOOTSTRAP_ADMIN_PASSWORD'] || null,
  },
};

export const isProd = config.env === 'production';

/** Nombre de la cookie de sesión según la app cliente (`X-Client-App`). */
export function sessionCookieName(clientApp: string | string[] | undefined | null): string {
  return clientApp === 'field' ? config.cookie.fieldName : config.cookie.name;
}
