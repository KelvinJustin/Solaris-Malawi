import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuthController } from '../auth/merchant-auth/auth.controller.js';
import { AuthService } from '../auth/merchant-auth/auth.service.js';
import { ArcjetGuard } from '../arcjet/arcjet.guard.js';
import { TurnstileService } from './turnstile.service.js';

describe('Turnstile protected authentication routes', () => {
  let app: INestApplication;
  const verify = vi.fn();
  const login = vi.fn();
  const register = vi.fn();
  beforeEach(async () => {
    vi.resetAllMocks();
    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: { login, register } },
        { provide: TurnstileService, useValue: { verify } },
      ],
    }).overrideGuard(ArcjetGuard).useValue({ canActivate: () => true }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });
  afterEach(async () => { await app.close(); });
  it('rejects missing and rejected challenges before either protected handler', async () => {
    for (const path of ['/auth/login', '/auth/register']) {
      await request(app.getHttpServer()).post(path).send({}).expect(400);
      verify.mockResolvedValueOnce(false);
      await request(app.getHttpServer()).post(path).send({ turnstileToken: 'bad' }).expect(403);
    }
    expect(login).not.toHaveBeenCalled();
    expect(register).not.toHaveBeenCalled();
  });
  it('validates the token then passes the actual login form fields through validation', async () => {
    verify.mockResolvedValue(true);
    login.mockResolvedValue({ method: 'EMAIL_OTP', email: 'person@example.com' });
    const body = { email: 'person@example.com', password: 'example-password', turnstileToken: 'valid' };
    await request(app.getHttpServer()).post('/auth/login').send(body).expect(201);
    expect(verify).toHaveBeenCalledWith('valid', expect.any(String));
    expect(login).toHaveBeenCalledWith(expect.objectContaining(body), expect.any(Object));
  });
});
