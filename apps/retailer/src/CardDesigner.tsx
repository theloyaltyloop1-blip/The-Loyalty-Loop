import { WhirlProgress, WhirlSpinner } from '../../../packages/whirl/native'
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ArrowLeft } from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";
import { LoyaltyCard } from "../../../packages/card-design/LoyaltyCard";
import {
  BACKGROUNDS,
  ENTRANCES,
  ICONS,
  LAYOUTS,
  POSITIONS,
  TEMPLATES,
  TYPEFACES,
  checkPhoto,
  normalizeDesign,
  designForProgress,
  type CardDesign,
} from "../../../packages/card-design/model";
import { supabase } from "./supabase";
import { showAlert } from "./components/AppAlert";
import { ColourPickerField } from "./components/ColourWheel";
import { KeyboardAwareScrollView } from "./components/KeyboardAware";
import { schemeColor, themed } from "@loyalty-loop/design-tokens"

type Shop = {
  id: string;
  name: string;
  brand_color?: string;
  logo_url?: string | null;
  card_design?: unknown;
  loyalty_type?: string;
  reward_model?: string;
};
type Tab = "start" | "look" | "card" | "images";
// The pinned preview shows the real card at its phone width, scaled down so it stays small.
const PREVIEW_W = 340;
const PREVIEW_SCALE = 0.62;

