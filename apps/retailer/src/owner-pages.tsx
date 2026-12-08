import { WhirlEmpty } from "./Whirl";
import { AppSwitch } from "./components/AppSwitch";
import { WhirlProgress, WhirlSpinner } from '../../../packages/whirl/native'
import { CardDesigner } from "./CardDesigner";
import { ClassesPage } from "./ClassesPage";
import { showAlert } from "./components/AppAlert";
import { Explainer, type ExplainerKind } from "./components/Explainers";
import { buildShopArgs, parseAmount, PROGRAMMES, programmeIdFor, type ProgrammeId } from "@loyalty-loop/loyalty";
import { currencySymbol, money, scaledLimit } from "./money";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Image,
  Linking,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import { HelpFaq } from "./HelpFaq";
import * as ImagePicker from "expo-image-picker";
import {
  ArrowLeft,
  BadgeCheck,
  Bot,
  Cake,
  Camera,
  ChevronRight,
  Gift,
  Image as ImageIcon,
  LifeBuoy,
  MessageCircle,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  UserPlus,
} from "lucide-react-native";
import { mergeReplyInputs } from "./review-reply-inputs";
import { parsePounds } from "./reward-discount";
import { supabase } from "./supabase";
import { autoCardColour } from "./autoCardColour";
import { validateRules, type ProgrammeRules } from "@loyalty-loop/loyalty/programme-rules";
import { ProgrammeBuilder, RulesCard } from "./ProgrammeBuilder";
import { fonts, schemeColor, themed } from "@loyalty-loop/design-tokens";

const FONT_DISPLAY = fonts.nativeDisplay;

// Server and network errors are shown in plain words with the next step. Only
// messages we wrote (friendlyError, including our own functions' replies) show as they are.
const friendlyError = (message: string) => Object.assign(new Error(message), { friendly: true });
const plainError = (e: unknown, fallback: string) => (e instanceof Error && (e as { friendly?: boolean }).friendly ? e.message : fallback);
const LOAD_HELP = "We couldn't reach our servers. Check your connection and try again.";
const SAVE_HELP = "Nothing was changed. Check your connection and try again.";

const orange = "#2B3A67";
const ink = "#1A2138";
const muted = "#000000";
const cream = "#F8EAD8";
const card = "#FCFCFA";

export type NativeOwnerPage =
  | "ai"
  | "branding"
  | "rewards"
  | "reviews"
  | "staff"
  | "support"
  | "tutorial"
  | "verify"
  | "poster"
  | "joinlink"
  | "help"
  | "closure"
  | "walkpast"
  | "classes";

export type NativeOnboardingDestination =
  | "analytics"
  | "branding"
  | "news"
  | "rewards"
  | "scan"
  | "settings"
  | "poster";

export interface NativeBusiness {
  card_design?: unknown;
  id: string;
  name: string;
  logo_url?: string | null;
  cover_url?: string | null;
  brand_color?: string;
  loyalty_type?: "stamp_card" | "points" | "tiered";
  loyalty_config?: {
    stamps_required?: number;
    signup_reward_title?: string;
    stamp_icon?: string;
    points_per_pound?: number;
  };
  reward_model?: "stamp_legacy" | "spend_threshold" | "tiers" | "points" | "custom";
  programme_rules?: unknown;
  category?: string | null;
  reward_threshold_pence?: number | null;
  /** Birthday bonus stamps/points; null = off; missing until the birthday migration is applied. */
  birthday_bonus?: number | null;
  /** Free birthday item ("Free coffee"); null = off; missing until the free-item migration is applied. */
  birthday_reward_item?: string | null;
  manual_spend_max_pence?: number;
  postcode?: string | null;
  slug?: string | null;
  whatsapp_onboarding_enabled?: boolean | null;
  verification_status?: "unverified" | "pending" | "verified" | "rejected";
  approval_status?: "pending" | "approved" | "rejected";
}

interface PageProps {
  business: NativeBusiness;
  userId: string;
  onBack: () => void;
  onBusinessChanged: () => Promise<void>;
  onNavigate: (destination: NativeOnboardingDestination) => void;
  preview?: boolean;
}

interface PeriodStats {
  newMembers: number;
  previousMembers: number;
  stamps: number;
  previousStamps: number;
  rewards: number;
  previousRewards: number;
  redeemed: number;
  previousRedeemed: number;
  totalMembers: number;
  totalStamps: number;
  totalRewards: number;
  totalRedeemed: number;
}

interface ResearchSource {
  url: string;
  title: string;
}
interface ResearchReport {
  report: string;
  sources: ResearchSource[];
}
interface CoachMessage {
  role: "user" | "assistant";
  content: string;
}
interface RewardItem {
  id: string;
  title: string;
  description: string | null;
  stamp_threshold: number;
  spend_threshold_pence: number | null;
  points_cost?: number | null;
  discount_pence?: number | null;
  sort_order: number;
}
interface CustomerReview {
  id: string;
  user_id: string;
  rating: number;
  body: string | null;
  created_at: string;
  reply?: { id: string; body: string; ai_generated?: boolean; created_at: string }[] | null;
}
interface ReviewDraft {
  review_id: string;
  status: "queued" | "generating" | "ready" | "failed" | "posted" | "dismissed";
  body: string | null;
  updated_at: string;
}
interface ReviewAiSettings {
  enabled: boolean;
  auto_post_positive: boolean;
  sign_off: string | null;
}
const DEFAULT_REVIEW_AI: ReviewAiSettings = { enabled: true, auto_post_positive: true, sign_off: null };
interface StaffMember {
  id: string;
  name: string;
  invited_email: string;
  status: "invited" | "active" | "revoked";
  can_scan_stamps: boolean;
  can_redeem_rewards: boolean;
  can_respond_reviews: boolean;
}
interface SupportRequest {
  id: string;
  subject: string;
  body: string;
  priority: "low" | "normal" | "high";
  status: "open" | "resolved";
  admin_response: string | null;
  created_at: string;
}

function PageHeader({
  title,
  eyebrow,
  onBack,
}: {
  title: string;
  eyebrow?: string;
  onBack: () => void;
}) {
  return (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={onBack}
        style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
      >
        <ArrowLeft size={21} color={schemeColor('#1A2138', 'fg')} />
      </Pressable>
      <View style={{ flex: 1 }}>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.title}>{title}</Text>
      </View>
    </View>
  );
}

