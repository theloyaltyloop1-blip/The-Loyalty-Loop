import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ArrowLeft, Check, Minus, Plus, Repeat, UserX } from "lucide-react-native";
import { fonts, schemeColor, themed } from "@loyalty-loop/design-tokens";
import { WhirlSpinner } from "../../../packages/whirl/native";
import { WhirlEmpty } from "./Whirl";
import { Sheet } from "./components/Sheet";
import { SkeletonScreen } from "./components/Skeleton";
import { showAlert } from "./components/AppAlert";
import { haptic } from "./haptics";
import { DropdownField } from "./components/DropdownField";
import { supabase } from "./supabase";
import {
  addDaysToKey,
  classErrorMessage,
  formatClassDay,
  formatClassRange,
  formatClassTime,
  formatClassWhen,
  formatDateKey,
  looksOffline,
  ukDateKey,
  ukTimeOfDay,
} from "./class-time";

// Free class booking, Business app (stage 1). The owner publishes a timetable,
// sees who booked, and marks people attended or no-show. Everything is written
// through server functions (migration 20261209100000_class_booking.sql); until
// that is applied the page says classes are not ready yet instead of failing.

const FONT_DISPLAY = fonts.nativeDisplay;
const OFFLINE_HELP = "You seem to be offline. Check your connection and try again.";
const LOAD_HELP = "We couldn't load your classes. Check your connection and try again.";

type ShopClass = {
  id: string;
  series_id: string | null;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string;
  capacity: number;
  cancel_cutoff_hours: number;
  cancelled_at: string | null;
  taken: number;
};
type Attendee = { booking_id: string; user_id: string; first_name: string; status: "booked" | "attended" | "no_show"; booked_at: string };

type Props = { business: { id: string; name: string }; onBack: () => void; preview?: boolean };

const HOURS = Array.from({ length: 18 }, (_, i) => i + 5); // 05:00 to 22:00
const MINUTES = [0, 15, 30, 45];
const DURATIONS = [30, 45, 60, 75, 90, 120];
const CUTOFFS: { hours: number; label: string }[] = [
  { hours: 0, label: "Any time" },
  { hours: 1, label: "1 hour before" },
  { hours: 2, label: "2 hours before" },
  { hours: 4, label: "4 hours before" },
  { hours: 12, label: "12 hours before" },
  { hours: 24, label: "24 hours before" },
];
const REPEATS: { weeks: number; label: string }[] = [
  { weeks: 0, label: "Just once" },
  { weeks: 3, label: "Weekly for 4 weeks" },
  { weeks: 7, label: "Weekly for 8 weeks" },
  { weeks: 11, label: "Weekly for 12 weeks" },
];

