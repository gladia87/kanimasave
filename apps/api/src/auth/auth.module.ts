import { Body, Controller, Get, HttpCode, Module, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { config, sessionCookieName } from '../config.js';
import { Ctx, Public, type AuthContext, type KanimaSaveRequest } from '../common/context.js';
import { Errors } from '../common/errors.js';
import { AuthService } from './auth.service.js';
import { BootstrapAdminService } from './bootstrap-admin.service.js';
import { SessionGuard } from './session.guard.js';

class LoginDto {
  @IsString() @Length(1, 120) username!: string;
  @IsString() @Length(1, 200) password!: string;
}

class RegisterRequestDto {
  @IsString() @Length(1, 60) centerSlug!: string;
  @IsString() @Length(3, 40) username!: string;
  @IsString() @Length(10, 200) password!: string;
  @IsString() @Length(1, 80) firstName!: string;
  @IsString() @Length(1, 120) lastName!: string;
  @IsOptional() @IsEmail() @MaxLength(200) email?: string;
}

class AcceptInvitationDto {
  @IsString() @Length(20, 200) token!: string;
  @IsString() @Length(3, 40) username!: string;
  @IsString() @Length(10, 200) password!: string;
  @IsString() @Length(1, 80) firstName!: string;
  @IsString() @Length(1, 120) lastName!: string;
  @IsOptional() @IsEmail() @MaxLength(200) email?: string;
}

class ChangePasswordDto {
  @IsString() currentPassword!: string;
  @IsString() @Length(10, 200) newPassword!: string;
}

/** Límite de intentos por IP y minuto (configurable; los tests lo relajan). */
const authLimit = (n: number) => () => Number(process.env['AUTH_RATE_LIMIT'] ?? n);

/** Cookie de sesión (httpOnly) tras un login correcto. */
export function setSessionCookie(
  req: KanimaSaveRequest,
  res: Response,
  token: string,
  expiresAt: Date,
): void {
  res.cookie(sessionCookieName(req.header('x-client-app')), token, {
    httpOnly: true,
    secure: config.cookie.secure,
    sameSite: 'lax',
    domain: config.cookie.domain,
    path: '/',
    expires: expiresAt,
  });
}

/** Comprobación de Origin para endpoints públicos con cookies (defensa CSRF de login). */
function assertOrigin(req: KanimaSaveRequest): void {
  const origin = req.header('origin');
  if (origin && !config.corsOrigins.includes(origin)) throw Errors.forbidden('Origen no permitido.');
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { limit: authLimit(8), ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() req: KanimaSaveRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertOrigin(req);
    const deviceId = req.header('x-device-id');
    const { token, expiresAt } = await this.auth.login(dto.username, dto.password, {
      ip: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
      deviceId: deviceId && /^[0-9a-f-]{36}$/i.test(deviceId) ? deviceId : null,
      requestId: req.requestId,
    });
    setSessionCookie(req, res, token, expiresAt);
    return { ok: true, expiresAt: expiresAt.toISOString() };
  }

  @Post('logout')
  @HttpCode(200)
  async logout(
    @Ctx() ctx: AuthContext,
    @Req() req: KanimaSaveRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.logout(ctx);
    res.clearCookie(sessionCookieName(req.header('x-client-app')), {
      path: '/',
      domain: config.cookie.domain,
    });
    return { ok: true };
  }

  @Get('me')
  me(@Ctx() ctx: AuthContext) {
    return this.auth.me(ctx);
  }

  @Public()
  @Throttle({ default: { limit: authLimit(5), ttl: 60_000 } })
  @Post('register/request')
  register(@Body() dto: RegisterRequestDto, @Req() req: KanimaSaveRequest) {
    assertOrigin(req);
    return this.auth.requestRegistration(dto);
  }

  @Public()
  @Throttle({ default: { limit: authLimit(5), ttl: 60_000 } })
  @Post('invitations/accept')
  accept(@Body() dto: AcceptInvitationDto, @Req() req: KanimaSaveRequest) {
    assertOrigin(req);
    return this.auth.acceptInvitation(dto);
  }

  @Post('password')
  @HttpCode(200)
  async changePassword(@Ctx() ctx: AuthContext, @Body() dto: ChangePasswordDto) {
    await this.auth.changePassword(ctx, dto.currentPassword, dto.newPassword);
    return { ok: true };
  }
}

@Module({
  providers: [AuthService, SessionGuard, BootstrapAdminService],
  controllers: [AuthController],
  exports: [AuthService, SessionGuard, BootstrapAdminService],
})
export class AuthModule {}