function PrimaryButton({
  label,
  onPress,
  busy = false,
  secondary = false,
  danger = false,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  secondary?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryButton,
        secondary && styles.secondaryButton,
        danger && styles.dangerButton,
        busy && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      {busy ? (
        <WhirlSpinner size={20} color={secondary ? schemeColor('#1A2138', 'fg') : schemeColor("#fff", 'fg')} />
      ) : (
        <Text
          style={[
            styles.primaryButtonText,
            secondary && styles.secondaryButtonText,
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

function Section({ children }: { children: ReactNode }) {
  return <View style={styles.section}>{children}</View>;
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
  secureTextEntry = false,
  keyboardType,
}: {
  /** Shown above the box, so the field keeps its name once something is typed. */
  label?: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  multiline?: boolean;
  secureTextEntry?: boolean;
  keyboardType?: "default" | "email-address" | "number-pad" | "decimal-pad";
}) {
  const input = (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={schemeColor("#6F6B64", 'fg')}
      accessibilityLabel={label}
      multiline={multiline}
      secureTextEntry={secureTextEntry}
      keyboardType={keyboardType}
      autoCapitalize={keyboardType === "email-address" ? "none" : "sentences"}
      textAlignVertical={multiline ? "top" : "center"}
      style={[styles.input, multiline && styles.textArea]}
    />
  );
  if (!label) return input;
  return (
    <View>
      <Text style={styles.fieldLabel}>{label}</Text>
      {input}
    </View>
  );
}

function Metric({
  label,
  value,
  previous,
}: {
  label: string;
  value: number;
  previous?: number;
}) {
  const change =
    previous === undefined
      ? null
      : previous === 0
        ? value > 0
          ? null
          : 0
        : Math.round(((value - previous) / previous) * 100);
  return (
    <View style={styles.metric}>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
      {previous !== undefined ? (
        <Text
          style={[
            styles.metricChange,
            change !== null && change < 0 && styles.negative,
          ]}
        >
          {change === null
            ? "New activity"
            : `${change >= 0 ? "+" : ""}${change}% vs before`}
        </Text>
      ) : null}
    </View>
  );
}

async function getCount(
  table: string,
  businessId: string,
  column: string,
  from?: string,
  to?: string,
  notNull = false,
) {
  let query = supabase
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId);
  if (from) query = query.gte(column, from);
  if (to) query = query.lt(column, to);
  if (notNull) query = query.not(column, "is", null);
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

async function fetchPeriodStats(
  businessId: string,
  period: 7 | 30 | 90,
): Promise<PeriodStats> {
  const now = new Date().toISOString();
  const current = new Date(Date.now() - period * 86400000).toISOString();
  const previous = new Date(Date.now() - period * 2 * 86400000).toISOString();
  const values = await Promise.all([
    getCount("memberships", businessId, "joined_at", current, now),
    getCount("memberships", businessId, "joined_at", previous, current),
    getCount("transactions", businessId, "created_at", current, now),
    getCount("transactions", businessId, "created_at", previous, current),
    getCount("rewards", businessId, "created_at", current, now),
    getCount("rewards", businessId, "created_at", previous, current),
    getCount("rewards", businessId, "redeemed_at", current, now, true),
    getCount("rewards", businessId, "redeemed_at", previous, current, true),
    getCount("memberships", businessId, "joined_at"),
    getCount("transactions", businessId, "created_at"),
    getCount("rewards", businessId, "created_at"),
    getCount("rewards", businessId, "redeemed_at", undefined, undefined, true),
  ]);
  return {
    newMembers: values[0],
    previousMembers: values[1],
    stamps: values[2],
    previousStamps: values[3],
    rewards: values[4],
    previousRewards: values[5],
    redeemed: values[6],
    previousRedeemed: values[7],
    totalMembers: values[8],
    totalStamps: values[9],
    totalRewards: values[10],
    totalRedeemed: values[11],
  };
}

function AiAnalyticsPage({ business, onBack, preview = false }: PageProps) {
  const [period, setPeriod] = useState<7 | 30 | 90>(30);
  const [stats, setStats] = useState<PeriodStats | null>(null);
  const [summary, setSummary] = useState("");
  const [report, setReport] = useState<ResearchReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [aiBusy, setAiBusy] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [coachInput, setCoachInput] = useState("");
  const [coachBusy, setCoachBusy] = useState(false);

  const load = useCallback(async () => {
    if (preview) {
      setStats({
        newMembers: 18,
        previousMembers: 13,
        stamps: 84,
        previousStamps: 67,
        rewards: 12,
        previousRewards: 8,
        redeemed: 9,
        previousRedeemed: 6,
        totalMembers: 148,
        totalStamps: 624,
        totalRewards: 57,
        totalRedeemed: 43,
      });
      setSummary(
        "More customers joined and used their loyalty cards than in the previous period. Reward redemptions are also rising, so keep the scan prompt visible at the till and mention the next reward after each visit.",
      );
      setReport({
        report:
          "Customers consistently praise the friendly service and quality. The clearest opportunity is to make seasonal offers more visible and give occasional customers a simple reason to return within seven days.",
        sources: [],
      });
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [nextStats, latest] = await Promise.all([
        fetchPeriodStats(business.id, period),
        supabase
          .from("business_web_research")
          .select("report,sources")
          .eq("business_id", business.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      setStats(nextStats);
      if (latest.error) throw latest.error;
      setReport(latest.data as ResearchReport | null);
    } catch (error) {
      showAlert(
        "Could not load analytics",
        plainError(error, LOAD_HELP),
      );
    } finally {
      setLoading(false);
    }
  }, [business.id, period, preview]);

  useEffect(() => {
    void load();
  }, [load]);

  async function generateSummary() {
    if (!stats) return;
    setAiBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke(
        "analytics-summary",
        {
          body: {
            business_id: business.id,
            period,
            stats: { period: stats, totals: stats },
          },
        },
      );
      if (error) throw error;
      setSummary(
        (data as { summary?: string }).summary || "No summary was returned.",
      );
    } catch (error) {
      showAlert(
        "AI summary unavailable",
        plainError(error, "Please check your connection and try again."),
      );
    } finally {
      setAiBusy(false);
    }
  }

  async function researchShop() {
    setReportBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke(
        "deep-business-report",
        { body: { business_id: business.id } },
      );
      if (error) throw error;
      const result = data as ResearchReport & { error?: string };
      if (result.error) throw friendlyError(result.error);
      setReport(result);
    } catch (error) {
      showAlert(
        "Research unavailable",
        plainError(error, "Please check your connection and try again."),
      );
    } finally {
      setReportBusy(false);
    }
  }

  async function askCoach() {
    const prompt = coachInput.trim();
    if (!prompt || coachBusy) return;
    const next: CoachMessage[] = [
      ...messages,
      { role: "user", content: prompt },
    ];
    setMessages(next);
    setCoachInput("");
    setCoachBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke(
        "business-coach-chat",
        {
          body: {
            business_id: business.id,
            messages: next,
            stats: { period: stats, web_research: report?.report },
          },
        },
      );
      if (error) throw error;
      setMessages([
        ...next,
        {
          role: "assistant",
          content:
            (data as { reply?: string }).reply ||
            "I could not generate a reply.",
        },
      ]);
    } catch (error) {
      showAlert(
        "Coach unavailable",
        plainError(error, "Please check your connection and try again."),
      );
    } finally {
      setCoachBusy(false);
    }
  }

  return (
    <View>
      <PageHeader
        title="AI & detailed analytics"
        onBack={onBack}
      />
      <View style={styles.segment}>
        {([7, 30, 90] as const).map((value) => (
          <Pressable
            key={value}
            onPress={() => setPeriod(value)}
            style={[
              styles.segmentItem,
              period === value && styles.segmentActive,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                period === value && styles.segmentTextActive,
              ]}
            >
              {value} days
            </Text>
          </Pressable>
        ))}
      </View>
      {loading || !stats ? (
        <WhirlSpinner size={28} style={styles.loader} />
      ) : (
        <>
          <Text style={styles.sectionTitle}>What changed</Text>
          <View style={styles.metrics}>
            <Metric
              label="New members"
              value={stats.newMembers}
              previous={stats.previousMembers}
            />
            <Metric
              label="Activity"
              value={stats.stamps}
              previous={stats.previousStamps}
            />
            <Metric
              label="Rewards earned"
              value={stats.rewards}
              previous={stats.previousRewards}
            />
            <Metric
              label="Redeemed"
              value={stats.redeemed}
              previous={stats.previousRedeemed}
            />
          </View>
          <Section>
            <View style={styles.iconHeading}>
              <Sparkles size={20} color={schemeColor('#2B3A67', 'fg')} />
              <Text style={styles.cardTitle}>Plain-English summary</Text>
            </View>
            {summary ? (
              <Text style={styles.body}>{summary}</Text>
            ) : (
              <Text style={styles.muted}>
                Generate a simple explanation of the last {period} days.
              </Text>
            )}
            <PrimaryButton
              label={summary ? "Regenerate summary" : "Generate summary"}
              onPress={generateSummary}
              busy={aiBusy}
            />
            {aiBusy ? <WhirlProgress label="Writing your summary" height={8} style={{ marginTop: 10 }} /> : null}
          </Section>
          <Section>
            <View style={styles.iconHeading}>
              <RefreshCw size={20} color={schemeColor('#2B3A67', 'fg')} />
              <Text style={styles.cardTitle}>Deep business report</Text>
            </View>
            <Text style={styles.muted}>
              Research your shop’s reviews and online presence, then turn them
              into practical suggestions.
            </Text>
            {report ? (
              <>
                <Text style={styles.report}>{report.report}</Text>
                {report.sources.map((source) => (
                  <Pressable
                    key={source.url}
                    onPress={() => Linking.openURL(source.url)}
                    style={styles.source}
                  >
                    <Text numberOfLines={1} style={styles.sourceText}>
                      {source.title}
                    </Text>
                    <ChevronRight size={16} color={schemeColor('#000000', 'fg')} />
                  </Pressable>
                ))}
              </>
            ) : null}
            <PrimaryButton
              label={report ? "Refresh online research" : "Research my shop"}
              onPress={researchShop}
              busy={reportBusy}
            />
            {reportBusy ? (
              <View style={{ marginTop: 10 }}>
                <WhirlProgress label="Researching your shop" />
                <Text style={styles.muted}>This one takes a little while. You can keep using the app.</Text>
              </View>
            ) : null}
          </Section>
          <Section>
            <View style={styles.iconHeading}>
              <Bot size={20} color={schemeColor('#2B3A67', 'fg')} />
              <Text style={styles.cardTitle}>AI business coach</Text>
            </View>
            <Text style={styles.muted}>
              Ask about repeat visits, rewards, customer activity or what to
              improve next.
            </Text>
            <View style={styles.messages}>
              {messages.length ? (
                messages.map((message, index) => (
                  <View
                    key={`${message.role}-${index}`}
                    style={[
                      styles.message,
                      message.role === "user"
                        ? styles.userMessage
                        : styles.coachMessage,
                    ]}
                  >
                    <Text
                      style={[
                        styles.messageText,
                        message.role === "user" && { color: schemeColor("#fff", 'fg') },
                      ]}
                    >
                      {message.content}
                    </Text>
                  </View>
                ))
              ) : (
                <Text style={styles.empty}>
                  Try: “How can I get more customers to return?”
                </Text>
              )}
            </View>
            <View style={styles.coachRow}>
              <TextInput
                value={coachInput}
                onChangeText={setCoachInput}
                placeholder="Ask the coach…"
                placeholderTextColor={schemeColor("#6F6B64", 'fg')}
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
              />
              <Pressable
                accessibilityLabel="Send to coach"
                onPress={askCoach}
                style={({ pressed }) => [
                  styles.sendButton,
                  pressed && styles.pressed,
                ]}
              >
                {coachBusy ? (
                  <WhirlSpinner size={20} color={schemeColor("#fff", 'fg')} />
                ) : (
                  <Send size={19} color={schemeColor("#fff", 'fg')} />
                )}
              </Pressable>
            </View>
          </Section>
          <Text style={styles.sectionTitle}>All-time totals</Text>
          <View style={styles.metrics}>
            <Metric label="Members" value={stats.totalMembers} />
            <Metric label="Activity" value={stats.totalStamps} />
            <Metric label="Rewards" value={stats.totalRewards} />
            <Metric label="Redeemed" value={stats.totalRedeemed} />
          </View>
        </>
      )}
    </View>
  );
}

function BrandingPage({
  business,
  onBack,
  onBusinessChanged,
  preview = false,
}: PageProps) {
  const [busy, setBusy] = useState<"logo_url" | "cover_url" | null>(null);
  const [cardDirty, setCardDirty] = useState(false), [cardBusy, setCardBusy] = useState(false);
  const cardState = useCallback((dirty: boolean, saving: boolean) => { setCardDirty(dirty); setCardBusy(saving); }, []);
  const leaveBranding = () => {
    if (cardBusy) return showAlert('Please wait', 'Your card image or design is still saving.');
    if (!cardDirty) return onBack();
    showAlert('Discard your card changes?', 'Your saved card will stay as it is.', [{ text: 'Keep editing', style: 'cancel' }, { text: 'Discard changes', style: 'destructive', onPress: onBack }]);
  };
  async function choose(field: "logo_url" | "cover_url") {
    if (cardDirty || cardBusy) return showAlert("Finish your card design first", "Save or discard your card changes before updating shop images.");
    if (preview)
      return showAlert(
        "Preview mode",
        "On a signed-in phone, this opens the photo library and uploads the selected image.",
      );
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted)
      return showAlert(
        "Photos permission needed",
        "Allow photo access to choose your shop image.",
      );
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: field === "logo_url" ? [1, 1] : [16, 9],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > 5 * 1024 * 1024)
      return showAlert(
        "Image is too large",
        "Choose an image smaller than 5MB.",
      );
    setBusy(field);
    try {
      const bucket = field === "logo_url" ? "logos" : "covers";
      const rawExtension =
        (asset.fileName || asset.uri).split(".").pop()?.toLowerCase() || "jpg";
      const extension = ["png", "jpg", "jpeg", "webp", "gif"].includes(
        rawExtension,
      )
        ? rawExtension
        : "jpg";
      const path = `${business.id}/${field}-${Date.now()}.${extension}`;
      const arrayBuffer = await fetch(asset.uri).then((response) =>
        response.arrayBuffer(),
      );
      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(path, arrayBuffer, {
          contentType: asset.mimeType || "image/jpeg",
          cacheControl: "3600",
          upsert: false,
        });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from(bucket).getPublicUrl(path);
      const { error: updateError } = await supabase
        .from("businesses")
        .update({ [field]: data.publicUrl })
        .eq("id", business.id);
      if (updateError) throw updateError;
      // New logo on a shop with no designed card: let AI pick the card colour. Never blocks or fails the upload.
      if (field === "logo_url") await autoCardColour(business);
      await onBusinessChanged();
      showAlert(
        "Image updated",
        field === "logo_url"
          ? "Your new logo is live."
          : "Your new cover image is live.",
      );
    } catch (error) {
      showAlert(
        "Upload failed",
        plainError(error, LOAD_HELP),
      );
    } finally {
      setBusy(null);
    }
  }
  // The designer owns this whole screen (App.tsx renders it outside the app's scroll view) so the
  // card preview and Save bar stay pinned while the options scroll. The shop-image sections
  // live on its Images tab.
  return (
    <View style={{ flex: 1 }}>
      <CardDesigner
        key={business.id}
        business={business}
        onSaved={onBusinessChanged}
        preview={preview}
        onStateChange={cardState}
        onBack={leaveBranding}
        imagesContent={
          <>
            <Section>
              <Text style={styles.cardTitle}>Storefront preview</Text>
              <View
                style={[
                  styles.coverPreview,
                  { backgroundColor: business.brand_color || schemeColor('#2B3A67', 'bg') },
                ]}
              >
                {business.cover_url ? (
                  <Image
                    source={{ uri: business.cover_url }}
                    style={styles.coverImage}
                  />
                ) : (
                  <ImageIcon size={30} color={schemeColor("#fff", 'fg')} />
                )}
                <View style={styles.logoPreview}>
                  {business.logo_url ? (
                    <Image
                      source={{ uri: business.logo_url }}
                      style={styles.logoImage}
                    />
                  ) : (
                    <Text style={styles.logoLetter}>{business.name.charAt(0)}</Text>
                  )}
                </View>
              </View>
              <Text style={styles.previewName}>{business.name}</Text>
            </Section>
            <Section>
              <View style={styles.iconHeading}>
                <Camera size={20} color={schemeColor('#2B3A67', 'fg')} />
                <Text style={styles.cardTitle}>Shop logo</Text>
              </View>
              <Text style={styles.muted}>
                Used on your listing, loyalty cards, news and rewards. A square image
                works best.
              </Text>
              <PrimaryButton
                label={business.logo_url ? "Replace logo" : "Choose logo"}
                onPress={() => choose("logo_url")}
                busy={busy === "logo_url"}
              />
            </Section>
            <Section>
              <View style={styles.iconHeading}>
                <ImageIcon size={20} color={schemeColor('#2B3A67', 'fg')} />
                <Text style={styles.cardTitle}>Cover image</Text>
              </View>
              <Text style={styles.muted}>
                Shown across the top of your shop page. A wide landscape image works
                best.
              </Text>
              <PrimaryButton
                label={
                  business.cover_url ? "Replace cover image" : "Choose cover image"
                }
                onPress={() => choose("cover_url")}
                busy={busy === "cover_url"}
              />
            </Section>
          </>
        }
      />
    </View>
  );
}

type ManualSpendEntry = { id: string; value: number; created_at: string };
const pounds = money;

// Spend-threshold shops only (ARCH_PLAN.md §4.10, M1 and M2): the per-entry
// limit for staff, and the owner's 7-day undo list for manual entries.
function ManualSpendSettings({
  business,
  onBusinessChanged,
}: {
  business: NativeBusiness;
  onBusinessChanged: () => Promise<void>;
}) {
  const [cap, setCap] = useState(
    ((business.manual_spend_max_pence ?? 20000) / 100).toString(),
  );
  const [saving, setSaving] = useState(false);
  const [entries, setEntries] = useState<ManualSpendEntry[]>([]);
  const loadEntries = useCallback(async () => {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data } = await supabase
      .from("transactions")
      .select("id,value,created_at")
      .eq("business_id", business.id)
      .eq("type", "spend")
      .not("recorded_by", "is", null)
      .is("voided_at", null)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(50);
    setEntries((data || []) as ManualSpendEntry[]);
  }, [business.id]);
  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  async function saveCap() {
    const value = Number(cap.replace(/£|rs|[,\s]/gi, ""));
    if (!Number.isFinite(value) || value < 1 || value * 100 > scaledLimit(100_000)) {
      return showAlert(`Choose an amount between ${pounds(100)} and ${pounds(scaledLimit(100_000))}`);
    }
    setSaving(true);
    const { error } = await supabase
      .from("businesses")
      .update({ manual_spend_max_pence: Math.round(value * 100) })
      .eq("id", business.id);
    setSaving(false);
    if (error) return showAlert("Could not save", SAVE_HELP);
    await onBusinessChanged();
    showAlert("Limit saved", `Staff can now enter up to ${pounds(Math.round(value * 100))} per purchase.`);
  }

  function undo(entry: ManualSpendEntry) {
    showAlert(
      `Undo ${pounds(entry.value)}?`,
      "This takes the amount back off the customer's progress. If it already earned them a reward, redeeming is paused until they spend enough again.",
      [
        { text: "Keep it", style: "cancel" },
        {
          text: "Undo",
          style: "destructive",
          onPress: async () => {
            const { error } = await supabase.rpc("undo_manual_spend", {
              _transaction_id: entry.id,
              _reason: "Undone by the shop owner",
            });
            if (error) {
              showAlert(
                "Could not undo",
                error.message.includes("too_late")
                  ? "Entries can only be undone within 7 days."
                  : error.message.includes("already_undone")
                    ? "This entry has already been undone."
                    : "Please try again.",
              );
            }
            void loadEntries();
          },
        },
      ],
    );
  }

  return (
    <>
      <Section>
        <Text style={styles.cardTitle}>Purchase entry limit</Text>
        <Text style={styles.muted}>
          The most a staff member can enter for one purchase. It catches typos
          like {pounds(scaledLimit(45000))} instead of {pounds(scaledLimit(450))}. Between {pounds(100)} and {pounds(scaledLimit(100_000))}.
        </Text>
        <Field value={cap} onChangeText={setCap} placeholder="e.g. 200" keyboardType="number-pad" />
        <PrimaryButton label="Save limit" onPress={() => void saveCap()} busy={saving} />
      </Section>
      <Text style={styles.sectionTitle}>Manual entries, last 7 days</Text>
      {entries.length ? (
        entries.map((entry) => (
          <View key={entry.id} style={styles.listCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.listTitle}>{pounds(entry.value)}</Text>
              <Text style={styles.muted}>
                {new Date(entry.created_at).toLocaleString("en-GB", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Undo ${pounds(entry.value)}`}
              onPress={() => undo(entry)}
              style={styles.iconButton}
            >
              <Text style={{ color: schemeColor('#2B3A67', 'fg'), fontWeight: "800" }}>Undo</Text>
            </Pressable>
          </View>
        ))
      ) : (
        <Text style={styles.empty}>No manual entries in the last 7 days.</Text>
      )}
    </>
  );
}

function RewardsPage({
  business,
  onBack,
  onBusinessChanged,
  preview = false,
}: PageProps) {
  const [items, setItems] = useState<RewardItem[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  // Rewards unlock at £ amounts (ARCH_PLAN.md §4.11); the biggest one starts a
  // new round. The database keeps the shop's cycle length in step.
  const spendShop = business.reward_model === "spend_threshold";
  // Membership tiers and points have their own sections (levels, points rate).
  const tierShop = business.reward_model === "tiers";
  const pointsShop = business.reward_model === "points";
  const [amount, setAmount] = useState("20");
  const [threshold, setThreshold] = useState("10");
  // Optional "£ off" value; staff then see what to charge when redeeming.
  const [discount, setDiscount] = useState("");
  const unit =
    business.loyalty_type === "points"
      ? "points"
      : business.loyalty_type === "tiered"
        ? "visits"
        : "stamps";
  const [busy, setBusy] = useState(false);
  const [signupReward, setSignupReward] = useState(
    business.loyalty_config?.signup_reward_title || "",
  );
  const [savingSignup, setSavingSignup] = useState(false);
  const load = useCallback(async () => {
    if (preview) {
      setItems([
        {
          id: "preview-reward",
          title: "Free coffee",
          description: "Any regular hot drink",
          stamp_threshold: 10,
          spend_threshold_pence: 2000,
          sort_order: 0,
        },
      ]);
      return;
    }
    const { data, error } = await supabase
      .from("reward_catalog")
      .select("*")
      .eq("business_id", business.id)
      .order(spendShop ? "spend_threshold_pence" : pointsShop ? "points_cost" : "stamp_threshold", { nullsFirst: false });
    if (error) return showAlert("Could not load rewards", LOAD_HELP);
    setItems((data || []) as RewardItem[]);
  }, [business.id, preview, spendShop, pointsShop]);
  useEffect(() => {
    void load();
  }, [load]);
  async function add() {
    if (!title.trim())
      return showAlert("Add a reward name", "For example: Free coffee.");
    const cleaned = amount.replace(/£|rs|[,\s]/gi, "");
    const pence = /^\d+(\.\d{1,2})?$/.test(cleaned) ? Math.round(Number(cleaned) * 100) : 0;
    if (spendShop) {
      if (pence < 100 || pence > scaledLimit(1_000_000))
        return showAlert("Check the amount", `Enter how much customers spend to unlock it, between ${pounds(100)} and ${pounds(scaledLimit(1_000_000))}.`);
      if (items.some((item) => item.spend_threshold_pence === pence))
        return showAlert("Check the amount", "You already have a reward at that amount.");
    }
    let cost = 0;
    if (pointsShop) {
      cost = Number(threshold);
      if (!Number.isInteger(cost) || cost < 1 || cost > 1_000_000)
        return showAlert("Check the points", "Enter how many points the reward costs, from 1 to 1,000,000.");
      if (items.some((item) => item.points_cost === cost))
        return showAlert("Check the points", "You already have a reward at that points cost.");
    }
    const discountPence = discount.trim() ? parsePounds(discount) : null;
    if (discount.trim() && (discountPence === null || discountPence < 1 || discountPence > scaledLimit(1_000_000)))
      return showAlert("Check the money off", `Enter an amount up to ${pounds(scaledLimit(1_000_000))}, or leave it empty.`);
    setBusy(true);
    const { error } = await supabase.from("reward_catalog").insert({
      discount_pence: discountPence,
      business_id: business.id,
      title: title.trim(),
      description: description.trim() || null,
      ...(spendShop ? { spend_threshold_pence: pence } : {}),
      ...(pointsShop ? { points_cost: cost } : {}),
      stamp_threshold: spendShop ? 10 : pointsShop ? 1 : Math.max(1, Number(threshold) || 1),
      sort_order: items.length,
    });
    setBusy(false);
    if (error) return showAlert("Could not add reward", SAVE_HELP);
    setTitle("");
    setDescription("");
    setAmount("");
    setThreshold("10");
    setDiscount("");
    void load();
  }
  // Stored on businesses.loyalty_config; the membership trigger hands it to a
  // customer the moment they join the card.
  async function saveSignupReward() {
    setSavingSignup(true);
    const { error } = await supabase
      .from("businesses")
      .update({
        loyalty_config: {
          ...(business.loyalty_config || {}),
          signup_reward_title: signupReward.trim(),
        },
      })
      .eq("id", business.id);
    setSavingSignup(false);
    if (error) return showAlert("Could not save", SAVE_HELP);
    await onBusinessChanged();
    showAlert(
      "Sign-up reward saved",
      signupReward.trim()
        ? "New customers will be offered it the moment they join."
        : "New customers will not be offered a sign-up reward.",
    );
  }
  function remove(item: RewardItem) {
    showAlert("Delete reward?", item.title, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const { error } = await supabase
            .from("reward_catalog")
            .delete()
            .eq("id", item.id);
          if (error) showAlert("Could not delete reward", SAVE_HELP);
          else void load();
        },
      },
    ]);
  }
  if (business.reward_model === "custom") {
    return (
      <View>
        <PageHeader title="Your programme" onBack={onBack} />
        <CustomProgrammeSection business={business} onBusinessChanged={onBusinessChanged} preview={preview} />
      </View>
    );
  }
  return (
    <View>
      <PageHeader
        title="Rewards catalogue"
        onBack={onBack}
      />
      {tierShop || pointsShop ? <ProgrammeNote programme={pointsShop ? "points" : "tiers"} /> : null}
      {tierShop ? <MembershipLevelsSection business={business} /> : null}
      {pointsShop ? <PointsRateSection business={business} onBusinessChanged={onBusinessChanged} /> : null}
      {!tierShop && (<>
      <Section>
        <View style={styles.iconHeading}>
          <Gift size={20} color={schemeColor('#2B3A67', 'fg')} />
          <Text style={styles.cardTitle}>Add a reward</Text>
        </View>
        <Field
          label="Reward name"
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. Free coffee"
        />
        <Field
          label="Description (optional)"
          value={description}
          onChangeText={setDescription}
          placeholder="A short line customers see"
          multiline
        />
        {spendShop ? (
          <Field
            label={`Spend needed to unlock it, in ${currencySymbol()}`}
            value={amount}
            onChangeText={(value) => setAmount(value.replace(/[^0-9.]/g, ""))}
            placeholder={`e.g. ${scaledLimit(2000) / 100}`}
            keyboardType="decimal-pad"
          />
        ) : (
          <Field
            label={pointsShop ? "Points it costs" : `${unit.charAt(0).toUpperCase()}${unit.slice(1)} needed to unlock it`}
            value={threshold}
            onChangeText={setThreshold}
            placeholder={pointsShop ? "e.g. 100" : "e.g. 10"}
            keyboardType="number-pad"
          />
        )}
        <Field
          label={`${currencySymbol()} off the bill (optional)`}
          value={discount}
          onChangeText={(value) => setDiscount(value.replace(/[^0-9.]/g, ""))}
          placeholder={`e.g. ${scaledLimit(500) / 100}`}
          keyboardType="decimal-pad"
        />
        <PrimaryButton label="Add reward" onPress={add} busy={busy} />
      </Section>
      <Text style={styles.sectionTitle}>Current rewards</Text>
      {items.length ? (
        items.map((item) => (
          <View key={item.id} style={styles.listCard}>
            <View style={styles.listIcon}>
              <Gift size={19} color={schemeColor('#2B3A67', 'fg')} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.listTitle}>{item.title}</Text>
              <Text style={styles.muted}>
                {spendShop
                  ? item.spend_threshold_pence
                    ? `Unlocks after spending ${pounds(item.spend_threshold_pence)}`
                    : "No amount set yet"
                  : pointsShop
                    ? `Costs ${item.points_cost ?? 0} points`
                    : `Unlocks at ${item.stamp_threshold} ${unit}`}
                {item.discount_pence ? ` · ${pounds(item.discount_pence)} off` : ""}
                {item.description ? ` · ${item.description}` : ""}
              </Text>
            </View>
            <Pressable
              accessibilityLabel={`Delete ${item.title}`}
              onPress={() => remove(item)}
              style={styles.iconButton}
            >
              <Trash2 size={18} color={schemeColor("#B4433A", 'fg')} />
            </Pressable>
          </View>
        ))
      ) : (
        <WhirlEmpty pose="sleepy">
        <Text style={styles.empty}>
          {spendShop
            ? `No rewards yet. Until you add one, customers get a generic "Free reward" each time they spend ${pounds(business.reward_threshold_pence ?? 2000)}.`
            : `No rewards yet. Until you add one, customers get a generic "Free reward" after ${business.loyalty_config?.stamps_required || 10} ${unit}.`}
        </Text>
        </WhirlEmpty>
      )}
      </>)}
      <Section>
        <View style={styles.iconHeading}>
          <Sparkles size={20} color={schemeColor('#2B3A67', 'fg')} />
          <Text style={styles.cardTitle}>Sign-up reward</Text>
        </View>
        <Text style={styles.muted}>
          {spendShop
            ? "Given to new customers the moment they join your card, before they spend anything. Leave empty for none."
            : `Given to new customers the moment they join your card, before their first ${unit === "points" ? "point" : unit.slice(0, -1)}. Leave empty for none.`}
        </Text>
        <Field
          value={signupReward}
          onChangeText={setSignupReward}
          placeholder="e.g. Free coffee for joining"
        />
        <PrimaryButton
          label="Save sign-up reward"
          onPress={() => void saveSignupReward()}
          busy={savingSignup}
        />
      </Section>
      {!preview ? (
        <BirthdayRewardSection
          business={business}
          unit={pointsShop ? "points" : unit}
          canBonus={pointsShop || !business.reward_model || business.reward_model === "stamp_legacy"}
          onBusinessChanged={onBusinessChanged}
        />
      ) : null}
      {business.reward_model === "spend_threshold" && !preview ? (
        <ManualSpendSettings business={business} onBusinessChanged={onBusinessChanged} />
      ) : null}
      {!preview ? <CustomProgrammeSection business={business} onBusinessChanged={onBusinessChanged} switching /> : null}
    </View>
  );
}

// AI-designed programmes. For a custom shop: its rules and a chat to change them.
// For any other shop: an offer to switch, which the database allows only while
// no customer has progress (lock_programme_after_activity).
function CustomProgrammeSection({
  business, onBusinessChanged, switching = false, preview = false,
}: { business: NativeBusiness; onBusinessChanged: () => Promise<void>; switching?: boolean; preview?: boolean }) {
  const checked = business.reward_model === "custom" ? validateRules(business.programme_rules) : null;
  const current = checked?.ok ? checked.rules : null;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ProgrammeRules | null>(null);
  const [saving, setSaving] = useState(false);
  const symbol = currencySymbol();

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc("set_custom_programme", { _business_id: business.id, _rules: draft });
      if (error) throw error;
      setOpen(false);
      setDraft(null);
      await onBusinessChanged();
      showAlert("Saved", "Customers see the new programme straight away.");
    } catch (e) {
      const raw = (e as { message?: string } | null)?.message ?? "";
      showAlert(
        "Not saved",
        raw.includes("programme_locked")
          ? "Customers already have progress on your current programme, so it can no longer be swapped. Contact support if you need to."
          : raw.includes("invalid_programme_rules")
            ? "Those rules couldn't be saved. Ask the AI to adjust them and try again."
            : "Could not save. Try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section>
      <Text style={styles.cardTitle}>{switching ? "Want something different?" : "Your programme"}</Text>
      {current && !open ? <View style={{ marginTop: 10 }}><RulesCard rules={current} symbol={symbol} brandColor={business.brand_color} /></View> : null}
      {switching && !open ? (
        <Text style={styles.muted}>
          Describe your own loyalty programme in your own words and our AI sets it up, for example "3 points is £1 off". You can only switch while no customer has progress yet.
        </Text>
      ) : null}
      {preview ? null : !open ? (
        <PrimaryButton label={current ? "Change with AI" : "Design my own with AI"} onPress={() => setOpen(true)} />
      ) : (
        <View style={{ marginTop: 6 }}>
          <ProgrammeBuilder
            shop={{ name: business.name, category: business.category ?? undefined, currencySymbol: symbol }}
            businessId={business.id}
            initialRules={current}
            onRules={setDraft}
            brandColor={business.brand_color}
          />
          {draft ? (
            <PrimaryButton label={switching ? "Switch to this programme" : "Save these changes"} busy={saving} onPress={() => void save()} />
          ) : null}
          <PrimaryButton label="Cancel" secondary onPress={() => { setOpen(false); setDraft(null); }} />
          {current && draft ? <Text style={styles.muted}>Points customers already have are kept.</Text> : null}
        </View>
      )}
    </Section>
  );
}

// Membership tiers and points: the programme type is fixed at creation and
// locked once customers have progress (the database enforces the lock).
const LEVEL_COLOURS = ["#A8A9AD", "#D4AF37", "#8F9BB3", "#B08D57", "#2F6F6A", "#7A5C99"];

interface TierLevel {
  id: string;
  name: string;
  spend_threshold_pence: number;
  perks: string[] | null;
  colour: string | null;
  sort_order: number;
}

function ProgrammeNote({ programme }: { programme: ProgrammeId }) {
  const info = PROGRAMMES[programme];
  return (
    <Section>
      <Text style={styles.cardTitle}>Programme: {info.name}</Text>
      <Text style={styles.muted}>
        {info.pitch} The type can’t be changed once customers have progress on this shop.
      </Text>
    </Section>
  );
}

function MembershipLevelsSection({ business }: { business: NativeBusiness }) {
  const [levels, setLevels] = useState<TierLevel[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [perks, setPerks] = useState("");
  const [colour, setColour] = useState(LEVEL_COLOURS[0]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("membership_tiers")
      .select("id,name,spend_threshold_pence,perks,colour,sort_order")
      .eq("business_id", business.id)
      .order("spend_threshold_pence");
    if (error) return showAlert("Could not load levels", LOAD_HELP);
    setLevels((data || []) as TierLevel[]);
  }, [business.id]);
  useEffect(() => {
    void load();
  }, [load]);

  function resetForm() {
    setEditingId(null);
    setName("");
    setAmount("");
    setPerks("");
    setColour(LEVEL_COLOURS[0]);
  }
  function startEdit(level: TierLevel) {
    setEditingId(level.id);
    setName(level.name);
    setAmount(String(level.spend_threshold_pence / 100));
    setPerks((level.perks ?? []).join("\n"));
    setColour(level.colour ?? LEVEL_COLOURS[0]);
  }
  async function save() {
    const draftOf = (level: { name: string; spend_threshold_pence?: number; perks?: string[] | null; colour?: string | null }) => ({
      name: level.name,
      amount: String((level.spend_threshold_pence ?? 0) / 100),
      perks: (level.perks ?? []).join("\n"),
      colour: level.colour ?? "",
    });
    // Check the whole ladder the way the database will, with this edit in place.
    const ladder = levels.map((level) =>
      level.id === editingId ? { name, amount, perks, colour } : draftOf(level),
    );
    if (!editingId) ladder.push({ name, amount, perks, colour });
    const result = buildShopArgs("tiers", { pointsPerPound: "1", rewards: [], tiers: ladder });
    if (!result.ok) return showAlert("Check the level", result.message);
    const index = editingId ? levels.findIndex((level) => level.id === editingId) : ladder.length - 1;
    const row = result.args._tiers[index];
    setBusy(true);
    const { error } = editingId
      ? await supabase.from("membership_tiers").update(row).eq("id", editingId)
      : await supabase.from("membership_tiers").insert({ business_id: business.id, ...row, sort_order: levels.length });
    setBusy(false);
    if (error) return showAlert("Could not save the level", SAVE_HELP);
    resetForm();
    void load();
  }
  function remove(level: TierLevel) {
    showAlert("Delete this level?", `${level.name} will be removed. Customers’ levels are worked out again from their spending.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const { error } = await supabase.from("membership_tiers").delete().eq("id", level.id);
          if (error) showAlert("Could not delete the level", SAVE_HELP);
          else void load();
        },
      },
    ]);
  }

  return (
    <>
      <Section>
        <View style={styles.iconHeading}>
          <Gift size={20} color={schemeColor('#2B3A67', 'fg')} />
          <Text style={styles.cardTitle}>Membership levels</Text>
        </View>
        <Text style={styles.muted}>
          Customers move up when they have spent this much with you in the last 12 months. Up to 8 levels; one perk per line, up to 6.
        </Text>
      </Section>
      {levels.map((level) => (
        <Pressable key={level.id} onPress={() => startEdit(level)} accessibilityLabel={`Edit ${level.name}`} style={styles.listCard}>
          <View style={[styles.listIcon, { backgroundColor: level.colour ?? LEVEL_COLOURS[0] }]} />
          <View style={{ flex: 1 }}>
            <Text style={styles.listTitle}>{level.name}</Text>
            <Text style={styles.muted}>
              {`Spend ${pounds(level.spend_threshold_pence)} in a year`}
              {level.perks?.length ? ` · ${level.perks.join(", ")}` : ""}
            </Text>
          </View>
          <Pressable accessibilityLabel={`Delete ${level.name}`} onPress={() => remove(level)} style={styles.iconButton}>
            <Trash2 size={18} color={schemeColor("#B4433A", 'fg')} />
          </Pressable>
        </Pressable>
      ))}
      <Section>
        <Text style={styles.cardTitle}>{editingId ? "Edit level" : levels.length >= 8 ? "Eight levels is the most" : "Add a level"}</Text>
        {levels.length < 8 || editingId ? (
          <>
            <Field value={name} onChangeText={setName} placeholder="Level name, e.g. Gold" />
            <Field
              value={amount}
              onChangeText={(value) => setAmount(value.replace(/[^0-9.]/g, ""))}
              placeholder={`Spend in a year to reach it, in ${currencySymbol()}, e.g. ${scaledLimit(500) / 100}`}
              keyboardType="decimal-pad"
            />
            <Field value={perks} onChangeText={setPerks} placeholder={"Perks, one per line\nFree gift wrapping"} multiline />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
              {LEVEL_COLOURS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setColour(c)}
                  accessibilityLabel={`Colour ${c}`}
                  style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c, borderWidth: 3, borderColor: c === colour ? schemeColor("#000000", 'border') : "transparent" }}
                />
              ))}
            </View>
            <PrimaryButton label={editingId ? "Save level" : "Add level"} onPress={() => void save()} busy={busy} />
            {editingId ? <PrimaryButton label="Cancel" onPress={resetForm} secondary /> : null}
          </>
        ) : null}
      </Section>
    </>
  );
}

