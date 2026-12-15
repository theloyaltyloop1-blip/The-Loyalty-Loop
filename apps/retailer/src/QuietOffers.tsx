// Business app: Quiet-hour offers. One list of coloured offer cards and one
// pop-up sheet to create or edit. Database:
// supabase/migrations/20261215130000_quiet_hour_offers.sql
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ArrowLeft, Clock, Plus } from "lucide-react-native";
import { fonts, schemeColor, themed } from "@loyalty-loop/design-tokens";
import { WhirlSpinner } from "../../../packages/whirl/native";
import { showAlert } from "./components/AppAlert";
import { Sheet } from "./components/Sheet";
import { WheelSelect } from "./components/WheelSelect";
import { supabase } from "./supabase";
import {
  OFFER_DAY_LETTERS,
  OFFER_TIME_STEPS,
  dealLabel,
  offerErrorMessage,
  timeLabel,
  whenLabel,
  type OfferDealType,
} from "./offers";

interface OwnerOffer {
  id: string;
  title: string;
  deal_type: OfferDealType;
  deal_value: number | null;
  item_text: string | null;
  days: number[];
  start_time: string;
  end_time: string;
  valid_until: string | null;
  places_per_day: number;
  status: "live" | "paused";
  runs_today: boolean;
  taken_today: number;
  used_today: number;
  used_total: number;
}

interface Draft {
  id: string | null;
  title: string;
  dealType: OfferDealType;
  value: string;
  item: string;
  days: number[];
  start: string;
  end: string;
  places: string;
  until: string;
}

const EMPTY_DRAFT: Draft = {
  id: null,
  title: "",
  dealType: "percent",
  value: "20",
  item: "",
  days: [2, 3, 4],
  start: "15:00",
  end: "17:00",
  places: "10",
  until: "",
};

// Offer card colours, in turn: the dashboard's own tile colours.
const CARD_TINTS = themed(() => [
  { bg: schemeColor("#FBE7BF", "bg"), fg: schemeColor("#8A5A00", "fg") },
  { bg: schemeColor("#FDE2D2", "bg"), fg: schemeColor("#C4531F", "fg") },
  { bg: schemeColor("#DCEBD9", "bg"), fg: schemeColor("#2F7A3F", "fg") },
  { bg: schemeColor("#DBE7FF", "bg"), fg: schemeColor("#2B3A67", "fg") },
]);

const DEAL_CHOICES: { key: OfferDealType; label: string }[] = [
  { key: "percent", label: "% off" },
  { key: "amount", label: "£ off" },
  { key: "free_item", label: "Free item" },
];

function draftFrom(o: OwnerOffer): Draft {
  return {
    id: o.id,
    title: o.title,
    dealType: o.deal_type,
    value: o.deal_type === "amount" ? String((o.deal_value ?? 0) / 100) : String(o.deal_value ?? ""),
    item: o.item_text ?? "",
    days: o.days,
    start: o.start_time.slice(0, 5),
    end: o.end_time.slice(0, 5),
    places: String(o.places_per_day),
    until: o.valid_until ?? "",
  };
}

/** Turns the draft into the deal the database expects, or a message saying what is wrong. */
function checkDraft(d: Draft): { error: string } | { value: number | null; places: number } {
  if (d.title.trim().length < 2) return { error: "Give the offer a short title, like \"Afternoon coffee deal\"." };
  if (!d.days.length) return { error: "Pick at least one day." };
  if (d.end <= d.start) return { error: "The end time must be after the start time." };
  const places = Number(d.places);
  if (!Number.isInteger(places) || places < 1 || places > 200) return { error: "Places a day must be a whole number from 1 to 200." };
  if (d.until && !/^\d{4}-\d{2}-\d{2}$/.test(d.until)) return { error: "Write the end date as YYYY-MM-DD, or leave it empty." };
  if (d.dealType === "free_item") {
    if (d.item.trim().length < 2) return { error: "Say what the free item is, like \"cake with any coffee\"." };
    return { value: null, places };
  }
  const n = Number(d.value.replace(",", "."));
  if (d.dealType === "percent") {
    if (!Number.isInteger(n) || n < 1 || n > 90) return { error: "The discount must be a whole number from 1 to 90%." };
    return { value: n, places };
  }
  const pence = Math.round(n * 100);
  if (!Number.isFinite(n) || pence < 50 || pence > 10000) return { error: "The amount off must be from £0.50 to £100." };
  return { value: pence, places };
}