const pad = (n: number) => String(n).padStart(2, "0");
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "am" : "pm"}`;

/** Morning sage, afternoon amber, evening peach: the Business app's own tile colours. */
function tileFor(iso: string) {
  const hour = Number(ukTimeOfDay(iso).slice(0, 2));
  if (hour < 12) return { bg: schemeColor("#DCEBD9", "bg"), fg: schemeColor("#2F7A3F", "fg") };
  if (hour < 17) return { bg: schemeColor("#FBE7BF", "bg"), fg: schemeColor("#8A5A00", "fg") };
  return { bg: schemeColor("#FDE2D2", "bg"), fg: schemeColor("#C4531F", "fg") };
}

export function ClassesPage({ business, onBack, preview = false }: Props) {
  const [classes, setClasses] = useState<ShopClass[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notReady, setNotReady] = useState(false);
  const [past, setPast] = useState(false);
  const [editor, setEditor] = useState<{ cls: ShopClass | null } | null>(null);
  const [detail, setDetail] = useState<ShopClass | null>(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (preview) { setClasses([]); return; }
    const mine = ++request.current;
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("owner_classes", { _business_id: business.id, _include_past: past });
    if (mine !== request.current) return; // a newer request owns the screen
    if (rpcError) {
      // The functions arrive with a database update. Until then say so plainly.
      if (/owner_classes|schema cache|could not find the function/i.test(rpcError.message)) { setNotReady(true); setClasses([]); return; }
      setError(looksOffline(rpcError) ? OFFLINE_HELP : LOAD_HELP);
      return;
    }
    setNotReady(false);
    setClasses((data ?? []) as ShopClass[]);
  }, [business.id, past, preview]);

  useEffect(() => { setClasses(null); void load(); }, [load]);

  const groups: { day: string; items: ShopClass[] }[] = [];
  for (const c of classes ?? []) {
    const day = formatClassDay(c.starts_at);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(c); else groups.push({ day, items: [c] });
  }

  return (
    <View>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}>
          <ArrowLeft size={21} color={schemeColor("#1A2138", "fg")} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>Timetable</Text>
          <Text style={styles.title}>Classes</Text>
        </View>
      </View>

      <View style={styles.toggleRow} accessibilityRole="tablist">
        {[{ id: false, label: "Upcoming" }, { id: true, label: "Past" }].map((t) => (
          <Pressable key={String(t.id)} accessibilityRole="tab" accessibilityState={{ selected: past === t.id }} onPress={() => setPast(t.id)} style={[styles.toggle, past === t.id && styles.toggleOn]}>
            <Text style={[styles.toggleText, past === t.id && styles.toggleTextOn]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {!past && !notReady ? (
        <Pressable accessibilityRole="button" onPress={() => (preview ? showAlert("Preview mode", "Sign in to your shop to add classes.") : setEditor({ cls: null }))} style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}>
          <Plus size={20} color={schemeColor("#fff", "fg")} strokeWidth={2.6} />
          <Text style={styles.addButtonText}>Add a class</Text>
        </Pressable>
      ) : null}

      {notReady ? (
        <View style={styles.stateBox}>
          <WhirlEmpty pose="sleepy">
            <Text style={styles.stateTitle}>Classes are not switched on yet</Text>
            <Text style={styles.stateText}>Class booking is on its way. Check back soon.</Text>
          </WhirlEmpty>
        </View>
      ) : error ? (
        <View style={styles.stateBox}>
          <WhirlEmpty pose="oops">
            <Text style={styles.stateTitle}>Couldn't load classes</Text>
            <Text style={styles.stateText}>{error}</Text>
          </WhirlEmpty>
          <Pressable accessibilityRole="button" onPress={() => { setClasses(null); void load(); }} style={[styles.secondaryButton, { alignSelf: "center", marginTop: 14 }]}>
            <Text style={styles.secondaryButtonText}>Try again</Text>
          </Pressable>
        </View>
      ) : classes === null ? (
        <SkeletonScreen cards={3} cardHeight={92} label="Loading your classes" />
      ) : classes.length === 0 ? (
        <View style={styles.stateBox}>
          <WhirlEmpty pose="sleepy">
            <Text style={styles.stateTitle}>{past ? "No past classes" : "No classes yet"}</Text>
            <Text style={styles.stateText}>
              {past
                ? "Classes that have finished will show here, with who came."
                : "Add your first class and shoppers can book a place from your shop page. Attending earns them a normal stamp."}
            </Text>
          </WhirlEmpty>
        </View>
      ) : (
        groups.map((g) => (
          <View key={g.day} style={{ marginTop: 6 }}>
            <Text style={styles.dayLabel}>{g.day}</Text>
            {g.items.map((c) => <ClassCard key={c.id} cls={c} onPress={() => setDetail(c)} />)}
          </View>
        ))
      )}

      <ClassEditor
        open={editor !== null}
        cls={editor?.cls ?? null}
        businessId={business.id}
        onClose={() => setEditor(null)}
        onSaved={() => { setEditor(null); setDetail(null); void load(); }}
      />
      <ClassDetail
        cls={detail}
        classes={classes ?? []}
        onClose={() => setDetail(null)}
        onEdit={(c) => { setDetail(null); setEditor({ cls: c }); }}
        onChanged={() => void load()}
        businessId={business.id}
      />
    </View>
  );
}

function ClassCard({ cls, onPress }: { cls: ShopClass; onPress: () => void }) {
  const tile = tileFor(cls.starts_at);
  const cancelled = !!cls.cancelled_at;
  const full = cls.taken >= cls.capacity;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${cls.title}, ${formatClassWhen(cls.starts_at)}, ${cls.taken} of ${cls.capacity} booked`} onPress={onPress} style={({ pressed }) => [styles.card, { backgroundColor: tile.bg }, cancelled && styles.cardCancelled, pressed && styles.pressed]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.cardTime, { color: tile.fg }]}>{formatClassRange(cls.starts_at, cls.ends_at)}</Text>
        <Text style={[styles.cardTitle, cancelled && styles.struck]} numberOfLines={2}>{cls.title}</Text>
        <View style={styles.cardMeta}>
          {cls.series_id ? <Repeat size={14} color={schemeColor("#4A4A4A", "fg")} /> : null}
          <Text style={styles.cardMetaText}>{cancelled ? "Cancelled" : cls.series_id ? "Repeats weekly" : "One-off"}</Text>
        </View>
      </View>
      {!cancelled ? (
        <View style={[styles.pill, full && styles.pillFull]}>
          <Text style={styles.pillNumber}>{cls.taken}/{cls.capacity}</Text>
          <Text style={styles.pillLabel}>{full ? "Full" : "booked"}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { haptic.tick(); onPress(); }} style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

function ClassEditor({ open, cls, businessId, onClose, onSaved }: { open: boolean; cls: ShopClass | null; businessId: string; onClose: () => void; onSaved: () => void }) {
  const editing = cls !== null;
  const today = ukDateKey(new Date());
  const dates = Array.from({ length: 60 }, (_, i) => addDaysToKey(today, i));
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dateKey, setDateKey] = useState(today);
  const [hour, setHour] = useState(18);
  const [minute, setMinute] = useState(0);
  const [duration, setDuration] = useState(60);
  const [capacity, setCapacity] = useState(10);
  const [cutoff, setCutoff] = useState(2);
  const [repeat, setRepeat] = useState(0);
  const [busy, setBusy] = useState(false);

  // Fill the form each time the sheet opens.
  useEffect(() => {
    if (!open) return;
    if (cls) {
      const t = ukTimeOfDay(cls.starts_at);
      setTitle(cls.title); setDescription(cls.description ?? "");
      setDateKey(ukDateKey(cls.starts_at)); setHour(Number(t.slice(0, 2))); setMinute(Number(t.slice(3, 5)));
      setDuration(Math.round((new Date(cls.ends_at).getTime() - new Date(cls.starts_at).getTime()) / 60000));
      setCapacity(cls.capacity); setCutoff(cls.cancel_cutoff_hours); setRepeat(0);
    } else {
      setTitle(""); setDescription(""); setDateKey(addDaysToKey(ukDateKey(new Date()), 1)); setHour(18); setMinute(0);
      setDuration(60); setCapacity(10); setCutoff(2); setRepeat(0);
    }
  }, [open, cls]);

  async function save() {
    if (busy) return;
    if (title.trim().length < 2) return showAlert("Add a name", "Give the class a name of at least 2 characters, like “Vinyasa flow”.");
    setBusy(true);
    const time = `${pad(hour)}:${pad(minute)}`;
    const { error } = editing
      ? await supabase.rpc("update_class", { _class_id: cls!.id, _title: title, _description: description, _local_date: dateKey, _local_start: time, _duration_minutes: duration, _capacity: capacity, _cancel_cutoff_hours: cutoff })
      : await supabase.rpc("create_class", { _business_id: businessId, _title: title, _description: description, _local_date: dateKey, _local_start: time, _duration_minutes: duration, _capacity: capacity, _cancel_cutoff_hours: cutoff, _repeat_weeks: repeat });
    setBusy(false);
    if (error) {
      haptic.error();
      return showAlert("Couldn't save the class", looksOffline(error) ? OFFLINE_HELP : classErrorMessage(error.message, "Nothing was saved. Check your connection and try again."));
    }
    haptic.success();
    onSaved();
  }

  return (
    <Sheet visible={open} onClose={onClose} dragArea="handle" sheetStyle={styles.sheet}>
      <SafeAreaView edges={["bottom"]}>
        <View style={styles.sheetHandle} />
        <Text style={styles.sheetTitle}>{editing ? "Edit class" : "Add a class"}</Text>
        <ScrollView style={{ maxHeight: 520 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={styles.fieldLabel}>Name</Text>
          <TextInput value={title} onChangeText={setTitle} maxLength={80} placeholder="e.g. Vinyasa flow" placeholderTextColor={schemeColor("#6F6B64", "fg")} accessibilityLabel="Class name" style={styles.input} />
          <Text style={styles.fieldLabel}>Details (optional)</Text>
          <TextInput value={description} onChangeText={setDescription} maxLength={500} multiline placeholder="Level, what to bring, who teaches" placeholderTextColor={schemeColor("#6F6B64", "fg")} accessibilityLabel="Class details" style={[styles.input, { minHeight: 76, textAlignVertical: "top" }]} />

          <Text style={styles.fieldLabel}>Day</Text>
          <DropdownField label="Day" value={dateKey} onSelect={setDateKey}
            options={dates.map((k) => ({ value: k, label: k === today ? "Today" : formatDateKey(k) }))} />
          <Text style={styles.fieldLabel}>Starts at (UK time)</Text>
          <View style={styles.timeRow}>
            <View style={{ flex: 1 }}>
              <DropdownField label="Hour" value={String(hour)} onSelect={(v) => setHour(Number(v))}
                options={HOURS.map((h) => ({ value: String(h), label: hourLabel(h) }))} />
            </View>
            <View style={{ flex: 1 }}>
              <DropdownField label="Minutes" value={String(minute)} onSelect={(v) => setMinute(Number(v))}
                options={MINUTES.map((m) => ({ value: String(m), label: `:${pad(m)}` }))} />
            </View>
          </View>
          <Text style={styles.fieldLabel}>Length</Text>
          <View style={[styles.chipRow, { flexWrap: "wrap" }]}>
            {DURATIONS.map((d) => <Chip key={d} label={`${d} min`} on={duration === d} onPress={() => setDuration(d)} />)}
          </View>
          <Text style={styles.fieldLabel}>Places</Text>
          <View style={styles.stepper}>
            <Pressable accessibilityRole="button" accessibilityLabel="Fewer places" onPress={() => setCapacity((c) => Math.max(1, c - 1))} style={styles.stepButton}><Minus size={20} color={schemeColor("#1A2138", "fg")} /></Pressable>
            <Text style={styles.stepValue} accessibilityLiveRegion="polite">{capacity}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="More places" onPress={() => setCapacity((c) => Math.min(200, c + 1))} style={styles.stepButton}><Plus size={20} color={schemeColor("#1A2138", "fg")} /></Pressable>
          </View>
          <Text style={styles.fieldLabel}>Shoppers can cancel up to</Text>
          <View style={[styles.chipRow, { flexWrap: "wrap" }]}>
            {CUTOFFS.map((c) => <Chip key={c.hours} label={c.label} on={cutoff === c.hours} onPress={() => setCutoff(c.hours)} />)}
          </View>
          {!editing ? (
            <>
              <Text style={styles.fieldLabel}>Repeat</Text>
              <View style={[styles.chipRow, { flexWrap: "wrap" }]}>
                {REPEATS.map((r) => <Chip key={r.weeks} label={r.label} on={repeat === r.weeks} onPress={() => setRepeat(r.weeks)} />)}
              </View>
              <Text style={styles.hint}>Same day and UK time every week, including when the clocks change.</Text>
            </>
          ) : (
            <Text style={styles.hint}>This changes this class only. If you move the time, people who booked are told.</Text>
          )}
        </ScrollView>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void save()} style={({ pressed }) => [styles.primaryButton, busy && { opacity: 0.6 }, pressed && styles.pressed]}>
          {busy ? <WhirlSpinner size={20} color={schemeColor("#fff", "fg")} /> : <Text style={styles.primaryButtonText}>{editing ? "Save changes" : repeat ? "Add classes" : "Add class"}</Text>}
        </Pressable>
      </SafeAreaView>
    </Sheet>
  );
}

function ClassDetail({ cls, classes, businessId, onClose, onEdit, onChanged }: { cls: ShopClass | null; classes: ShopClass[]; businessId: string; onClose: () => void; onEdit: (c: ShopClass) => void; onChanged: () => void }) {
  const [attendees, setAttendees] = useState<Attendee[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const shown = useRef<ShopClass | null>(null);
  if (cls) shown.current = cls; // keep the content while the sheet slides away
  const c = cls ?? shown.current;

  const loadAttendees = useCallback(async (id: string) => {
    setFailed(false);
    const { data, error } = await supabase.rpc("class_attendees", { _class_id: id });
    if (error) { setFailed(true); return; }
    setAttendees((data ?? []) as Attendee[]);
  }, []);

  useEffect(() => {
    setAttendees(null);
    if (cls) void loadAttendees(cls.id);
  }, [cls?.id, loadAttendees]);

  if (!c) return <Sheet visible={false} onClose={onClose}><View /></Sheet>;
  const started = new Date(c.starts_at).getTime() <= Date.now();
  const cancelled = !!c.cancelled_at;

  async function mark(a: Attendee, attended: boolean) {
    if (busyId) return;
    setBusyId(a.booking_id);
    const { data, error } = await supabase.rpc("mark_class_attendance", { _booking_id: a.booking_id, _attended: attended });
    setBusyId(null);
    if (error) {
      haptic.error();
      return showAlert("Couldn't update", looksOffline(error) ? OFFLINE_HELP : classErrorMessage(error.message, "Nothing was changed. Check your connection and try again."));
    }
    const result = data as { status: Attendee["status"]; stamp_awarded: boolean; reason: string | null };
    setAttendees((list) => (list ?? []).map((x) => (x.booking_id === a.booking_id ? { ...x, status: result.status } : x)));
    onChanged();
    if (result.stamp_awarded) {
      // Same follow-up as a scanned stamp: the shopper's push and wallet pass.
      void supabase.functions.invoke("send-user-push", { body: { business_id: businessId, user_id: a.user_id } });
      void supabase.functions.invoke("update-wallet-pass", { body: { business_id: businessId, user_id: a.user_id } });
      haptic.success();
    } else if (attended) {
      const why = result.reason === "spend_shop"
        ? "This shop records purchases in pounds, so a free class adds no stamp."
        : result.reason === "not_a_member"
          ? `${a.first_name} is no longer a member of your shop, so no stamp was added.`
          : "The visit is saved, but the stamp could not be added. Add it by scanning their code.";
      showAlert(`${a.first_name} marked as attended`, why);
    }
  }

  function askCancel() {
    const series = c!.series_id && classes.some((x) => x.series_id === c!.series_id && x.id !== c!.id && x.starts_at > c!.starts_at && !x.cancelled_at);
    const run = (scope: "one" | "following") => async () => {
      if (cancelling) return;
      setCancelling(true);
      const { data, error } = await supabase.rpc("cancel_class", { _class_id: c!.id, _scope: scope });
      setCancelling(false);
      if (error) {
        haptic.error();
        return showAlert("Couldn't cancel", looksOffline(error) ? OFFLINE_HELP : classErrorMessage(error.message, "Nothing was cancelled. Check your connection and try again."));
      }
      const ids = scope === "one" ? [c!.id] : classes.filter((x) => x.series_id === c!.series_id && x.starts_at >= c!.starts_at).map((x) => x.id);
      void supabase.functions.invoke("send-class-reminders", { body: { mode: "cancelled", class_ids: ids } });
      const n = (data as { notified?: number } | null)?.notified ?? 0;
      haptic.warning();
      onChanged();
      onClose();
      showAlert("Class cancelled", n ? `${n} ${n === 1 ? "person has" : "people have"} been told.` : "Nobody had booked.");
    };
    const people = c!.taken ? ` ${c!.taken} ${c!.taken === 1 ? "person" : "people"} will be told.` : "";
    showAlert("Cancel this class?", `${c!.title}, ${formatClassWhen(c!.starts_at)}.${people}`, [
      { text: "Keep it", style: "cancel" },
      ...(series ? [{ text: "Cancel this and all later", style: "destructive" as const, onPress: run("following") }] : []),
      { text: series ? "Cancel just this one" : "Cancel class", style: "destructive" as const, onPress: run("one") },
    ]);
  }

  const tile = tileFor(c.starts_at);
  return (
    <Sheet visible={cls !== null} onClose={onClose} dragArea="handle" sheetStyle={styles.sheet}>
      <SafeAreaView edges={["bottom"]}>
        <View style={styles.sheetHandle} />
        <View style={[styles.detailHead, { backgroundColor: tile.bg }]}>
          <Text style={[styles.cardTime, { color: tile.fg }]}>{formatClassWhen(c.starts_at)} · {formatClassTime(c.ends_at)}</Text>
          <Text style={styles.detailTitle}>{c.title}</Text>
          {c.description ? <Text style={styles.cardMetaText}>{c.description}</Text> : null}
          <Text style={[styles.cardMetaText, { marginTop: 6 }]}>
            {cancelled ? "Cancelled" : `${c.taken} of ${c.capacity} places booked · shoppers can cancel up to ${c.cancel_cutoff_hours === 0 ? "the start" : `${c.cancel_cutoff_hours} h before`}`}
          </Text>
        </View>

        <Text style={styles.fieldLabel}>Who's booked</Text>
        <ScrollView style={{ maxHeight: 300 }} showsVerticalScrollIndicator={false}>
          {failed ? (
            <View>
              <Text style={styles.hint}>Couldn't load the list. Check your connection.</Text>
              <Pressable accessibilityRole="button" onPress={() => void loadAttendees(c.id)} style={[styles.secondaryButton, { alignSelf: "flex-start" }]}><Text style={styles.secondaryButtonText}>Try again</Text></Pressable>
            </View>
          ) : attendees === null ? (
            <View style={{ paddingVertical: 18 }}><WhirlSpinner size={24} /></View>
          ) : attendees.length === 0 ? (
            <Text style={styles.hint}>{cancelled ? "Everyone who booked was told." : "Nobody has booked yet."}</Text>
          ) : (
            attendees.map((a) => (
              <View key={a.booking_id} style={styles.attendeeRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.attendeeName}>{a.first_name}</Text>
                  <Text style={styles.cardMetaText}>{a.status === "attended" ? "Attended" : a.status === "no_show" ? "No-show" : started ? "Did they come?" : "Booked"}</Text>
                </View>
                {started && !cancelled && a.status !== "attended" ? (
                  busyId === a.booking_id ? <WhirlSpinner size={22} /> : (
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      {a.status === "booked" ? (
                        <Pressable accessibilityRole="button" accessibilityLabel={`Mark ${a.first_name} as no-show`} onPress={() => void mark(a, false)} style={styles.roundButton}><UserX size={18} color={schemeColor("#B73B32", "fg")} /></Pressable>
                      ) : null}
                      <Pressable accessibilityRole="button" accessibilityLabel={`Mark ${a.first_name} as attended`} onPress={() => void mark(a, true)} style={[styles.roundButton, styles.roundButtonGo]}><Check size={18} color={schemeColor("#fff", "fg")} strokeWidth={3} /></Pressable>
                    </View>
                  )
                ) : a.status === "attended" ? <Check size={20} color={schemeColor("#2F7A3F", "fg")} strokeWidth={3} /> : null}
              </View>
            ))
          )}
        </ScrollView>
        {!started && !cancelled && attendees?.length ? <Text style={styles.hint}>You can mark who came once the class starts. Attended earns a normal stamp.</Text> : null}

        {!started && !cancelled ? (
          <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
            <Pressable accessibilityRole="button" onPress={() => onEdit(c)} style={[styles.secondaryButton, { flex: 1 }]}><Text style={styles.secondaryButtonText}>Edit</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={cancelling} onPress={askCancel} style={[styles.secondaryButton, styles.dangerButton, { flex: 1 }, cancelling && { opacity: 0.6 }]}>
              {cancelling ? <WhirlSpinner size={18} /> : <Text style={[styles.secondaryButtonText, { color: schemeColor("#B73B32", "fg") }]}>Cancel class</Text>}
            </Pressable>
          </View>
        ) : null}
      </SafeAreaView>
    </Sheet>
  );
}

const styles = themed(() => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 18 },
  backButton: { width: 44, height: 44, borderRadius: 15, borderWidth: 1.5, borderColor: schemeColor("#3A3A3A", "border"), alignItems: "center", justifyContent: "center", backgroundColor: schemeColor("#FCFCFA", "bg") },
  eyebrow: { fontSize: 14, fontWeight: "700", color: schemeColor("#000000", "fg") },
  title: { fontSize: 36, lineHeight: 40, fontFamily: FONT_DISPLAY, color: schemeColor("#1A2138", "fg"), letterSpacing: -1 },
  pressed: { opacity: 0.85 },
  toggleRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  toggle: { minHeight: 44, paddingHorizontal: 18, borderRadius: 999, justifyContent: "center", backgroundColor: schemeColor("#EFE9DF", "bg") },
  toggleOn: { backgroundColor: schemeColor("#2B3A67", "bg") },
  toggleText: { fontWeight: "700", fontSize: 14, color: schemeColor("#6F6B64", "fg") },
  toggleTextOn: { color: schemeColor("#fff", "fg") },
  addButton: { minHeight: 52, borderRadius: 999, backgroundColor: schemeColor("#2B3A67", "bg"), flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", marginBottom: 14 },
  addButtonText: { color: schemeColor("#fff", "fg"), fontWeight: "800", fontSize: 16 },
  stateBox: { paddingVertical: 28, paddingHorizontal: 12 },
  stateTitle: { fontSize: 20, fontWeight: "800", color: schemeColor("#1A2138", "fg"), textAlign: "center", marginTop: 10 },
  stateText: { fontSize: 15, lineHeight: 21, color: schemeColor("#4A4A4A", "fg"), textAlign: "center", marginTop: 6 },
  dayLabel: { fontSize: 15, fontWeight: "800", color: schemeColor("#1A2138", "fg"), marginBottom: 8, marginTop: 6 },
  card: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 20, borderWidth: 2, borderColor: schemeColor("#3A3A3A", "border"), marginBottom: 10 },
  cardCancelled: { opacity: 0.55 },
  cardTime: { fontSize: 13, fontWeight: "800" },
  cardTitle: { fontSize: 18, fontWeight: "800", color: schemeColor("#1A2138", "fg"), marginTop: 2 },
  struck: { textDecorationLine: "line-through" },
  cardMeta: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  cardMetaText: { fontSize: 13, color: schemeColor("#4A4A4A", "fg") },
  pill: { minWidth: 64, alignItems: "center", paddingVertical: 8, paddingHorizontal: 10, borderRadius: 16, backgroundColor: schemeColor("#FCFCFA", "bg"), borderWidth: 1.5, borderColor: schemeColor("#3A3A3A", "border") },
  pillFull: { backgroundColor: schemeColor("#F8DCD8", "bg") },
  pillNumber: { fontSize: 18, fontWeight: "900", color: schemeColor("#1A2138", "fg") },
  pillLabel: { fontSize: 11, fontWeight: "700", color: schemeColor("#4A4A4A", "fg") },
  sheet: { backgroundColor: schemeColor("#FCFCFA", "bg"), borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12 },
  sheetHandle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: schemeColor("#D9D3C7", "border"), marginBottom: 12 },
  sheetTitle: { fontSize: 22, fontWeight: "900", color: schemeColor("#1A2138", "fg"), marginBottom: 4 },
  fieldLabel: { fontSize: 13, fontWeight: "800", color: schemeColor("#1A2138", "fg"), marginTop: 16, marginBottom: 8 },
  input: { minHeight: 48, borderRadius: 14, borderWidth: 1.5, borderColor: schemeColor("#3A3A3A", "border"), paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: schemeColor("#1A2138", "fg"), backgroundColor: schemeColor("#fff", "bg") },
  timeRow: { flexDirection: "row", gap: 10 },
  chipRow: { flexDirection: "row", gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: schemeColor("#EFE9DF", "bg") },
  chipOn: { backgroundColor: schemeColor("#2B3A67", "bg") },
  chipText: { fontWeight: "700", fontSize: 14, color: schemeColor("#4A4A4A", "fg") },
  chipTextOn: { color: schemeColor("#fff", "fg") },
  stepper: { flexDirection: "row", alignItems: "center", gap: 16 },
  stepButton: { width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: schemeColor("#3A3A3A", "border"), alignItems: "center", justifyContent: "center", backgroundColor: schemeColor("#fff", "bg") },
  stepValue: { minWidth: 48, textAlign: "center", fontSize: 26, fontWeight: "900", color: schemeColor("#1A2138", "fg") },
  hint: { fontSize: 13, lineHeight: 18, color: schemeColor("#6F6B64", "fg"), marginTop: 10 },
  primaryButton: { minHeight: 52, borderRadius: 999, backgroundColor: schemeColor("#2B3A67", "bg"), alignItems: "center", justifyContent: "center", marginTop: 16 },
  primaryButtonText: { color: schemeColor("#fff", "fg"), fontWeight: "800", fontSize: 16 },
  secondaryButton: { minHeight: 48, borderRadius: 999, borderWidth: 1.5, borderColor: schemeColor("#3A3A3A", "border"), alignItems: "center", justifyContent: "center", paddingHorizontal: 20, backgroundColor: schemeColor("#fff", "bg") },
  secondaryButtonText: { fontWeight: "800", fontSize: 15, color: schemeColor("#1A2138", "fg") },
  dangerButton: { borderColor: schemeColor("#B73B32", "border") },
  detailHead: { padding: 16, borderRadius: 20, borderWidth: 2, borderColor: schemeColor("#3A3A3A", "border") },
  detailTitle: { fontSize: 22, fontWeight: "900", color: schemeColor("#1A2138", "fg"), marginVertical: 4 },
  attendeeRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, borderBottomWidth: 1, borderBottomColor: schemeColor("#E6E0D4", "border") },
  attendeeName: { fontSize: 16, fontWeight: "700", color: schemeColor("#1A2138", "fg") },
  roundButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: schemeColor("#3A3A3A", "border"), alignItems: "center", justifyContent: "center", backgroundColor: schemeColor("#fff", "bg") },
  roundButtonGo: { backgroundColor: schemeColor("#2F7A3F", "bg"), borderColor: schemeColor("#2F7A3F", "border") },
}));