function PointsRateSection({
  business,
  onBusinessChanged,
}: {
  business: NativeBusiness;
  onBusinessChanged: () => Promise<void>;
}) {
  const [rate, setRate] = useState(String(business.loyalty_config?.points_per_pound ?? 1));
  const [busy, setBusy] = useState(false);
  async function save() {
    const value = parseAmount(rate);
    if (value === null || !Number.isInteger(value) || value < 1 || value > 1000) {
      return showAlert("Check the rate", "Points per £1 must be a whole number from 1 to 1000.");
    }
    setBusy(true);
    const { error } = await supabase
      .from("businesses")
      .update({ loyalty_config: { ...(business.loyalty_config || {}), points_per_pound: value } })
      .eq("id", business.id);
    setBusy(false);
    if (error) return showAlert("Could not save the rate", SAVE_HELP);
    await onBusinessChanged();
    showAlert("Points rate saved", `Customers now earn ${value} point${value === 1 ? "" : "s"} per £1. A refund takes back the points that purchase earned.`);
  }
  return (
    <Section>
      <Text style={styles.cardTitle}>Points rate</Text>
      <Field value={rate} onChangeText={(value) => setRate(value.replace(/[^0-9]/g, ""))} placeholder="Points earned per £1, e.g. 1" keyboardType="number-pad" />
      <PrimaryButton label="Save points rate" onPress={() => void save()} busy={busy} />
    </Section>
  );
}

