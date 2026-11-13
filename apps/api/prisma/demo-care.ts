/**
 * Datos demo (100 % ficticios) de cuidados veterinarios, plan de comedor e inventario. Se usa desde
 * `seed.ts` y, sin borrar nada, desde `seed-care-demo.ts` para completar una base ya sembrada.
 */
import { localDate } from '@kanimasave/shared';
import type { PrismaClient } from '../src/generated/prisma/client.js';

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const plus = (iso: string, n: number) => {
  const d = day(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d;
};

export async function seedCareDemo(prisma: PrismaClient, centerId: string): Promise<boolean> {
  if (await prisma.inventoryItem.count({ where: { centerId } })) return false;
  const center = await prisma.center.findUniqueOrThrow({ where: { id: centerId } });
  const today = localDate(new Date(), center.timezone);
  const byRole = async (role: 'VET' | 'WALKER_CMS' | 'COORDINATOR') =>
    (await prisma.membership.findFirst({ where: { centerId, role, active: true } }))?.userId;
  const vetId = (await byRole('VET')) ?? (await byRole('COORDINATOR'))!;
  const cmsId = (await byRole('WALKER_CMS')) ?? vetId;
  const dogs = await prisma.dog.findMany({
    where: { centerId, deletedAt: null, status: 'PRESENT' },
    orderBy: { createdAt: 'asc' },
    include: { locations: { where: { validTo: null }, include: { location: true } } },
  });
  if (dogs.length < 16) return false;

  const item = async (
    area: 'VET' | 'DINING',
    name: string,
    category: string,
    unit: string,
    quantity: number,
    minQuantity: number | null,
    place: string,
    expiresInDays?: number,
  ) => {
    const i = await prisma.inventoryItem.create({
      data: {
        centerId,
        area,
        name,
        category,
        unit,
        quantity,
        minQuantity,
        place,
        expiresAt: expiresInDays !== undefined ? plus(today, expiresInDays) : null,
      },
    });
    await prisma.inventoryMovement.create({
      data: {
        itemId: i.id,
        centerId,
        delta: quantity,
        reason: 'IN',
        note: 'Inventario inicial',
        createdById: vetId,
      },
    });
    return i;
  };

  // Comida (comedor)
  const adult = await item(
    'DINING',
    'Pienso adulto (sacos 15 kg)',
    'Pienso seco',
    'kg',
    330,
    15,
    'Almacén comedor',
    240,
  );
  const senior = await item(
    'DINING',
    'Pienso senior light',
    'Pienso seco',
    'kg',
    45,
    5,
    'Almacén comedor',
    200,
  );
  const puppy = await item('DINING', 'Pienso cachorro', 'Pienso seco', 'kg', 28, 4, 'Almacén comedor', 180);
  const renal = await item(
    'DINING',
    'Dieta veterinaria renal',
    'Dieta veterinaria',
    'kg',
    2.2,
    3,
    'Estante B',
    150,
  );
  const gastro = await item(
    'DINING',
    'Dieta gastrointestinal húmeda',
    'Comida húmeda',
    'kg',
    4.8,
    2,
    'Estante B',
    90,
  );
  await item('DINING', 'Premios de entrenamiento', 'Premios', 'kg', 1.6, 1, 'Estante A', 20);

  // Botiquín y material (veterinaria)
  const melox = await item(
    'VET',
    'Meloxicam 1,5 mg/ml suspensión',
    'Medicamento',
    'ml',
    85,
    30,
    'Farmacia · cajón 1',
    300,
  );
  const amox = await item(
    'VET',
    'Amoxicilina/clavulánico 250 mg',
    'Medicamento',
    'comp',
    22,
    20,
    'Farmacia · cajón 2',
    400,
  );
  const omep = await item('VET', 'Omeprazol 20 mg', 'Medicamento', 'comp', 28, 10, 'Farmacia · cajón 2', 500);
  await item(
    'VET',
    'Antiparasitario externo (pipetas)',
    'Antiparasitario',
    'ud',
    6,
    10,
    'Farmacia · armario',
    365,
  );
  await item('VET', 'Vendas cohesivas 5 cm', 'Material de curas', 'ud', 14, 5, 'Carro de curas');
  await item('VET', 'Gasas estériles', 'Material de curas', 'ud', 40, 20, 'Carro de curas', 700);
  await item('VET', 'Clorhexidina 2 %', 'Higiene', 'ml', 450, 200, 'Carro de curas', 25);

  // Plan de alimentación de cada perro
  for (const [i, d] of dogs.entries()) {
    const food = d.dietNote
      ? d.dietNote.includes('renal')
        ? renal
        : d.dietNote.includes('blanda')
          ? gastro
          : adult
      : i % 13 === 4
        ? puppy
        : i % 9 === 5
          ? senior
          : adult;
    await prisma.dog.update({
      where: { id: d.id },
      data: {
        foodItemId: food.id,
        rationGrams: food === puppy ? 150 : 200 + ((i * 37) % 9) * 25,
        mealShifts: food === puppy ? ['MORNING', 'MIDDAY', 'EVENING'] : ['MORNING', 'EVENING'],
      },
    });
  }

  // Pautas de medicación
  const plan = async (
    dog: (typeof dogs)[number],
    medication: string,
    dose: string,
    times: string[],
    withFood: boolean,
    days: number | null,
    itemId: string | null,
    doseAmount: number | null,
    instructions?: string,
  ) =>
    prisma.medicationPlan.create({
      data: {
        centerId,
        dogId: dog.id,
        medication,
        dose,
        times,
        withFood,
        startDate: plus(today, -2),
        endDate: days === null ? null : plus(today, days),
        itemId,
        doseAmount,
        instructions: instructions ?? null,
        createdById: vetId,
      },
    });
  await plan(
    dogs[2]!,
    'Meloxicam',
    '0,5 ml',
    ['08:00'],
    true,
    5,
    melox.id,
    0.5,
    'Antiinflamatorio (ficticio).',
  );
  await plan(dogs[5]!, 'Amoxicilina/clavulánico', '1 comprimido', ['08:00', '20:00'], true, 4, amox.id, 1);
  await plan(
    dogs[9]!,
    'Omeprazol',
    '1 comprimido',
    ['07:30'],
    false,
    null,
    omep.id,
    1,
    'En ayunas, 30 min antes de comer.',
  );
  await plan(dogs[12]!, 'Gotas óticas', '3 gotas oído derecho', ['09:00', '21:00'], false, 6, null, null);

  // Seguimientos
  const followUp = (dog: (typeof dogs)[number], title: string, offset: number) =>
    prisma.vetFollowUp.create({
      data: { centerId, dogId: dog.id, title, dueDate: plus(today, offset), createdById: vetId },
    });
  await followUp(dogs[3]!, 'Control de peso', 0);
  await followUp(dogs[14]!, 'Retirar puntos de sutura', -1);
  await followUp(dogs[7]!, 'Revisar herida de la pata delantera', 1);

  // Incidencias que requieren veterinario
  const incident = async (
    dog: (typeof dogs)[number],
    type: string,
    severity: 'MEDIUM' | 'HIGH',
    description: string,
    minsAgo: number,
  ) => {
    const i = await prisma.incident.create({
      data: {
        centerId,
        dogId: dog.id,
        type,
        severity,
        description,
        needsVet: true,
        reportedById: cmsId,
        occurredAt: new Date(Date.now() - minsAgo * 60_000),
      },
    });
    await prisma.alert.create({
      data: {
        centerId,
        kind: 'INCIDENT',
        severity,
        title: `${dog.name} · ${type}`,
        description,
        entityType: 'Incident',
        entityId: i.id,
        dogId: dog.id,
        sceneKey: dog.locations[0]?.location.sceneKey ?? null,
        dedupeKey: `incident:${i.id}`,
      },
    });
  };
  await incident(
    dogs[4]!,
    'Lesión o salud observada',
    'MEDIUM',
    'Cojea de la pata trasera izquierda al volver del paseo (ficticio).',
    35,
  );
  await incident(
    dogs[10]!,
    'Mordedura',
    'HIGH',
    'Pequeña herida en la oreja tras juego brusco en el patio (ficticio).',
    90,
  );
  return true;
}
