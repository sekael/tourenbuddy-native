import type { Contact } from '@/features/contacts/domain/entities/contact';
import type { ContactMethod } from '@/features/contacts/domain/entities/contact-method';

/**
 * Returns phone methods with the primary first, remaining in insertion order.
 * `primaryId` overrides which phone leads (a staged switch shows the old order a moment longer).
 */
export function orderedPhoneMethods(contact: Contact, primaryId?: string | null): ContactMethod[] {
  // TODO(me): kata: list a contact's phones, the lead (primaryId or the primary) first. See the PR description.
  throw new Error('TODO(me): kata');
}