// Birthday reward: on the member's first visit in their birthday month, once a year,
// the shop gives either bonus stamps/points (businesses.birthday_bonus) or a free item
// the owner names (businesses.birthday_reward_item, added to the member's rewards until
// the end of that month). Shops never see the date. Hidden until the database has the column.
function BirthdayRewardSection({
  business,
  unit,
  canBonus,
  onBusinessChanged,
}: {
  business: NativeBusiness;
  unit: string;
  canBonus: boolean;
  onBusinessChanged: () => Promise<void>;
}) {
  const savedBonus = business.birthday_bonus ?? null;
  const savedItem = business.birthday_reward_item ?? null;
  const hasItemColumn = "birthday_reward_item" in business;
  const savedOn = savedBonus !== null || savedItem !== null;
  const [on, setOn] = useState(savedOn);
  const [mode, setMode] = useState<"bonus" | "item">(savedItem !== null || !canBonus ? "item" : "bonus");
  const [amount, setAmount] = useState(String(savedBonus ?? 2));
  const [item, setItem] = useState(savedItem ?? "");
  const [busy, setBusy] = useState(false);
  const max = unit === "points" ? 1000 : 10;
  useEffect(() => {
    setOn(savedOn);
    setMode(savedItem !== null || !canBonus ? "item" : "bonus");
    setAmount(String(savedBonus ?? (unit === "points" ? 50 : 2)));
    setItem(savedItem ?? "");
  }, [savedBonus, savedItem, savedOn, canBonus, unit]);
  if (!("birthday_bonus" in business)) return null;
  // A shop that can only give a free item needs the free-item column to do anything.
  if (!canBonus && !hasItemColumn) return null;
  const itemMode = mode === "item" && hasItemColumn;

  async function save(nextOn: boolean) {
    const value = Number(amount);
    const name = item.trim();
    if (nextOn && itemMode && (name.length < 2 || name.length > 40)) {
      return showAlert("Check the reward", "Name the free item in 2 to 40 characters, for example Free coffee.");
    }
    if (nextOn && !itemMode && (!Number.isInteger(value) || value < 1 || value > max)) {
      return showAlert("Check the amount", `Enter a whole number of ${unit} from 1 to ${max}.`);
    }
    setBusy(true);
    const patch: Record<string, number | string | null> = {
      birthday_bonus: nextOn && !itemMode ? value : null,
    };
    if (hasItemColumn) patch.birthday_reward_item = nextOn && itemMode ? name : null;
    const { error } = await supabase.from("businesses").update(patch).eq("id", business.id);
    setBusy(false);
    if (error) {
      setOn(savedOn);
      return showAlert("Could not save", SAVE_HELP);
    }
    await onBusinessChanged();
    showAlert(
      nextOn ? "Birthday reward on" : "Birthday reward off",
      !nextOn
        ? "Customers will no longer get a birthday reward here."
        : itemMode
          ? `Customers who have added their birthday get "${name}" on their first visit in their birthday month, once a year. It appears in their rewards until the end of the month, and your staff see it on the scan.`
          : `Customers who have added their birthday get ${value} bonus ${value === 1 ? unit.replace(/s$/, "") : unit} on their first visit in their birthday month, once a year. Your staff see it on the scan.`,
    );
  }

  return (
    <View style={[styles.section, { backgroundColor: schemeColor("#FBE7BF", "bg") }]}>
      <View style={[styles.iconHeading, { justifyContent: "space-between" }]}>
        <View style={[styles.iconHeading, { flex: 1, marginBottom: 0 }]}>
          <Cake size={20} color={schemeColor("#5C3B00", "fg")} />
          <Text style={styles.cardTitle}>Birthday reward</Text>
        </View>
        <AppSwitch
          value={on}
          disabled={busy}
          accessibilityLabel="Birthday reward"
          onValueChange={(next) => {
            setOn(next);
            // A free item still needs its name: show the box instead of failing the save.
            if (!next || !itemMode || item.trim().length >= 2) void save(next);
          }}
        />
      </View>
      <Text style={styles.muted}>
        A treat on a customer’s first visit in their birthday month, once a year. You never see their birthday; it’s added automatically when they visit.
      </Text>
      {on ? (
        <View style={{ marginTop: 12 }}>
          {canBonus && hasItemColumn ? (
            <View style={[styles.segment, { marginBottom: 12 }]}>
              {(["bonus", "item"] as const).map((value) => (
                <Pressable
                  key={value}
                  onPress={() => setMode(value)}
                  style={[styles.segmentItem, mode === value && styles.segmentActive]}
                >
                  <Text style={[styles.segmentText, mode === value && styles.segmentTextActive]}>
                    {value === "bonus" ? `Bonus ${unit}` : "Free item"}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {itemMode ? (
            <Field
              label="Free item"
              value={item}
              onChangeText={setItem}
              placeholder="e.g. Free coffee"
            />
          ) : (
            <Field
              label={`Bonus ${unit}`}
              value={amount}
              onChangeText={(value) => setAmount(value.replace(/[^0-9]/g, ""))}
              placeholder={unit === "points" ? "e.g. 50" : "e.g. 2"}
              keyboardType="number-pad"
            />
          )}
          <PrimaryButton label="Save birthday reward" onPress={() => void save(true)} busy={busy} />
        </View>
      ) : null}
    </View>
  );
}

function PermissionToggle({
  label,
  value,
  onPress,
}: {
  label: string;
  value: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.permissionRow}>
      <Text style={styles.permissionLabel}>{label}</Text>
      <View style={[styles.toggle, value && styles.toggleOn]}>
        <View style={[styles.toggleKnob, value && styles.toggleKnobOn]} />
      </View>
    </Pressable>
  );
}

function StaffPage({ business, onBack, preview = false }: PageProps) {
  const [items, setItems] = useState<StaffMember[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [permissions, setPermissions] = useState({
    can_scan_stamps: true,
    can_redeem_rewards: true,
    can_respond_reviews: false,
  });
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (preview) {
      setItems([
        {
          id: "preview-staff",
          name: "Jamie Taylor",
          invited_email: "jamie@example.com",
          status: "active",
          can_scan_stamps: true,
          can_redeem_rewards: true,
          can_respond_reviews: false,
        },
      ]);
      return;
    }
    const { data, error } = await supabase
      .from("staff_members")
      .select("*")
      .eq("business_id", business.id)
      .order("created_at", { ascending: false });
    if (error) return showAlert("Could not load staff", LOAD_HELP);
    setItems((data || []) as StaffMember[]);
  }, [business.id, preview]);
  useEffect(() => {
    void load();
  }, [load]);
  async function invite() {
    if (!name.trim() || !email.trim() || password.length < 8)
      return showAlert(
        "Check the details",
        "Add a name, email and temporary password of at least 8 characters.",
      );
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke(
        "create-staff-account",
        {
          body: {
            business_id: business.id,
            email: email.trim(),
            name: name.trim(),
            password,
            permissions,
          },
        },
      );
      if (error) throw error;
      const result = data as { error?: string };
      if (result.error) throw friendlyError(result.error);
      setName("");
      setEmail("");
      setPassword("");
      await load();
      showAlert(
        "Staff access ready",
        "They can now sign in to the business app.",
      );
    } catch (error) {
      showAlert(
        "Could not create staff access",
        plainError(error, "Please check your connection and try again."),
      );
    } finally {
      setBusy(false);
    }
  }
  async function updatePermission(
    item: StaffMember,
    key: "can_scan_stamps" | "can_redeem_rewards" | "can_respond_reviews",
  ) {
    const { error } = await supabase
      .from("staff_members")
      .update({ [key]: !item[key] })
      .eq("id", item.id);
    if (error) showAlert("Could not update permission", SAVE_HELP);
    else void load();
  }
  async function changeStatus(item: StaffMember) {
    const status = item.status === "revoked" ? "active" : "revoked";
    const { error } = await supabase
      .from("staff_members")
      .update({ status })
      .eq("id", item.id);
    if (error) showAlert("Could not update staff access", SAVE_HELP);
    else void load();
  }
  return (
    <View>
      <PageHeader
        title="Staff & permissions"
        onBack={onBack}
      />
      <Section>
        <View style={styles.iconHeading}>
          <UserPlus size={20} color={schemeColor('#2B3A67', 'fg')} />
          <Text style={styles.cardTitle}>Add a staff member</Text>
        </View>
        <Field value={name} onChangeText={setName} placeholder="Full name" />
        <Field
          value={email}
          onChangeText={setEmail}
          placeholder="Email address"
          keyboardType="email-address"
        />
        <Field
          value={password}
          onChangeText={setPassword}
          placeholder="Temporary password"
          secureTextEntry
        />
        <PermissionToggle
          label="Scan and award progress"
          value={permissions.can_scan_stamps}
          onPress={() =>
            setPermissions((current) => ({
              ...current,
              can_scan_stamps: !current.can_scan_stamps,
            }))
          }
        />
        <PermissionToggle
          label="Redeem rewards"
          value={permissions.can_redeem_rewards}
          onPress={() =>
            setPermissions((current) => ({
              ...current,
              can_redeem_rewards: !current.can_redeem_rewards,
            }))
          }
        />
        <PermissionToggle
          label="Respond to reviews"
          value={permissions.can_respond_reviews}
          onPress={() =>
            setPermissions((current) => ({
              ...current,
              can_respond_reviews: !current.can_respond_reviews,
            }))
          }
        />
        <PrimaryButton
          label="Create staff access"
          onPress={invite}
          busy={busy}
        />
      </Section>
      <Text style={styles.sectionTitle}>Team members</Text>
      {items.length ? (
        items.map((item) => (
          <Section key={item.id}>
            <View style={styles.staffHeading}>
              <View style={styles.listIcon}>
                <ShieldCheck size={19} color={schemeColor('#2B3A67', 'fg')} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.listTitle}>{item.name}</Text>
                <Text style={styles.muted}>{item.invited_email}</Text>
              </View>
              <Text
                style={[
                  styles.status,
                  item.status === "revoked" && styles.statusRevoked,
                ]}
              >
                {item.status.toUpperCase()}
              </Text>
            </View>
            <PermissionToggle
              label="Scan and award"
              value={item.can_scan_stamps}
              onPress={() => updatePermission(item, "can_scan_stamps")}
            />
            <PermissionToggle
              label="Redeem rewards"
              value={item.can_redeem_rewards}
              onPress={() => updatePermission(item, "can_redeem_rewards")}
            />
            <PermissionToggle
              label="Respond to reviews"
              value={item.can_respond_reviews}
              onPress={() => updatePermission(item, "can_respond_reviews")}
            />
            <PrimaryButton
              label={
                item.status === "revoked" ? "Restore access" : "Revoke access"
              }
              onPress={() => changeStatus(item)}
              secondary={item.status === "revoked"}
              danger={item.status !== "revoked"}
            />
          </Section>
        ))
      ) : (
        <Text style={styles.empty}>No staff members yet.</Text>
      )}
    </View>
  );
}

function ReviewAiSettingsCard({ businessId }: { businessId: string }) {
  const [settings, setSettings] = useState<ReviewAiSettings>(DEFAULT_REVIEW_AI);
  const [saved, setSaved] = useState<ReviewAiSettings>(DEFAULT_REVIEW_AI);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void supabase
      .from("business_review_ai_settings")
      .select("enabled,auto_post_positive,sign_off")
      .eq("business_id", businessId)
      .maybeSingle()
      .then(({ data }) => {
        const value = (data as ReviewAiSettings | null) ?? DEFAULT_REVIEW_AI;
        setSettings(value);
        setSaved(value);
      });
  }, [businessId]);
  const changed = JSON.stringify(settings) !== JSON.stringify(saved);
  async function save() {
    setBusy(true);
    const { error } = await supabase.rpc("set_review_ai_settings", {
      _business_id: businessId,
      _enabled: settings.enabled,
      _auto_post_positive: settings.auto_post_positive,
      _sign_off: settings.sign_off?.trim() || null,
    });
    setBusy(false);
    if (error) return showAlert("Could not save", error.code === "42501" ? "Only the shop owner can change AI replies." : SAVE_HELP);
    setSaved(settings);
  }
  const Toggle = ({ value, onChange, title, detail, disabled = false }: { value: boolean; onChange: (value: boolean) => void; title: string; detail: string; disabled?: boolean }) => (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: value, disabled }} disabled={disabled} onPress={() => onChange(!value)} style={[styles.aiToggleRow, disabled && styles.disabled]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.listTitle}>{title}</Text>
        <Text style={styles.date}>{detail}</Text>
      </View>
      <View style={[styles.aiSwitch, value && styles.aiSwitchOn]}><View style={[styles.aiKnob, value && styles.aiKnobOn]} /></View>
    </Pressable>
  );
  return (
    <View style={styles.aiCard}>
      <View style={styles.aiCardHeading}>
        <Sparkles size={20} color={schemeColor('#2B3A67', 'fg')} />
        <Text style={styles.aiCardTitle}>AI replies</Text>
      </View>
      <Text style={styles.body}>Every review gets a thoughtful reply written from your shop’s details.</Text>
      <Toggle value={settings.enabled} onChange={(enabled) => setSettings({ ...settings, enabled })} title="Write replies with AI" detail="Drafts a reply as soon as a customer reviews you." />
      <Toggle value={settings.auto_post_positive} disabled={!settings.enabled} onChange={(auto_post_positive) => setSettings({ ...settings, auto_post_positive })} title="Post 4★ and 5★ replies automatically" detail="1-3★ replies always wait for you to check." />
      <Field value={settings.sign_off ?? ""} onChangeText={(sign_off) => setSettings({ ...settings, sign_off })} placeholder="Sign-off (optional), e.g. Sam and the team" />
      {changed ? <PrimaryButton label="Save AI settings" onPress={() => void save()} busy={busy} /> : null}
    </View>
  );
}

