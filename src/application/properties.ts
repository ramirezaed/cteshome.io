import { DomainError } from '../domain/errors';
import { normalizeProvince } from '../domain/province';
import type { SearchCriteria } from '../domain/property';
import type { ContactedRepository, PropertyRepository } from '../domain/repositories';

export class PropertySearchService {
  constructor(private readonly properties: PropertyRepository) {}

  search(criteria: SearchCriteria, userId?: string) {
    const provincia = criteria.provincia ? normalizeProvince(criteria.provincia) : undefined;
    return this.properties.search({ ...criteria, provincia }, userId);
  }
}

export class ContactedService {
  constructor(
    private readonly contacted: ContactedRepository,
    private readonly properties: PropertyRepository,
  ) {}

  async mark(userId: string, propertyId: string): Promise<void> {
    if (!(await this.properties.exists(propertyId))) {
      throw new DomainError('NOT_FOUND', 'Propiedad no encontrada');
    }
    await this.contacted.mark(userId, propertyId);
  }

  list(userId: string, page: number, limit: number) {
    return this.contacted.list(userId, page, limit);
  }

  async remove(userId: string, propertyId: string): Promise<void> {
    if (!(await this.contacted.remove(userId, propertyId))) {
      throw new DomainError('NOT_FOUND', 'La propiedad no está en el historial');
    }
  }

  clear(userId: string): Promise<number> {
    return this.contacted.clear(userId);
  }
}
