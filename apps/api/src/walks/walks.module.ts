import { Body, Controller, Get, Headers, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Ctx, type AuthContext } from '../common/context.js';
import { Errors } from '../common/errors.js';
import { DogsModule } from '../dogs/dogs.module.js';
import { WalksService } from './walks.service.js';

export class StartWalkDto {
  @IsUUID() clientOperationId!: string;
  @IsOptional() @IsUUID() walkId?: string;
  @IsOptional() @IsUUID() deviceId?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(4) @IsUUID('all', { each: true }) dogIds!: string[];
  @IsOptional() @IsDateString() startedAtClient?: string;
  @IsOptional() @IsString() @MaxLength(60) clientTimezone?: string;
  @IsOptional() @IsBoolean() confirmWarnings?: boolean;
}

export class DogResultDto {
  @IsUUID() dogId!: string;
  @IsIn(['YES', 'NO', 'UNKNOWN']) relieved!: 'YES' | 'NO' | 'UNKNOWN';
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}

export class CompleteWalkDto {
  @IsUUID() clientOperationId!: string;
  @IsOptional() @IsDateString() endedAtClient?: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => DogResultDto) dogResults!: DogResultDto[];
}

export class CorrectWalkDto {
  @IsString() @Length(5, 500) reason!: string;
  @IsOptional() @IsDateString() startedAt?: string;
  @IsOptional() @IsDateString() endedAt?: string;
  @IsOptional() @IsIn(['COMPLETED', 'CANCELLED']) status?: 'COMPLETED' | 'CANCELLED';
}

class EvaluateDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(4) @IsUUID('all', { each: true }) dogIds!: string[];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Controller()
export class WalksController {
  constructor(private readonly walks: WalksService) {}

  /** Inicia una salida (uno o varios perros). Idempotente con `Idempotency-Key`. */
  @Post('centers/:centerId/walks')
  start(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: StartWalkDto,
    @Headers('idempotency-key') key?: string,
  ) {
    if (key && !UUID_RE.test(key))
      throw Errors.invalid('INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key debe ser un UUID.');
    return this.walks.start(ctx, centerId, dto, {
      source: 'WEB',
      idempotencyKey: key,
      deviceId: dto.deviceId ?? null,
    });
  }

  /** Evaluación previa de políticas (para mostrar bloqueos/avisos antes de iniciar). */
  @Post('centers/:centerId/walks/evaluate')
  evaluate(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: EvaluateDto,
  ) {
    return this.walks.evaluate(ctx, centerId, dto.dogIds, new Date());
  }

  @Get('centers/:centerId/walks')
  list(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Query('status') status?: string,
    @Query('dogId') dogId?: string,
    @Query('walkerId') walkerId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    if (status && !['ACTIVE', 'COMPLETED', 'CANCELLED', 'CORRECTION_REQUIRED'].includes(status))
      throw Errors.invalid('INVALID_STATUS', 'Estado no válido.');
    return this.walks.list(ctx, centerId, { status, dogId, walkerId, from, to });
  }

  @Get('walks/:id')
  get(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.walks.get(ctx, id);
  }

  @Post('walks/:id/complete')
  complete(
    @Ctx() ctx: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompleteWalkDto,
    @Headers('idempotency-key') key?: string,
  ) {
    if (key && !UUID_RE.test(key))
      throw Errors.invalid('INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key debe ser un UUID.');
    return this.walks.complete(ctx, id, dto, { source: 'WEB', idempotencyKey: key });
  }

  @Post('walks/:id/correct')
  correct(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CorrectWalkDto) {
    return this.walks.correct(ctx, id, dto);
  }

  @Get('centers/:centerId/daily-board')
  dailyBoard(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Query('date') date?: string,
  ) {
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Errors.invalid('INVALID_DATE', 'Fecha YYYY-MM-DD.');
    return this.walks.dailyBoard(ctx, centerId, date);
  }
}

@Module({
  imports: [DogsModule],
  providers: [WalksService],
  controllers: [WalksController],
  exports: [WalksService],
})
export class WalksModule {}