function ReviewsPage({ business, onBack, preview = false }: PageProps) {
  const [reviews, setReviews] = useState<CustomerReview[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [aiDrafts, setAiDrafts] = useState<Record<string, ReviewDraft>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [writingId, setWritingId] = useState<string | null>(null);
  // Reviews whose reply box the owner has typed in since it was last saved.
  // Background refreshes never overwrite these.
  const edited = useRef(new Set<string>());

  const load = useCallback(async () => {
    if (preview) return;
    const [{ data, error }, { data: draftRows }] = await Promise.all([
      supabase
        .from("reviews")
        .select("id,user_id,rating,body,created_at,reply:review_replies(id,body,ai_generated,created_at)")
        .eq("business_id", business.id)
        .order("created_at", { ascending: false }),
      supabase.from("review_reply_drafts").select("review_id,status,body,updated_at").eq("business_id", business.id),
    ]);
    if (error) {
      showAlert("Could not load reviews", LOAD_HELP);
      return;
    }
    const items = (data || []) as CustomerReview[];
    const byReview = Object.fromEntries(((draftRows || []) as ReviewDraft[]).map((draft) => [draft.review_id, draft]));
    setReviews(items);
    setAiDrafts(byReview);
    setDrafts((current) => mergeReplyInputs(current, items, byReview, edited.current));
  }, [business.id, preview]);

  // A reply that is still being written usually lands within a few seconds.
  const waiting = Object.values(aiDrafts).some((draft) => draft.status === "generating" && Date.now() - new Date(draft.updated_at).getTime() < 120_000);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => void load(), 4000);
    return () => clearTimeout(timer);
  }, [waiting, aiDrafts, load]);

  async function writeWithAi(review: CustomerReview) {
    setWritingId(review.id);
    const { data, error } = await supabase.functions.invoke("ai-review-reply", { body: { review_id: review.id, mode: "draft" } });
    setWritingId(null);
    if (error || typeof data?.body !== "string") {
      const detail = error && "context" in error ? await (error.context as Response).json().catch(() => null) : null;
      showAlert("AI reply", typeof detail?.error === "string" ? detail.error : "The AI couldn’t write a reply. Please try again.");
      return;
    }
    edited.current.delete(review.id);
    setDrafts((current) => ({ ...current, [review.id]: data.body }));
    setAiDrafts((current) => ({ ...current, [review.id]: { review_id: review.id, status: "ready", body: data.body, updated_at: new Date().toISOString() } }));
  }

  async function dismiss(review: CustomerReview) {
    const { error } = await supabase.rpc("dismiss_review_reply_draft", { _review_id: review.id });
    if (error) return showAlert("Could not dismiss", SAVE_HELP);
    edited.current.delete(review.id);
    await load();
  }

  useEffect(() => {
    if (preview) {
      setReviews([{ id: "preview-review", user_id: "customer", rating: 5, body: "Lovely service and a great reward programme.", created_at: new Date().toISOString() }]);
      return;
    }
    void load();
  }, [load, preview]);

  async function saveReply(review: CustomerReview) {
    const body = (drafts[review.id] || "").trim();
    if (!body) {
      showAlert("Write a reply first", "Add a short response before saving.");
      return;
    }
    setBusyId(review.id);
    try {
      // The database keeps the "written by AI" label only for an unchanged draft.
      const { error } = await supabase.rpc("post_review_reply_draft", { _review_id: review.id, _body: body });
      if (error) throw error;
      edited.current.delete(review.id);
      await load();
    } catch (error) {
      const denied = typeof error === "object" && error !== null && "code" in error && error.code === "42501";
      showAlert("Could not save reply", denied ? "You can only change replies you wrote." : plainError(error, SAVE_HELP));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <View>
      <PageHeader title="Reviews" onBack={onBack} />
      <Text style={styles.body}>Read customer feedback and reply from your shop.</Text>
      {preview ? null : <ReviewAiSettingsCard businessId={business.id} />}
      {reviews.length ? reviews.map((review) => {
        const reply = review.reply?.[0];
        const aiDraft = aiDrafts[review.id];
        const suggestion = !reply && aiDraft?.status === "ready" ? aiDraft.body : null;
        const generating = !reply && aiDraft?.status === "generating" && Date.now() - new Date(aiDraft.updated_at).getTime() < 120_000;
        return (
          <Section key={review.id}>
            <View style={styles.requestHeading}>
              <View>
                <Text style={styles.listTitle}>Customer review</Text>
                <Text style={styles.date}>{new Date(review.created_at).toLocaleDateString()}</Text>
              </View>
              <View style={styles.reviewRating}><Star size={16} fill={schemeColor('#2B3A67', 'bg')} color={schemeColor('#2B3A67', 'fg')} /><Text style={styles.reviewRatingText}>{review.rating}/5</Text></View>
            </View>
            <Text style={styles.body}>{review.body || "No written comment."}</Text>
            <View style={styles.aiReplyHeading}>
              <Text style={styles.replyTitle}>{reply ? "Your reply" : "Reply from your shop"}</Text>
              {reply?.ai_generated ? <View style={styles.aiChip}><Sparkles size={12} color={schemeColor('#2B3A67', 'fg')} /><Text style={styles.aiChipText}>Written by AI</Text></View> : null}
            </View>
            {suggestion && drafts[review.id] === suggestion ? (
              <View style={styles.aiNote}><Sparkles size={15} color={schemeColor('#2B3A67', 'fg')} /><Text style={styles.aiNoteText}>AI suggested this reply. Check it, edit it if you like, then post it.</Text></View>
            ) : null}
            {generating ? (
              <View style={styles.aiNote}><WhirlSpinner size={20} /><Text style={styles.aiNoteText}>AI is writing a reply…</Text></View>
            ) : null}
            <Field value={drafts[review.id] || ""} onChangeText={(value) => { edited.current.add(review.id); setDrafts((current) => ({ ...current, [review.id]: value })); }} placeholder="Thank them for their feedback…" multiline />
            <PrimaryButton label={reply ? "Update reply" : "Post reply"} onPress={() => void saveReply(review)} busy={busyId === review.id} />
            <PrimaryButton label={writingId === review.id ? "Writing…" : suggestion || aiDraft?.body ? "Rewrite with AI" : "Write with AI"} onPress={() => void writeWithAi(review)} busy={writingId === review.id} secondary />
            {suggestion ? <PrimaryButton label="Dismiss AI suggestion" onPress={() => void dismiss(review)} secondary /> : null}
          </Section>
        );
      }) : <Section><Text style={styles.empty}>No customer reviews yet.</Text></Section>}
    </View>
  );
}

