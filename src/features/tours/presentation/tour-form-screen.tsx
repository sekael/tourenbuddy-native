import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import { router, useNavigation } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Alert, Platform } from 'react-native';

import type { IconName } from '@/core/adaptive/icons';
import {
  ContentRow,
  DateRow,
  ListRow,
  ListSection,
  PickerRow,
  TextRow,
  ToggleRow,
} from '@/core/adaptive/list';
import { Pills } from '@/core/adaptive/pills';
import { Page, Screen } from '@/core/adaptive/screen';
import { RestoredNotice } from '@/core/drafts/restored-notice';
import { sessionUser } from '@/core/auth/session-user';
import { newId, readText } from '@/core/files';
import { useFormatter } from '@/core/i18n/format';
import { createLogger } from '@/core/logging/logger';
import { isOnline } from '@/core/offline/online';
import { haversineMeters } from '@/core/utils/haversine';
import { stageText } from '@/core/offline/staged-files';
import { resolveContactName } from '@/features/contacts/domain/entities/contact';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';
import { lineLength } from '@/features/map/domain/drawn-track';
import type { LngLat } from '@/features/map/domain/entities/trail';
import {
  ELEVATION_MAX,
  elevationInRange,
  nameAtLimit,
  TOUR_NAME_MAX_LENGTH,
} from '@/features/tours/domain/entities/tour';
import { gradeScales, toggleGrade, gradeLeads } from '@/features/tours/data/models/grade';
import { SEASON_VALUES } from '@/features/tours/data/models/season';
import {
  TOUR_TYPE_COLORS,
  TOUR_TYPE_I18N_KEYS,
  TOUR_TYPE_ICONS,
  TOUR_TYPE_VALUES,
  type TourType,
} from '@/features/tours/data/models/tour-type';
import { GpxFileTooLargeError, parseGpxText } from '@/features/tours/data/services/gpx-parser';
import { gpxStorageKey, uploadGpxToKey } from '@/features/tours/data/services/gpx-storage-service';
import { isSameGoal, lineEnds } from '@/features/tours/domain/distance';
import type { TourDraft } from '@/features/tours/domain/entities/tour';
import {
  chosenDirection,
  landsByAir,
  soloFlight,
  wayAllowed,
  type LegDirection,
} from '@/features/tours/domain/legs';
import { trackLines } from '@/features/tours/domain/route-metrics';
import { buildSuggestionItems } from '@/features/tours/domain/suggestion-diff';

import { AttachmentsSection, usePickActions } from './attachments-section';
import { useTourAttachmentsStore } from './stores/tour-attachments-store';
import { useReplannedTrack } from './replan-track';
import { firstUnsavableDay, useTourDraftStore } from './stores/tour-draft-store';
import { useTourSuggestionsStore } from './stores/tour-suggestions-store';
import { useToursStore } from './stores/tours-store';
import { useTour } from './tour-detail-page';
import { openOuting, openTour } from '@/features/map/presentation/open-tour';
import { outingKey } from '@/features/tours/domain/outing';

import { DayPills, useDayLabel, useDayOffset } from './day-pills';
import type { Contact } from '@/features/contacts/domain/entities/contact';

const log = createLogger('TourForm');
const GPX_MAX_BYTES = 2 * 1024 * 1024;
/** A start or landing farther from the goal than this may be the wrong place. */
const FAR_FROM_GOAL_M = 20_000;

const typeLabel = (t: TFunction, type: TourType) =>
  t(`tours.type.${TOUR_TYPE_I18N_KEYS[type]}` as 'tours.type.hiking');

/**
 * The tour form (tour-form-extended "Form order"), a full-screen system form with Cancel and Save:
 * name and the goal's height; activities (and, with several, which way each goes) and grade; the
 * route (its points, "Round trip", "Edit on the map" opening the route step over the live map and
 * coming back here with every field kept, the track: import a GPX file, remove); dates,
 * start time and seasons; partners; visibility; texts and attachments. Create, edit and (a partner
 * on a friend's tour) suggest changes.
 */
export function TourFormScreen() {
  const [path, setPath] = useState<string[]>([]);
  return (
    <Screen
      path={path}
      onPathChange={setPath}
      renderPage={(value) =>
        value === 'grade' ? <GradePage /> : value === 'partners' ? <PartnersPage /> : null
      }
    >
      <FormPage onPush={(v) => setPath((p) => [...p, v])} />
    </Screen>
  );
}

