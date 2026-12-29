import { lookup } from 'node:dns/promises';
import ipaddr from 'ipaddr.js';
import { DomainError } from '../../domain/errors';
import type { UrlGuard } from '../../domain/services';

export const ALLOWED_PORTS = new Set([80, 443]);

export function isPublicAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  // `process` convierte IPv4 mapeada en IPv6 (::ffff:127.0.0.1) a IPv4.
  return ipaddr.process(address).range() === 'unicast';
}

const blocked = () => new DomainError('VALIDATION', 'La URL apunta a un destino no permitido');

export type Resolver = (hostname: string) => Promise<string[]>;

const dnsResolver: Resolver = async (hostname) =>
  (await lookup(hostname, { all: true })).map((r) => r.address);

/** Resuelve el host y exige que TODAS sus direcciones sean públicas. */
export async function resolvePublic(hostname: string, resolve: Resolver = dnsResolver): Promise<string> {
  const host = hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (ipaddr.isValid(host)) {
    if (!isPublicAddress(host)) throw blocked();
    return host;
  }
  if (!host.includes('.') || /\.(localhost|local|internal|lan|home\.arpa)$/.test(host)) throw blocked();
  const addresses = await resolve(host).catch(() => {
    throw new DomainError('VALIDATION', 'No se pudo resolver el dominio');
  });
  const [first] = addresses;
  if (!first || !addresses.every(isPublicAddress)) throw blocked();
  return first;
}

export class PublicUrlGuard implements UrlGuard {
  constructor(private readonly resolve: Resolver = dnsResolver) {}

  async assertPublic(raw: string): Promise<string> {
    if (!URL.canParse(raw)) throw new DomainError('VALIDATION', 'URL inválida');
    const url = new URL(raw);
    const isWeb = url.protocol === 'http:' || url.protocol === 'https:';
    // `port` vacío significa el puerto por defecto del protocolo.
    const portAllowed = url.port === '' || ALLOWED_PORTS.has(Number(url.port));
    if (!isWeb || url.username || url.password || !portAllowed) throw blocked();
    await resolvePublic(url.hostname, this.resolve);
    url.hash = '';
    return url.toString();
  }
}
