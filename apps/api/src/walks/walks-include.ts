import type { Prisma } from '../generated/prisma/client.js';

export const walkInclude = {
  walker: { select: { id: true, firstName: true, lastName: true, photoAssetId: true } },
  dogs: {
    include: {
      dog: {
        select: {
          id: true,
          name: true,
          photoAssetId: true,
          locations: { where: { validTo: null }, select: { location: { select: { code: true } } } },
        },
      },
    },
  },
} satisfies Prisma.WalkGroupInclude;

export type WalkRow = Prisma.WalkGroupGetPayload<{ include: typeof walkInclude }>;
