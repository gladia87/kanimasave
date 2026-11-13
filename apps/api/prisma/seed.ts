/**
 * Seed de DESARROLLO — datos 100 % ficticios (§11). Nunca ejecutar en producción.
 * 2 centros · 100 perros por centro · boxes enlazados a la escena demo · roles, licencias,
 * autorizaciones, historial de paseos, paseos activos, avisos veterinarios e incidencias.
 *
 * Simula un DÍA NORMAL relativo al momento de ejecutarlo: todos los perros paseados en los
 * últimos 1-2 días y solo unas pocas incidencias (un perro con «Días sin paseo», un paseo largo,
 * dos revisiones veterinarias y algunas incidencias). Se relanza desde el menú (botón de
 * desarrollo «Reiniciar datos de prueba») o con `pnpm db:seed`.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { hash } from '@node-rs/argon2';
import { CAACB_SETTINGS, HG_SETTINGS, localDayRangeUtc, localDate } from '@kanimasave/shared';
import * as Minio from 'minio';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { PrismaClient, type Role } from '../src/generated/prisma/client.js';
import { seedCareDemo } from './demo-care.js';

if (process.env['NODE_ENV'] === 'production') {
  console.error('El seed de demo no se ejecuta en producción.');
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env['DATABASE_URL']! }),
});
const minio = new Minio.Client({
  endPoint: process.env['S3_ENDPOINT'] ?? 'localhost',
  port: Number(process.env['S3_PORT'] ?? 9010),
  useSSL: process.env['S3_USE_SSL'] === 'true',
  accessKey: process.env['S3_ACCESS_KEY'] ?? '',
  secretKey: process.env['S3_SECRET_KEY'] ?? '',
  region: process.env['S3_REGION'] ?? 'us-east-1',
});
const BUCKET = process.env['S3_BUCKET'] ?? 'kanimasave-private';
export const DEMO_PASSWORD = 'KanimaSave2026!';

let seed = 20261110;
const rand = () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(a: readonly T[]) => a[Math.floor(rand() * a.length)]!;
const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));

const DOG_NAMES = [
  'Luna',
  'Rocky',
  'Kira',
  'Nala',
  'Bruno',
  'Coco',
  'Max',
  'Thor',
  'Lola',
  'Toby',
  'Duna',
  'Simba',
  'Bimba',
  'Zeus',
  'Mía',
  'Ares',
  'Kiara',
  'Rex',
  'Nora',
  'Leo',
  'Maya',
  'Odín',
  'Sasha',
  'Bobby',
  'Lúa',
  'Trufa',
  'Chispa',
  'Canela',
  'Pipo',
  'Atila',
  'Gala',
  'Kenzo',
  'Runa',
  'Boira',
  'Lupe',
  'Milo',
  'Nuka',
  'Turrón',
  'Brisa',
  'Frida',
  'Balder',
  'Dante',
  'Ícaro',
  'Jara',
  'Kai',
  'Linda',
  'Moka',
  'Nieve',
  'Olivia',
  'Pancho',
  'Queso',
  'Rufo',
  'Salem',
  'Tango',
  'Uma',
  'Vito',
  'Wendy',
  'Xira',
  'Yago',
  'Zarpa',
  'Abril',
  'Bengala',
  'Cira',
  'Dobby',
  'Eros',
  'Fiona',
  'Goya',
  'Hugo',
  'Iris',
  'Jack',
  'Kala',
  'Loki',
  'Manchas',
  'Neko',
  'Oreo',
  'Perla',
  'Rayo',
  'Sombra',
  'Tita',
  'Ulises',
  'Vega',
  'Whisky',
  'Yuki',
  'Zoe',
  'Arena',
  'Boris',
  'Curro',
  'Dakota',
  'Estrella',
  'Fígaro',
  'Golfo',
  'Hera',
  'Indi',
  'Juno',
  'Koda',
  'Lima',
  'Mora',
  'Nilo',
  'Ozzy',
  'Polo',
  'Rumba',
  'Sol',
];
const BREEDS = [
  'Mestizo',
  'Mestizo',
  'Mestizo',
  'Podenco',
  'Galgo',
  'Pastor alemán',
  'Labrador',
  'Beagle',
  'Border collie',
  'Bodeguero',
  'American Staffordshire',
  'Pitbull',
  'Rottweiler',
  'Husky',
  'Setter',
  'Bretón',
  'Mastín',
  'Dogo argentino',
];
const GPP_BREEDS = new Set(['American Staffordshire', 'Pitbull', 'Rottweiler', 'Dogo argentino']);
const FIRST = [
  'Marta',
  'Diego',
  'Lucía',
  'Pablo',
  'Sofía',
  'Iván',
  'Carmen',
  'Jordi',
  'Ainhoa',
  'Raúl',
  'Elena',
  'Marc',
  'Nuria',
  'Sergio',
  'Laia',
  'Óscar',
  'Irene',
  'Víctor',
  'Clara',
  'Hugo',
];
const LAST = [
  'Ruiz',
  'Pérez',
  'García',
  'Martín',
  'López',
  'Romero',
  'Serra',
  'Vidal',
  'Torres',
  'Navarro',
  'Molina',
  'Castro',
  'Ortega',
  'Rubio',
  'Sanz',
  'Ferrer',
];

/* ---- retratos ilustrados (ficticios) -------------------------------------------------------- */
const COATS = [
  { id: 'golden', main: '#e2b25f', secondary: '#f0d08f', ears: '#c9953f', floppy: true },
  { id: 'beagle', main: '#9a5a2e', secondary: '#f4efe6', ears: '#6b3b1d', floppy: true },
  { id: 'border', main: '#22252b', secondary: '#f2f2f0', ears: '#1a1c20', floppy: false },
  { id: 'husky', main: '#868c96', secondary: '#f2f2f0', ears: '#5f6570', floppy: false },
  { id: 'tan', main: '#c98b4b', secondary: '#e8c79a', ears: '#a66c33', floppy: true },
  { id: 'chocolate', main: '#5a3a22', secondary: '#7a5236', ears: '#452c19', floppy: true },
  { id: 'cream', main: '#efe0c0', secondary: '#faf3e3', ears: '#d9c49b', floppy: true },
  { id: 'shepherd', main: '#c58a3d', secondary: '#2a2420', ears: '#2a2420', floppy: false },
  { id: 'black', main: '#2a2a2e', secondary: '#8a6a4a', ears: '#1f1f22', floppy: true },
];
function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
function dogSvg(id: string): string {
  const c = COATS[hashString(id) % COATS.length]!;
  const bg = ['#14b8a6', '#0e7490', '#0f766e', '#155e75'][hashString(id + 'bg') % 4];
  const ears = c.floppy
    ? `<path d="M95 150 Q60 170 70 250 Q100 260 120 200Z" fill="${c.ears}"/><path d="M305 150 Q340 170 330 250 Q300 260 280 200Z" fill="${c.ears}"/>`
    : `<path d="M100 170 L120 60 L175 140Z" fill="${c.ears}"/><path d="M300 170 L280 60 L225 140Z" fill="${c.ears}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 400 400">
  <defs><radialGradient id="g" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#5eead4"/><stop offset="1" stop-color="${bg}"/></radialGradient></defs>
  <rect width="400" height="400" fill="url(#g)"/>
  <path d="M60 400 Q200 280 340 400Z" fill="${c.main}"/>
  ${ears}
  <ellipse cx="200" cy="200" rx="110" ry="105" fill="${c.main}"/>
  <ellipse cx="200" cy="255" rx="62" ry="48" fill="${c.secondary}"/>
  <path d="M200 120 Q185 180 200 215 Q215 180 200 120Z" fill="${c.secondary}" opacity=".85"/>
  <circle cx="160" cy="185" r="13" fill="#141414"/><circle cx="240" cy="185" r="13" fill="#141414"/>
  <circle cx="164" cy="181" r="4" fill="#fff"/><circle cx="244" cy="181" r="4" fill="#fff"/>
  <ellipse cx="200" cy="232" rx="22" ry="15" fill="#151515"/>
  <path d="M200 247 Q200 270 180 272 M200 247 Q200 270 220 272" stroke="#151515" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M190 275 Q200 300 210 275Z" fill="#e8636b"/>
</svg>`;
}
function personSvg(id: string, initials: string): string {
  const skins = ['#f1c27d', '#e0ac69', '#c68642', '#ffdbac'];
  const skin = skins[hashString(id) % skins.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 400 400">
  <rect width="400" height="400" fill="#0f3b46"/>
  <path d="M70 400 Q200 250 330 400Z" fill="#14a394"/>
  <circle cx="200" cy="175" r="78" fill="${skin}"/>
  <path d="M118 150 Q200 60 282 150 L282 128 Q200 70 118 128Z" fill="#1d7c8c"/>
  <rect x="150" y="122" width="150" height="20" rx="8" fill="#1d7c8c"/>
  <circle cx="172" cy="182" r="8" fill="#1e1e1e"/><circle cx="228" cy="182" r="8" fill="#1e1e1e"/>
  <path d="M175 215 Q200 232 225 215" stroke="#1e1e1e" stroke-width="6" fill="none" stroke-linecap="round"/>
  <text x="200" y="380" font-family="Arial" font-weight="700" font-size="44" fill="#ccfbf1" text-anchor="middle">${initials}</text>
</svg>`;
}

async function uploadPortrait(
  centerId: string | null,
  ownerType: 'DOG' | 'USER',
  ownerId: string,
  svg: string,
  uploadedById: string,
): Promise<string> {
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  const key =
    ownerType === 'DOG'
      ? `centers/${centerId}/dogs/${ownerId}/${randomUUID()}`
      : `users/${ownerId}/${randomUUID()}`;
  const main = await sharp(png).resize(800, 800).webp({ quality: 82 }).toBuffer();
  const thumb = await sharp(png).resize(320, 320).webp({ quality: 78 }).toBuffer();
  await minio.putObject(BUCKET, key, main, main.length, { 'Content-Type': 'image/webp' });
  await minio.putObject(BUCKET, `${key}_thumb`, thumb, thumb.length, { 'Content-Type': 'image/webp' });
  const asset = await prisma.mediaAsset.create({
    data: {
      centerId,
      ownerType,
      ownerId,
      bucket: BUCKET,
      objectKey: key,
      thumbKey: `${key}_thumb`,
      mimeType: 'image/webp',
      size: main.length,
      width: 800,
      height: 800,
      status: 'READY',
      uploadedById,
    },
  });
  return asset.id;
}

async function reset() {
  const tables = await prisma.$queryRaw<
    { tablename: string }[]
  >`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
  try {
    const objects: string[] = [];
    const stream = minio.listObjectsV2(BUCKET, '', true);
    for await (const o of stream)
      if ((o as { name?: string }).name) objects.push((o as { name: string }).name);
    if (objects.length) await minio.removeObjects(BUCKET, objects);
  } catch {
    /* bucket aún no creado */
  }
  if (!(await minio.bucketExists(BUCKET)))
    await minio.makeBucket(BUCKET, process.env['S3_REGION'] ?? 'us-east-1');
}

async function main() {
  // Despliegues de demo (servicio `demo-seed`): solo la primera vez, nunca sobre datos existentes.
  if (process.env['SEED_ONLY_IF_EMPTY'] === 'true' && (await prisma.user.count()) > 0) {
    console.log('→ La base de datos ya tiene usuarios: no se recarga la demo.');
    return;
  }
  console.log('→ Reiniciando datos de desarrollo…');
  await reset();
  const passwordHash = await hash(DEMO_PASSWORD, {
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
    outputLen: 32,
  });

  const hg = await prisma.center.create({
    data: { name: 'Help Guau · demo', slug: 'hg', timezone: 'Europe/Madrid', settings: HG_SETTINGS as never },
  });
  const caacb = await prisma.center.create({
    data: {
      name: 'CAACB · demo',
      slug: 'caacb',
      timezone: 'Europe/Madrid',
      settings: CAACB_SETTINGS as never,
    },
  });

  const mkUser = async (
    username: string,
    firstName: string,
    lastName: string,
    memberships: [string, Role][],
    email?: string,
  ) => {
    const u = await prisma.user.create({
      data: {
        username,
        firstName,
        lastName,
        email: email ?? `${username}@demo.kanimasave.invalid`,
        passwordHash,
      },
    });
    for (const [centerId, role] of memberships)
      await prisma.membership.create({ data: { userId: u.id, centerId, role } });
    return u;
  };
  const admin = await mkUser('admin', 'Alex', 'Admin', [
    [hg.id, 'ADMIN'],
    [caacb.id, 'ADMIN'],
  ]);
  const coord = await mkUser('coordinacion', 'Carla', 'Coordina', [[hg.id, 'COORDINATOR']]);
  const coordC = await mkUser('coord.caacb', 'Toni', 'Coordina', [[caacb.id, 'COORDINATOR']]);
  const etologia = await mkUser('etologia', 'Eva', 'Etóloga', [
    [hg.id, 'ETHOLOGY'],
    [caacb.id, 'ETHOLOGY'],
  ]);
  const vet = await mkUser('veterinaria', 'Vera', 'Veterinaria', [
    [hg.id, 'VET'],
    [caacb.id, 'VET'],
  ]);
  const cms = await mkUser('paseador.cms', 'Pau', 'Paseador', [[hg.id, 'WALKER_CMS']]);
  const marta = await mkUser('marta', 'Marta', 'Ruiz', [[hg.id, 'VOLUNTEER']]);
  const diego = await mkUser('diego', 'Diego', 'Pérez', [[hg.id, 'VOLUNTEER']]);
  const volunteers = [marta, diego];
  for (let i = 0; i < 12; i++) {
    const fn = FIRST[(i + 2) % FIRST.length]!;
    const ln = LAST[(i * 3) % LAST.length]!;
    volunteers.push(
      await mkUser(`vol${String(i + 1).padStart(2, '0')}`, fn, ln, [[i < 8 ? hg.id : caacb.id, 'VOLUNTEER']]),
    );
  }
  const hgWalkers = [cms, ...volunteers.filter((_, i) => i < 10)];
  const caacbWalkers = volunteers.slice(10);

  const now = new Date();
  const yearAgo = new Date(now.getTime() - 365 * 86_400_000);
  const inYear = new Date(now.getTime() + 365 * 86_400_000);
  await prisma.gppLicense.create({
    data: {
      userId: cms.id,
      licenseRef: 'GPP-DEMO-0001',
      validFrom: yearAgo,
      expiresAt: inYear,
      verifiedById: coord.id,
    },
  });
  await prisma.gppLicense.create({
    data: {
      userId: marta.id,
      licenseRef: 'GPP-DEMO-0002',
      validFrom: yearAgo,
      expiresAt: inYear,
      verifiedById: coord.id,
    },
  });
  // Licencia CADUCADA para probar el bloqueo.
  await prisma.gppLicense.create({
    data: {
      userId: diego.id,
      licenseRef: 'GPP-DEMO-0003',
      validFrom: new Date(now.getTime() - 800 * 86_400_000),
      expiresAt: new Date(now.getTime() - 30 * 86_400_000),
      verifiedById: coord.id,
    },
  });

  for (const [center, uploader] of [
    [hg, coord],
    [caacb, coordC],
  ] as const) {
    await prisma.device.create({
      data: { centerId: center.id, label: `Tablet ${center.slug.toUpperCase()} 1`, kiosk: true },
    });
    const blocks = ['k1', 'k2', 'k3'];
    const boxes = [];
    for (let i = 0; i < 30; i++) {
      const code = `B${String(i + 1).padStart(2, '0')}`;
      boxes.push(
        await prisma.location.create({
          data: {
            centerId: center.id,
            code,
            name: `Box ${i + 1}`,
            type: 'BOX',
            capacity: 4,
            sceneKey: `${blocks[Math.floor(i / 10)]}-${String((i % 10) + 1).padStart(2, '0')}`,
          },
        }),
      );
    }
    const vetLoc = await prisma.location.create({
      data: { centerId: center.id, code: 'VET', name: 'Consulta veterinaria', type: 'VET', sceneKey: 'vet' },
    });
    await prisma.location.create({
      data: { centerId: center.id, code: 'COM', name: 'Comedor', type: 'DINING', sceneKey: 'dining' },
    });
    await prisma.location.create({
      data: { centerId: center.id, code: 'PATIO', name: 'Patio', type: 'YARD', sceneKey: 'yard' },
    });
    // Dependencias del recinto que también se limpian (sin representación 3D).
    const rooms = [];
    for (const [code, name, days] of [
      ['OFI', 'Oficina', 7],
      ['ASE', 'Aseos', 2],
      ['ALM', 'Almacén', 14],
      ['VES', 'Vestuario', 3],
    ] as const)
      rooms.push(
        await prisma.location.create({
          data: { centerId: center.id, code, name, type: 'OTHER', cleaningIntervalDays: days },
        }),
      );

    // Histórico de limpiezas: boxes cada ~2 días; unos pocos con la limpieza vencida.
    const cleanings: { centerId: string; locationId: string; cleanedAt: Date; cleanedById: string; note: string | null }[] = [];
    for (const [i, box] of boxes.entries()) {
      const lastDaysAgo = i % 9 === 4 ? 9 : i % 3;
      for (let k = 0; k < 4; k++)
        cleanings.push({
          centerId: center.id,
          locationId: box.id,
          cleanedAt: new Date(now.getTime() - (lastDaysAgo + k * 2) * 86_400_000 - (i % 5) * 3_600_000),
          cleanedById: uploader.id,
          note: k === 0 && i % 7 === 0 ? 'Desinfección completa' : null,
        });
    }
    for (const [i, room] of [vetLoc, ...rooms].entries())
      for (let k = 0; k < 3; k++)
        cleanings.push({
          centerId: center.id,
          locationId: room.id,
          cleanedAt: new Date(now.getTime() - (i === 2 ? 4 : 1 + k * 3) * 86_400_000 - k * 86_400_000),
          cleanedById: uploader.id,
          note: null,
        });
    await prisma.locationCleaning.createMany({ data: cleanings });

    console.log(`→ ${center.name}: 100 perros + retratos…`);
    const dogs: Awaited<ReturnType<typeof prisma.dog.create>>[] = [];
    for (let i = 0; i < 100; i++) {
      const breed = pick(BREEDS);
      const box = boxes[i % 30 === 7 ? (i + 1) % 30 : Math.floor(i / 3.4) % 30]!;
      const missingCode = i % 23 === 5;
      const dog = await prisma.dog.create({
        data: {
          centerId: center.id,
          name: DOG_NAMES[i % DOG_NAMES.length]! + (center.id === caacb.id && i % 3 === 0 ? ' II' : ''),
          externalCode: missingCode ? null : `${center.slug.toUpperCase()}-${String(1000 + i)}`,
          needsCodeReview: missingCode,
          breed,
          sex: rand() < 0.5 ? 'M' : 'F',
          birthDate: new Date(Date.UTC(2014 + int(0, 10), int(0, 11), int(1, 27))),
          weightKg: int(6, 42),
          status: i % 37 === 11 ? 'UNAVAILABLE' : 'PRESENT',
          isGpp: GPP_BREEDS.has(breed),
          muzzleSize: GPP_BREEDS.has(breed) ? pick(['M', 'L', 'XL']) : null,
          equipment: rand() < 0.3 ? pick(['Arnés antitirones', 'Collar martingale', 'Doble correa']) : null,
          handlingNote:
            rand() < 0.25
              ? pick([
                  'Reactivo con otros machos',
                  'Tira mucho al salir',
                  'Miedoso con ruidos',
                  'Sociable, ideal para iniciarse',
                ])
              : null,
          healthNote: rand() < 0.15 ? 'Tratamiento dermatológico en curso (dato ficticio).' : null,
          needsEarlyWalk: i % 8 === 2,
          // Determinista (sin consumir `rand`) para no alterar el resto de datos demo.
          dietNote:
            i % 11 === 3
              ? ['Pienso hipoalergénico', 'Ración blanda', 'Pienso renal'][Math.floor(i / 11) % 3]!
              : null,
        },
      });
      await prisma.dogLocation.create({
        data: {
          dogId: dog.id,
          locationId: box.id,
          validFrom: new Date(now.getTime() - int(20, 300) * 86_400_000),
          changedById: uploader.id,
          reason: 'Ingreso',
        },
      });
      const photo = await uploadPortrait(center.id, 'DOG', dog.id, dogSvg(dog.id), uploader.id);
      await prisma.dog.update({ where: { id: dog.id }, data: { photoAssetId: photo } });
      dogs.push(dog);
    }
    void vetLoc;

    // Restricciones estructuradas de ejemplo.
    await prisma.dogRestriction.create({
      data: {
        dogId: dogs[4]!.id,
        kind: 'ROLE_REQUIRED',
        requiredRole: 'WALKER_CMS',
        note: 'Solo personal CMS',
        createdById: etologia.id,
      },
    });
    await prisma.dogRestriction.create({
      data: {
        dogId: dogs[9]!.id,
        kind: 'AUTHORIZATION_REQUIRED',
        note: 'Antiguo «AUTO»',
        createdById: etologia.id,
      },
    });
    await prisma.dogRestriction.create({
      data: { dogId: dogs[15]!.id, kind: 'NO_GROUP_WALK', createdById: etologia.id },
    });

    // Autorizaciones (etología) para Marta y el paseador CMS en perros GPP y restringidos.
    const walkers = center.id === hg.id ? hgWalkers : caacbWalkers;
    for (const d of dogs.filter((x) => x.isGpp || x.id === dogs[9]!.id)) {
      for (const u of center.id === hg.id ? [marta, cms] : caacbWalkers.slice(0, 1)) {
        await prisma.dogAuthorization.create({
          data: { dogId: d.id, userId: u.id, grantedById: etologia.id, grantedAt: yearAgo },
        });
      }
    }
    // Diego tiene autorización para un GPP pero licencia caducada → bloqueo esperado.
    const gpp = dogs.find((d) => d.isGpp);
    if (gpp && center.id === hg.id)
      await prisma.dogAuthorization.create({
        data: { dogId: gpp.id, userId: diego.id, grantedById: etologia.id, grantedAt: yearAgo },
      });

    // Historial de paseos de los últimos 10 días: cada perro sale cada 1-2 días, así que nadie
    // supera el umbral de «Días sin paseo» (3)… salvo `forgotten`, que lleva 4-5 días sin salir.
    const tz = center.timezone;
    const today = localDate(now, tz);
    const todayStart = localDayRangeUtc(today, tz).start;
    const forgotten = dogs[25]!;
    let forgottenDays = 0;
    let walksCreated = 0;
    for (const d of dogs) {
      if (d.status !== 'PRESENT') continue;
      const every = int(1, 2);
      const lastDay = d.id === forgotten.id ? 4 : 1;
      for (let day = 10; day >= lastDay; day -= every) {
        if (d.id === forgotten.id) forgottenDays = day;
        const ref = new Date(todayStart.getTime() - day * 86_400_000);
        const startedAt = new Date(ref.getTime() + (9 + int(0, 8)) * 3_600_000 + int(0, 59) * 60_000);
        const mins = int(15, 45);
        const walker = pick(walkers);
        const w = await prisma.walkGroup.create({
          data: {
            centerId: center.id,
            walkerId: walker.id,
            status: 'COMPLETED',
            startedAt,
            endedAt: new Date(startedAt.getTime() + mins * 60_000),
            startSource: 'PWA',
            endSource: 'PWA',
          },
        });
        await prisma.walkDog.create({
          data: {
            walkGroupId: w.id,
            dogId: d.id,
            relieved: pick(['YES', 'YES', 'YES', 'NO', 'UNKNOWN'] as const),
          },
        });
        walksCreated++;
      }
    }
    // Paseos de hoy ya cerrados (si es pronto, quedan de madrugada ficticia).
    const elapsedToday = Math.max(0, now.getTime() - todayStart.getTime());
    for (const d of dogs.filter((x) => x.status === 'PRESENT').slice(40, 52)) {
      const startedAt = new Date(
        todayStart.getTime() + Math.min(elapsedToday * 0.4, 9 * 3_600_000) + int(0, 30) * 60_000,
      );
      const endedAt = new Date(Math.min(startedAt.getTime() + int(18, 35) * 60_000, now.getTime() - 60_000));
      if (endedAt <= startedAt) continue;
      const w = await prisma.walkGroup.create({
        data: {
          centerId: center.id,
          walkerId: pick(walkers).id,
          status: 'COMPLETED',
          startedAt,
          endedAt,
          startSource: 'WEB',
          endSource: 'WEB',
        },
      });
      await prisma.walkDog.create({ data: { walkGroupId: w.id, dogId: d.id, relieved: 'YES' } });
    }
    // Paseos ACTIVOS ahora (uno muy largo para disparar la alerta de paseo sin cerrar).
    const actives: [number[], number, number][] = [
      [[0], 18, 0],
      [[5], 22, 1],
      [[20, 21], 15, 2],
      [[30], 27, 3],
      [[60], 11, 4],
      [[70], 135, 5],
    ];
    for (const [idx, mins, wi] of actives) {
      const startedAt = new Date(now.getTime() - mins * 60_000);
      const ids = idx
        .map((k) => dogs[k]!)
        .filter((d) => d.status === 'PRESENT' && !d.isGpp)
        .map((d) => d.id);
      if (!ids.length) continue;
      const walker =
        center.id === hg.id
          ? [marta, diego, ...hgWalkers.slice(2)][wi % hgWalkers.length]!
          : caacbWalkers[wi % caacbWalkers.length]!;
      const w = await prisma.walkGroup.create({
        data: { centerId: center.id, walkerId: walker.id, status: 'ACTIVE', startedAt, startSource: 'PWA' },
      });
      for (const id of ids) {
        await prisma.walkDog.create({ data: { walkGroupId: w.id, dogId: id } });
        await prisma.activeDogWalk.create({ data: { dogId: id, walkGroupId: w.id, startedAt } });
      }
    }
    // Perro olvidado: la alerta que el planificador generaría en su próxima pasada.
    if (forgottenDays) {
      const box = await prisma.dogLocation.findFirst({
        where: { dogId: forgotten.id, validTo: null },
        include: { location: true },
      });
      await prisma.alert.create({
        data: {
          centerId: center.id,
          kind: 'DAYS_WITHOUT_WALK',
          severity: 'MEDIUM',
          title: `${box ? `${box.location.code} · ` : ''}${forgotten.name} · ${forgottenDays} días sin paseo`,
          entityType: 'Dog',
          entityId: forgotten.id,
          dogId: forgotten.id,
          sceneKey: box?.location.sceneKey ?? null,
          dedupeKey: `days:${forgotten.id}`,
        },
      });
    }
    // Avisos veterinarios pendientes + alertas.
    for (const k of [12, 47]) {
      const d = dogs[k]!;
      const box = await prisma.dogLocation.findFirst({
        where: { dogId: d.id, validTo: null },
        include: { location: true },
      });
      const n = await prisma.vetNotice.create({
        data: {
          centerId: center.id,
          dogId: d.id,
          requestedById: vet.id,
          dueAfterWalk: true,
          note: 'Revisión de oído tras el paseo (ficticio).',
        },
      });
      await prisma.alert.create({
        data: {
          centerId: center.id,
          kind: 'VET_PENDING',
          severity: 'MEDIUM',
          title: `Revisión pendiente · ${d.name}`,
          entityType: 'VetNotice',
          entityId: n.id,
          dogId: d.id,
          sceneKey: box?.location.sceneKey ?? null,
          dedupeKey: `vet:${n.id}`,
        },
      });
    }
    // Incidencias abiertas.
    const incDog = dogs[6]!;
    const incBox = await prisma.dogLocation.findFirst({
      where: { dogId: incDog.id, validTo: null },
      include: { location: true },
    });
    const inc = await prisma.incident.create({
      data: {
        centerId: center.id,
        dogId: incDog.id,
        type: 'Conducta',
        severity: 'MEDIUM',
        description: 'Ladridos continuos y agitación observados en el box (ficticio).',
        reportedById: cms.id,
        assignedToId: center.id === hg.id ? marta.id : null,
        occurredAt: new Date(now.getTime() - 8 * 60_000),
      },
    });
    await prisma.alert.create({
      data: {
        centerId: center.id,
        kind: 'INCIDENT',
        severity: 'MEDIUM',
        title: `${incBox?.location.code ?? ''} · Conducta`,
        description: inc.description,
        entityType: 'Incident',
        entityId: inc.id,
        dogId: incDog.id,
        sceneKey: incBox?.location.sceneKey ?? null,
        dedupeKey: `incident:${inc.id}`,
        assignedToId: center.id === hg.id ? marta.id : null,
      },
    });
    const inc2 = await prisma.incident.create({
      data: {
        centerId: center.id,
        type: 'Material',
        severity: 'LOW',
        description: 'Correa deteriorada en el comedor (ficticio).',
        reportedById: coord.id,
        occurredAt: new Date(now.getTime() - 41 * 60_000),
      },
    });
    await prisma.alert.create({
      data: {
        centerId: center.id,
        kind: 'INCIDENT',
        severity: 'LOW',
        title: 'Comedor · Material',
        entityType: 'Incident',
        entityId: inc2.id,
        sceneKey: 'dining',
        dedupeKey: `incident:${inc2.id}`,
      },
    });
    console.log(`   ${walksCreated} paseos históricos`);
    await seedCareDemo(prisma, center.id);
    console.log('   cuidados, plan de comedor e inventario demo');
  }

  console.log('→ Retratos de personas…');
  for (const u of await prisma.user.findMany()) {
    const photo = await uploadPortrait(
      null,
      'USER',
      u.id,
      personSvg(u.id, `${u.firstName[0]}${u.lastName[0]}`),
      admin.id,
    );
    await prisma.user.update({ where: { id: u.id }, data: { photoAssetId: photo } });
  }
  await prisma.registrationRequest.create({
    data: {
      username: 'nueva.voluntaria',
      firstName: 'Noa',
      lastName: 'Solicitante',
      email: 'noa@demo.kanimasave.invalid',
      passwordHash,
      centerId: hg.id,
    },
  });
  console.log(`\n✔ Seed completado. Usuarios demo (contraseña «${DEMO_PASSWORD}»):`);
  console.log(
    '  admin · coordinacion · etologia · veterinaria · paseador.cms · marta (GPP vigente) · diego (GPP caducada) · vol01…vol12',
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