export function QuietOffersPage({
  businessId,
  isOwner,
  preview = false,
  onBack,
}: {
  businessId: string;
  isOwner: boolean;
  preview?: boolean;
  onBack: () => void;
}) {
  const [offers, setOffers] = useState<OwnerOffer[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [untilOpen, setUntilOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (preview) return setOffers([]);
    setLoadError(false);
    const { data, error } = await supabase.rpc("owner_shop_offers", { _business_id: businessId });
    if (error) {
      setLoadError(true);
      return;
    }
    setOffers((data ?? []) as OwnerOffer[]);
  }, [businessId, preview]);

  useEffect(() => {
    void load();
  }, [load]);

  function openNew() {
    if (preview) return showAlert("Preview mode", "Sign in to your shop to post an offer.");
    setDraft(EMPTY_DRAFT);
    setUntilOpen(false);
    setSheetOpen(true);
  }

  function openEdit(o: OwnerOffer) {
    if (!isOwner) return;
    setDraft(draftFrom(o));
    setUntilOpen(false);
    setSheetOpen(true);
  }

  async function save() {
    const checked = checkDraft(draft);
    if ("error" in checked) return showAlert("Check your offer", checked.error);
    setSaving(true);
    const { error } = await supabase.rpc("save_shop_offer", {
      _offer_id: draft.id,
      _business_id: businessId,
      _title: draft.title.trim(),
      _deal_type: draft.dealType,
      _deal_value: checked.value,
      _item_text: draft.dealType === "free_item" ? draft.item.trim() : null,
      _days: draft.days,
      _start_time: draft.start,
      _end_time: draft.end,
      _valid_until: draft.until || null,
      _places_per_day: checked.places,
    });
    setSaving(false);
    if (error) return showAlert("Could not save", offerErrorMessage(error.message));
    setSheetOpen(false);
    showAlert(
      draft.id ? "Offer updated" : "Offer posted",
      draft.id ? "Shoppers see the new details straight away." : "Shoppers near you can now see it and claim a place.",
    );
    void load();
  }

  async function setStatus(o: OwnerOffer, status: "live" | "paused" | "ended") {
    setSwitching(o.id);
    const { error } = await supabase.rpc("set_shop_offer_status", { _offer_id: o.id, _status: status });
    setSwitching(null);
    if (error) return showAlert("Could not change the offer", offerErrorMessage(error.message));
    void load();
  }

  function confirmEnd() {
    const offer = offers?.find((o) => o.id === draft.id);
    if (!offer) return;
    showAlert("End this offer?", "Shoppers can no longer see it, and any unused places claimed today are cancelled.", [
      { text: "Keep it", style: "cancel" },
      {
        text: "End offer",
        style: "destructive",
        onPress: () => {
          setSheetOpen(false);
          void setStatus(offer, "ended");
        },
      },
    ]);
  }

  const checked = checkDraft(draft);
  const summary = "error" in checked
    ? null
    : `${whenLabel({ days: draft.days, start_time: draft.start, end_time: draft.end })} · ${dealLabel({
        deal_type: draft.dealType,
        deal_value: checked.value,
        item_text: draft.item,
      })} · ${checked.places} place${checked.places === 1 ? "" : "s"} a day`;

  return (
    <View>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={onBack}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
        >
          <ArrowLeft size={21} color={schemeColor("#1A2138", "fg")} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>Fill your quiet times</Text>
          <Text style={styles.title}>Quiet-hour offers</Text>
        </View>
      </View>

      <Text style={styles.intro}>
        Post a deal for the times you're quiet. Shoppers nearby claim a place and show a code at the till. You give the
        discount, they get a stamp.
      </Text>

      {isOwner ? (
        <Pressable
          accessibilityRole="button"
          onPress={openNew}
          style={({ pressed }) => [styles.newButton, pressed && styles.pressed]}
        >
          <Plus size={18} color={schemeColor("#fff", "fg")} strokeWidth={3} />
          <Text style={styles.newButtonText}>New offer</Text>
        </Pressable>
      ) : null}

      {offers === null && !loadError ? (
        <View style={styles.loading}>
          <WhirlSpinner size={28} color={schemeColor("#1A2138", "fg")} />
        </View>
      ) : null}

      {loadError ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Couldn't load your offers</Text>
          <Text style={styles.emptyText}>Check your connection and try again.</Text>
          <Pressable accessibilityRole="button" onPress={() => void load()} style={({ pressed }) => [styles.smallButton, pressed && styles.pressed]}>
            <Text style={styles.smallButtonText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      {offers && !offers.length ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No offers yet</Text>
          <Text style={styles.emptyText}>
            {isOwner
              ? "Tap New offer. For example: Tue to Thu, 3 to 5pm, 20% off, 10 places a day."
              : "When the owner posts an offer it shows here, with today's claims."}
          </Text>
        </View>
      ) : null}

      {offers?.map((o, i) => {
        const tint = CARD_TINTS[i % CARD_TINTS.length];
        const paused = o.status === "paused";
        return (
          <Pressable
            key={o.id}
            accessibilityRole={isOwner ? "button" : undefined}
            accessibilityHint={isOwner ? "Edit or end this offer" : undefined}
            onPress={() => openEdit(o)}
            style={({ pressed }) => [styles.offerCard, { backgroundColor: tint.bg }, paused && styles.offerPaused, pressed && isOwner && styles.pressed]}
          >
            <View style={styles.offerTop}>
              <Text style={[styles.offerDeal, { color: tint.fg }]} numberOfLines={1}>{dealLabel(o)}</Text>
              <View style={[styles.statusPill, paused ? styles.statusPaused : styles.statusLive]}>
                <Text style={[styles.statusText, paused && styles.statusTextPaused]}>{paused ? "Paused" : o.runs_today ? "On today" : "Live"}</Text>
              </View>
            </View>
            <Text style={styles.offerTitle} numberOfLines={2}>{o.title}</Text>
            <View style={styles.offerWhenRow}>
              <Clock size={14} color={schemeColor("#1A2138", "fg")} />
              <Text style={styles.offerWhen}>{whenLabel(o)}{o.valid_until ? ` · until ${o.valid_until}` : ""}</Text>
            </View>
            <View style={styles.meterTrack}>
              <View style={[styles.meterFill, { backgroundColor: tint.fg, width: `${Math.min(100, (o.taken_today / o.places_per_day) * 100)}%` }]} />
            </View>
            <View style={styles.offerBottom}>
              <Text style={styles.offerCount}>
                {o.taken_today} of {o.places_per_day} claimed today · {o.used_today} used
              </Text>
              {isOwner ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={switching === o.id}
                  onPress={() => void setStatus(o, paused ? "live" : "paused")}
                  hitSlop={8}
                  style={({ pressed }) => [styles.smallButton, pressed && styles.pressed]}
                >
                  {switching === o.id ? (
                    <WhirlSpinner size={16} color={schemeColor("#fff", "fg")} />
                  ) : (
                    <Text style={styles.smallButtonText}>{paused ? "Resume" : "Pause"}</Text>
                  )}
                </Pressable>
              ) : null}
            </View>
          </Pressable>
        );
      })}

      <Sheet visible={sheetOpen} onClose={() => setSheetOpen(false)} sheetStyle={styles.sheet}>
        <SafeAreaView edges={["bottom"]} style={{ flexShrink: 1 }}>
          <View style={styles.sheetHandle} />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>
            <Text style={styles.sheetTitle}>{draft.id ? "Edit offer" : "New quiet-hour offer"}</Text>
            <View style={styles.summaryBox}>
              <Text style={styles.summaryText}>{summary ?? "Fill in the details below."}</Text>
            </View>

            <Text style={styles.label}>Title</Text>
            <TextInput
              value={draft.title}
              onChangeText={(title) => setDraft((d) => ({ ...d, title }))}
              placeholder="e.g. Afternoon coffee deal"
              placeholderTextColor={schemeColor("#6F6B64", "fg")}
              maxLength={60}
              style={styles.input}
            />

            <Text style={styles.label}>Deal</Text>
            <View style={styles.chipRow}>
              {DEAL_CHOICES.map((c) => (
                <Chip key={c.key} label={c.label} on={draft.dealType === c.key} onPress={() => setDraft((d) => ({ ...d, dealType: c.key }))} />
              ))}
            </View>
            {draft.dealType === "free_item" ? (
              <TextInput
                value={draft.item}
                onChangeText={(item) => setDraft((d) => ({ ...d, item }))}
                placeholder="e.g. Cake with any coffee"
                placeholderTextColor={schemeColor("#6F6B64", "fg")}
                maxLength={60}
                style={[styles.input, { marginTop: 10 }]}
              />
            ) : (
              <View style={styles.valueRow}>
                {draft.dealType === "amount" ? <Text style={styles.valueUnit}>£</Text> : null}
                <TextInput
                  value={draft.value}
                  onChangeText={(value) => setDraft((d) => ({ ...d, value }))}
                  keyboardType={draft.dealType === "amount" ? "decimal-pad" : "number-pad"}
                  accessibilityLabel={draft.dealType === "amount" ? "Pounds off" : "Percent off"}
                  maxLength={6}
                  style={[styles.input, styles.valueInput]}
                />
                <Text style={styles.valueUnit}>{draft.dealType === "percent" ? "% off" : "off"}</Text>
              </View>
            )}

            <Text style={styles.label}>Days</Text>
            <View style={styles.dayRow}>
              {OFFER_DAY_LETTERS.map((letter, i) => {
                const day = i + 1;
                const on = draft.days.includes(day);
                return (
                  <Pressable
                    key={day}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][i]}
                    onPress={() =>
                      setDraft((d) => ({ ...d, days: on ? d.days.filter((x) => x !== day) : [...d.days, day].sort() }))
                    }
                    style={({ pressed }) => [styles.dayChip, on && styles.chipOn, pressed && styles.pressed]}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{letter}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>From {timeLabel(draft.start)} until {timeLabel(draft.end)}</Text>
            <WheelSelect
              columns={[
                { key: "from", label: "From", value: draft.start, onChange: (start) => setDraft((d) => ({ ...d, start })), options: timeOptions(draft.start) },
                { key: "until", label: "Until", value: draft.end, onChange: (end) => setDraft((d) => ({ ...d, end })), options: timeOptions(draft.end) },
              ]}
            />

            <View style={styles.twoCols}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Places a day</Text>
                <TextInput
                  value={draft.places}
                  onChangeText={(places) => setDraft((d) => ({ ...d, places }))}
                  keyboardType="number-pad"
                  maxLength={3}
                  style={styles.input}
                />
              </View>
            </View>

            <Text style={styles.label}>Ends (optional)</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: untilOpen }}
              onPress={() => {
                if (!untilOpen && !draft.until) { const t = new Date(); setDraft((d) => ({ ...d, until: `${t.getFullYear()}-${pad2(t.getMonth() + 1)}-${pad2(t.getDate())}` })); }
                setUntilOpen((o) => !o);
              }}
              style={({ pressed }) => [styles.input, styles.untilField, pressed && styles.pressed]}
            >
              <Text style={styles.untilText}>{draft.until ? untilLabel(draft.until) : "No end date"}</Text>
              <Text style={styles.untilText}>{untilOpen ? "▴" : "▾"}</Text>
            </Pressable>
            {untilOpen ? (
              <>
                <WheelSelect columns={untilColumns(draft.until, (until) => setDraft((d) => ({ ...d, until })))} />
                {draft.until ? (
                  <Pressable accessibilityRole="button" onPress={() => { setDraft((d) => ({ ...d, until: "" })); setUntilOpen(false); }} style={styles.endButton}>
                    <Text style={styles.endText}>Remove end date</Text>
                  </Pressable>
                ) : null}
              </>
            ) : null}

            <Text style={styles.note}>You give the discount at your till. Each code is checked on Scan and adds one stamp.</Text>

            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={() => void save()}
              style={({ pressed }) => [styles.saveButton, saving && styles.disabled, pressed && styles.pressed]}
            >
              {saving ? <WhirlSpinner size={20} color={schemeColor("#fff", "fg")} /> : <Text style={styles.saveText}>{draft.id ? "Save changes" : "Post offer"}</Text>}
            </Pressable>
            {draft.id ? (
              <Pressable accessibilityRole="button" onPress={confirmEnd} style={({ pressed }) => [styles.endButton, pressed && styles.pressed]}>
                <Text style={styles.endText}>End this offer</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </SafeAreaView>
      </Sheet>
    </View>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}
    >
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const pad2 = (n: number) => String(n).padStart(2, "0");
/** Half-hour steps, plus the saved time if an older offer has one off the grid. */
function timeOptions(current: string) {
  const steps = OFFER_TIME_STEPS.includes(current) ? OFFER_TIME_STEPS : [...OFFER_TIME_STEPS, current].sort();
  return steps.map((t) => ({ value: t, label: timeLabel(t) }));
}
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const untilLabel = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTH_NAMES[(m || 1) - 1]} ${y}`;
};
/** Day, month and year wheels for an "ends on" date; starts at today, and the day is clamped to the month. */
function untilColumns(iso: string, set: (value: string) => void) {
  const now = new Date();
  const [y0, m0, d0] = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").map(Number) : [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  const years = Array.from({ length: 4 }, (_, i) => now.getFullYear() + i);
  if (!years.includes(y0)) years.push(y0);
  const dim = (y: number, m: number) => new Date(y, m, 0).getDate();
  const put = (y: number, m: number, d: number) => set(`${y}-${pad2(m)}-${pad2(Math.min(d, dim(y, m)))}`);
  return [
    { key: "day", label: "Day", value: String(d0), onChange: (v: string) => put(y0, m0, Number(v)), options: Array.from({ length: dim(y0, m0) }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })) },
    { key: "month", label: "Month", value: String(m0), onChange: (v: string) => put(y0, Number(v), d0), options: MONTH_NAMES.map((n, i) => ({ value: String(i + 1), label: n })), flex: 1.2 },
    { key: "year", label: "Year", value: String(y0), onChange: (v: string) => put(Number(v), m0, d0), options: years.sort().map((y) => ({ value: String(y), label: String(y) })), flex: 1.3 },
  ];
}

const styles = themed(() => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 14 },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: schemeColor("#3A3A3A", "border"),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: schemeColor("#FCFCFA", "bg"),
  },
  eyebrow: { fontSize: 14, fontWeight: "700", color: schemeColor("#000000", "fg") },
  title: { fontSize: 36, lineHeight: 40, fontFamily: fonts.nativeDisplay, color: schemeColor("#1A2138", "fg"), letterSpacing: -1 },
  intro: { fontSize: 14, lineHeight: 20, color: schemeColor("#000000", "fg"), marginBottom: 16 },
  pressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.6 },
  newButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 50,
    borderRadius: 999,
    backgroundColor: schemeColor("#2B3A67", "bg"),
    marginBottom: 18,
  },
  newButtonText: { color: schemeColor("#fff", "fg"), fontSize: 16, fontWeight: "900" },
  loading: { paddingVertical: 40, alignItems: "center" },
  emptyCard: {
    borderWidth: 2,
    borderColor: schemeColor("#1A2138", "border"),
    borderRadius: 22,
    padding: 18,
    backgroundColor: schemeColor("#FBE7BF", "bg"),
    gap: 8,
  },
  emptyTitle: { fontSize: 18, fontWeight: "900", color: schemeColor("#1A2138", "fg") },
  emptyText: { fontSize: 14, lineHeight: 20, color: schemeColor("#000000", "fg") },
  offerCard: {
    borderWidth: 2,
    borderColor: schemeColor("#1A2138", "border"),
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
  },
  offerPaused: { opacity: 0.65 },
  offerTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  offerDeal: { flex: 1, fontSize: 30, fontFamily: fonts.nativeDisplay, letterSpacing: -0.5 },
  statusPill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  statusLive: { backgroundColor: schemeColor("#1A2138", "bg") },
  statusPaused: { backgroundColor: schemeColor("#FCFCFA", "bg"), borderWidth: 1.5, borderColor: schemeColor("#1A2138", "border") },
  statusText: { fontSize: 12, fontWeight: "900", color: schemeColor("#fff", "fg") },
  statusTextPaused: { color: schemeColor("#1A2138", "fg") },
  offerTitle: { marginTop: 4, fontSize: 16, fontWeight: "800", color: schemeColor("#1A2138", "fg") },
  offerWhenRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  offerWhen: { fontSize: 14, color: schemeColor("#1A2138", "fg"), flexShrink: 1 },
  meterTrack: { height: 8, borderRadius: 4, backgroundColor: "rgba(26,33,56,0.12)", marginTop: 14, overflow: "hidden" },
  meterFill: { height: 8, borderRadius: 4 },
  offerBottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 10 },
  offerCount: { flex: 1, fontSize: 13, fontWeight: "700", color: schemeColor("#1A2138", "fg") },
  smallButton: {
    minHeight: 36,
    minWidth: 84,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: schemeColor("#2B3A67", "bg"),
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  smallButtonText: { color: schemeColor("#fff", "fg"), fontSize: 14, fontWeight: "900" },
  sheet: {
    backgroundColor: schemeColor("#FCFCFA", "bg"),
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: "92%",
  },
  sheetHandle: {
    alignSelf: "center",
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: schemeColor("#D2CCC2", "border"),
    marginTop: 10,
    marginBottom: 6,
  },
  sheetBody: { paddingHorizontal: 20, paddingBottom: 24 },
  sheetTitle: { fontSize: 24, fontFamily: fonts.nativeDisplay, color: schemeColor("#1A2138", "fg"), marginTop: 6 },
  summaryBox: { marginTop: 12, borderRadius: 16, padding: 14, backgroundColor: schemeColor("#FBE7BF", "bg") },
  summaryText: { fontSize: 15, fontWeight: "800", color: schemeColor("#8A5A00", "fg"), lineHeight: 21 },
  label: { fontSize: 13, fontWeight: "800", color: schemeColor("#000000", "fg"), marginTop: 16, marginBottom: 8 },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderColor: schemeColor("#3A3A3A", "border"),
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 16,
    color: schemeColor("#1A2138", "fg"),
    backgroundColor: schemeColor("#fff", "bg"),
  },
  chipRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: schemeColor("#1A2138", "border"),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: schemeColor("#fff", "bg"),
  },
  chipOn: { backgroundColor: schemeColor("#2B3A67", "bg"), borderColor: schemeColor("#2B3A67", "border") },
  chipText: { fontSize: 14, fontWeight: "800", color: schemeColor("#1A2138", "fg") },
  chipTextOn: { color: schemeColor("#fff", "fg") },
  valueRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  valueInput: { width: 96, textAlign: "center", fontSize: 20, fontWeight: "900" },
  valueUnit: { fontSize: 18, fontWeight: "900", color: schemeColor("#1A2138", "fg") },
  dayRow: { flexDirection: "row", justifyContent: "space-between", gap: 6 },
  dayChip: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: schemeColor("#1A2138", "border"),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: schemeColor("#fff", "bg"),
  },
  untilField: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  untilText: { fontSize: 16, fontWeight: "700", color: schemeColor("#1A2138", "fg") },
  twoCols: { flexDirection: "row", gap: 12 },
  note: { fontSize: 13, lineHeight: 18, color: schemeColor("#6B6F7A", "fg"), marginTop: 16 },
  saveButton: {
    minHeight: 52,
    borderRadius: 999,
    backgroundColor: schemeColor("#2B3A67", "bg"),
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
  },
  saveText: { color: schemeColor("#fff", "fg"), fontSize: 16, fontWeight: "900" },
  endButton: { minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 6 },
  endText: { color: schemeColor("#B73B32", "fg"), fontSize: 15, fontWeight: "800" },
}));
