import { Injectable } from '@nestjs/common';
import { parse } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import type { AuthContext } from '../common/context.js';
import { Errors } from '../common/errors.js';
import { AccessService } from '../access/access.service.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimeService } from '../realtime/realtime.module.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface ImportRow {
  rowNumber: number;
  source: Record<string, string>;
  name: string;
  boxCode: string | null;
  externalCode: string | null;
  breed: string | null;
  sex: 'M' | 'F' | null;
  isGpp: boolean;
  needsEarlyWalk: boolean;
  notes: string | null;
  needsCodeReview: boolean;
  skip?: boolean;
  errors: string[];
  warnings: string[];
}

const HEADER_MAP: [RegExp, keyof ImportRow | 'flags' | 'suri'][] = [
  [/^(nombre|name|perro)$/, 'name'],
  [/^(box|ubicacion|jaula|caseta|chenil)$/, 'boxCode'],
  [/^(codigo|code|cod|chip|externalcode|id|n|num|numero)$/, 'externalCode'],
  [/^(raza|breed)$/, 'breed'],
  [/^(sexo|sex)$/, 'sex'],
  [/^(gpp|ppp|potencialmente peligroso)$/, 'isGpp'],
  [/^(ap|aguanta|aguanta el pipi|pipi)$/, 'needsEarlyWalk'],
  [/^(notas|observaciones|obs|comentarios|flags|codigos)$/, 'notes'],
];

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

const truthy = (v: string) => /^(si|sí|s|x|yes|y|1|true|gpp|ap|1h)/i.test(v.trim());

/**
 * Importación CSV/XLSX con PREVISUALIZACIÓN (§0.1, Fase 1): valida códigos duplicados, marca registros
 * pendientes de corrección y NO convierte abreviaturas libres en reglas restrictivas (§3.3).
 */
