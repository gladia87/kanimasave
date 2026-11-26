import { Body, Controller, Get, Global, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { Ctx, type AuthContext } from '../common/context.js';
import { MediaService, type OwnerType } from './media.service.js';

class PrepareUploadDto {
  @IsIn(['DOG', 'USER', 'INCIDENT']) ownerType!: OwnerType;
  @IsUUID() ownerId!: string;
  @IsString() mimeType!: string;
  @IsInt() @Min(1) @Max(2 * 1024 * 1024 * 1024) size!: number;
  /** Pie de foto (solo evidencias de incidencias). */
  @IsOptional() @IsString() @MaxLength(300) caption?: string;
}

class CompleteUploadDto {
  @IsUUID() assetId!: string;
}

@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post('uploads/prepare')
  prepare(@Ctx() ctx: AuthContext, @Body() dto: PrepareUploadDto) {
    return this.media.prepare(ctx, dto);
  }

  @Post('uploads/complete')
  complete(@Ctx() ctx: AuthContext, @Body() dto: CompleteUploadDto) {
    return this.media.complete(ctx, dto.assetId);
  }

  @Get(':id/access')
  accessUrl(
    @Ctx() ctx: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('variant') variant?: string,
  ) {
    return this.media.accessUrl(ctx, id, variant === 'full' ? 'full' : 'thumb');
  }
}

@Global()
@Module({ providers: [MediaService], controllers: [MediaController], exports: [MediaService] })
export class MediaModule {}
