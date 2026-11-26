import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { writeFileSync } from 'node:fs';
import { AppModule } from './app.module.js';
import { requestIdMiddleware } from './common/http.js';
import { config, isProd } from './config.js';

export async function createApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: isProd ? ['error', 'warn', 'log'] : ['error', 'warn', 'log', 'debug'],
  });
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: isProd ? undefined : false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.use(cookieParser());
  app.use(requestIdMiddleware);
  app.useBodyParser('json', { limit: '2mb' });
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'X-CSRF-Token',
      'Idempotency-Key',
      'X-Device-Id',
      'X-Request-Id',
      'X-Client-App',
    ],
    exposedHeaders: ['X-Request-Id', 'Content-Disposition'],
  });
  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();

  const doc = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('KanimaSave API')
      .setDescription(
        'API REST v1 de KanimaSave. Respuestas `{ data, meta }`; errores `{ error: { code, message, details, requestId } }`.',
      )
      .setVersion('0.1.0')
      .addCookieAuth('kanimasave_sid')
      .addApiKey({ type: 'apiKey', in: 'header', name: 'X-CSRF-Token' }, 'csrf')
      .build(),
  );
  SwaggerModule.setup('api/docs', app, doc, { jsonDocumentUrl: 'api/docs/openapi.json' });
  if (process.env['WRITE_OPENAPI']) writeFileSync(process.env['WRITE_OPENAPI'], JSON.stringify(doc, null, 2));
  return app;
}

if (process.env['KANIMASAVE_NO_LISTEN'] !== 'true') {
  const app = await createApp();
  await app.listen(config.port);
  console.log(`KanimaSave API escuchando en http://localhost:${config.port}/api/v1 (docs: /api/docs)`);
}