function FormPage({ onPush }: { onPush: (value: string) => void }) {
  const { t } = useTranslation();
  const { formatElevation, formatDistance } = useFormatter();
  const mode = useTourDraftStore((s) => s.mode) ?? 'create';
  const tourId = useTourDraftStore((s) => s.tourId);
  const draftId = useTourDraftStore((s) => s.draftId);
  const draft = useTourDraftStore((s) => s.draft);
  const goal = useTourDraftStore((s) => s.goal);
  const restored = useTourDraftStore((s) => s.restored);
  // A planned track follows the ways as the activities now say (a hike made a hike & fly).
  const replanning = useReplannedTrack();
  /**
   * A start's or landing's row names how far it lies from the goal (activity-legs, the PWA's):
   * a search hit in the wrong valley shows at a glance, and past 20 km it asks.
   * ponytail: one threshold; a cross-country flight that lands farther just reads the question.
   */
  const withDistance = (label: string, at: { lng: number; lat: number } | null) => {
    if (!at || !goal) return label;
    const metres = haversineMeters([goal.lng, goal.lat], [at.lng, at.lat]);
    const distance = formatDistance(metres);
    return `${label} · ${metres > FAR_FROM_GOAL_M ? t('tours.form.farFromGoal', { distance }) : t('tours.form.fromGoal', { distance })}`;
  };
  const track = useTourDraftStore((s) => s.track);
  const gpxRemoved = useTourDraftStore((s) => s.gpxRemoved);
  const dirty = useTourDraftStore((s) => s.dirty);
  const contacts = useContactsStore((s) => s.contacts);
  const original = useTour(tourId ?? '');
  const pending = useTourAttachmentsStore((s) => (tourId ? s.pendingByTour[tourId] : undefined));
  const preUploaded = useTourAttachmentsStore((s) => s.preUploadedByDraft[draftId]);
  const staged = useTourAttachmentsStore((s) => s.stagedByDraft[draftId]);
  // The days of a trip laid out before its first save (tour-outings).
  const days = useTourDraftStore((s) => Math.max(1, s.stages.length));
  const active = useTourDraftStore((s) => s.active);
  /** A split span's length ("Day 2 of 3"), counted from the outing's first day. */
  const spanDays = useTourDraftStore((s) => s.dayCount);
  const dayOffset = useDayOffset();
  const dayLabel = useDayLabel();
  /** The days this day's dates cover: more than one offers "Split into daily stages". */
  const span =
    draft.plannedDate && draft.endDate
      ? Math.round((draft.endDate.getTime() - draft.plannedDate.getTime()) / 86_400_000) + 1
      : 1;
  /** The day a split span still lacks (by index among the days laid out), or null. */
  const missingDay = spanDays && dayOffset + days < spanDays ? days : null;
  const unsaved = dirty || days > 1 || !!(preUploaded?.length || staged?.length);
  // Unsaved, the form can't be swiped away: Cancel asks first.
  const navigation = useNavigation();
  useEffect(() => navigation.setOptions({ gestureEnabled: !unsaved }), [navigation, unsaved]);
  // Back from the map, the form shows where it was (Material; a new draft starts at the top).
  const [offsetOnOpen] = useState(() => useTourDraftStore.getState().formOffset);
  // The form is gone: what its leaving asked for follows (`leaveForm`, `editOnMap`).
  useEffect(() => () => useTourDraftStore.getState().settle(), []);
  const [saving, setSaving] = useState(false);
  /** The missing name's message, for the day it belongs to (a save may show another day). */
  const elevationError = t('tours.form.elevationRange', { max: ELEVATION_MAX });
  const [nameError, setNameErrorOf] = useState<{ draftId: string; text: string } | null>(null);
  const setNameError = (text: string | null) =>
    setNameErrorOf(text ? { draftId: useTourDraftStore.getState().draftId, text } : null);
  const [gpxError, setGpxError] = useState<string | null>(null);
  const store = useTourDraftStore.getState();
  const update = store.update;

  const uploading = (pending ?? []).some((p) => p.status === 'uploading');
  const pickAttachments = usePickActions((files) => {
    const attachments = useTourAttachmentsStore.getState();
    if (mode === 'create') void attachments.preUpload(draftId, tourId!, files);
    else if (mode === 'suggest')
      attachments.stage(
        draftId,
        files,
        (original ? attachments.attachmentsByTour[original.id]?.length : 0) ?? 0,
      );
  }, 5);

  const title =
    mode === 'create'
      ? useTourDraftStore.getState().segmentOf
        ? t('tours.outing.newTitle')
        : t('tours.creation.title')
      : mode === 'suggest'
        ? t('tours.suggestions.suggestTitle')
        : t('tours.infoSheet.editTitle');

  /**
   * To the map's route step, the one way to change the route and its track on the map (owner,
   * 2026-12-15: no second, freehand drawing beside it). A new tour's form sits right on the map; an
   * edited tour's sits on its sheet, perhaps on another tab: those close first, so the map is free,
   * and the tour's sheet comes back when the form is done.
   */
  function editOnMap() {
    const pathname = '/plan';
    const params = { back: '1' };
    if (Platform.OS === 'android') {
      // The form slides away first; the step opens over the map once it is gone (`settle`), as it
      // would drop the form at once for an opening sheet.
      useTourDraftStore.getState().leave({
        clear: false,
        next: () => {
          if (mode !== 'create') {
            useTourDraftStore.setState({ returnTo: tourId });
            if (router.canDismiss()) router.dismissAll();
            router.navigate('/');
          }
          router.push({ pathname, params });
        },
      });
      router.back();
      return;
    }
    if (mode === 'create') {
      router.replace({ pathname, params });
      return;
    }
    useTourDraftStore.setState({ returnTo: tourId });
    router.dismissAll();
    router.navigate('/');
    router.push({ pathname, params });
  }

  /**
   * Closes the form; `open` (a new tour), or the tour edited on the map, opens on the map. The draft
   * clears once the form is gone, so it slides away as it was, not as an empty new tour.
   */
  function leaveForm(open?: string | null) {
    const reopen = open ?? useTourDraftStore.getState().returnTo;
    // iOS: opening the tour closes the form with the other sheets, one after the other. Android
    // would drop the form at once for the opening sheet: it slides away first, and the tour opens
    // once it is gone (`settle` below).
    if (reopen && Platform.OS !== 'android') {
      useTourDraftStore.getState().leave({ clear: true });
      openTour(reopen);
      return;
    }
    useTourDraftStore
      .getState()
      .leave({ clear: true, next: reopen ? () => openTour(reopen) : undefined });
    router.back();
  }

  /** Closes the form, dropping what it holds; every day's uploads go too. */
  function discard() {
    // Cancelling a trip's layout creates nothing.
    for (const day of useTourDraftStore.getState().days()) {
      void useTourAttachmentsStore
        .getState()
        .discardDraft(day.draftId, mode === 'create' ? day.tourId : null);
    }
    leaveForm();
  }

  function close() {
    const finish = discard;
    if (!unsaved) {
      finish();
      return;
    }
    const title =
      days > 1 ? t('tours.creation.discardDays', { count: days }) : t('tours.form.discardTitle');
    Alert.alert(title, undefined, [
      { text: t('tours.creation.keepEditing'), style: 'cancel' },
      { text: t('contacts.shared.discardBtn'), style: 'destructive', onPress: finish },
    ]);
  }

  async function uploadTrack(text: string): Promise<string | null> {
    const userId = sessionUser.getState().id;
    if (!userId) return null;
    if (mode === 'suggest') {
      const key = `${userId}/suggestions/${tourId}/${newId()}.gpx`;
      await uploadGpxToKey(key, new Blob([text], { type: 'application/gpx+xml' }));
      return key;
    }
    const key = gpxStorageKey(userId, newId());
    if (isOnline()) await uploadGpxToKey(key, new Blob([text], { type: 'application/gpx+xml' }));
    // Offline: staged under its key, shown at once, uploaded before the row on replay.
    else await stageText(key, text);
    return key;
  }

  /** Days on the map (tour-outings): to the route step, for a day's goal. */
  function planDay() {
    router.replace({ pathname: '/plan', params: { keep: '1' } });
  }

  function nextDay() {
    void Haptics.selectionAsync();
    store.nextDay();
    planDay();
  }

  /** "Split into daily stages" (D5): this day keeps its first date, the next day's stage follows. */
  function splitDays(span: number) {
    update({ endDate: null });
    useTourDraftStore.setState({ dayCount: dayOffset + active + span });
    nextDay();
  }

  /** Drops the day on screen and its uploads; the day before shows. */
  function removeDay() {
    const day = useTourDraftStore.getState().days()[active];
    if (!day) return;
    void useTourAttachmentsStore.getState().discardDraft(day.draftId, day.tourId);
    store.removeDay(active);
  }

  /**
   * One save, every day (tour-outings "Lay out stages before the first save"): each a segment of one
   * outing, in order; a day that can't be saved comes to the front and nothing is saved.
   */
  async function saveDays() {
    const days = useTourDraftStore.getState().days();
    const bad = firstUnsavableDay(days);
    if (bad >= 0) {
      store.selectDay(bad);
      if (!days[bad]!.draft.name?.trim()) setNameError(t('tours.form.nameRequired'));
      else if (!elevationInRange(days[bad]!.draft.elevation)) Alert.alert(elevationError);
      return;
    }
    setSaving(true);
    try {
      const tours = useToursStore.getState();
      const anchor = useTourDraftStore.getState().segmentOf;
      const outing = anchor
        ? await tours.ensureOuting(anchor)
        : { id: newId(), name: null, position: 0 };
      if (!outing) throw new Error('The outing to add to is gone');
      const first = anchor ? useToursStore.getState().nextInOuting(outing).position : 0;
      let last: string | null = null;
      for (const [i, day] of days.entries()) {
        const next: TourDraft = {
          ...day.draft,
          name: day.draft.name!.trim(),
          outing: { ...outing, position: first + i },
        };
        if (day.track) next.gpxFilepath = await uploadTrack(day.track.text);
        const id = await tours.createTourFromDraft(next, day.goal!, day.tourId);
        if (!id) continue;
        last = id;
        await useTourAttachmentsStore.getState().commitStaged(day.draftId, id);
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // The trip opens on its overview, every day on the map.
      const userId = sessionUser.getState().id;
      const key = userId ? outingKey({ userId, outing }) : null;
      if (key && last) {
        useTourDraftStore.getState().leave({ clear: true });
        openOuting(key, last);
      } else leaveForm(last);
    } catch (error) {
      log.error('Saving the days failed', error);
      Alert.alert(t('tours.infoSheet.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  /** Two taps in one frame both see `saving` false: the second would save a second tour (#100). */
  const saveStarted = useRef(false);
  async function save() {
    if (saveStarted.current) return;
    saveStarted.current = true;
    try {
      await saveOnce();
    } finally {
      saveStarted.current = false;
    }
  }

  async function saveOnce() {
    if (days > 1) {
      await saveDays();
      return;
    }
    if (!draft.name?.trim()) {
      setNameError(t('tours.form.nameRequired'));
      return;
    }
    if (!goal) return;
    // An alert too: the field that says so may be scrolled away.
    if (!elevationInRange(draft.elevation)) {
      Alert.alert(elevationError);
      return;
    }
    if (draft.endDate && draft.plannedDate && draft.endDate < draft.plannedDate) return;
    setSaving(true);
    let created: string | null = null;
    try {
      const next: TourDraft = { ...draft, name: draft.name.trim() };
      if (track) next.gpxFilepath = await uploadTrack(track.text);
      else if (gpxRemoved) next.gpxFilepath = null;
      const tours = useToursStore.getState();

      if (mode === 'create') {
        const duplicate = await tours.dropIfDuplicate(next, goal);
        if (duplicate) {
          Alert.alert(t('tours.creation.alreadyThere'));
          useTourDraftStore.getState().leave({ clear: true });
          router.back();
          return;
        }
        const id = await tours.createTourFromDraft(next, goal, tourId);
        created = id ?? null;
        if (id) {
          await useTourAttachmentsStore.getState().commitStaged(draftId, id);
          const anchor = useTourDraftStore.getState().segmentOf;
          if (anchor) await tours.addToOuting(anchor, id);
        }
      } else if (mode === 'edit' && tourId) {
        await tours.updateTour(tourId, next, goal, gpxRemoved);
      } else if (mode === 'suggest' && original) {
        const attachments = useTourAttachmentsStore.getState();
        const added = await Promise.all(
          (attachments.stagedByDraft[draftId] ?? []).map(async (file) => ({
            id: newId(),
            storagePath: await useTourSuggestionsStore
              .getState()
              .uploadStaged('tour-attachments', original.id, file),
            mimeType: file.type,
            sizeBytes: file.size,
            originalFilename: file.name,
          })),
        );
        const items = buildSuggestionItems(original, next, goal, { addedAttachments: added });
        if (items.length) {
          await useTourSuggestionsStore.getState().submitBatch(original.id, newId(), items);
        }
        attachments.clearStaged(draftId);
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // A new tour opens on the map, as in the PWA: it is there, and what to do next is at hand.
      leaveForm(created);
    } catch (error) {
      log.error('Save failed', error);
      Alert.alert(t('tours.infoSheet.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  async function importGpx() {
    setGpxError(null);
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/gpx+xml', 'application/xml', 'text/xml', 'public.xml', '*/*'],
      copyToCacheDirectory: true,
    });
    if (result.canceled) return;
    const asset = result.assets[0]!;
    try {
      if ((asset.size ?? 0) > GPX_MAX_BYTES) throw new GpxFileTooLargeError();
      const text = await readText(asset);
      const geojson = parseGpxText(text);
      const line = trackLines(geojson)
        .flat()
        .map(([lng, lat]) => [lng!, lat!] as LngLat);
      if (line.length < 2) throw new Error('empty track');
      store.setTrack({ text, label: asset.name, line, drawing: null });
      // Its ends are the route's start and end, where the track begins and ends (one at the goal
      // is the goal).
      const { start, end } = lineEnds(line[0]!, line.at(-1)!, useTourDraftStore.getState().goal);
      store.setEnds(start, end);
    } catch (error) {
      setGpxError(
        error instanceof GpxFileTooLargeError
          ? t('tours.form.gpxTooLarge')
          : t('tours.form.gpxInvalid'),
      );
    }
  }

  const types = draft.tourTypes;
  const scales = gradeScales(types);

  const partners = draft.partnerIds
    .map((id) => contacts.find((c) => c.id === id))
    .filter((c) => c !== undefined)
    .map(resolveContactName);
  const suggested = useSuggestedPartners(draft.partnerIds);
  const hasTrack = !!track || (!!draft.gpxFilepath && !gpxRemoved);
  const roundTrip =
    !!draft.startPoint && !!draft.endPoint && isSameGoal(draft.startPoint, draft.endPoint);
  const trackLabel = track
    ? track.label
    : hasTrack
      ? t('tours.form.gpxExistingTrack')
      : t('tours.form.gpxTrackNone');
  const point = (
    p: { lng: number; lat: number } | null,
    name: string | null,
    ele: number | null,
  ) =>
    p
      ? (name ?? `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`) +
        (ele != null ? ` · ${formatElevation(ele)}` : '')
      : t('tours.form.pointNotSet');

  return (
    <Page
      form
      title={title}
      offset={{
        initial: offsetOnOpen,
        onRest: (y) => useTourDraftStore.setState({ formOffset: y }),
      }}
      cancel={{ label: t('common.cancel'), onPress: close }}
      confirm={{
        label:
          mode === 'suggest'
            ? // Short: beside "Suggest changes" the bar had no room for the title (#100).
              t('tours.suggestions.submitShortBtn')
            : days > 1
              ? t('tours.creation.saveDays', { count: spanDays ? dayOffset + days : days })
              : t('tours.infoSheet.saveLabel'),
        onPress: () => void save(),
        disabled: saving || uploading || replanning || (days < 2 && (!goal || !draft.name?.trim())),
      }}
    >
      {/* Brought back after the app was closed before Save (#40). */}
      {restored ? <RestoredNotice onDiscard={discard} /> : null}
      <DayPills onSelect={(i) => store.selectDay(i)} />
      {missingDay ? (
        <ListSection>
          <ListRow
            title={t('tours.creation.planDay', { day: dayLabel(missingDay) })}
            subtitle={t('tours.creation.dayMissing', { day: dayLabel(missingDay) })}
            icon="add_location_alt"
            onPress={() => {
              store.selectDay(days - 1);
              nextDay();
            }}
          />
        </ListSection>
      ) : null}
      <ListSection>
        <TextRow
          label={t('tours.form.nameLabel')}
          placeholder={t('tours.form.namePlaceholder')}
          value={draft.name ?? ''}
          onChangeText={(name) => {
            setNameError(null);
            update({ name });
          }}
          autoCapitalize="words"
          maxLength={TOUR_NAME_MAX_LENGTH}
          error={nameError?.draftId === draftId ? nameError.text : undefined}
          hint={
            nameAtLimit(draft.name ?? '')
              ? t('tours.form.nameLimitHint', { max: TOUR_NAME_MAX_LENGTH })
              : undefined
          }
        />
        <TextRow
          label={t('tours.form.elevationLabel')}
          placeholder={t('tours.form.elevationPlaceholder')}
          keyboardType="numeric"
          value={draft.elevation != null ? String(draft.elevation) : ''}
          onChangeText={(text) => {
            const n = Number.parseInt(text.replace(/\D/g, ''), 10);
            update({ elevation: Number.isFinite(n) ? n : null });
          }}
          error={elevationInRange(draft.elevation) ? undefined : elevationError}
        />
      </ListSection>

      {/* Activities and grade as the PWA's chips: a tap each, several activities at once. */}
      <ListSection title={t('tours.form.activityLabel')}>
        <ContentRow>
          <Pills
            accessibilityLabel={t('tours.form.activityLabel')}
            options={TOUR_TYPE_VALUES.map((type) => ({
              value: type,
              label: typeLabel(t, type),
              icon: TOUR_TYPE_ICONS[type] as IconName,
              iconColor: TOUR_TYPE_COLORS[type],
            }))}
            selected={types}
            onToggle={store.toggleType}
          />
        </ContentRow>
      </ListSection>
      <LegsSection />

      <ListSection
        title={t('tours.form.gradeLabel')}
        footer={
          draft.grade &&
          !gradeLeads(draft.grade).every((g) => scales.some((sc) => sc.grades.includes(g)))
            ? draft.grade
            : undefined
        }
      >
        {scales.map((scale) => (
          <ContentRow key={scale.grades.join()}>
            <Pills
              single
              accessibilityLabel={t('tours.form.gradeScale', {
                activity: typeLabel(t, scale.type),
              })}
              options={scale.grades.map((g) => ({
                value: g,
                label: g,
                ...(scales.length > 1 && g === scale.grades[0]
                  ? {
                      icon: TOUR_TYPE_ICONS[scale.type] as IconName,
                      iconColor: TOUR_TYPE_COLORS[scale.type],
                    }
                  : {}),
              }))}
              selected={gradeLeads(draft.grade ?? '')}
              onToggle={(chip) => update({ grade: toggleGrade(draft.grade ?? '', chip) || null })}
            />
          </ContentRow>
        ))}
        <ListRow
          title={scales.length ? t('tours.form.gradeMore') : t('tours.filters.gradeLabel')}
          value={scales.length ? undefined : (draft.grade ?? undefined)}
          icon="edit"
          onPress={() => onPush('grade')}
        />
      </ListSection>

      <ListSection title={t('tours.form.routeSectionLabel')} footer={gpxError ?? undefined}>
        <ListRow
          title={point(draft.startPoint, draft.startPointName, draft.startPointElevation)}
          subtitle={withDistance(t('tours.form.startPointLabel'), draft.startPoint)}
          icon="trip_origin"
          chevron={false}
        />
        <ListRow
          // The goal's own place name, never the tour's (owner, 2026-12-15).
          title={goal ? point(goal, draft.goalName ?? null, null) : t('tours.form.pointNotSet')}
          subtitle={t('tours.form.goalLabel')}
          value={draft.elevation != null ? formatElevation(draft.elevation) : undefined}
          icon="landscape"
          chevron={false}
        />
        <ListRow
          title={point(draft.endPoint, draft.endPointName, draft.endPointElevation)}
          // The way down ends in a flight: the end is the landing (activity-legs, as the PWA).
          subtitle={withDistance(
            landsByAir(draft) ? t('tours.form.landingLabel') : t('tours.form.endPointLabel'),
            draft.endPoint,
          )}
          icon={roundTrip ? 'u_turn_left' : 'sports_score'}
          chevron={false}
        />
        {/* "+ Next day" after the end (tour-outings): the next day's goal on the map, then its form. */}
        {mode === 'create' && goal && active === days - 1 && !missingDay ? (
          <ListRow
            title={t('tours.form.nextDayBtn')}
            subtitle={t('tours.form.nextDayHint')}
            icon="add"
            onPress={nextDay}
          />
        ) : null}
        <ListRow title={t('tours.form.changeRouteBtn')} icon="edit" onPress={editOnMap} />
        <ListRow
          title={trackLabel}
          subtitle={
            replanning
              ? t('map.plan.measuring')
              : track?.line
                ? formatDistance(lineLength(track.line))
                : t('tours.form.gpxLabel')
          }
          icon="route"
          menu={[
            {
              label: hasTrack ? t('tours.form.gpxReplaceTooltip') : t('tours.form.gpxUploadBtn'),
              icon: 'upload_file',
              onPress: () => void importGpx(),
            },
            ...(hasTrack
              ? [
                  {
                    label: t('tours.form.gpxRemoveTooltip'),
                    icon: 'delete' as const,
                    destructive: true,
                    onPress: () => store.removeTrack(),
                  },
                ]
              : []),
          ]}
        />
      </ListSection>

      <ListSection
        title={t('tours.form.whenSectionLabel')}
        footer={draft.endDate && mode !== 'create' ? t('tours.form.multiDayHint') : undefined}
      >
        <DateRow
          title={t('tours.form.plannedDateLabel')}
          value={draft.plannedDate}
          placeholder={t('tours.form.pointNotSet')}
          onChange={(plannedDate) => {
            const day = utcDay(plannedDate);
            update({
              plannedDate: day,
              endDate: draft.endDate && draft.endDate < day ? null : draft.endDate,
            });
          }}
          onClear={() => update({ plannedDate: null, endDate: null, startTime: null })}
          clearLabel={t('tours.form.gpxRemoveBtn')}
        />
        {draft.plannedDate ? (
          <DateRow
            title={t('tours.form.endDateLabel')}
            value={draft.endDate}
            minimumDate={draft.plannedDate}
            placeholder={t('tours.form.pointNotSet')}
            onChange={(endDate) => update({ endDate: utcDay(endDate) })}
            onClear={() => update({ endDate: null })}
            clearLabel={t('tours.form.gpxRemoveBtn')}
          />
        ) : null}
        {mode === 'create' && span > 1 && goal && active === days - 1 ? (
          <ListRow
            title={t('tours.form.splitDaysBtn')}
            subtitle={t('tours.form.splitDaysHint', { count: span })}
            icon="calendar_view_day"
            onPress={() => splitDays(span)}
          />
        ) : null}
        {draft.plannedDate ? (
          <DateRow
            mode="time"
            title={t('tours.form.startTimeLabel')}
            value={draft.startTime ? timeOf(draft.startTime) : null}
            placeholder={t('tours.form.pointNotSet')}
            onChange={(time) =>
              update({
                startTime: `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`,
              })
            }
            onClear={() => update({ startTime: null })}
            clearLabel={t('tours.form.gpxRemoveBtn')}
          />
        ) : null}
      </ListSection>
      <ListSection title={t('tours.form.seasonLabel')}>
        <ContentRow>
          <Pills
            accessibilityLabel={t('tours.form.seasonLabel')}
            options={SEASON_VALUES.map((season) => ({
              value: season,
              label: t(`tours.season.${season}`),
            }))}
            selected={draft.seasons ?? []}
            onToggle={(season) => {
              const seasons = draft.seasons ?? [];
              update({
                seasons: SEASON_VALUES.filter((v) =>
                  v === season ? !seasons.includes(v) : seasons.includes(v),
                ),
              });
            }}
          />
        </ContentRow>
      </ListSection>

      {mode !== 'suggest' ? (
        suggested.length ? (
          // Who comes along is a tap per person, as the PWA's chips: the people most often along
          // first, the rest of the contacts one row further.
          <ListSection title={t('tours.form.partnersLabel')}>
            <ContentRow>
              <Pills
                accessibilityLabel={t('tours.form.partnersLabel')}
                options={suggested.map((contact) => ({
                  value: contact.id,
                  label: resolveContactName(contact),
                }))}
                selected={draft.partnerIds}
                onToggle={(id) =>
                  update({
                    partnerIds: draft.partnerIds.includes(id)
                      ? draft.partnerIds.filter((x) => x !== id)
                      : [...draft.partnerIds, id],
                  })
                }
              />
            </ContentRow>
            {contacts.length > suggested.length ? (
              <ListRow
                title={t('tours.form.allContacts')}
                value={
                  partners.length > suggested.filter((c) => draft.partnerIds.includes(c.id)).length
                    ? partners.join(', ')
                    : undefined
                }
                icon="group"
                onPress={() => onPush('partners')}
              />
            ) : null}
          </ListSection>
        ) : (
          <ListSection>
            <ListRow
              title={t('tours.form.partnersLabel')}
              value={partners.length ? partners.join(', ') : undefined}
              icon="group"
              onPress={() => onPush('partners')}
            />
          </ListSection>
        )
      ) : null}

      {mode !== 'suggest' ? (
        <ListSection
          title={t('tours.form.visibilityLabel')}
          footer={
            draft.visibility === 'private'
              ? t('tours.form.visibilityPrivateHint')
              : t('tours.form.visibilityFriendsHint')
          }
        >
          {/* The same switch as on the tour's sheet (the PWA's "Privat"): on hides the tour. */}
          <ToggleRow
            title={t('tours.form.visibilityPrivate')}
            icon="lock"
            value={draft.visibility === 'private'}
            onValueChange={(hidden) => update({ visibility: hidden ? 'private' : 'friends' })}
          />
        </ListSection>
      ) : null}

      <ListSection title={t('tours.form.descriptionLabel')}>
        <TextRow
          label={t('tours.form.descriptionLabel')}
          placeholder={t('tours.form.descriptionPlaceholder')}
          multiline
          value={draft.description ?? ''}
          onChangeText={(description) => update({ description: description || null })}
        />
      </ListSection>
      <ListSection title={t('tours.form.equipmentLabel')}>
        <TextRow
          label={t('tours.form.equipmentLabel')}
          placeholder={t('tours.form.equipmentPlaceholder')}
          multiline
          value={draft.equipment ?? ''}
          onChangeText={(equipment) => update({ equipment: equipment || null })}
        />
      </ListSection>
      <ListSection title={t('tours.form.notesLabel')}>
        <TextRow
          label={t('tours.form.notesLabel')}
          placeholder={t('tours.form.notesPlaceholder')}
          multiline
          value={draft.notes ?? ''}
          onChangeText={(notes) => update({ notes: notes || null })}
        />
      </ListSection>

      {mode === 'edit' && tourId ? (
        <AttachmentsSection tourId={tourId} editable />
      ) : (
        <DraftAttachments draftId={draftId} tourId={tourId} pickActions={pickAttachments} />
      )}

      {active > 0 ? (
        <ListSection>
          <ListRow
            title={t('tours.creation.removeDay', { day: dayLabel(active) })}
            icon="delete"
            destructive
            onPress={removeDay}
          />
        </ListSection>
      ) : null}
    </Page>
  );
}

/** Files picked in the create or suggest flow: uploading (create) or waiting (suggest). */
function DraftAttachments({
  draftId,
  tourId,
  pickActions,
}: {
  draftId: string;
  tourId: string | null;
  pickActions: ReturnType<typeof usePickActions>;
}) {
  const { t } = useTranslation();
  const pending = useTourAttachmentsStore((s) => (tourId ? s.pendingByTour[tourId] : undefined));
  const done = useTourAttachmentsStore((s) => s.preUploadedByDraft[draftId]);
  const staged = useTourAttachmentsStore((s) => s.stagedByDraft[draftId]);
  const error = useTourAttachmentsStore((s) => s.error);
  const rows = [
    ...(done ?? []).map((f) => ({
      id: f.id,
      name: f.originalFilename,
      status: null as string | null,
    })),
    ...(staged ?? []).map((f, i) => ({ id: `staged-${i}`, name: f.name, status: null })),
    ...(pending ?? [])
      .filter((p) => p.draftId === draftId)
      .map((p) => ({
        id: p.id,
        name: p.filename,
        status:
          p.status === 'failed'
            ? t('tours.attachments.uploadFailed')
            : `${t('tours.attachments.uploading')} ${Math.round(p.progress * 100)} %`,
      })),
  ];
  return (
    <ListSection title={t('tours.form.attachmentsSectionLabel')} footer={error ?? undefined}>
      {rows.map((row) => (
        <ListRow
          key={row.id}
          title={row.name}
          subtitle={row.status ?? undefined}
          icon="attach_file"
        />
      ))}
      {rows.length < 5 ? (
        <ListRow title={t('tours.attachments.add')} icon="attach_file" menu={pickActions} />
      ) : null}
    </ListSection>
  );
}

/**
 * With several activities (or a lone glider), which way each goes, right under the activities as
 * in the PWA (activity-legs): a line per activity in its glyph and colour, flying last, each a
 * tap of up, both or down. A way never loses its last activity: that choice shows greyed.
 */
function LegsSection() {
  const { t } = useTranslation();
  const types = useTourDraftStore((s) => s.draft.tourTypes);
  const choices = useTourDraftStore((s) => s.legChoices);
  const { setWay } = useTourDraftStore.getState();
  const solo = soloFlight(types);
  if (types.length < 2 && !solo) return null;
  const ways = (['up', 'both', 'down'] as const).filter((way) => !solo || way !== 'up');
  // Flying comes last: it is how the day ends.
  const rows = [...types].sort((a, b) => Number(a === 'paragliding') - Number(b === 'paragliding'));
  const blocked = types.some((type) => ways.some((way) => !wayAllowed(types, choices, type, way)));
  return (
    <ListSection
      title={t('tours.form.legs.label')}
      footer={[
        t(solo ? 'tours.form.legs.soloHint' : 'tours.form.legs.hint'),
        ...(blocked ? [t('tours.form.legs.needsOne')] : []),
      ].join(' ')}
    >
      {rows.map((type) => (
        <PickerRow<LegDirection>
          key={type}
          style="segmented"
          title={typeLabel(t, type)}
          icon={TOUR_TYPE_ICONS[type] as IconName}
          iconColor={TOUR_TYPE_COLORS[type]}
          value={chosenDirection(types, choices, type)}
          onChange={(way) => {
            if (wayAllowed(types, choices, type, way)) setWay(type, way);
          }}
          options={ways.map((way) => ({
            value: way,
            label: t(`tours.form.legs.${way}`),
            disabled: !wayAllowed(types, choices, type, way),
          }))}
        />
      ))}
    </ListSection>
  );
}

/** The grade: chips per scale of the chosen activities, or free text. */
function GradePage() {
  const { t } = useTranslation();
  const draft = useTourDraftStore((s) => s.draft);
  const update = useTourDraftStore.getState().update;
  const scales = gradeScales(draft.tourTypes);
  const grade = draft.grade ?? '';
  const chosen = new Set(grade ? gradeLeads(grade) : []);
  return (
    <Page title={t('tours.filters.gradeLabel')}>
      <ListSection>
        <TextRow
          label={t('tours.form.gradeLabel')}
          placeholder={t('tours.form.gradePlaceholder', { example: scales[0]?.grades[2] ?? 'T4' })}
          value={grade}
          maxLength={20}
          onChangeText={(text) => update({ grade: text.trim() ? text : null })}
        />
      </ListSection>
      {scales.map((scale) => (
        <ListSection
          key={scale.grades.join()}
          title={t('tours.form.gradeScale', { activity: typeLabel(t, scale.type) })}
        >
          {scale.grades.map((chip) => (
            <ListRow
              key={chip}
              title={chip}
              checked={chosen.has(chip)}
              chevron={false}
              onPress={() => {
                const next = toggleGrade(grade, chip);
                update({ grade: next || null });
                void Haptics.selectionAsync();
              }}
            />
          ))}
        </ListSection>
      ))}
    </Page>
  );
}

/** Partners from the user's contacts, searchable. */
function PartnersPage() {
  const { t } = useTranslation();
  const contacts = useContactsStore((s) => s.contacts);
  const partnerIds = useTourDraftStore((s) => s.draft.partnerIds);
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contacts
      .map((c) => ({ id: c.id, name: resolveContactName(c) }))
      .filter((c) => !q || c.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [contacts, query]);
  return (
    <Page
      title={t('tours.form.partnersLabel')}
      search={{ value: query, onChange: setQuery, prompt: t('contacts.list.searchPlaceholder') }}
    >
      <ListSection>
        {shown.map((contact) => (
          <ListRow
            key={contact.id}
            title={contact.name}
            icon="person"
            checked={partnerIds.includes(contact.id)}
            chevron={false}
            onPress={() => {
              useTourDraftStore.getState().update({
                partnerIds: partnerIds.includes(contact.id)
                  ? partnerIds.filter((id) => id !== contact.id)
                  : [...partnerIds, contact.id],
              });
              void Haptics.selectionAsync();
            }}
          />
        ))}
      </ListSection>
    </Page>
  );
}

/** A picked day as the day-precision UTC date the tours store keeps. */
function utcDay(date: Date): Date {
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
}

function timeOf(hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h ?? 0, m ?? 0, 0, 0);
  return d;
}

/** How many contacts the form offers inline before "All contacts". */
const SUGGESTED_PARTNERS = 5;

/**
 * The contacts the form offers as partners, a tap each: the ones already chosen, then those most
 * often along on the user's tours, then by name.
 */
function useSuggestedPartners(chosen: string[]): Contact[] {
  const contacts = useContactsStore((s) => s.contacts);
  const tours = useToursStore((s) => s.tours);
  // Ordered once per form: rows that jump as they are ticked would be tapped wrong.
  const [order] = useState(() => {
    const along = new Map<string, number>();
    for (const tour of tours) {
      for (const id of tour.partnerIds) along.set(id, (along.get(id) ?? 0) + 1);
    }
    const score = (c: Contact) => (chosen.includes(c.id) ? 1e6 : 0) + (along.get(c.id) ?? 0);
    return [...contacts]
      .sort(
        (a, b) => score(b) - score(a) || resolveContactName(a).localeCompare(resolveContactName(b)),
      )
      .map((c) => c.id);
  });
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const ranked = [
    ...order.map((id) => byId.get(id)).filter((c): c is Contact => !!c),
    // Contacts that arrive after the form opened (the list was still loading) go last.
    ...contacts.filter((c) => !order.includes(c.id)),
  ];
  return ranked.slice(0, Math.max(SUGGESTED_PARTNERS, chosen.length));
}
