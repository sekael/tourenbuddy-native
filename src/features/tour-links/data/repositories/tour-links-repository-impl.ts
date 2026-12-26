import type {
  BackfillCollisionPair,
  TourLinkMember,
  TourLinkRequest,
} from '@/features/tour-links/domain/entities/tour-link';
import type { TourLinksRepository } from '@/features/tour-links/domain/repositories/tour-links-repository';
import { supabase } from '@/core/supabase';
import { parseRows } from '@/core/utils/parse-rows';
import {
  tourLinkMemberRowSchema,
  tourLinkRequestRowSchema,
} from '@/features/tour-links/data/models/tour-link-schemas';

/** Rows per request, well under the API's cap (1,000 unless the project lowers it). */
const PAGE = 200;

/**
 * Every row of a read, page by page: the API cuts a longer answer at its cap without an error,
 * and the two reads below carry no filter that would keep them short (code review, #100).
 * ponytail: a short page ends the read, so a cap set below PAGE would cut the list again.
 */
async function everyRow<T>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}

export class TourLinksRepositoryImpl implements TourLinksRepository {
  // No list of tour ids goes into the address of these two reads: with 95 tours it passed 8,000
  // characters, the API refused it, and no link request could be answered (#100). The row-level
  // rules already answer with the caller's rows only; the ids are matched here.
  async listGroupsForTours(tourIds: string[]): Promise<TourLinkMember[]> {
    if (tourIds.length === 0) return [];

    // Every member of each group the caller has a tour in (so siblings are included).
    const data = await everyRow((from, to) =>
      supabase
        .from('tour_link_member')
        .select('group_id, tour_id, joined_at')
        .order('group_id')
        .order('tour_id')
        .range(from, to),
    );
    const members = parseRows(tourLinkMemberRowSchema, data);
    const wanted = new Set(tourIds);
    const groupIds = new Set(members.filter((m) => wanted.has(m.tourId)).map((m) => m.groupId));
    return members.filter((m) => groupIds.has(m.groupId));
  }

  async listFriendTourGroupIds(tourIds: string[]): Promise<{ tourId: string; groupId: string }[]> {
    if (tourIds.length === 0) return [];
    const { data, error } = await supabase.rpc('fn_friend_tour_group_ids', {
      p_tour_ids: tourIds,
    });
    if (error) throw new Error(error.message);
    return (data ?? []).map((row: { tour_id: string; group_id: string }) => ({
      tourId: row.tour_id,
      groupId: row.group_id,
    }));
  }

  async listPendingRequestsForTours(tourIds: string[]): Promise<TourLinkRequest[]> {
    if (tourIds.length === 0) return [];
    const data = await everyRow((from, to) =>
      supabase
        .from('tour_link_request')
        .select('id, initiator_tour_id, target_tour_id, status, created_at, resolved_at')
        .eq('status', 'pending')
        .order('id')
        .range(from, to),
    );
    const wanted = new Set(tourIds);
    return parseRows(tourLinkRequestRowSchema, data).filter(
      (r) => wanted.has(r.initiatorTourId) || wanted.has(r.targetTourId),
    );
  }

  async createRequest(initiatorTourId: string, targetTourId: string): Promise<string> {
    const { data, error } = await supabase.rpc('create_link_request', {
      p_initiator_tour_id: initiatorTourId,
      p_target_tour_id: targetTourId,
    });
    if (error) throw new Error(error.message);
    return data as string;
  }

  async acceptRequest(requestId: string): Promise<{ groupId: string; addedTourIds: string[] }> {
    const { data, error } = await supabase.rpc('accept_link_request', { p_request_id: requestId });
    if (error) throw new Error(error.message);
    const result = data as { group_id: string; added_tour_ids: string[] };
    return { groupId: result.group_id, addedTourIds: result.added_tour_ids ?? [] };
  }

  async declineRequest(requestId: string): Promise<void> {
    const { error } = await supabase.rpc('decline_link_request', { p_request_id: requestId });
    if (error) throw new Error(error.message);
  }

  async withdrawRequest(requestId: string): Promise<void> {
    const { error } = await supabase.rpc('withdraw_link_request', { p_request_id: requestId });
    if (error) throw new Error(error.message);
  }

  async listBackfillCollisionsForFriendship(
    friendshipId: string,
  ): Promise<BackfillCollisionPair[]> {
    const { data, error } = await supabase.rpc('list_backfill_pairs_for_friendship', {
      p_friendship_id: friendshipId,
    });
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as {
      your_tour_id: string;
      your_tour_name: string | null;
      friend_tour_id: string;
      friend_tour_name: string | null;
      friend_user_id: string;
    }[];
    return rows.map((r) => ({
      yourTourId: r.your_tour_id,
      yourTourName: r.your_tour_name,
      friendTourId: r.friend_tour_id,
      friendTourName: r.friend_tour_name,
      friendUserId: r.friend_user_id,
    }));
  }

  async listAllBackfillCollisions(): Promise<BackfillCollisionPair[]> {
    const { data, error } = await supabase.rpc('list_all_backfill_pairs');
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as {
      your_tour_id: string;
      your_tour_name: string | null;
      friend_tour_id: string;
      friend_tour_name: string | null;
      friend_user_id: string;
      friendship_id: string;
    }[];
    return rows.map((r) => ({
      yourTourId: r.your_tour_id,
      yourTourName: r.your_tour_name,
      friendTourId: r.friend_tour_id,
      friendTourName: r.friend_tour_name,
      friendUserId: r.friend_user_id,
      friendshipId: r.friendship_id,
    }));
  }
}
