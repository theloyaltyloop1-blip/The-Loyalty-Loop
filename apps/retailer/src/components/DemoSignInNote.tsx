import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, themed } from "@loyalty-loop/design-tokens";
import { formatDemoExpiry } from "../demo-mode";

/** On sign-up and sign-in while Demo Mode is on. Demo sign-up is opt-in (one
 * tap), so a real person signing up at the same time is not made a demo account. */
export function DemoSignInNote({ expiresAt, chosen, onChoose }: { expiresAt: string | null; chosen?: boolean; onChoose?: (next: boolean) => void }) {
  return (
    <View style={[styles.box, chosen && { backgroundColor: colors.amber }]} accessibilityRole="summary">
      <Text style={styles.title}>Demo mode is on{expiresAt ? ` until ${formatDemoExpiry(expiresAt)}` : ""}</Text>
      {onChoose ? (
        <>
          <Text style={styles.body}>
            {chosen
              ? "Demo sign-up: no email code. You get a demo account that only sees demo shops, and nothing is emailed. The email you type is never stored."
              : "Showing The Loyalty Loop to a shop? Use demo sign-up: no email code."}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: !!chosen }}
            onPress={() => onChoose(!chosen)}
            style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}
          >
            <Text style={styles.buttonText}>{chosen ? "Use normal sign-up instead" : "Use demo sign-up"}</Text>
          </Pressable>
        </>
      ) : (
        <Text style={styles.body}>Demo accounts sign in here with the email and password they were made with.</Text>
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  box: { backgroundColor: colors.sage, borderRadius: 18, borderWidth: 2, borderColor: colors.sageInk, padding: 14, marginTop: 14, gap: 6 },
  title: { color: colors.sageInk, fontWeight: "800", fontSize: 15 },
  body: { color: colors.sageInk, fontSize: 14, lineHeight: 20 },
  button: { alignSelf: "flex-start", marginTop: 4, borderRadius: 999, borderWidth: 2, borderColor: colors.sageInk, backgroundColor: colors.background, paddingHorizontal: 16, minHeight: 44, justifyContent: "center" },
  buttonText: { color: colors.sageInk, fontWeight: "800", fontSize: 15 },
}));
