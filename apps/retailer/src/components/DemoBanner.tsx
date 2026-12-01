import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Check, Presentation } from "lucide-react-native";
import { colors, themed } from "@loyalty-loop/design-tokens";
import { Sheet } from "./Sheet";
import { formatDemoExpiry, type DemoStatus } from "../demo-mode";

// Demo Mode: a DEMO bar for demo accounts, with a step-by-step guide for
// showing the Business app to a shop. Only demo accounts ever see it.

export type DemoGuideTarget = "home" | "poster" | "scan" | "redeem" | "customers" | "rewards";

const STEPS: { title: string; body: string; go?: { label: string; target: DemoGuideTarget } }[] = [
  { title: "Create your shop and programme", body: "Done when you saved the shop. In demo mode it goes live at once, with no verification.", go: { label: "Open rewards", target: "rewards" } },
  { title: "Show the QR poster", body: "The customer scans it with their phone camera to join.", go: { label: "Open the poster", target: "poster" } },
  { title: "Scan a customer and give a stamp", body: "On a second phone, open the shopper app, tap “Use demo sign-up”, open your shop's card and show “Your code”. Then scan it here.", go: { label: "Open Scan", target: "scan" } },
  { title: "Redeem a reward", body: "Give stamps until the reward is ready, then tap Redeem and scan the customer again.", go: { label: "Open Redeem", target: "redeem" } },
  { title: "See the dashboard", body: "Customers, stamps and rewards on Home update straight away.", go: { label: "Open Home", target: "home" } },
  { title: "Win-back", body: "Analytics, Win back: automatic emails to customers who have gone quiet. Demo accounts are never emailed.", go: { label: "Open Win back", target: "customers" } },
  { title: "Birthday rewards", body: "A bonus or a free item in each customer's birthday month, set on the rewards page.", go: { label: "Open rewards", target: "rewards" } },
];

export function DemoBanner({ status, onGo }: { status: DemoStatus; onGo: (target: DemoGuideTarget) => void }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<Set<number>>(() => new Set());
  if (!status.demoAccount) return null;
  const tones = [colors.peach, colors.sage, colors.amber];
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Demo account. Open the demo guide"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.bar, pressed && { opacity: 0.85 }]}
      >
        <Presentation size={18} color={colors.amberInk} />
        <Text style={styles.barTitle}>DEMO</Text>
        <Text style={styles.barText} numberOfLines={1}>
          {status.active ? `Demo mode on until ${formatDemoExpiry(status.expiresAt)}` : "Demo account"}
        </Text>
        <Text style={styles.barLink}>Guide</Text>
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <ScrollView contentContainerStyle={styles.sheet}>
          <Text style={styles.sheetTitle}>Demo guide</Text>
          <Text style={styles.sheetIntro}>Tap a step when it is done. This account only sees demo shops, and nothing is emailed.</Text>
          {STEPS.map((step, i) => {
            const isDone = done.has(i);
            return (
              <View key={step.title} style={[styles.step, { backgroundColor: isDone ? colors.sage : tones[i % 3] }]}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isDone }}
                  accessibilityLabel={`Step ${i + 1}: ${step.title}`}
                  onPress={() => setDone((prev) => { const next = new Set(prev); if (next.has(i)) next.delete(i); else next.add(i); return next; })}
                  style={styles.stepHead}
                  hitSlop={6}
                >
                  <View style={[styles.num, isDone && styles.numDone]}>
                    {isDone ? <Check size={16} color={colors.background} /> : <Text style={styles.numText}>{i + 1}</Text>}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.stepTitle}>{step.title}</Text>
                    <Text style={styles.stepBody}>{step.body}</Text>
                  </View>
                </Pressable>
                {step.go && (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => { setOpen(false); onGo(step.go!.target); }}
                    style={({ pressed }) => [styles.go, pressed && { opacity: 0.8 }]}
                  >
                    <Text style={styles.goText}>{step.go.label}</Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </ScrollView>
      </Sheet>
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.amber, borderBottomWidth: 2, borderColor: colors.amberInk, paddingHorizontal: 16, paddingVertical: 10, minHeight: 44 },
  barTitle: { color: colors.amberInk, fontWeight: "900", fontSize: 14, letterSpacing: 1 },
  barText: { flex: 1, color: colors.amberInk, fontWeight: "600", fontSize: 13 },
  barLink: { color: colors.amberInk, fontWeight: "800", fontSize: 14, textDecorationLine: "underline" },
  sheet: { padding: 20, paddingBottom: 40, gap: 10 },
  sheetTitle: { color: colors.foreground, fontSize: 22, fontWeight: "800" },
  sheetIntro: { color: colors.foreground, fontSize: 14, lineHeight: 20, marginBottom: 4 },
  step: { borderRadius: 18, borderWidth: 2, borderColor: colors.sageInk, padding: 14, gap: 10 },
  stepHead: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  num: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: colors.sageInk, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  numDone: { backgroundColor: colors.sageInk },
  numText: { color: colors.sageInk, fontWeight: "800", fontSize: 14 },
  stepTitle: { color: colors.sageInk, fontWeight: "800", fontSize: 16 },
  stepBody: { color: colors.sageInk, fontSize: 14, lineHeight: 20, marginTop: 2 },
  go: { alignSelf: "flex-start", marginLeft: 42, borderRadius: 999, borderWidth: 2, borderColor: colors.sageInk, backgroundColor: colors.background, paddingHorizontal: 14, paddingVertical: 8, minHeight: 40, justifyContent: "center" },
  goText: { color: colors.sageInk, fontWeight: "800", fontSize: 14 },
}));
