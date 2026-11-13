import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Ctx, type AuthContext } from '../common/context.js';
import { Errors } from '../common/errors.js';
import { DogStateService } from './dog-state.service.js';
import { DogsService } from './dogs.service.js';
import { DogImportService, type ImportRow } from './import.service.js';

export class DogWriteDto {
  @IsOptional() @IsString() @Length(1, 80) name?: string;
  @IsOptional() @IsString() @MaxLength(40) externalCode?: string | null;
  @IsOptional() @IsString() @MaxLength(60) suriId?: string | null;
  @IsOptional() @IsString() @MaxLength(80) breed?: string | null;
  @IsOptional() @IsIn(['M', 'F', null]) sex?: 'M' | 'F' | null;
  @IsOptional() @IsDateString() birthDate?: string | null;
  @IsOptional() @IsNumber() @Min(0) @Max(120) weightKg?: number | null;
  @IsOptional() @IsIn(['PRESENT', 'UNAVAILABLE', 'LEFT', 'ADOPTED']) status?:
    'PRESENT' | 'UNAVAILABLE' | 'LEFT' | 'ADOPTED';
  @IsOptional() @IsBoolean() isGpp?: boolean;
  @IsOptional() @IsBoolean() needsEarlyWalk?: boolean;
  @IsOptional() @IsString() @MaxLength(40) muzzleSize?: string | null;
  @IsOptional() @IsString() @MaxLength(200) equipment?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) handlingNote?: string | null;
  @IsOptional() @IsString() @MaxLength(4000) healthNote?: string | null;
  @IsOptional() @IsString() @MaxLength(300) dietNote?: string | null;
  @IsOptional() @IsBoolean() needsCodeReview?: boolean;
  @IsOptional() @IsUUID() locationId?: string | null;
  @IsOptional() @IsInt() version?: number;
}

class MoveDto {
  @IsUUID() locationId!: string;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

class RestrictionDto {
  @IsIn(['ROLE_REQUIRED', 'SPECIFIC_USER', 'AUTHORIZATION_REQUIRED', 'NO_GROUP_WALK']) kind!: string;
  @IsOptional()
  @IsIn(['ADMIN', 'COORDINATOR', 'WALKER_CMS', 'VOLUNTEER', 'ETHOLOGY', 'VET'])
  requiredRole?: string;
  @IsOptional() @IsUUID() specificUserId?: string;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

class GrantAuthorizationDto {
  @IsUUID() userId!: string;
  @IsOptional() @IsDateString() expiresAt?: string;
  @IsOptional() @IsString() @MaxLength(40) scope?: string;
}

class RevokeDto {
  @IsString() @Length(3, 300) reason!: string;
}

class ImportRowDto implements Partial<ImportRow> {
  @IsInt() rowNumber!: number;
  @IsOptional() source!: Record<string, string>;
  @IsString() @MaxLength(80) name!: string;
  @IsOptional() @IsString() boxCode!: string | null;
  @IsOptional() @IsString() externalCode!: string | null;
  @IsOptional() @IsString() breed!: string | null;
  @IsOptional() @IsIn(['M', 'F', null]) sex!: 'M' | 'F' | null;
  @IsBoolean() isGpp!: boolean;
  @IsBoolean() needsEarlyWalk!: boolean;
  @IsOptional() @IsString() notes!: string | null;
  @IsBoolean() needsCodeReview!: boolean;
  @IsOptional() @IsBoolean() skip?: boolean;
}

class ImportCommitDto {
  @IsString() @MaxLength(200) filename!: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => ImportRowDto) rows!: ImportRowDto[];
}

@Controller()
export class DogsController {
  constructor(
    private readonly dogs: DogsService,
    private readonly importer: DogImportService,
  ) {}

  @Get('centers/:centerId/dogs')
  list(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Query('search') search?: string,
    @Query('locationId') locationId?: string,
    @Query('status') status?: string,
  ) {
    return this.dogs.list(ctx, centerId, { search: search?.slice(0, 60), locationId, status });
  }

  @Post('centers/:centerId/dogs')
  create(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: DogWriteDto,
  ) {
    return this.dogs.create(ctx, centerId, dto);
  }

  @Get('dogs/:id')
  detail(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.dogs.detail(ctx, id);
  }

  @Patch('dogs/:id')
  update(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DogWriteDto) {
    return this.dogs.update(ctx, id, dto);
  }

  @Get('dogs/:id/walks')
  walks(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.dogs.dogWalks(ctx, id);
  }

  @Post('dogs/:id/movements')
  move(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveDto) {
    return this.dogs.move(ctx, id, dto.locationId, dto.reason);
  }

  @Post('dogs/:id/restrictions')
  addRestriction(
    @Ctx() ctx: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RestrictionDto,
  ) {
    return this.dogs.addRestriction(ctx, id, dto);
  }

  @Post('restrictions/:id/revoke')
  revokeRestriction(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.dogs.revokeRestriction(ctx, id);
  }

  @Get('dogs/:id/authorizations')
  async authorizations(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const d = await this.dogs.detail(ctx, id);
    if (!d.authorizations) throw Errors.forbidden();
    return d.authorizations;
  }

  @Post('dogs/:id/authorizations')
  grant(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GrantAuthorizationDto) {
    return this.dogs.grantAuthorization(ctx, id, dto);
  }

  @Post('authorizations/:id/revoke')
  revoke(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RevokeDto) {
    return this.dogs.revokeAuthorization(ctx, id, dto.reason);
  }

  @Post('centers/:centerId/dogs/import/preview')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } }))
  preview(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @UploadedFile() file?: { buffer: Buffer; originalname: string },
  ) {
    if (!file) throw Errors.invalid('FILE_REQUIRED', 'Adjunte un archivo CSV o XLSX.');
    return this.importer.preview(ctx, centerId, file.buffer, file.originalname);
  }

  @Post('centers/:centerId/dogs/import/commit')
  commit(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: ImportCommitDto,
  ) {
    return this.importer.commit(ctx, centerId, dto.filename, dto.rows as ImportRow[]);
  }
}

@Module({
  providers: [DogsService, DogStateService, DogImportService],
  controllers: [DogsController],
  exports: [DogsService, DogStateService],
})
export class DogsModule {}