function Choices<T extends string>({
  title,
  values,
  value,
  onChange,
  disabled,
}: {
  title: string;
  values: readonly T[];
  value: T;
  onChange: (v: T) => void;
  disabled: boolean;
}) {
  return (
    <View style={s.group}>
      <Text style={s.label}>{title}</Text>
      <View style={s.choices}>
        {values.map((v) => (
          <Pressable
            key={v}
            accessibilityRole="radio"
            aria-checked={value === v}
            accessibilityState={{ checked: value === v, disabled }}
            disabled={disabled}
            onPress={() => onChange(v)}
            style={[s.chip, value === v && s.selected]}
          >
            <Text style={[s.chipText, value === v && s.selectedText]}>
              {v === "logo"
                ? "Shop logo"
                : v.charAt(0).toUpperCase() + v.slice(1)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
export function CardDesigner({
  business,
  onSaved,
  preview = false,
  onStateChange,
  onBack,
  imagesContent,
}: {
  business: Shop;
  onSaved: () => Promise<void>;
  preview?: boolean;
  onStateChange?: (dirty: boolean, busy: boolean) => void;
  onBack: () => void;
  /** Storefront preview, logo and cover sections: shown on the Images tab. */
  imagesContent?: ReactNode;
}) {
  const stamps =
    business.reward_model !== "spend_threshold" &&
    !["points", "tiered"].includes(business.loyalty_type || "");
  const [draft, setDraft] = useState(() =>
    designForProgress(
      normalizeDesign(business.card_design, business.brand_color),
      stamps,
    ),
  );
  const [saved, setSaved] = useState(
    JSON.stringify(
      designForProgress(
        normalizeDesign(business.card_design, business.brand_color),
        stamps,
      ),
    ),
  );
  const [busy, setBusy] = useState(false),
    [uploading, setUploading] = useState(false),
    [replay, setReplay] = useState(0),
    [suggestion, setSuggestion] = useState<CardDesign | null>(null),
    [designing, setDesigning] = useState(false),
    [tab, setTab] = useState<Tab>("start"),
    [previewH, setPreviewH] = useState(240);
  const pendingUpload = useRef<string | null>(null);
  const mounted = useRef(true);
  const set = <K extends keyof CardDesign>(key: K, value: CardDesign[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const locked = busy || uploading,
    dirty = saved !== JSON.stringify(draft);
  useEffect(() => {
    onStateChange?.(dirty, locked);
  }, [dirty, locked, onStateChange]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const path = pendingUpload.current;
      if (path) void supabase.storage.from("covers").remove([path]);
    };
  }, []);

  async function photo() {
    if (preview)
      return showAlert("Preview mode", "Sign in to upload your own photo.");
    setUploading(true);
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted)
        throw new Error("Allow photo access in Settings, then try again.");
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [3, 2],
        quality: 0.85,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      if (asset.fileSize && asset.fileSize > 5 * 1024 * 1024)
        throw new Error("Choose a photo smaller than 5 MB.");
      const bytes = await fetch(asset.uri).then((r) => r.arrayBuffer());
      const mime = asset.mimeType || "";
      checkPhoto(asset.width, asset.height, bytes.byteLength, mime);
      const extension =
        mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
      const path = `${business.id}/card-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;
      const { error } = await supabase.storage
        .from("covers")
        .upload(path, bytes, { contentType: mime, upsert: false });
      if (error) throw new Error(error.message);
      if (!mounted.current) {
        await supabase.storage.from("covers").remove([path]);
        return;
      }
      const previous = pendingUpload.current;
      pendingUpload.current = path;
      const url = supabase.storage.from("covers").getPublicUrl(path)
        .data.publicUrl;
      setDraft((d) => ({ ...d, photo: url, background: "photo" }));
      if (previous) await supabase.storage.from("covers").remove([previous]);
    } catch (e) {
      showAlert(
        "Could not use this photo",
        e instanceof Error ? e.message : "Try another photo.",
      );
    } finally {
      setUploading(false);
    }
  }
  async function save(override?: CardDesign) {
    const target = override ?? draft;
    if (preview)
      return showAlert(
        "Preview mode",
        "Your preview is ready. Sign in as the owner to save.",
      );
    if (![target.color, target.secondary].every((c) => /^#[0-9a-f]{6}$/i.test(c)))
      return showAlert(
        "Check your colours",
        "Use a six-digit hex colour, for example #234C40.",
      );
    if (target.background === "photo" && !target.photo)
      return showAlert(
        "Choose a photo",
        "Upload a photo or choose another background.",
      );
    if (target.icon === "logo" && !business.logo_url)
      return showAlert(
        "Add your shop logo first",
        "Use the Shop logo section below, or choose another stamp icon.",
      );
    setBusy(true);
    try {
      const design = normalizeDesign(target);
      const { data, error } = await supabase
        .from("businesses")
        .update({ card_design: design })
        .eq("id", business.id)
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      if (!data) throw new Error("Only the shop owner can save this design.");
      const unusedUpload = design.photo === null ? pendingUpload.current : null;
      pendingUpload.current = null;
      if (unusedUpload)
        void supabase.storage.from("covers").remove([unusedUpload]);
      setSaved(JSON.stringify(design));
      setDraft(design);
      setSuggestion(null);
      showAlert(
        "Card design saved",
        "Customers see this design when their app next refreshes.",
      );
      await onSaved().catch(() =>
        showAlert(
          "Design saved",
          "Your design is saved, but the shop view could not refresh. Reopen the page to see it.",
        ),
      );
    } catch (e) {
      showAlert(
        "Could not save your design",
        e instanceof Error
          ? e.message
          : "Please try again. Your draft is still here.",
      );
    } finally {
      setBusy(false);
    }
  }
  // "Design it for me": ask the server for a full design. It only suggests; nothing is
  // saved (and the saved design is never touched) unless the shop presses Save this design.
  async function designForMe() {
    if (preview)
      return showAlert("Preview mode", "Sign in as the owner to use Design it for me.");
    setDesigning(true);
    try {
      const { data, error } = await supabase.functions.invoke("suggest-card-design", {
        body: { business_id: business.id },
      });
      if (error || !data?.design) throw new Error("Could not make a design right now. Try again in a moment.");
      setSuggestion(designForProgress(normalizeDesign(data.design), stamps));
    } catch (e) {
      showAlert("Could not design your card", e instanceof Error ? e.message : "Try again in a moment.");
    } finally {
      setDesigning(false);
    }
  }
  function reset() {
    showAlert(
      "Discard your changes?",
      "Return to the last saved card design.",
      [
        { text: "Keep editing", style: "cancel" },
        {
          text: "Discard changes",
          style: "destructive",
          onPress: () => {
            setDraft(JSON.parse(saved));
            const path = pendingUpload.current;
            pendingUpload.current = null;
            if (path) void supabase.storage.from("covers").remove([path]);
          },
        },
      ],
    );
  }
  const designerTabs: { id: Tab; label: string }[] = [
    { id: "start", label: "Start" },
    { id: "look", label: "Look" },
    { id: "card", label: "Card" },
    ...(imagesContent ? [{ id: "images" as Tab, label: "Images" }] : []),
  ];
  return (
    <View style={s.root}>
      <View style={s.pinned}>
        <View style={s.topRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={onBack}
            style={s.back}
          >
            <ArrowLeft size={21} color={schemeColor("#1A2138", "fg")} />
          </Pressable>
          <Text style={s.title} numberOfLines={1}>Your shop design</Text>
        </View>
        <View style={s.previewPanel}>
          <View style={{ width: PREVIEW_W * PREVIEW_SCALE, height: previewH * PREVIEW_SCALE, overflow: "hidden", borderRadius: 14 }}>
            <View
              style={{ position: "absolute", top: 0, left: 0, width: PREVIEW_W, transform: [{ scale: PREVIEW_SCALE }], transformOrigin: "top left" }}
              pointerEvents="none"
              onLayout={(e) => setPreviewH(e.nativeEvent.layout.height)}
            >
              <LoyaltyCard
                key={replay}
                shop={{ ...business, card_design: draft }}
                value={4}
                target={10}
                label={stamps ? "4 of 10 stamps" : "Preview of your progress"}
                reward="Sample progress"
                stamps={stamps}
                animate
              />
            </View>
          </View>
          <View style={s.previewSide}>
            <Text style={s.previewLabel}>Live preview</Text>
            <Text style={s.previewHint}>Changes show here as you make them.</Text>
            <Pressable accessibilityRole="button" onPress={() => setReplay((n) => n + 1)} style={s.replay}>
              <Text style={s.replayText}>Replay opening</Text>
            </Pressable>
          </View>
        </View>
        <View accessibilityRole="tablist" style={s.tabs}>
          {designerTabs.map((tb) => (
            <Pressable
              key={tb.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === tb.id }}
              onPress={() => setTab(tb.id)}
              style={[s.tab, tab === tb.id && s.tabOn]}
            >
              <Text style={[s.tabText, tab === tb.id && s.selectedText]}>{tb.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <KeyboardAwareScrollView
        style={{ flex: 1 }}
        contentContainerStyle={s.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {tab === "start" && (
          <>
            <Pressable
              accessibilityRole="button"
              disabled={locked || designing}
              onPress={() => void designForMe()}
              style={[s.hero, (locked || designing) && { opacity: 0.6 }]}
            >
              <Text style={s.heroText}>
                {designing ? "Designing your card..." : suggestion ? "Try another design" : "Design it for me"}
              </Text>
            </Pressable>
            {designing ? <WhirlProgress label="Designing your card" height={8} /> : null}
            {suggestion && (
              <View style={s.suggestion}>
                <Text style={s.label}>Here is a design for you</Text>
                <LoyaltyCard
                  shop={{ ...business, card_design: suggestion }}
                  value={4}
                  target={10}
                  label={stamps ? "4 of 10 stamps" : "Preview of your progress"}
                  reward="Sample progress"
                  stamps={stamps}
                  animate
                />
                <View style={s.choices}>
                  <Pressable accessibilityRole="button" disabled={locked} onPress={() => void save(suggestion)} style={[s.chip, s.selected]}>
                    <Text style={[s.chipText, s.selectedText]}>Save this design</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" disabled={locked} onPress={() => { setDraft(suggestion); setSuggestion(null); }} style={s.chip}>
                    <Text style={s.chipText}>Tweak it</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" disabled={locked} onPress={() => setSuggestion(null)} style={s.chip}>
                    <Text style={s.chipText}>No thanks</Text>
                  </Pressable>
                </View>
              </View>
            )}
            <Text style={s.label}>Or start from a template</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.templateRow}>
              {TEMPLATES.map((t) => (
                <Pressable
                  accessibilityRole="button"
                  disabled={locked}
                  key={t.name}
                  accessibilityLabel={t.name}
                  onPress={() => setDraft(designForProgress({ ...t.design, photo: draft.photo }, stamps))}
                  style={s.template}
                >
                  <View style={{ height: 96, width: 124, overflow: "hidden", borderRadius: 8 }} pointerEvents="none">
                    <View
                      style={{ position: "absolute", top: 0, left: 0, width: 310, transform: [{ scale: 0.4 }], transformOrigin: "top left" }}
                    >
                      <LoyaltyCard
                        shop={{ ...business, card_design: designForProgress(t.design, stamps) }}
                        value={4}
                        target={10}
                        label="4 / 10"
                        reward={t.name}
                        stamps={stamps}
                        compact
                      />
                    </View>
                  </View>
                  <Text style={s.chipText}>{t.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        )}
        {tab === "look" && (
          <>
            <Choices
              title="Background"
              values={BACKGROUNDS}
              value={draft.background}
              onChange={(v) => set("background", v)}
              disabled={locked}
            />
            {draft.background === "photo" && (
              <View style={s.group}>
                <Text style={s.copy}>
                  Use a clear photo you own. JPEG, PNG or WebP, 640 × 360 pixels
                  minimum, up to 5 MB. Keep it suitable for everyone.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  disabled={locked}
                  onPress={() => void photo()}
                  style={s.chip}
                >
                  <Text style={s.chipText}>
                    {uploading ? "Uploading…" : draft.photo ? "Replace photo" : "Choose photo"}
                  </Text>
                </Pressable>
                {uploading ? <WhirlProgress label="Uploading photo" height={8} style={{ marginTop: 8 }} /> : null}
                {draft.photo && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={locked}
                    onPress={() => setDraft((d) => ({ ...d, photo: null, background: "solid" }))}
                  >
                    <Text style={s.linkText}>Remove photo</Text>
                  </Pressable>
                )}
              </View>
            )}
            <View style={s.choices}>
              {(["color", "secondary"] as const).map((key) => (
                <ColourPickerField
                  key={key}
                  label={key === "color" ? "Card colour" : "Gradient colour"}
                  value={draft[key]}
                  onChange={(v) => set(key, v)}
                  disabled={locked}
                />
              ))}
            </View>
            <Text style={s.hint}>Text switches between light and dark by itself to stay readable.</Text>
            <Choices
              title="Typography"
              values={TYPEFACES}
              value={draft.font}
              onChange={(v) => set("font", v)}
              disabled={locked}
            />
          </>
        )}
        {tab === "card" && (
          <>
            <Choices
              title="Stamp icon"
              values={ICONS}
              value={draft.icon}
              onChange={(v) => set("icon", v)}
              disabled={locked}
            />
            <Choices
              title="Layout"
              values={stamps ? LAYOUTS : (["ring", "jar", "bar"] as const)}
              value={draft.layout}
              onChange={(v) => set("layout", v)}
              disabled={locked}
            />
            {!stamps && (
              <Text style={s.hint}>Your programme uses continuous progress, so only the ring, jar and bar are offered.</Text>
            )}
            <Choices
              title="Logo position"
              values={POSITIONS}
              value={draft.logoPosition}
              onChange={(v) => set("logoPosition", v)}
              disabled={locked}
            />
            <Choices
              title="When the card opens"
              values={ENTRANCES}
              value={draft.entrance}
              onChange={(v) => set("entrance", v)}
              disabled={locked}
            />
            <Text style={s.hint}>
              Opening effects respect the customer's reduced-motion setting. Apple and Google Wallet keep their own
              layouts; this design is for the in-app card.
            </Text>
          </>
        )}
        {tab === "images" && imagesContent}
      </KeyboardAwareScrollView>
      <View style={s.saveBar}>
        {dirty && (
          <Pressable accessibilityRole="button" disabled={locked} onPress={reset} style={s.discard}>
            <Text style={s.linkText}>Discard</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: locked || !dirty, busy }}
          disabled={locked || !dirty}
          onPress={() => void save()}
          style={[s.save, { flex: 1 }, (locked || !dirty) && { opacity: 0.5 }]}
        >
          {busy ? (
            <WhirlSpinner size={20} color={schemeColor("#FFFFFF", "fg")} />
          ) : (
            <Text style={s.saveText}>{dirty ? "Save card design" : "Design saved"}</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}
const s = themed(() => StyleSheet.create({
  root: { flex: 1 },
  pinned: { gap: 10, paddingBottom: 10 },
  topRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  back: {
    width: 44,
    height: 44,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: schemeColor("#3A3A3A", "border"),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: schemeColor("#FCFCFA", "bg"),
  },
  previewPanel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: schemeColor("#3A3A3A", "border"),
    backgroundColor: schemeColor("#F7D9CB", "bg"),
  },
  previewSide: { flex: 1, gap: 4 },
  previewLabel: { fontSize: 15, fontWeight: "800", color: schemeColor("#1A2138", "fg") },
  previewHint: { fontSize: 12, lineHeight: 16, color: schemeColor("#35443D", "fg") },
  replay: {
    minHeight: 40,
    marginTop: 4,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: schemeColor("#3A3A3A", "border"),
    backgroundColor: schemeColor("#FCFCFA", "bg"),
    alignItems: "center",
    justifyContent: "center",
  },
  replayText: { fontSize: 13, fontWeight: "700", color: schemeColor("#1A2138", "fg") },
  tabs: {
    flexDirection: "row",
    gap: 4,
    padding: 4,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: schemeColor("#3A3A3A", "border"),
    backgroundColor: schemeColor("#F8EAD8", "bg"),
  },
  tab: { flex: 1, minHeight: 44, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  tabOn: { backgroundColor: schemeColor("#2B3A67", "bg") },
  tabText: { fontSize: 15, fontWeight: "700", color: schemeColor("#1A2138", "fg") },
  body: { gap: 16, paddingTop: 4, paddingBottom: 16 },
  hint: { color: schemeColor("#35443D", "fg"), fontSize: 13, lineHeight: 19 },
  hero: {
    minHeight: 56,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: schemeColor("#3A3A3A", "border"),
    backgroundColor: schemeColor("#2B3A67", "bg"),
    alignItems: "center",
    justifyContent: "center",
  },
  heroText: { fontSize: 17, fontWeight: "800", color: schemeColor("#FFFFFF", "fg") },
  suggestion: { gap: 10 },
  templateRow: { gap: 10, paddingRight: 8 },
  saveBar: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 10, paddingBottom: 8 },
  discard: { minHeight: 50, paddingHorizontal: 8, alignItems: "center", justifyContent: "center" },
  title: {
    flex: 1,
    fontFamily: "BricolageGrotesque_700Bold",
    fontSize: 26,
    color: schemeColor("#1A2138", 'fg'),
  },
  copy: { color: schemeColor("#35443D", 'fg'), fontSize: 15, lineHeight: 22 },
  label: { fontSize: 16, fontWeight: "700", color: schemeColor("#1A2138", 'fg') },
  group: { gap: 10, marginTop: 8 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 44,
    borderWidth: 1,
    borderColor: schemeColor("#A39E95", 'border'),
    borderRadius: 22,
  },
  selected: { backgroundColor: schemeColor("#2B3A67", 'bg'), borderColor: schemeColor("#2B3A67", 'border') },
  chipText: { color: schemeColor("#1A2138", 'fg'), fontSize: 15 },
  selectedText: { color: schemeColor("#FFFFFF", 'fg') },
  template: {
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: schemeColor("#A39E95", 'border'),
    borderRadius: 14,
    minWidth: 135,
  },
  swatch: { height: 32, borderRadius: 8 },
  colour: { flexGrow: 1, minWidth: 120, gap: 8 },
  input: {
    borderWidth: 1,
    borderColor: schemeColor("#A39E95", 'border'),
    borderRadius: 12,
    padding: 12,
    color: schemeColor("#1A2138", 'fg'),
    backgroundColor: schemeColor("#FFFFFF", 'bg'),
    fontSize: 16,
  },
  save: {
    minHeight: 50,
    borderRadius: 25,
    backgroundColor: schemeColor("#2B3A67", 'bg'),
    alignItems: "center",
    justifyContent: "center",
  },
  saveText: { fontWeight: "700", color: schemeColor("#FFFFFF", 'fg'), fontSize: 16 },
  link: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  linkText: { color: schemeColor("#2B3A67", 'fg'), textDecorationLine: "underline", fontSize: 15 },
}));
