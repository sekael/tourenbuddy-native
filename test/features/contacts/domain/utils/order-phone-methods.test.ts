import { orderedPhoneMethods } from '@/features/contacts/domain/utils/order-phone-methods';

function makeContact(methods: { id: string; methodType: 'phone' | 'email'; isPrimary: boolean }[]) {
  return {
    id: 'c1',
    userId: 'u1',
    firstName: 'Test',
    lastName: null,
    displayName: null,
    updatedAt: null,
    contactMethods: methods.map((m) => ({
      ...m,
      contactId: 'c1',
      value: `+41 79 ${m.id}`,
      label: null,
      isValid: true,
    })),
  };
}

describe('orderedPhoneMethods', () => {
  it('returns primary phone first', () => {
    const contact = makeContact([
      { id: '1', methodType: 'phone', isPrimary: false },
      { id: '2', methodType: 'phone', isPrimary: true },
      { id: '3', methodType: 'phone', isPrimary: false },
    ]);
    const ordered = orderedPhoneMethods(contact);
    expect(ordered[0]!.id).toBe('2');
    expect(ordered[1]!.id).toBe('1');
    expect(ordered[2]!.id).toBe('3');
  });

  it('returns phones in insertion order when none is primary', () => {
    const contact = makeContact([
      { id: 'a', methodType: 'phone', isPrimary: false },
      { id: 'b', methodType: 'phone', isPrimary: false },
    ]);
    const ordered = orderedPhoneMethods(contact);
    expect(ordered[0]!.id).toBe('a');
    expect(ordered[1]!.id).toBe('b');
  });

  it('excludes email methods', () => {
    const contact = makeContact([
      { id: 'e1', methodType: 'email', isPrimary: false },
      { id: 'p1', methodType: 'phone', isPrimary: true },
    ]);
    const ordered = orderedPhoneMethods(contact);
    expect(ordered).toHaveLength(1);
    expect(ordered[0]!.id).toBe('p1');
  });

  it('returns empty array for contact with no phones', () => {
    const contact = makeContact([]);
    expect(orderedPhoneMethods(contact)).toHaveLength(0);
  });

  it('keeps the other phones in insertion order around a primary in the middle', () => {
    const contact = makeContact([
      { id: '1', methodType: 'phone', isPrimary: false },
      { id: '2', methodType: 'phone', isPrimary: false },
      { id: '3', methodType: 'phone', isPrimary: true },
      { id: '4', methodType: 'phone', isPrimary: false },
    ]);
    expect(orderedPhoneMethods(contact).map((m) => m.id)).toEqual(['3', '1', '2', '4']);
  });

  it('lists the primary once, never twice', () => {
    const contact = makeContact([
      { id: '1', methodType: 'phone', isPrimary: true },
      { id: '2', methodType: 'phone', isPrimary: false },
    ]);
    expect(orderedPhoneMethods(contact).map((m) => m.id)).toEqual(['1', '2']);
  });

  it('leads with the first primary when several are flagged', () => {
    const contact = makeContact([
      { id: '1', methodType: 'phone', isPrimary: false },
      { id: '2', methodType: 'phone', isPrimary: true },
      { id: '3', methodType: 'phone', isPrimary: true },
    ]);
    expect(orderedPhoneMethods(contact).map((m) => m.id)).toEqual(['2', '1', '3']);
  });

  it('ignores a primary email', () => {
    const contact = makeContact([
      { id: 'e1', methodType: 'email', isPrimary: true },
      { id: 'p1', methodType: 'phone', isPrimary: false },
      { id: 'p2', methodType: 'phone', isPrimary: false },
    ]);
    expect(orderedPhoneMethods(contact).map((m) => m.id)).toEqual(['p1', 'p2']);
  });

  it('returns no phones for a contact with emails only', () => {
    const contact = makeContact([{ id: 'e1', methodType: 'email', isPrimary: true }]);
    expect(orderedPhoneMethods(contact)).toEqual([]);
  });

  it('leads with primaryId over the flagged primary (a staged switch)', () => {
    const contact = makeContact([
      { id: '1', methodType: 'phone', isPrimary: true },
      { id: '2', methodType: 'phone', isPrimary: false },
      { id: '3', methodType: 'phone', isPrimary: false },
    ]);
    expect(orderedPhoneMethods(contact, '3').map((m) => m.id)).toEqual(['3', '1', '2']);
  });

  it('falls back to the flagged primary when primaryId is null or undefined', () => {
    const contact = makeContact([
      { id: '1', methodType: 'phone', isPrimary: false },
      { id: '2', methodType: 'phone', isPrimary: true },
    ]);
    expect(orderedPhoneMethods(contact, null).map((m) => m.id)).toEqual(['2', '1']);
    expect(orderedPhoneMethods(contact, undefined).map((m) => m.id)).toEqual(['2', '1']);
  });

  it('keeps insertion order when primaryId matches no phone', () => {
    const contact = makeContact([
      { id: '1', methodType: 'phone', isPrimary: false },
      { id: '2', methodType: 'phone', isPrimary: true },
    ]);
    expect(orderedPhoneMethods(contact, 'gone').map((m) => m.id)).toEqual(['1', '2']);
  });

  it('never lets primaryId pull an email into the phones', () => {
    const contact = makeContact([
      { id: 'e1', methodType: 'email', isPrimary: false },
      { id: 'p1', methodType: 'phone', isPrimary: false },
      { id: 'p2', methodType: 'phone', isPrimary: true },
    ]);
    expect(orderedPhoneMethods(contact, 'e1').map((m) => m.id)).toEqual(['p1', 'p2']);
  });

  it('returns the method objects themselves, unchanged', () => {
    const contact = makeContact([
      { id: '1', methodType: 'phone', isPrimary: false },
      { id: '2', methodType: 'phone', isPrimary: true },
    ]);
    const ordered = orderedPhoneMethods(contact);
    expect(ordered[0]).toBe(contact.contactMethods[1]);
    expect(ordered[1]).toBe(contact.contactMethods[0]);
    expect(contact.contactMethods.map((m) => m.id)).toEqual(['1', '2']);
  });
});