@Injectable()
export class DogImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
  ) {}

  async parseFile(buffer: Buffer, filename: string): Promise<Record<string, string>[]> {
    if (/\.xlsx$/i.test(filename)) {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer as unknown as ArrayBuffer);
      const ws = wb.worksheets[0];
      if (!ws) throw Errors.invalid('IMPORT_EMPTY', 'El libro no tiene hojas.');
      const rows: Record<string, string>[] = [];
      let headers: string[] = [];
      ws.eachRow({ includeEmpty: false }, (row, i) => {
        const values = (row.values as unknown[]).slice(1).map((v) => cellText(v));
        if (i === 1) headers = values;
        else rows.push(Object.fromEntries(headers.map((h, k) => [h, values[k] ?? ''])));
      });
      return rows;
    }
    if (/\.csv$/i.test(filename) || /\.txt$/i.test(filename)) {
      const text = buffer.toString('utf8').replace(/^﻿/, '');
      const firstLine = text.split(/\r?\n/)[0] ?? '';
      const delimiter =
        (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
      return parse(text, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        delimiter,
        relax_column_count: true,
      }) as Record<string, string>[];
    }
    throw Errors.invalid('IMPORT_FORMAT', 'Formato no soportado: use CSV o XLSX.');
  }

  async preview(ctx: AuthContext, centerId: string, buffer: Buffer, filename: string) {
    this.access.require(ctx, centerId, 'dog.import');
    const records = await this.parseFile(buffer, filename);
    if (records.length === 0) throw Errors.invalid('IMPORT_EMPTY', 'El archivo no contiene filas.');
    if (records.length > 2000) throw Errors.invalid('IMPORT_TOO_LARGE', 'Máximo 2000 filas por importación.');
    const rows = records.map((r, i) => this.mapRow(r, i + 2));
    await this.validate(centerId, rows);
    return {
      filename,
      rows,
      summary: {
        total: rows.length,
        valid: rows.filter((r) => r.errors.length === 0).length,
        withErrors: rows.filter((r) => r.errors.length > 0).length,
        withWarnings: rows.filter((r) => r.warnings.length > 0).length,
      },
    };
  }

  private mapRow(source: Record<string, string>, rowNumber: number): ImportRow {
    const row: ImportRow = {
      rowNumber,
      source,
      name: '',
      boxCode: null,
      externalCode: null,
      breed: null,
      sex: null,
      isGpp: false,
      needsEarlyWalk: false,
      notes: null,
      needsCodeReview: false,
      errors: [],
      warnings: [],
    };
    const freeText: string[] = [];
    for (const [rawKey, rawVal] of Object.entries(source)) {
      const key = norm(rawKey);
      const val = String(rawVal ?? '').trim();
      const target = HEADER_MAP.find(([re]) => re.test(key))?.[1];
      if (!val) continue;
      switch (target) {
        case 'name':
          row.name = val;
          break;
        case 'boxCode':
          row.boxCode = val.toUpperCase();
          break;
        case 'externalCode':
          row.externalCode = val.toUpperCase();
          break;
        case 'breed':
          row.breed = val;
          break;
        case 'sex':
          row.sex = /^(m|macho|male)/i.test(val) ? 'M' : /^(h|f|hembra|female)/i.test(val) ? 'F' : null;
          break;
        case 'isGpp':
          row.isGpp = truthy(val);
          if (/auto/i.test(val)) freeText.push(val);
          break;
        case 'needsEarlyWalk':
          row.needsEarlyWalk = truthy(val);
          break;
        case 'notes':
          freeText.push(val);
          break;
        default:
          break;
      }
    }
    const flags = freeText.join(' ');
    if (/\bAP\b/i.test(flags)) row.needsEarlyWalk = true;
    if (/\b1H\b/i.test(flags)) {
      row.needsEarlyWalk = true;
      row.warnings.push('«1H» interpretado como paseo a primera hora (prioridad temprana). Revise.');
    }
    if (/\bGPP\b/i.test(flags)) row.isGpp = true;
    if (/\bAUTO(RIZADO)?\b/i.test(flags))
      row.warnings.push(
        'Contiene «AUTO/AUTORIZADO»: requiere autorizaciones individuales. No se crean reglas automáticamente; concédalas desde la ficha.',
      );
    row.notes = freeText.length ? freeText.join(' · ') : null;
    return row;
  }

  private async validate(centerId: string, rows: ImportRow[]) {
    const codes = new Map<string, number[]>();
    for (const r of rows) {
      if (!r.name) r.errors.push('Falta el nombre.');
      if (r.externalCode) codes.set(r.externalCode, [...(codes.get(r.externalCode) ?? []), r.rowNumber]);
      else {
        r.needsCodeReview = true;
        r.warnings.push('Sin código: se marcará «pendiente de corrección».');
      }
      if (!r.boxCode) r.warnings.push('Sin box: quedará sin ubicación (patio).');
    }
    for (const [code, lines] of codes) {
      if (lines.length > 1)
        for (const r of rows.filter((x) => x.externalCode === code))
          r.errors.push(`Código ${code} duplicado en el archivo (filas ${lines.join(', ')}).`);
    }
    const existing = await this.prisma.dog.findMany({
      where: { centerId, deletedAt: null, externalCode: { in: [...codes.keys()] } },
      select: { externalCode: true, name: true },
    });
    const ex = new Map(existing.map((e) => [e.externalCode!, e.name]));
    for (const r of rows) {
      if (r.externalCode && ex.has(r.externalCode))
        r.errors.push(`Ya existe un perro con código ${r.externalCode} (${ex.get(r.externalCode)}).`);
    }
    const boxes = await this.prisma.location.findMany({ where: { centerId }, select: { code: true } });
    const known = new Set(boxes.map((b) => b.code.toUpperCase()));
    for (const r of rows)
      if (r.boxCode && !known.has(r.boxCode)) r.warnings.push(`El box ${r.boxCode} no existe: se creará.`);
  }

  async commit(ctx: AuthContext, centerId: string, filename: string, input: ImportRow[]) {
    this.access.require(ctx, centerId, 'dog.import');
    const rows = input
      .filter((r) => !r.skip)
      .map((r) => ({
        ...r,
        errors: [] as string[],
        warnings: [] as string[],
        externalCode: r.externalCode?.trim().toUpperCase() || null,
        boxCode: r.boxCode?.trim().toUpperCase() || null,
      }));
    await this.validate(centerId, rows);
    const invalid = rows.filter((r) => r.errors.length);
    if (invalid.length)
      throw Errors.invalid('IMPORT_INVALID', 'Corrija las filas con errores o márquelas para omitir.', {
        rows: invalid.map((r) => ({ rowNumber: r.rowNumber, errors: r.errors })),
      });
    const created = await this.prisma.$transaction(
      async (tx) => {
        const locByCode = new Map(
          (await tx.location.findMany({ where: { centerId } })).map((l) => [l.code.toUpperCase(), l]),
        );
        let n = 0;
        for (const r of rows) {
          let loc = r.boxCode ? locByCode.get(r.boxCode) : undefined;
          if (r.boxCode && !loc) {
            loc = await tx.location.create({
              data: { centerId, code: r.boxCode, name: `Box ${r.boxCode}`, type: 'BOX' },
            });
            locByCode.set(r.boxCode, loc);
          }
          const dog = await tx.dog.create({
            data: {
              centerId,
              name: r.name.trim(),
              externalCode: r.externalCode,
              breed: r.breed,
              sex: r.sex,
              isGpp: r.isGpp,
              needsEarlyWalk: r.needsEarlyWalk,
              handlingNote: r.notes,
              needsCodeReview: r.needsCodeReview || !r.externalCode,
            },
          });
          if (loc)
            await tx.dogLocation.create({
              data: { dogId: dog.id, locationId: loc.id, changedById: ctx.user.id, reason: 'Importación' },
            });
          await this.audit.log(
            ctx,
            {
              action: 'dog.import.row',
              entity: 'Dog',
              entityId: dog.id,
              centerId,
              after: { source: r.source, filename },
            },
            tx,
          );
          n++;
        }
        await this.audit.log(
          ctx,
          {
            action: 'dog.import',
            entity: 'Center',
            entityId: centerId,
            centerId,
            after: { filename, created: n, skipped: input.length - rows.length },
          },
          tx,
        );
        return n;
      },
      { timeout: 60_000 },
    );
    this.realtime.emit(centerId, 'dog.updated', centerId);
    return { created, skipped: input.length - rows.length };
  }
}

function cellText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    const o = v as { text?: string; result?: unknown; richText?: { text: string }[] };
    if (o.richText) return o.richText.map((t) => t.text).join('');
    if (o.text) return o.text;
    if (o.result !== undefined) return String(o.result);
    if (v instanceof Date) return v.toISOString().slice(0, 10);
  }
  return String(v);
}