function SupportPage({ business, userId, onBack, preview = false }: PageProps) {
  const [items, setItems] = useState<SupportRequest[]>([]);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [priority, setPriority] = useState<"low" | "normal" | "high">("normal");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (preview) {
      setItems([
        {
          id: "preview-support",
          subject: "Poster printing question",
          body: "Can you help me choose the best poster size?",
          priority: "normal",
          status: "resolved",
          admin_response:
            "A4 works best beside the till. You can print it directly from Growth tools.",
          created_at: new Date().toISOString(),
        },
      ]);
      return;
    }
    const { data, error } = await supabase
      .from("support_requests")
      .select("*")
      .eq("business_id", business.id)
      .order("created_at", { ascending: false });
    if (error) return showAlert("Could not load support", LOAD_HELP);
    setItems((data || []) as SupportRequest[]);
  }, [business.id, preview]);
  useEffect(() => {
    void load();
  }, [load]);
  async function submit() {
    if (!subject.trim() || !body.trim())
      return showAlert(
        "Add some detail",
        "Enter a subject and explain what you need help with.",
      );
    setBusy(true);
    const { error } = await supabase.from("support_requests").insert({
      business_id: business.id,
      user_id: userId,
      subject: subject.trim(),
      body: body.trim(),
      priority,
    });
    setBusy(false);
    if (error) return showAlert("Could not send request", SAVE_HELP);
    setSubject("");
    setBody("");
    await load();
    showAlert(
      "Request sent",
      "The Loyalty Loop team can now see it in the access panel.",
    );
  }
  return (
    <View>
      <PageHeader
        title="Help & support"
        onBack={onBack}
      />
      <Section>
        <View style={styles.iconHeading}>
          <LifeBuoy size={20} color={schemeColor('#2B3A67', 'fg')} />
          <Text style={styles.cardTitle}>New support request</Text>
        </View>
        <Field
          value={subject}
          onChangeText={setSubject}
          placeholder="What do you need help with?"
        />
        <View style={styles.segment}>
          {(["low", "normal", "high"] as const).map((value) => (
            <Pressable
              key={value}
              onPress={() => setPriority(value)}
              style={[
                styles.segmentItem,
                priority === value && styles.segmentActive,
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  priority === value && styles.segmentTextActive,
                ]}
              >
                {value}
              </Text>
            </Pressable>
          ))}
        </View>
        <Field
          value={body}
          onChangeText={setBody}
          placeholder="Give us as much detail as you can…"
          multiline
        />
        <PrimaryButton label="Send request" onPress={submit} busy={busy} />
      </Section>
      <Text style={styles.sectionTitle}>Your requests</Text>
      {items.length ? (
        items.map((item) => (
          <View key={item.id} style={styles.listCard}>
            <View style={{ flex: 1 }}>
              <View style={styles.requestHeading}>
                <Text style={styles.listTitle}>{item.subject}</Text>
                <Text
                  style={[
                    styles.status,
                    item.status === "resolved" && styles.statusResolved,
                  ]}
                >
                  {item.status.toUpperCase()}
                </Text>
              </View>
              <Text style={styles.body}>{item.body}</Text>
              {item.admin_response ? (
                <View style={styles.reply}>
                  <Text style={styles.replyTitle}>Loyalty Loop reply</Text>
                  <Text style={styles.body}>{item.admin_response}</Text>
                </View>
              ) : null}
              <Text style={styles.date}>
                {new Date(item.created_at).toLocaleDateString()}
              </Text>
            </View>
          </View>
        ))
      ) : (
        <Text style={styles.empty}>No support requests yet.</Text>
      )}
    </View>
  );
}

function TutorialPage({ business, onBack, onNavigate }: PageProps) {
  const programme = programmeIdFor(business);
  const items: Array<{ kind: ExplainerKind; title: string }> = [
    { kind: "join", title: "1. A customer joins" },
    { kind: "scan", title: "2. You scan at the till" },
    { kind: programme, title: `3. ${PROGRAMMES[programme].name}` },
  ];
  return (
    <View>
      <PageHeader title="How it works" eyebrow="In 3 steps" onBack={onBack} />
      {items.map(({ kind, title }) => (
        <Section key={kind}>
          <Text style={styles.cardTitle}>{title}</Text>
          <View style={{ marginTop: 12 }}>
            <Explainer kind={kind} />
          </View>
        </Section>
      ))}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open your QR poster"
        onPress={() => onNavigate("poster")}
        style={({ pressed }) => [styles.tutorialAction, pressed && styles.pressed]}
      >
        <Text style={styles.tutorialActionText}>Open your QR poster</Text>
        <ChevronRight size={17} color={schemeColor('#1A2138', 'fg')} />
      </Pressable>
    </View>
  );
}

type VerifyRoute = "company" | "vat" | "sole_trader";
const VERIFY_ROUTES: { id: VerifyRoute; title: string; hint: string; label: string }[] = [
  { id: "company", title: "Limited company", hint: "Certificate of incorporation, or a Companies House letter with your company number.", label: "Company document" },
  { id: "vat", title: "VAT registered", hint: "VAT certificate, or an HMRC letter with your VAT number.", label: "VAT document" },
  { id: "sole_trader", title: "Sole trader or partnership", hint: "A business rates bill, business bank letter, premises licence or food registration letter from the last 12 months, with your shop's name and address.", label: "Proof of business address" },
];
const VERIFY_MIME = ["image/png", "image/jpeg", "image/webp"];

function VerifyPage({ business, userId, onBack, onBusinessChanged, preview = false }: PageProps) {
  const [route, setRoute] = useState<VerifyRoute | null>(null);
  const [postcode, setPostcode] = useState(business.postcode ?? "");
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [latest, setLatest] = useState<{ decision: string; owner_message: string | null; human_review_requested_at: string | null; human_review_resolved_at: string | null } | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [asking, setAsking] = useState(false);
  const status = business.verification_status ?? "unverified";
  const hidden = business.approval_status === "pending";
  const canSubmit = status === "unverified" || status === "rejected";
  const chosen = VERIFY_ROUTES.find((r) => r.id === route);

  const loadLatest = useCallback(async () => {
    const { data } = await supabase.rpc("my_business_verification", { _business_id: business.id });
    const row = (data as NonNullable<typeof latest>[] | null)?.[0] ?? null;
    setLatest(row);
    if (row?.owner_message && status === "rejected") setMessage(row.owner_message);
  }, [business.id, status]);

  useEffect(() => {
    if (preview || status === "verified" || status === "unverified") return;
    void loadLatest();
  }, [loadLatest, preview, status]);

  // A person can check a rejected or undecided result that has not been sent for review yet.
  const canAskPerson = !preview && status !== "verified" && !!latest && latest.decision !== "approved" && !latest.human_review_requested_at && !busy;
  const personChecking = !!latest?.human_review_requested_at && !latest.human_review_resolved_at && status !== "verified";

  async function askPerson() {
    setAsking(true);
    try {
      const { error } = await supabase.rpc("request_human_verification_review", {
        _business_id: business.id,
        _note: reviewNote.trim() || null,
      });
      if (error) throw friendlyError(error.message);
      setReviewNote("");
      await loadLatest();
      showAlert("A person will check this", "We will look at your document. The outcome will show on this page.");
    } catch (e) {
      showAlert("Could not send your request", plainError(e, "Please check your connection and try again."));
    } finally {
      setAsking(false);
    }
  }

  async function pick(source: "camera" | "library") {
    if (preview) return showAlert("Preview mode", "On a signed-in phone, this lets you photograph your document.");
    const permission = source === "camera"
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      return showAlert(
        source === "camera" ? "Camera permission needed" : "Photos permission needed",
        source === "camera" ? "Allow camera access to photograph your document." : "Allow photo access to choose your document.",
      );
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.8 };
    const result = source === "camera"
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > 10 * 1024 * 1024) return showAlert("Photo is too large", "Choose a photo smaller than 10MB.");
    setPhoto(asset);
  }

  async function submit() {
    if (!chosen || !photo) return;
    if (!postcode.trim()) return showAlert("Add your postcode", "We compare it with the address on your document.");
    setBusy(true);
    try {
      const cleanPostcode = postcode.trim().toUpperCase();
      if (cleanPostcode !== (business.postcode ?? "")) {
        const { error } = await supabase.from("businesses").update({ postcode: cleanPostcode }).eq("id", business.id);
        if (error) throw error;
      }
      const mime = photo.mimeType && VERIFY_MIME.includes(photo.mimeType) ? photo.mimeType : "image/jpeg";
      const extension = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
      const path = `${userId}/${business.id}-${Date.now()}.${extension}`;
      const bytes = await fetch(photo.uri).then((response) => response.arrayBuffer());
      const { error: uploadError } = await supabase.storage
        .from("owner_verification_docs")
        .upload(path, bytes, { contentType: mime, upsert: false });
      if (uploadError) throw uploadError;
      const { error: submitError } = await supabase.rpc("submit_business_verification", {
        _business_id: business.id,
        _doc_path: path,
        _doc_label: chosen.label,
      });
      if (submitError) throw submitError;
      const { data, error } = await supabase.functions.invoke("verify-business", {
        body: { business_id: business.id, route: chosen.id },
      });
      if (error) {
        const context = (error as { context?: Response }).context;
        const body = context ? await context.json().catch(() => null) : null;
        throw friendlyError(body?.error ?? "We could not check your document. Please try again.");
      }
      const result = data as { decision: "approved" | "rejected" | "pending"; message: string };
      setPhoto(null);
      setMessage(result.message);
      await onBusinessChanged();
      showAlert(
        result.decision === "approved" ? "You're verified" : result.decision === "rejected" ? "We couldn't verify that" : "Document received",
        result.message,
      );
    } catch (e) {
      showAlert("Could not check your document", plainError(e, "Please check your connection and try again."));
    } finally {
      setBusy(false);
    }
  }

  const statusTitle = status === "verified" ? "Verified" : status === "pending" ? "Checking your document" : status === "rejected" ? "Not verified yet" : hidden ? "Verify to go live" : "Get the verified badge";
  const statusText =
    status === "verified" ? "Your business is verified."
      : status === "pending" ? message ?? "Thanks. We're checking your document and will let you know."
        : status === "rejected" ? message ?? "We couldn't verify that document. Try another one below."
          : hidden ? "Your shop is hidden from customers until it's verified. Most shops are checked within a few minutes."
            : "A verified badge shows customers your shop is a real, checked business.";

  return (
    <View>
      <PageHeader title="Verification" onBack={onBack} />
      <Section>
        <View style={styles.iconHeading}>
          <ShieldCheck size={20} color={status === "verified" ? schemeColor("#2F7D4F", 'fg') : schemeColor('#2B3A67', 'fg')} />
          <Text style={styles.cardTitle}>{statusTitle}</Text>
        </View>
        <Text style={styles.muted}>{statusText}</Text>
      </Section>

      {personChecking ? (
        <Section>
          <Text style={styles.cardTitle}>A person is checking this</Text>
          <Text style={styles.muted}>A person will look at your document, and the outcome will show on this page. You do not need to do anything else.</Text>
        </Section>
      ) : null}

      {canAskPerson ? (
        <Section>
          <Text style={styles.cardTitle}>Ask a person to check this</Text>
          <Text style={[styles.muted, { marginBottom: 8 }]}>Your document was checked automatically. If you think the result is wrong, a person can look at it instead. You can add a short note.</Text>
          <Field value={reviewNote} onChangeText={(t) => setReviewNote(t.slice(0, 500))} placeholder="Optional note, e.g. my shop trades under a different name" multiline />
          <PrimaryButton label="Ask a person to check this" secondary busy={asking} onPress={() => void askPerson()} />
        </Section>
      ) : null}

      {canSubmit ? (
        <Section>
          <Text style={styles.sectionTitle}>Which describes your business?</Text>
          {VERIFY_ROUTES.map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: route === r.id }}
              onPress={() => setRoute(r.id)}
              style={({ pressed }) => [verifyStyles.option, route === r.id && verifyStyles.optionActive, pressed && styles.pressed]}
            >
              <Text style={verifyStyles.optionTitle}>{r.title}</Text>
              <Text style={verifyStyles.optionHint}>{r.hint}</Text>
            </Pressable>
          ))}
          {chosen ? (
            <>
              <Text style={[styles.sectionTitle, { marginTop: 14 }]}>Your shop's postcode</Text>
              <Field value={postcode} onChangeText={setPostcode} placeholder="e.g. M4 1HN" />
              {photo ? (
                <Image source={{ uri: photo.uri }} style={verifyStyles.photo} resizeMode="contain" accessibilityLabel="Your document photo" />
              ) : null}
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <PrimaryButton label={photo ? "Retake" : "Take a photo"} secondary onPress={() => void pick("camera")} />
                </View>
                <View style={{ flex: 1 }}>
                  <PrimaryButton label="From photos" secondary onPress={() => void pick("library")} />
                </View>
              </View>
              {photo ? <PrimaryButton label="Check my document" busy={busy} onPress={() => void submit()} /> : null}
              <Text style={[styles.muted, { marginTop: 12, fontSize: 12 }]}>
                Business documents only, never a passport or driving licence. Show all four corners in good light. It's stored privately, read automatically by AI, and deleted 90 days after a decision. Have a PDF? Upload it on the website under Settings, Verification.
              </Text>
            </>
          ) : null}
        </Section>
      ) : null}
    </View>
  );
}

const verifyStyles = themed(() => StyleSheet.create({
  option: { borderWidth: 1.5, borderColor: schemeColor("#C9C3B8", 'border'), borderRadius: 16, padding: 14, marginBottom: 10, backgroundColor: schemeColor("#fff", 'bg') },
  optionActive: { borderColor: schemeColor('#2B3A67', 'border'), backgroundColor: schemeColor("#EEF0F8", 'bg') },
  optionTitle: { color: schemeColor('#1A2138', 'fg'), fontWeight: "900", fontSize: 15 },
  optionHint: { color: schemeColor('#000000', 'fg'), fontSize: 13, lineHeight: 18, marginTop: 3 },
  photo: { width: "100%", height: 220, borderRadius: 14, backgroundColor: schemeColor("#F1ECE3", 'bg'), marginBottom: 6 },
}));

// The shop's "scan to join" poster, in the app. Print/share opens a PDF made by
// the shop-poster edge function in the phone's own viewer (print + share
// sheet), so owners never have to go to the website for it.
const SITE = "https://www.the-loyalty-loop.com";
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
// Mirrors apps/web/src/lib/features.ts WHATSAPP_VISIBLE.
const WHATSAPP_VISIBLE = true;

