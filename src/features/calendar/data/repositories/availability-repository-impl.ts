import type { AvailabilityRow, AvailableDay } from '@/features/calendar/data/models/availability';
import type { AvailabilityRepository } from '@/features/calendar/domain/repositories/availability-repository';
import { supabase } from '@/core/supabase';
import { parseRows } from '@/core/utils/parse-rows';
import { availabilityRowSchema } from '@/features/calendar/data/models/availability';
import type { TourType } from '@/features/tours/data/models/tour-type';

export class SupabaseAvailabilityRepository implements AvailabilityRepository {
  async listOwnFrom(fromDate: string): Promise<AvailableDay[]> {
    // Filter to own rows explicitly. #244's friend-SELECT RLS makes friends' rows
    // readable too, so relying on RLS alone would fold friend availability into the
    // owner's green overlay. getSession is a local read (no network).
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const selfId = session?.user.id ?? '';

    const { data, error } = await supabase
      .from('user_availability')
      .select('user_id, date, tour_types')
      .eq('user_id', selfId)
      // Owner policy returns own tombstones (available = false); friends' are hidden by RLS.
      .eq('available', true)
      .gte('date', fromDate)
      .order('date', { ascending: true });

    if (error) throw new Error(error.message);

    return parseRows(availabilityRowSchema, data).map(({ date, tour_types }) => ({
      date,
      tourTypes: tour_types,
    }));
  }

  async listFriendsFrom(fromDate: string): Promise<AvailabilityRow[]> {
    // getSession is a local read (no network) — used to exclude own rows, since the
    // own + friend SELECT policies both return rows and PostgREST can't reference
    // auth.uid() in a filter. Friend-SELECT RLS scopes the remainder to friends.
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const selfId = session?.user.id ?? '';

    const { data, error } = await supabase
      .from('user_availability')
      .select('user_id, date, tour_types')
      .gte('date', fromDate)
      .neq('user_id', selfId)
      .order('date', { ascending: true });

    if (error) throw new Error(error.message);

    return parseRows(availabilityRowSchema, data);
  }

  async save(added: string[], removed: string[], types: Record<string, TourType[]>): Promise<void> {
    // Single transactional RPC — never separate insert/delete/update calls, which
    // could leave availability half-applied. RLS still gates writes to auth.uid().
    const { error } = await supabase.rpc('save_availability', {
      added,
      removed,
      preferences: types,
    });

    if (error) throw new Error(error.message);
  }
}
