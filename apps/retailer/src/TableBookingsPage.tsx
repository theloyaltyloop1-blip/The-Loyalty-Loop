import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ArrowLeft } from "lucide-react-native";
import { fonts, schemeColor, themed } from "@loyalty-loop/design-tokens";
import { supabase } from "./supabase";
import { haptic } from "./haptics";
import { showAlert } from "./components/AppAlert";
import { AppSwitch } from "./components/AppSwitch";
import { Sheet } from "./components/Sheet";

// Table bookings, phase 1 (supabase/migrations/20261215120000_table_bookings.sql).
// Owner and active staff see requests and tables as coloured cards and answer
// them; only the owner sees the switch and the rules. Every write is a server
// function that checks who is calling.

type Booking = {
  id: string; user_id: string; first_name: string; starts_at: string; party_size: number;
  note: string | null; status: string; created_at: string; stamp_awarded: boolean;
};
type Kind = "table" | "class" | "appointment";
// Wording per kind. The server runs one flow for all three (migration 20261215140000_booking_kinds.sql).
const KINDS: Record<Kind, { chip: string; noun: string; page: string; button: string; slotUnit: string; maxLabel: string; none: string; one: (n: number) => string }> = {
  table: { chip: "Tables", noun: "table", page: "Table bookings", button: "Book a table", slotUnit: "Seats per slot", maxLabel: "Biggest party online", none: "No tables today yet.", one: (n) => `${n} ${n === 1 ? "person" : "people"}` },
  class: { chip: "Classes", noun: "class", page: "Class bookings", button: "Book a class", slotUnit: "Places per session", maxLabel: "Most places per booking", none: "No classes today yet.", one: (n) => `${n} ${n === 1 ? "place" : "places"}` },
  appointment: { chip: "Appointments", noun: "appointment", page: "Appointments", button: "Book an appointment", slotUnit: "Bookings per slot", maxLabel: "Most people per booking", none: "No appointments today yet.", one: (n) => `${n} ${n === 1 ? "person" : "people"}` },
};
const kindOf = (k: unknown): Kind => (k === "class" || k === "appointment" ? k : "table");

type Settings = {
  kind?: Kind; enabled: boolean; slot_minutes: number; covers_per_slot: number; max_party_size: number;
  booking_window_days: number; cancel_cutoff_hours: number;
};
const DEFAULTS: Settings = { kind: "table", enabled: false, slot_minutes: 30, covers_per_slot: 10, max_party_size: 6, booking_window_days: 30, cancel_cutoff_hours: 2 };

const pad = (n: number) => String(n).padStart(2, "0");
const timeText = (iso: string) => {
  const d = new Date(iso);
  const h = d.getHours();
  return `${h % 12 === 0 ? 12 : h % 12}${d.getMinutes() ? `:${pad(d.getMinutes())}` : ""}${h >= 12 ? "pm" : "am"}`;
};
const dayText = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return "Today";
  const tomorrow = new Date(); tomorrow.setDate(today.getDate() + 1);
  if (d.toDateString() === tomorrow.toDateString()) return "Tomorrow";
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });
};
const K0 = (s: Settings): Kind => kindOf(s.kind);

// Card colours per status: the dashboard tile palette with 2px dark borders.
const TONES = themed(() => ({
  requested: { bg: schemeColor("#FBE7BF", "bg"), fg: schemeColor("#8A5A00", "fg"), label: "New request" },
  confirmed: { bg: schemeColor("#DCEBD9", "bg"), fg: schemeColor("#2F7A3F", "fg"), label: "Confirmed" },
  seated: { bg: schemeColor("#DBE7FF", "bg"), fg: schemeColor("#2B3A67", "fg"), label: "Seated" },
  no_show: { bg: schemeColor("#F8DCD8", "bg"), fg: schemeColor("#B73B32", "fg"), label: "No-show" },
  declined: { bg: schemeColor("#EFEBE3", "bg"), fg: schemeColor("#6F6B64", "fg"), label: "Declined" },
  cancelled: { bg: schemeColor("#EFEBE3", "bg"), fg: schemeColor("#6F6B64", "fg"), label: "Cancelled" },
}) as const);

