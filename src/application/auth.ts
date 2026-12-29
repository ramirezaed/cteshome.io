import { DomainError } from '../domain/errors';
import type { PublicUser, User } from '../domain/entities';
import type { RefreshTokenRepository, UserRepository } from '../domain/repositories';
import type { PasswordHasher, TokenService } from '../domain/services';

export interface Session {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export interface RegisterInput {
  nombre: string;
  apellido: string;
  email: string;
  password: string;
}

const toPublic = ({ passwordHash: _omitted, ...user }: User): PublicUser => user;

export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly tokens: RefreshTokenRepository,
    private readonly hasher: PasswordHasher,
    private readonly jwt: TokenService,
  ) {}

  async register({ password, ...data }: RegisterInput): Promise<Session> {
    if (await this.users.findByEmail(data.email)) {
      throw new DomainError('CONFLICT', 'El email ya está registrado');
    }
    const passwordHash = await this.hasher.hash(password);
    return this.openSession(await this.users.create({ ...data, passwordHash }));
  }

  async login(email: string, password: string): Promise<Session> {
    const user = await this.users.findByEmail(email);
    const valid = await this.hasher.verify(password, user?.passwordHash ?? null);
    if (!user || !valid) throw new DomainError('UNAUTHORIZED', 'Credenciales inválidas');
    return this.openSession(user);
  }

  /** Rota el refresh token. Reusar uno ya consumido cierra todas las sesiones del usuario. */
  async refresh(refreshToken: string): Promise<Session> {
    const { userId, tokenId } = this.jwt.verifyRefresh(refreshToken);
    if (!(await this.tokens.consume(tokenId))) {
      if (await this.tokens.exists(tokenId)) await this.tokens.revokeAllForUser(userId);
      throw new DomainError('UNAUTHORIZED', 'Sesión inválida o expirada');
    }
    const user = await this.users.findById(userId);
    if (!user) throw new DomainError('UNAUTHORIZED', 'Sesión inválida o expirada');
    return this.openSession(user);
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    try {
      await this.tokens.revoke(this.jwt.verifyRefresh(refreshToken).tokenId);
    } catch (error) {
      // Un token inválido o vencido ya no abre sesión: no hay nada que revocar.
      if (!(error instanceof DomainError)) throw error;
    }
  }

  private async openSession(user: User): Promise<Session> {
    const refresh = this.jwt.signRefresh(user.id);
    await this.tokens.save(refresh.tokenId, user.id, refresh.expiresAt);
    return {
      user: toPublic(user),
      accessToken: this.jwt.signAccess(user.id),
      refreshToken: refresh.token,
      refreshExpiresAt: refresh.expiresAt,
    };
  }
}
