import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { schemeColor, themed } from "@loyalty-loop/design-tokens";
import { haptic } from "../haptics";

/** A normal dropdown: the field shows the choice, tapping it opens a short scrolling list under it.
 * Inline (no pop-up on a pop-up), because it is used inside sheets. */
export function DropdownField({ label, value, options, onSelect }: { label: string; value: string; options: { value: string; label: string }[]; onSelect: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const chosen = options.find((o) => o.value === value);
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${chosen?.label ?? "not chosen"}`} accessibilityState={{ expanded: open }}
        onPress={() => { haptic.tick(); setOpen((o) => !o); }} style={[styles.field, open && styles.fieldOpen]}>
        <Text style={styles.fieldText}>{chosen?.label ?? "Choose"}</Text>
        <Text style={styles.caret}>{open ? "▴" : "▾"}</Text>
      </Pressable>
      {open ? (
        <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={styles.list}>
          {options.map((o) => {
            const on = o.value === value;
            return (
              <Pressable key={o.value} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { onSelect(o.value); setOpen(false); }} style={[styles.option, on && styles.optionOn]}>
                <Text style={[styles.optionText, on && styles.optionTextOn]}>{o.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  field: { minHeight: 48, borderRadius: 14, borderWidth: 1.5, borderColor: schemeColor("#3A3A3A", "border"), paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: schemeColor("#fff", "bg") },
  fieldOpen: { borderColor: schemeColor("#2B3A67", "border"), borderWidth: 2 },
  fieldText: { fontSize: 16, fontWeight: "700", color: schemeColor("#1A2138", "fg") },
  caret: { fontSize: 16, color: schemeColor("#1A2138", "fg") },
  list: { maxHeight: 220, marginTop: 6, borderRadius: 14, borderWidth: 1.5, borderColor: schemeColor("#3A3A3A", "border"), backgroundColor: schemeColor("#fff", "bg") },
  option: { minHeight: 44, paddingHorizontal: 14, justifyContent: "center" },
  optionOn: { backgroundColor: schemeColor("#2B3A67", "bg") },
  optionText: { fontSize: 16, color: schemeColor("#1A2138", "fg") },
  optionTextOn: { color: schemeColor("#fff", "fg"), fontWeight: "800" },
}));
