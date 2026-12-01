import { Patch, Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { PreferencesDto } from './dto/preferences.dto.js';
import { JwtAccessGuard } from './guards/jwt-access.guard.js';
import { CurrentUser } from './current-user.decorator.js';
import { UsersService } from '../users/users.service.js';
import type { JwtPayload } from './jwt-payload.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
  ) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto.email, dto.password, dto.rememberMe);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.authService.requestPasswordReset(dto.email);
    // Generic response regardless of whether the email matched an account.
    return { message: 'If that email exists, a reset link has been sent.' };
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.authService.resetPassword(dto.token, dto.newPassword);
    return { message: 'Password updated.' };
  }

  @Get('me')
  @UseGuards(JwtAccessGuard)
  async me(@CurrentUser() user: JwtPayload) {
    const record = await this.usersService.findById(user.sub);
    if (!record) return null;
    return {
      id: record.id,
      email: record.email,
      fullName: record.fullName,
      role: record.role,
      accountType: record.accountType,
      clientId: record.clientId,
      contractorId: record.contractorId,
      dateFormat: record.dateFormat,
      // A hotel operator's login (29 Nov 2026) goes to the operator portal.
      operator: await this.usersService.isOperator(record),
    };
  }

  /** Each person's own settings: how dates are written (critique M-07). */
  @Patch('me/preferences')
  @UseGuards(JwtAccessGuard)
  async preferences(@CurrentUser() user: JwtPayload, @Body() dto: PreferencesDto) {
    const record = await this.usersService.setPreferences(user.sub, dto);
    return { dateFormat: record.dateFormat };
  }
}