const ERRORS: Record<string, string> = {
  already_answered: "Someone already answered this request. Pull to refresh.",
  slot_in_past: "That time has passed, so it can no longer be confirmed.",
  not_confirmed: "Only confirmed tables can be marked seated or no-show.",
  too_early: "You can mark this once the table's time has come.",
  not_allowed: "Only the owner and active staff can do that.",
};
const friendly = (message?: string) => {
  const key = Object.keys(ERRORS).find((k) => message?.includes(k));
  return key ? ERRORS[key] : "Something went wrong. Check your connection and try again.";
};
const STAMP_REASON: Record<string, string> = {
  spend_shop: "No stamp added: your programme counts spend, so record their purchase as usual.",
  not_a_member: "No stamp added: they haven't joined your card yet. Ask them to scan your QR.",
  stamp_failed: "The visit is saved, but the stamp did not go in. Scan their card to add it.",
};

export function TableBookingsPage({ businessId, userId, onBack, preview = false }: { businessId: string; userId: string; onBack: () => void; preview?: boolean }) {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [isOwner, setIsOwner] = useState(false);
  const [open, setOpen] = useState<Booking | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Settings>(DEFAULTS);
  const [hasHours, setHasHours] = useState(true);

  const load = useCallback(async () => {
    if (preview) { setBookings([]); return; }
    setFailed(false);
    const [list, conf, biz] = await Promise.all([
      supabase.rpc("shop_table_bookings", { _business_id: businessId, _include_past: false }),
      supabase.from("table_settings").select("kind,enabled,slot_minutes,covers_per_slot,max_party_size,booking_window_days,cancel_cutoff_hours").eq("business_id", businessId).maybeSingle(),
      supabase.from("businesses").select("owner_id,opening_hours").eq("id", businessId).maybeSingle(),
    ]);
    if (list.error) { setFailed(true); setBookings([]); } else setBookings((list.data ?? []) as Booking[]);
    if (conf.data) setSettings({ ...(conf.data as Settings), kind: kindOf((conf.data as Settings).kind) });
    else if (conf.error) {
      // The kind column is missing until its migration is applied: read the old columns so the switch still works.
      const old = await supabase.from("table_settings").select("enabled,slot_minutes,covers_per_slot,max_party_size,booking_window_days,cancel_cutoff_hours").eq("business_id", businessId).maybeSingle();
      if (old.data) setSettings({ ...(old.data as Settings), kind: "table" });
    }
    const b = biz.data as { owner_id?: string; opening_hours?: Record<string, unknown> | null } | null;
    setIsOwner(b?.owner_id === userId);
    setHasHours(Boolean(b?.opening_hours && Object.keys(b.opening_hours).length));
  }, [businessId, userId, preview]);
  useEffect(() => { void load(); }, [load]);

  async function act(fn: string, args: Record<string, unknown>, done: (data: unknown) => void) {
    if (preview) return showAlert("Preview mode", "Sign in to your shop to manage bookings.");
    setBusy(true);
    const { data, error } = await supabase.rpc(fn, args);
    setBusy(false);
    if (error) { haptic.error(); return showAlert("Could not update", friendly(error.message)); }
    haptic.success();
    setOpen(null);
    done(data);
    void load();
  }

  async function saveSettings(next: Settings) {
    if (preview) return showAlert("Preview mode", "Sign in to your shop to switch bookings on.");
    setBusy(true);
    const { error } = await supabase.rpc("set_table_settings", {
      _business_id: businessId, _enabled: next.enabled, _slot_minutes: next.slot_minutes, _covers_per_slot: next.covers_per_slot,
      _max_party_size: next.max_party_size, _booking_window_days: next.booking_window_days, _cancel_cutoff_hours: next.cancel_cutoff_hours,
    });
    setBusy(false);
    if (error) { haptic.error(); return showAlert("Could not save", friendly(error.message)); }
    haptic.success();
    setSettings(next);
    setEditing(false);
  }

  async function saveKind(kind: Kind) {
    if (preview) return showAlert("Preview mode", "Sign in to your shop to change this.");
    if (kind === K0(settings)) return;
    setBusy(true);
    const { error } = await supabase.rpc("set_booking_kind", { _business_id: businessId, _kind: kind });
    setBusy(false);
    if (error) { haptic.error(); return showAlert("Could not save", friendly(error.message)); }
    haptic.success();
    setSettings({ ...settings, kind });
  }

  const now = Date.now();
  const live = (bookings ?? []).filter((b) => b.status !== "declined" && b.status !== "cancelled");
  const requests = live.filter((b) => b.status === "requested");
  const today = live.filter((b) => b.status !== "requested" && dayText(b.starts_at) === "Today");
  const later = live.filter((b) => b.status !== "requested" && dayText(b.starts_at) !== "Today");

  const card = (b: Booking) => {
    const tone = TONES[b.status as keyof typeof TONES] ?? TONES.cancelled;
    return (
      <Pressable key={b.id} accessibilityRole="button" onPress={() => { haptic.tick(); setOpen(b); }}
        style={({ pressed }) => [s.card, { backgroundColor: tone.bg }, pressed && s.pressed]}>
        <View style={s.cardTop}>
          <Text style={[s.cardTime, { color: tone.fg }]}>{timeText(b.starts_at)}</Text>
          <Text style={[s.badge, { color: tone.fg, borderColor: tone.fg }]}>{tone.label}</Text>
        </View>
        <Text style={s.cardName} numberOfLines={1}>{b.first_name} · {K.one(b.party_size)}</Text>
        <Text style={s.cardDay}>{dayText(b.starts_at)}</Text>
        {b.note ? <Text style={s.cardNote} numberOfLines={2}>“{b.note}”</Text> : null}
      </Pressable>
    );
  };

  const K = KINDS[K0(settings)];
  const o = open;
  const oStarted = o ? new Date(o.starts_at).getTime() <= now : false;
  const oSoon = o ? new Date(o.starts_at).getTime() <= now + 2 * 3600_000 : false;

  return (
    <View>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} style={({ pressed }) => [s.back, pressed && s.pressed]}>
          <ArrowLeft size={21} color={schemeColor("#1A2138", "fg")} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={s.eyebrow}>Request first, you confirm</Text>
          <Text style={s.title}>{K.page}</Text>
        </View>
      </View>

      {isOwner ? (
        <View style={[s.panel, { backgroundColor: settings.enabled ? schemeColor("#DCEBD9", "bg") : schemeColor("#FDE2D2", "bg") }]}>
          <Text style={s.panelText}>What do you take bookings for?</Text>
          <View style={s.kindRow}>
            {(Object.keys(KINDS) as Kind[]).map((k) => {
              const on = k === K0(settings);
              return (
                <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: on }} disabled={busy} onPress={() => void saveKind(k)}
                  style={({ pressed }) => [s.kindChip, on && s.kindChipOn, pressed && s.pressed]}>
                  <Text style={[s.kindText, on && s.kindTextOn]}>{KINDS[k].chip}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={s.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.panelTitle}>{settings.enabled ? `Taking ${K.noun} requests` : "Bookings are off"}</Text>
              <Text style={s.panelText}>
                {settings.enabled
                  ? `${settings.slot_minutes}-minute slots, ${settings.covers_per_slot} ${K0(settings) === "table" ? "seats" : K0(settings) === "class" ? "places" : "bookings"} each, up to ${K.one(settings.max_party_size)}.`
                  : `Turn on to show a "${K.button}" button on your shop page.`}
              </Text>
            </View>
            <AppSwitch value={settings.enabled} disabled={busy} accessibilityLabel={`Take ${K.noun} requests`}
              onValueChange={(v) => void saveSettings({ ...settings, enabled: v })} />
          </View>
          {!hasHours ? <Text style={s.warn}>Add your opening hours in Edit profile first: times are offered only while you're open.</Text> : null}
          <Pressable accessibilityRole="button" onPress={() => { setDraft(settings); setEditing(true); }} style={({ pressed }) => [s.smallBtn, pressed && s.pressed]}>
            <Text style={s.smallBtnText}>Booking rules</Text>
          </Pressable>
        </View>
      ) : null}

      {bookings === null ? <Text style={s.empty}>Loading bookings…</Text> : failed ? (
        <View style={s.panel}>
          <Text style={s.panelText}>Could not load bookings. Check your connection.</Text>
          <Pressable accessibilityRole="button" onPress={() => void load()} style={s.smallBtn}><Text style={s.smallBtnText}>Try again</Text></Pressable>
        </View>
      ) : (
        <>
          {requests.length ? <Text style={s.section}>Waiting for you ({requests.length})</Text> : null}
          {requests.map(card)}
          <Text style={s.section}>Today</Text>
          {today.length ? today.map(card) : <Text style={s.empty}>{K.none}</Text>}
          {later.length ? <Text style={s.section}>Coming up</Text> : null}
          {later.map(card)}
          {!requests.length && !today.length && !later.length && settings.enabled ? (
            <Text style={s.empty}>New requests appear here and on your phone as a notification.</Text>
          ) : null}
        </>
      )}

      <Sheet visible={!!o} onClose={() => setOpen(null)}>
        {o ? (
          <ScrollView contentContainerStyle={s.sheet}>
            <Text style={s.sheetTitle}>{o.first_name}, {K.one(o.party_size)}</Text>
            <Text style={s.sheetWhen}>{dayText(o.starts_at)} at {timeText(o.starts_at)}</Text>
            {o.note ? <Text style={s.sheetNote}>“{o.note}”</Text> : null}
            {o.status === "requested" ? (
              <View style={s.actions}>
                <Big label="Accept" color="#2F7A3F" busy={busy} onPress={() => void act("respond_to_booking", { _booking_id: o.id, _accept: true }, () => showAlert(`${K.noun[0].toUpperCase()}${K.noun.slice(1)} confirmed`, `${o.first_name} has been told.`))} />
                <Big label="Decline" color="#B73B32" busy={busy} onPress={() => void act("respond_to_booking", { _booking_id: o.id, _accept: false }, () => showAlert("Request declined", `${o.first_name} has been told to try another time.`))} />
              </View>
            ) : null}
            {o.status === "confirmed" ? (
              <View style={s.actions}>
                {oSoon ? <Big label="Seated" color="#2B3A67" busy={busy} onPress={() => void act("mark_seated", { _booking_id: o.id }, (d) => {
                  const r = d as { stamp_awarded?: boolean; reason?: string | null } | null;
                  showAlert("Seated", r?.stamp_awarded ? "A stamp was added to their card." : STAMP_REASON[r?.reason ?? ""] ?? "Visit recorded.");
                })} /> : null}
                {oStarted ? <Big label="No-show" color="#B73B32" busy={busy} onPress={() => void act("mark_no_show", { _booking_id: o.id }, () => undefined)} /> : null}
                {!oSoon ? <Text style={s.panelText}>Seated and no-show appear closer to the time.</Text> : null}
              </View>
            ) : null}
            {o.status === "requested" || o.status === "confirmed" ? (
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => showAlert(`Cancel this ${K.noun}?`, `${o.first_name} will get a notification.`, [
                { text: "Keep it", style: "cancel" },
                { text: `Cancel ${K.noun}`, style: "destructive", onPress: () => void act("cancel_table_booking", { _booking_id: o.id }, () => undefined) },
              ])} style={s.linkBtn}><Text style={s.linkText}>Cancel this {K.noun}</Text></Pressable>
            ) : null}
            {o.status === "seated" ? <Text style={s.panelText}>{o.stamp_awarded ? "Seated, stamp added." : "Seated."}</Text> : null}
          </ScrollView>
        ) : <View />}
      </Sheet>

      <Sheet visible={editing} onClose={() => setEditing(false)}>
        <ScrollView contentContainerStyle={s.sheet}>
          <Text style={s.sheetTitle}>Booking rules</Text>
          <Stepper label="Slot length (minutes)" value={draft.slot_minutes} options={[15, 30, 45, 60, 90, 120]} onChange={(v) => setDraft({ ...draft, slot_minutes: v })} />
          <Stepper label={K.slotUnit} value={draft.covers_per_slot} options={[2, 4, 6, 8, 10, 12, 16, 20, 30, 40, 60]} onChange={(v) => setDraft({ ...draft, covers_per_slot: v })} />
          <Stepper label={K.maxLabel} value={draft.max_party_size} options={[1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20]} onChange={(v) => setDraft({ ...draft, max_party_size: v })} />
          <Stepper label="Days ahead people can book" value={draft.booking_window_days} options={[7, 14, 30, 60, 90]} onChange={(v) => setDraft({ ...draft, booking_window_days: v })} />
          <Stepper label="Shoppers can cancel up to (hours before)" value={draft.cancel_cutoff_hours} options={[0, 1, 2, 4, 12, 24, 48]} onChange={(v) => setDraft({ ...draft, cancel_cutoff_hours: v })} />
          <Big label={busy ? "Saving…" : "Save rules"} color="#2B3A67" busy={busy} onPress={() => void saveSettings(draft)} />
        </ScrollView>
      </Sheet>
    </View>
  );
}

function Big({ label, color, busy, onPress }: { label: string; color: string; busy: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" disabled={busy} onPress={onPress}
      style={({ pressed }) => [s.big, { backgroundColor: schemeColor(color, "bg") }, (busy || pressed) && s.pressed]}>
      <Text style={s.bigText}>{label}</Text>
    </Pressable>
  );
}

function Stepper({ label, value, options, onChange }: { label: string; value: number; options: number[]; onChange: (v: number) => void }) {
  const list = options.includes(value) ? options : [...options, value].sort((a, b) => a - b);
  const i = list.indexOf(value);
  return (
    <View style={s.stepRow}>
      <Text style={[s.panelText, { flex: 1 }]}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Less: ${label}`} disabled={i <= 0} onPress={() => onChange(list[i - 1])} style={[s.stepBtn, i <= 0 && { opacity: 0.4 }]}><Text style={s.stepText}>−</Text></Pressable>
      <Text style={s.stepValue}>{value}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`More: ${label}`} disabled={i >= list.length - 1} onPress={() => onChange(list[i + 1])} style={[s.stepBtn, i >= list.length - 1 && { opacity: 0.4 }]}><Text style={s.stepText}>+</Text></Pressable>
    </View>
  );
}

const ink = () => schemeColor("#1A2138", "fg");
const s = themed(() => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 22 },
  back: { width: 44, height: 44, borderRadius: 15, borderWidth: 1.5, borderColor: schemeColor("#3A3A3A", "border"), alignItems: "center", justifyContent: "center", backgroundColor: schemeColor("#FCFCFA", "bg") },
  eyebrow: { fontSize: 14, fontWeight: "700", color: schemeColor("#000000", "fg") },
  title: { fontSize: 36, lineHeight: 40, fontFamily: fonts.nativeDisplay, color: ink(), letterSpacing: -1 },
  pressed: { opacity: 0.8 },
  panel: { borderRadius: 24, borderWidth: 2, borderColor: schemeColor("#2A2A2A", "border"), padding: 16, gap: 10, marginBottom: 16, backgroundColor: schemeColor("#FBE7BF", "bg") },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  panelTitle: { fontSize: 18, fontWeight: "800", color: ink() },
  panelText: { fontSize: 14, color: ink() },
  warn: { fontSize: 13, fontWeight: "700", color: schemeColor("#B73B32", "fg") },
  smallBtn: { alignSelf: "flex-start", borderRadius: 999, borderWidth: 2, borderColor: schemeColor("#2A2A2A", "border"), paddingHorizontal: 16, paddingVertical: 10, backgroundColor: schemeColor("#FCFCFA", "bg") },
  smallBtnText: { fontWeight: "800", color: ink() },
  section: { fontSize: 20, fontFamily: fonts.nativeDisplay, color: ink(), marginTop: 10, marginBottom: 10 },
  empty: { fontSize: 14, color: schemeColor("#6F6B64", "fg"), marginBottom: 12 },
  card: { borderRadius: 24, borderWidth: 2, borderColor: schemeColor("#2A2A2A", "border"), padding: 16, marginBottom: 12, gap: 4 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardTime: { fontSize: 28, fontFamily: fonts.nativeDisplay },
  badge: { fontSize: 12, fontWeight: "800", borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: "hidden" },
  cardName: { fontSize: 17, fontWeight: "800", color: ink() },
  cardDay: { fontSize: 13, color: ink() },
  cardNote: { fontSize: 14, fontStyle: "italic", color: ink() },
  sheet: { padding: 20, paddingTop: 36, gap: 12, paddingBottom: 40 },
  sheetTitle: { fontSize: 24, fontFamily: fonts.nativeDisplay, color: ink() },
  sheetWhen: { fontSize: 16, fontWeight: "700", color: ink() },
  sheetNote: { fontSize: 15, fontStyle: "italic", color: ink() },
  actions: { flexDirection: "row", gap: 10, flexWrap: "wrap", marginTop: 6 },
  big: { flexGrow: 1, minWidth: 120, minHeight: 52, borderRadius: 18, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: schemeColor("#2A2A2A", "border") },
  bigText: { color: "#FFFFFF", fontSize: 17, fontWeight: "800" },
  linkBtn: { alignSelf: "center", padding: 12 },
  linkText: { fontWeight: "700", color: schemeColor("#B73B32", "fg") },
  kindRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  kindChip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 2, borderColor: schemeColor("#2A2A2A", "border"), backgroundColor: schemeColor("#FCFCFA", "bg"), alignItems: "center", justifyContent: "center" },
  kindChipOn: { backgroundColor: schemeColor("#2B3A67", "bg") },
  kindText: { fontWeight: "800", color: ink() },
  kindTextOn: { color: "#FFFFFF" },
  stepRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: schemeColor("#2A2A2A", "border"), backgroundColor: schemeColor("#FBE7BF", "bg"), alignItems: "center", justifyContent: "center" },
  stepText: { fontSize: 20, fontWeight: "800", color: schemeColor("#8A5A00", "fg") },
  stepValue: { minWidth: 36, textAlign: "center", fontSize: 18, fontWeight: "800", color: ink() },
}));
