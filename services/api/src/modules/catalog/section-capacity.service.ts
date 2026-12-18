import {
  CapacityError,
  NotFoundError,
  SectionRepository,
  ValidationError
} from '../../ports';
import { EventBus } from '../../ports/event-bus';
import { resolveSectionMaxRoomCapacity } from '../../domain/room-capacity';
import { SectionView, toSectionView } from './catalog.service';

/**
 * Room-aware faculty capacity expansion.
 *
 * Accepts either an absolute `newCapacity` or a `seatsToAdd` delta. The target
 * must be an integer >= current enrollment and <= the physical room ceiling
 * resolved by `resolveMaxRoomCapacity` (labs 38-40, standard 55, halls 90,
 * auditoriums 120).
 */

export interface ExpandCapacityInput {
  newCapacity?: unknown;
  seatsToAdd?: unknown;
}

export class SectionCapacityService {
  constructor(
    private readonly sections: SectionRepository,
    private readonly eventBus?: EventBus
  ) {}

  async expandCapacity(sectionId: string, input: ExpandCapacityInput): Promise<SectionView> {
    const section = await this.sections.findSection(sectionId);
    if (!section) {
      throw new NotFoundError(`Section ${sectionId} not found.`);
    }

    const hasNewCapacity = input.newCapacity !== undefined && input.newCapacity !== null && input.newCapacity !== '';
    const hasSeatsToAdd = input.seatsToAdd !== undefined && input.seatsToAdd !== null && input.seatsToAdd !== '';
    if (!hasNewCapacity && !hasSeatsToAdd) {
      throw new ValidationError('Provide newCapacity or seatsToAdd.');
    }

    const parsedNew = hasNewCapacity ? Number(input.newCapacity) : undefined;
    const parsedAdd = hasSeatsToAdd ? Number(input.seatsToAdd) : undefined;

    if (parsedNew !== undefined && (!Number.isFinite(parsedNew) || !Number.isInteger(parsedNew))) {
      throw new ValidationError('newCapacity must be an integer.');
    }
    if (parsedAdd !== undefined && (!Number.isFinite(parsedAdd) || !Number.isInteger(parsedAdd))) {
      throw new ValidationError('seatsToAdd must be an integer.');
    }

    const target = parsedNew !== undefined ? parsedNew : section.capacity + (parsedAdd as number);
    const maxRoomCapacity = resolveSectionMaxRoomCapacity(section);

    if (target < section.enrolled) {
      throw new CapacityError(
        `Target capacity ${target} is below current enrollment (${section.enrolled}).`,
        section.id
      );
    }
    if (target > maxRoomCapacity) {
      throw new CapacityError(
        `Target capacity ${target} exceeds the physical room limit (${maxRoomCapacity}).`,
        section.id
      );
    }

    const updated = await this.sections.updateCapacity(section.id, target);
    if (!updated) {
      throw new NotFoundError(`Section ${sectionId} not found.`);
    }

    if (this.eventBus) {
      try {
        await this.eventBus.publish({
          type: 'capacity-update',
          payload: {
            sectionId: updated.id,
            courseCode: updated.courseCode,
            capacity: updated.capacity,
            enrolled: updated.enrolled,
            maxRoomCapacity,
            reason: 'faculty-expansion'
          },
          timestamp: new Date().toISOString()
        });
      } catch (error) {
        console.warn('[SectionCapacityService] Could not publish capacity update:', (error as Error).message);
      }
    }

    return toSectionView(updated);
  }
}