// The shop's public join page. `src` says where the visitor came from (the website button
// "web", the poster QR "qr", a shared link "link"); the shop sees the website count.
// The old /dashboard/shop/<slug> address still works, so printed posters keep working.
export function cardJoinUrl(slug: string, src: "web" | "qr" | "link"): string {
  return `${SITE}/card/${slug}?src=${src}`;
}

export function posterJoinUrl(slug: string, whatsapp: boolean): string {
  return WHATSAPP_VISIBLE && whatsapp
    ? `${SITE}/whatsapp/start?shop=${encodeURIComponent(slug)}`
    : cardJoinUrl(slug, "qr");
}

function PosterPage({ business, onBack, onBusinessChanged, preview = false }: PageProps) {
  const [whatsapp, setWhatsapp] = useState(!!business.whatsapp_onboarding_enabled);
  const [busy, setBusy] = useState(false);
  const slug = business.slug ?? "";
  const brand = business.brand_color || "#062B6B";
  const joinUrl = slug ? posterJoinUrl(slug, whatsapp) : "";

  async function toggleWhatsapp(next: boolean) {
    if (preview) return setWhatsapp(next);
    setBusy(true);
    setWhatsapp(next);
    const { error } = await supabase.from("businesses").update({ whatsapp_onboarding_enabled: next }).eq("id", business.id);
    setBusy(false);
    if (error) {
      setWhatsapp(!next);
      return showAlert("Couldn’t change WhatsApp joining", "Please try again.");
    }
    void onBusinessChanged();
  }

  function printPoster() {
    if (!slug || !SUPABASE_URL) return showAlert("Poster not ready", "Your shop needs to be saved first. Please try again in a moment.");
    Linking.openURL(`${SUPABASE_URL}/functions/v1/shop-poster?slug=${encodeURIComponent(slug)}`).catch(() =>
      showAlert("Couldn’t open the poster", "Please try again."),
    );
  }

  return (
    <View>
      <PageHeader title="QR poster" eyebrow="Get customers joining" onBack={onBack} />
      <View style={[posterStyles.poster, { borderColor: brand }]}>
        <View style={[posterStyles.band, { backgroundColor: brand }]} />
        <Text style={posterStyles.platform}>The Loyalty Loop</Text>
        {business.logo_url ? (
          <Image source={{ uri: business.logo_url }} style={posterStyles.logo} resizeMode="contain" />
        ) : (
          <View style={[posterStyles.monogram, { backgroundColor: brand }]}>
            <Text style={posterStyles.monogramText}>{business.name.charAt(0).toUpperCase()}</Text>
          </View>
        )}
        <Text style={[posterStyles.kicker, { color: brand }]}>LOCAL LOYALTY REWARDS</Text>
        <Text style={posterStyles.name} numberOfLines={2} adjustsFontSizeToFit>{business.name}</Text>
        <Text style={posterStyles.sub}>{business.category ? `${business.category} · ` : ""}Collect rewards when you visit</Text>
        <View style={posterStyles.qr}>
          {joinUrl ? <QRCode value={joinUrl} size={190} ecl="H" /> : <WhirlSpinner size={28} />}
        </View>
        <Text style={posterStyles.scan}>{whatsapp ? "Scan to join with WhatsApp" : "Scan to join and start collecting"}</Text>
        <Text style={posterStyles.sub}>{whatsapp ? "No app download required · Start in WhatsApp" : "No app download required · Your rewards stay in one place"}</Text>
      </View>

      <PrimaryButton label="Print or share poster (PDF)" onPress={printPoster} />
      <Text style={[styles.muted, { marginTop: 8, textAlign: "center" }]}>Opens an A4 PDF. Use your phone’s share button to print it, save it or send it to a print shop.</Text>
      <View style={{ height: 10 }} />
      <PrimaryButton
        label="Share join link"
        secondary
        onPress={() => { if (slug) void Share.share({ message: `Join ${business.name} on The Loyalty Loop: ${cardJoinUrl(slug, "link")}` }); }}
      />

      {WHATSAPP_VISIBLE ? (
        <Section>
          <View style={posterStyles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Join on WhatsApp</Text>
              <Text style={[styles.muted, { marginTop: 6 }]}>
                Optional. Customers scan your poster, message us on WhatsApp and join your shop in a minute. They can then ask how close they are to a reward and get their card link right in WhatsApp.
              </Text>
            </View>
            <AppSwitch value={whatsapp} disabled={busy} onValueChange={(v) => void toggleWhatsapp(v)} trackColor={{ true: "#2E7D5B" }} />
          </View>
          <Text style={[styles.muted, { marginTop: 10, fontWeight: "700" }]}>
            {whatsapp ? "Your poster now opens WhatsApp to join this shop. Reprint it if you’ve already put one up." : "Your poster uses the standard Loyalty Loop join page."}
          </Text>
        </Section>
      ) : null}
    </View>
  );
}

// "Share link and button": the shop's join link and the code for a button on its own website.
// Copying uses the phone's share sheet (it has a Copy action), or press and hold the text.
function JoinLinkPage({ business, onBack }: PageProps) {
  const slug = business.slug ?? "";
  const [webJoins, setWebJoins] = useState<number | null>(null);
  const link = slug ? cardJoinUrl(slug, "link") : "";
  const imageHtml = slug
    ? `<a href="${cardJoinUrl(slug, "web")}" target="_blank" rel="noopener"><img src="${SITE}/embed/join-dark.svg" alt="Join our loyalty card" width="240" height="56"></a>`
    : "";
  const scriptHtml = slug ? `<script async src="${SITE}/embed/v1/join.js" data-shop="${slug}"></script>` : "";

  // Joins that came from the website button. Stays hidden until the database can count them.
  useEffect(() => {
    let live = true;
    void supabase
      .from("memberships")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id)
      .eq("join_source", "web")
      .then(({ count, error }) => { if (live) setWebJoins(error ? null : count ?? 0); });
    return () => { live = false; };
  }, [business.id]);

  function share(message: string) {
    void Share.share({ message }).catch(() => showAlert("Couldn’t open sharing", "Please try again."));
  }

  return (
    <View>
      <PageHeader title="Share link and button" eyebrow="Get customers joining online" onBack={onBack} />
      {webJoins !== null ? (
        <Section>
          <Text style={styles.cardTitle}>{webJoins} joined from your website</Text>
          <Text style={[styles.muted, { marginTop: 6 }]}>People who joined your card through the button on your own website.</Text>
        </Section>
      ) : null}
      <Section>
        <Text style={styles.cardTitle}>Your join link</Text>
        <Text style={[styles.muted, { marginTop: 6 }]}>Put it in your Instagram bio, a menu, an email or a message. Visitors create a free account and join your card.</Text>
        <Text selectable style={[styles.muted, { marginTop: 10, fontWeight: "700" }]}>{link || "Your shop needs to be saved first."}</Text>
        <View style={{ height: 12 }} />
        <PrimaryButton label="Share or copy link" onPress={() => { if (link) share(link); }} />
        <Text style={[styles.muted, { marginTop: 8, textAlign: "center" }]}>Choose Copy in the share sheet to copy it.</Text>
      </Section>
      <Section>
        <Text style={styles.cardTitle}>A button for your website</Text>
        <Text style={[styles.muted, { marginTop: 6 }]}>Send this to whoever looks after your website and ask them to paste it where the button should go. The image version works on any site builder. It only opens your join page and never sees your customers’ details.</Text>
        <Text selectable style={[styles.muted, { marginTop: 10 }]}>{imageHtml}</Text>
        <View style={{ height: 12 }} />
        <PrimaryButton label="Share button code" secondary onPress={() => { if (imageHtml) share(imageHtml); }} />
        <Text style={[styles.muted, { marginTop: 14 }]}>If your website allows scripts, you can use this one instead. It adds a button in the same style:</Text>
        <Text selectable style={[styles.muted, { marginTop: 8 }]}>{scriptHtml}</Text>
        <View style={{ height: 12 }} />
        <PrimaryButton label="Share script code" secondary onPress={() => { if (scriptHtml) share(scriptHtml); }} />
      </Section>
      <Text style={[styles.muted, { marginTop: 4, textAlign: "center" }]}>On a computer, Grow your shop on the website also shows a preview and a QR code to download.</Text>
    </View>
  );
}

// Delete one shop, or hand it to another Loyalty Loop account, from the app.
// Same server paths as the website: the delete-business edge function (checks
// ownership, removes files) and the transfer_owned_business_ownership RPC
// (checks the caller owns the shop and the new owner's account exists).
function ShopClosurePage({ business, onBack, onBusinessChanged, preview = false }: PageProps) {
  const [confirmName, setConfirmName] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [newOwnerEmail, setNewOwnerEmail] = useState("");
  const [transferring, setTransferring] = useState(false);
  const nameMatches = confirmName.trim() === business.name.trim();

  async function deleteShop() {
    if (!nameMatches) return;
    if (preview) return showAlert("Preview", "Deleting is turned off in the preview.");
    setDeleting(true);
    try {
      const { data, error } = await supabase.functions.invoke("delete-business", {
        body: { business_id: business.id, confirmation_name: confirmName.trim() },
      });
      if (error) {
        const context = (error as { context?: Response }).context;
        const detail = context ? await context.json().catch(() => null) : null;
        throw friendlyError(typeof detail?.error === "string" && detail.error.trim() ? detail.error : "Could not delete the shop. Please try again.");
      }
      if (data?.error) throw friendlyError(data.error);
      if (!data?.deleted) throw friendlyError("We couldn’t confirm the shop was deleted. Please check again in a moment.");
      showAlert("Shop deleted", `${business.name} and its data have been removed.`);
      onBack();
      await onBusinessChanged();
    } catch (e) {
      showAlert("Couldn’t delete the shop", plainError(e, "Please check your connection and try again."));
    } finally {
      setDeleting(false);
    }
  }

  async function transferShop() {
    const email = newOwnerEmail.trim();
    if (!email) return;
    if (preview) return showAlert("Preview", "Transferring is turned off in the preview.");
    setTransferring(true);
    const { error } = await supabase.rpc("transfer_owned_business_ownership", {
      _business_id: business.id,
      _new_owner_email: email,
    });
    setTransferring(false);
    if (error) return showAlert("Couldn’t transfer the shop", "Check the email is the new owner's account email, then try again.");
    showAlert("Shop transferred", `${business.name} now belongs to ${email}. It will disappear from your list.`);
    onBack();
    await onBusinessChanged();
  }

  return (
    <View>
      <PageHeader title="Delete or hand over" eyebrow={business.name} onBack={onBack} />
      <Section>
        <Text style={styles.cardTitle}>Hand this shop to someone else</Text>
        <Text style={[styles.muted, { marginTop: 6, marginBottom: 12 }]}>
          The new owner needs a Loyalty Loop account already. Enter the email they sign in with. Customers, cards and rewards move with the shop.
        </Text>
        <Field value={newOwnerEmail} onChangeText={setNewOwnerEmail} placeholder="New owner’s email" keyboardType="email-address" />
        <PrimaryButton label="Transfer shop" secondary busy={transferring} onPress={() => void transferShop()} />
      </Section>
      <Section>
        <Text style={[styles.cardTitle, { color: schemeColor("#B4433A", 'fg') }]}>Delete this shop permanently</Text>
        <Text style={[styles.muted, { marginTop: 6, marginBottom: 12 }]}>
          This removes the shop, its members’ loyalty activity, rewards, reviews and related data. It can’t be undone. To just hide it for a while, use Deactivate shop instead.
        </Text>
        <Text style={[styles.muted, { fontWeight: "800", marginBottom: 6 }]}>Type “{business.name}” to confirm</Text>
        <Field value={confirmName} onChangeText={setConfirmName} placeholder={business.name} />
        <PrimaryButton label={nameMatches ? "Delete shop permanently" : "Type the shop name to delete"} danger busy={deleting} onPress={() => void deleteShop()} />
      </Section>
    </View>
  );
}

function HelpPage({ onBack }: PageProps) {
  return (
    <View>
      <PageHeader title="Help & FAQ" onBack={onBack} />
      <HelpFaq />
    </View>
  );
}

const posterStyles = themed(() => StyleSheet.create({
  poster: { backgroundColor: schemeColor("#fff", 'bg'), borderWidth: 4, borderRadius: 18, overflow: "hidden", alignItems: "center", paddingBottom: 22, marginBottom: 18 },
  band: { alignSelf: "stretch", height: 14 },
  platform: { marginTop: 16, fontSize: 13, fontWeight: "800", color: schemeColor("#6B6F7A", 'fg') },
  logo: { width: 72, height: 72, marginTop: 14, borderRadius: 12 },
  monogram: { width: 72, height: 72, borderRadius: 36, marginTop: 14, alignItems: "center", justifyContent: "center" },
  monogramText: { color: schemeColor("#fff", 'fg'), fontSize: 32, fontWeight: "900" },
  kicker: { marginTop: 14, fontSize: 11, fontWeight: "900", letterSpacing: 1 },
  name: { marginTop: 6, paddingHorizontal: 16, fontSize: 26, fontWeight: "900", color: schemeColor('#1A2138', 'fg'), textAlign: "center" },
  sub: { marginTop: 4, paddingHorizontal: 16, fontSize: 13, color: schemeColor("#6B6F7A", 'fg'), textAlign: "center" },
  qr: { marginVertical: 18, padding: 10, backgroundColor: schemeColor("#fff", 'bg'), minHeight: 210, justifyContent: "center" },
  scan: { fontSize: 17, fontWeight: "900", color: schemeColor('#1A2138', 'fg'), textAlign: "center", paddingHorizontal: 16 },
  switchRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
}));

