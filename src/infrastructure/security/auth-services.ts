import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { DomainError } from '../../domain/errors';
import type { PasswordHasher, TokenService } from '../../domain/services';

export class BcryptHasher implements PasswordHasher {
  private readonly decoy: Promise<string>;

  constructor(private readonly rounds = 12) {
    this.decoy = bcrypt.hash(randomUUID(), rounds);
  }

  hash(password: string) {
    return bcrypt.hash(password, this.rounds);
  }

  async verify(password: string, hash: string | null) {
    const matches = await bcrypt.compare(password, hash ?? (await this.decoy));
    return matches && hash !== null;
  }
}

interface JwtConfig {
  accessSecret: string;
  refreshSecret: string;
  accessTtlMinutes: number;
  refreshTtlDays: number;
}

export class JwtTokenService implements TokenService {
  constructor(private readonly config: JwtConfig) {}

  signAccess(userId: string) {
    return jwt.sign({}, this.config.accessSecret, {
      subject: userId,
      expiresIn: this.config.accessTtlMinutes * 60,
      algorithm: 'HS256',
    });
  }

  verifyAccess(token: string) {
    return this.verify(token, this.config.accessSecret).sub;
  }

  signRefresh(userId: string) {
    const tokenId = randomUUID();
    const seconds = this.config.refreshTtlDays * 86_400;
    const token = jwt.sign({}, this.config.refreshSecret, {
      subject: userId,
      jwtid: tokenId,
      expiresIn: seconds,
      algorithm: 'HS256',
    });
    return { token, tokenId, userId, expiresAt: new Date(Date.now() + seconds * 1000) };
  }

  verifyRefresh(token: string) {
    const { sub, jti } = this.verify(token, this.config.refreshSecret);
    if (!jti) throw new DomainError('UNAUTHORIZED', 'Token inválido');
    return { userId: sub, tokenId: jti };
  }

  private verify(token: string, secret: string): { sub: string; jti?: string } {
    try {
      const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
      if (typeof payload === 'string' || !payload.sub) throw new Error('payload');
      return { sub: payload.sub, jti: payload.jti };
    } catch {
      throw new DomainError('UNAUTHORIZED', 'Token inválido o expirado');
    }
  }
}
