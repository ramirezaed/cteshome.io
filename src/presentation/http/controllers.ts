import type { CookieOptions, Request, Response } from 'express';
import type { z } from 'zod';
import type { AuthService, Session } from '../../application/auth';
import type { ContactedService, PropertySearchService } from '../../application/properties';
import { DomainError } from '../../domain/errors';
import type * as S from './schemas';

const REFRESH_COOKIE = 'refresh_token';
const COOKIE_OPTIONS: CookieOptions = { httpOnly: true, secure: true, sameSite: 'strict', path: '/api/auth' };

const input = <T extends z.ZodType>(res: Response, part: 'body' | 'query' | 'params') =>
  res.locals.input[part] as z.output<T>;

export class AuthController {
  constructor(private readonly auth: AuthService) {}

  register = async (_req: Request, res: Response) => {
    this.send(res.status(201), await this.auth.register(input<typeof S.registerSchema>(res, 'body')));
  };

  login = async (_req: Request, res: Response) => {
    const { email, password } = input<typeof S.loginSchema>(res, 'body');
    this.send(res, await this.auth.login(email, password));
  };

  refresh = async (req: Request, res: Response) => {
    const token: unknown = req.cookies[REFRESH_COOKIE];
    if (typeof token !== 'string') throw new DomainError('UNAUTHORIZED', 'No hay sesión');
    this.send(res, await this.auth.refresh(token));
  };

  logout = async (req: Request, res: Response) => {
    const token: unknown = req.cookies[REFRESH_COOKIE];
    await this.auth.logout(typeof token === 'string' ? token : undefined);
    res.clearCookie(REFRESH_COOKIE, COOKIE_OPTIONS).status(204).end();
  };

  private send(res: Response, session: Session) {
    res.cookie(REFRESH_COOKIE, session.refreshToken, { ...COOKIE_OPTIONS, expires: session.refreshExpiresAt });
    res.json({ user: session.user, accessToken: session.accessToken });
  }
}

export class PropertyController {
  constructor(private readonly searcher: PropertySearchService) {}

  search = async (_req: Request, res: Response) => {
    res.json(await this.searcher.search(input<typeof S.searchSchema>(res, 'query'), res.locals.userId));
  };
}

export class ContactedController {
  constructor(private readonly contacted: ContactedService) {}

  list = async (_req: Request, res: Response) => {
    const { page, limit } = input<typeof S.paginationSchema>(res, 'query');
    res.json(await this.contacted.list(res.locals.userId, page, limit));
  };

  mark = async (_req: Request, res: Response) => {
    await this.contacted.mark(res.locals.userId, input<typeof S.idParamsSchema>(res, 'params').id);
    res.status(204).end();
  };

  remove = async (_req: Request, res: Response) => {
    await this.contacted.remove(res.locals.userId, input<typeof S.idParamsSchema>(res, 'params').id);
    res.status(204).end();
  };

  clear = async (_req: Request, res: Response) => {
    res.json({ deleted: await this.contacted.clear(res.locals.userId) });
  };
}