// Walk-past offer: shown to opted-in shoppers who walk past and have not joined
// yet (see supabase/migrations/20261105120000_walk_past_alerts.sql for the limits).
function WalkPastPage({ business, onBack, preview = false }: PageProps) {
  const [offer, setOffer] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [stats, setStats] = useState<{ alerted: number; joined: number } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (preview) return;
    supabase.from("businesses").select("nearby_offer").eq("id", business.id).maybeSingle()
      .then(({ data }) => {
        const current = (data as { nearby_offer?: string | null } | null)?.nearby_offer ?? null;
        setSaved(current);
        setOffer(current ?? "");
      });
    supabase.rpc("nearby_alert_stats", { _business_id: business.id })
      .then(({ data }) => { if (data) setStats(data as { alerted: number; joined: number }); });
  }, [business.id, preview]);
  async function save(next: string | null) {
    if (preview) return showAlert("Preview mode", "Sign in to your shop to set a walk-past offer.");
    const clean = next?.trim() || null;
    if (clean && (clean.length < 3 || clean.length > 80))
      return showAlert("Check your offer", "Keep it between 3 and 80 characters.");
    setBusy(true);
    const { error } = await supabase.rpc("set_nearby_offer", { _business_id: business.id, _offer: clean });
    setBusy(false);
    if (error) return showAlert("Could not save", "Please try again.");
    setSaved(clean);
    setOffer(clean ?? "");
    showAlert(clean ? "Walk-past offer on" : "Walk-past offer off",
      clean ? "Shoppers who opted in will see it when they walk past." : "Nobody will be alerted when they walk past.");
  }
  return (
    <View>
      <PageHeader title="Walk-past offer" eyebrow="Win new customers" onBack={onBack} />
      <Section>
        <Text style={styles.cardTitle}>{saved ? "Your offer is live" : "Turn it on with an offer"}</Text>
        <Text style={[styles.muted, { marginTop: 8, marginBottom: 14 }]}>
          Shoppers who have turned on walk-past alerts get one notification when they pass your shop
          while you're open. Only people who haven't joined your card yet, never more than once a month
          each.
        </Text>
        <Field value={offer} onChangeText={setOffer} placeholder="e.g. Half-price first coffee when you join" />
        <Text style={[styles.muted, { marginTop: 6, marginBottom: 14 }]}>{offer.trim().length}/80</Text>
        <PrimaryButton label={saved ? "Update offer" : "Turn on"} busy={busy} onPress={() => void save(offer)} />
        {saved ? <View style={{ marginTop: 10 }}><PrimaryButton label="Turn off" secondary busy={busy} onPress={() => void save(null)} /></View> : null}
      </Section>
      {stats ? (
        <Section>
          <Text style={styles.cardTitle}>Last 30 days</Text>
          <Text style={[styles.muted, { marginTop: 8 }]}>
            {stats.alerted} {stats.alerted === 1 ? "person" : "people"} alerted · {stats.joined} joined your card
          </Text>
        </Section>
      ) : null}
    </View>
  );
}

export function NativeOwnerPageView({
  page,
  ...props
}: PageProps & { page: NativeOwnerPage }) {
  const component = useMemo(
    () =>
      ({
        ai: AiAnalyticsPage,
        branding: BrandingPage,
        rewards: RewardsPage,
        reviews: ReviewsPage,
        staff: StaffPage,
        support: SupportPage,
        tutorial: TutorialPage,
        verify: VerifyPage,
        poster: PosterPage,
        joinlink: JoinLinkPage,
        help: HelpPage,
        closure: ShopClosurePage,
        walkpast: WalkPastPage,
        classes: ClassesPage,
      })[page],
    [page],
  );
  const Component = component;
  return <Component {...props} />;
}

const styles = themed(() => StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 22,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: schemeColor("#3A3A3A", 'border'),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: schemeColor('#FCFCFA', 'bg'),
  },
  eyebrow: {
    fontSize: 14,
    fontWeight: "700",
    color: schemeColor('#000000', 'fg'),
  },
  title: { fontSize: 36, lineHeight: 40, fontFamily: FONT_DISPLAY, color: schemeColor('#1A2138', 'fg'), letterSpacing: -1 },
  section: {
    backgroundColor: schemeColor('#FCFCFA', 'bg'),
    borderWidth: 1.5,
    borderColor: schemeColor("#3A3A3A", 'border'),
    borderRadius: 24,
    padding: 18,
    marginBottom: 16,
  },
  // Section labels sit under the big page title, in sentence case.
  sectionTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: schemeColor('#000000', 'fg'),
    marginTop: 6,
    marginBottom: 12,
  },
  cardTitle: { fontSize: 18, fontWeight: "900", color: schemeColor('#1A2138', 'fg'), flex: 1 },
  iconHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginBottom: 10,
  },
  tutorialRow: { flexDirection: "row", gap: 13, alignItems: "flex-start" },
  tutorialNumber: { width: 30, height: 30, borderRadius: 15, backgroundColor: schemeColor("#F7D9CB", 'bg'), alignItems: "center", justifyContent: "center" },
  tutorialNumberText: { color: schemeColor("#2B3A67", 'fg'), fontWeight: "900" },
  tutorialAction: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44, borderRadius: 13, backgroundColor: schemeColor('#F8EAD8', 'bg'), paddingHorizontal: 12, marginTop: 13 },
  tutorialActionText: { color: schemeColor('#1A2138', 'fg'), fontSize: 13, fontWeight: "900" },
  body: { color: schemeColor("#000000", 'fg'), lineHeight: 21, fontSize: 14 },
  muted: { color: schemeColor('#000000', 'fg'), lineHeight: 20, fontSize: 14 },
  primaryButton: {
    minHeight: 48,
    borderRadius: 999,
    // Sapphire marks what you can tap.
    backgroundColor: schemeColor('#2B3A67', 'bg'),
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    marginTop: 14,
    borderWidth: 1,
    borderColor: schemeColor("rgba(255,255,255,0.72)", 'border'),
    shadowColor: orange,
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  secondaryButton: {
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: schemeColor('#2B3A67', 'border'),
  },
  dangerButton: { backgroundColor: schemeColor("#B4433A", 'bg') },
  primaryButtonText: { color: schemeColor("#fff", 'fg'), fontWeight: "900", fontSize: 15 },
  secondaryButtonText: { color: schemeColor('#2B3A67', 'fg') },
  pressed: { transform: [{ scale: 0.98 }], opacity: 0.85 },
  disabled: { opacity: 0.55 },
  input: {
    minHeight: 48,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: schemeColor("#C9C3B8", 'border'),
    backgroundColor: schemeColor("#fff", 'bg'),
    paddingHorizontal: 14,
    color: schemeColor('#1A2138', 'fg'),
    fontSize: 15,
    marginBottom: 10,
  },
  textArea: { minHeight: 105, paddingTop: 14 },
  fieldLabel: { fontSize: 13, fontWeight: "800", color: schemeColor('#1A2138', 'fg'), marginBottom: 6 },
  segment: {
    flexDirection: "row",
    borderRadius: 16,
    padding: 4,
    backgroundColor: schemeColor("#E9E0D2", 'bg'),
    marginBottom: 16,
  },
  segmentItem: {
    flex: 1,
    minHeight: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentActive: { backgroundColor: schemeColor('#1A2138', 'bg') },
  segmentText: {
    textTransform: "capitalize",
    color: schemeColor('#000000', 'fg'),
    fontWeight: "800",
    fontSize: 13,
  },
  segmentTextActive: { color: schemeColor("#fff", 'fg') },
  metrics: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  metric: {
    width: "48%",
    minHeight: 118,
    borderWidth: 1.5,
    borderColor: schemeColor("#3A3A3A", 'border'),
    borderRadius: 19,
    backgroundColor: schemeColor('#FCFCFA', 'bg'),
    padding: 14,
    marginBottom: 12,
  },
  metricValue: { fontSize: 40, lineHeight: 44, fontFamily: FONT_DISPLAY, color: schemeColor('#1A2138', 'fg'), letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  metricLabel: { color: schemeColor('#000000', 'fg'), fontWeight: "700", fontSize: 13, marginTop: 4 },
  metricChange: {
    color: schemeColor("#2D7A43", 'fg'),
    fontSize: 11,
    fontWeight: "800",
    marginTop: 8,
  },
  negative: { color: schemeColor("#B4433A", 'fg') },
  loader: { marginVertical: 50 },
  report: { marginTop: 14, color: schemeColor("#000000", 'fg'), fontSize: 14, lineHeight: 21 },
  source: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 42,
    borderRadius: 13,
    backgroundColor: schemeColor('#F8EAD8', 'bg'),
    paddingHorizontal: 12,
    marginTop: 8,
  },
  sourceText: { color: schemeColor('#1A2138', 'fg'), fontWeight: "700", fontSize: 12, flex: 1 },
  messages: { gap: 8, marginTop: 14, marginBottom: 12 },
  message: { maxWidth: "88%", borderRadius: 15, padding: 11 },
  userMessage: { backgroundColor: schemeColor('#2B3A67', 'bg'), alignSelf: "flex-end" },
  coachMessage: { backgroundColor: schemeColor('#F8EAD8', 'bg'), alignSelf: "flex-start" },
  messageText: { color: schemeColor('#1A2138', 'fg'), lineHeight: 19, fontSize: 14 },
  coachRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  sendButton: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: schemeColor('#2B3A67', 'bg'),
    alignItems: "center",
    justifyContent: "center",
  },
  coverPreview: {
    height: 155,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 14,
    overflow: "hidden",
  },
  coverImage: { width: "100%", height: "100%" },
  logoPreview: {
    position: "absolute",
    left: 16,
    bottom: 12,
    width: 58,
    height: 58,
    borderRadius: 17,
    borderWidth: 3,
    borderColor: schemeColor("#fff", 'border'),
    backgroundColor: schemeColor('#F8EAD8', 'bg'),
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  logoImage: { width: "100%", height: "100%" },
  logoLetter: { fontSize: 23, fontFamily: FONT_DISPLAY, color: schemeColor('#1A2138', 'fg') },
  previewName: { fontSize: 20, fontFamily: FONT_DISPLAY, color: schemeColor('#1A2138', 'fg'), marginTop: 13 },
  listCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 11,
    backgroundColor: schemeColor('#FCFCFA', 'bg'),
    borderWidth: 1.5,
    borderColor: schemeColor("#3A3A3A", 'border'),
    borderRadius: 20,
    padding: 15,
    marginBottom: 11,
  },
  listIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: schemeColor('#F8EAD8', 'bg'),
    alignItems: "center",
    justifyContent: "center",
  },
  listTitle: { color: schemeColor('#1A2138', 'fg'), fontSize: 16, fontWeight: "900" },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { color: schemeColor('#000000', 'fg'), textAlign: "center", paddingVertical: 24 },
  permissionRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 46,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: schemeColor("#D6D0C5", 'border'),
  },
  permissionLabel: { flex: 1, color: schemeColor('#1A2138', 'fg'), fontSize: 14, fontWeight: "700" },
  toggle: {
    width: 46,
    height: 27,
    borderRadius: 14,
    backgroundColor: schemeColor("#CCC7BE", 'bg'),
    padding: 3,
  },
  toggleOn: { backgroundColor: schemeColor('#2B3A67', 'bg') },
  toggleKnob: {
    width: 21,
    height: 21,
    borderRadius: 11,
    backgroundColor: schemeColor("#fff", 'bg'),
  },
  toggleKnobOn: { marginLeft: 19 },
  staffHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 8,
  },
  status: {
    borderRadius: 999,
    backgroundColor: schemeColor("#F2D8C8", 'bg'),
    color: schemeColor("#1F2A4D", 'fg'),
    paddingHorizontal: 8,
    paddingVertical: 5,
    overflow: "hidden",
    fontWeight: "900",
    fontSize: 9,
  },
  statusRevoked: { backgroundColor: schemeColor("#EFE1DF", 'bg'), color: schemeColor("#9B3C35", 'fg') },
  statusResolved: { backgroundColor: schemeColor("#DDECDD", 'bg'), color: schemeColor("#26713C", 'fg') },
  requestHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 8,
  },
  reviewRating: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: schemeColor("#DBE7FF", 'bg'), paddingHorizontal: 9, paddingVertical: 6, borderRadius: 999 },
  reviewRatingText: { color: schemeColor('#1A2138', 'fg'), fontSize: 12, fontWeight: "900" },
  reply: {
    borderLeftWidth: 3,
    borderLeftColor: schemeColor('#2B3A67', 'border'),
    paddingLeft: 11,
    marginTop: 13,
  },
  replyTitle: { color: schemeColor('#1A2138', 'fg'), fontWeight: "900", marginBottom: 4 },
  aiCard: { backgroundColor: schemeColor("#DBE7FF", 'bg'), borderRadius: 20, padding: 16, marginTop: 12, marginBottom: 4, gap: 6 },
  aiCardHeading: { flexDirection: "row", alignItems: "center", gap: 8 },
  aiCardTitle: { color: schemeColor('#1A2138', 'fg'), fontSize: 18, fontWeight: "900" },
  aiToggleRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  aiSwitch: { width: 46, height: 26, borderRadius: 13, backgroundColor: schemeColor("#D9D6CE", 'bg'), padding: 3 },
  aiSwitchOn: { backgroundColor: schemeColor('#2B3A67', 'bg') },
  aiKnob: { width: 20, height: 20, borderRadius: 10, backgroundColor: schemeColor("#fff", 'bg') },
  aiKnobOn: { transform: [{ translateX: 20 }] },
  aiReplyHeading: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  aiChip: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: schemeColor("#DBE7FF", 'bg'), borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, marginBottom: 4 },
  aiChipText: { color: schemeColor('#2B3A67', 'fg'), fontSize: 11, fontWeight: "900" },
  aiNote: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: schemeColor("#DBE7FF", 'bg'), borderRadius: 12, padding: 10, marginBottom: 6 },
  aiNoteText: { color: schemeColor('#1A2138', 'fg'), flex: 1, fontSize: 13 },
  date: { color: schemeColor('#000000', 'fg'), fontSize: 11, marginTop: 12 },
}));
