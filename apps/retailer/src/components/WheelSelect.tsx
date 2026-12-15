import { useEffect, useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { schemeColor, themed } from "@loyalty-loop/design-tokens";
import { haptic } from "../haptics";

const ITEM_H = 44;
const VISIBLE = 5; // rows on screen; the middle one is the choice
const PAD = ((VISIBLE - 1) / 2) * ITEM_H;

export type WheelOption = { value: string; label: string };
export type WheelColumnSpec = { key: string; label: string; options: WheelOption[]; value: string; onChange: (value: string) => void; flex?: number };

/** One spinning column: scroll and it snaps, the row under the band is the choice. Plain
 * JavaScript (ScrollView snapping), so it ships by OTA with no native module. */
function WheelColumn({ label, options, value, onChange, flex = 1 }: Omit<WheelColumnSpec, "key">) {
  const ref = useRef<ScrollView>(null);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const settled = useRef(index);

  // Keep the wheel in step when the value is changed from outside (month change clamps the day).
  useEffect(() => {
    if (settled.current !== index) {
      settled.current = index;
      ref.current?.scrollTo({ y: index * ITEM_H, animated: true });
    }
  }, [index]);

  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.min(options.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.y / ITEM_H)));
    if (i === settled.current) return;
    settled.current = i;
    haptic.tick();
    onChange(options[i].value);
  };

  return (
    <View style={[styles.column, { flex }]}>
      <Text style={styles.columnLabel}>{label}</Text>
      <View style={styles.wheel}>
        <View pointerEvents="none" style={styles.band} />
        <ScrollView
          ref={ref}
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          snapToInterval={ITEM_H}
          decelerationRate="fast"
          contentOffset={{ x: 0, y: index * ITEM_H }}
          onLayout={() => ref.current?.scrollTo({ y: index * ITEM_H, animated: false })}
          onMomentumScrollEnd={settle}
          onScrollEndDrag={(e) => {
            // A slow drag may not start momentum; settle from the drag position.
            if (Math.abs(e.nativeEvent.velocity?.y ?? 0) < 0.05) settle(e);
          }}
          contentContainerStyle={{ paddingVertical: PAD }}
        >
          {options.map((o, i) => {
            const on = i === index;
            return (
              <Pressable
                key={o.value}
                accessibilityRole="button"
                accessibilityLabel={`${label} ${o.label}`}
                accessibilityState={{ selected: on }}
                onPress={() => ref.current?.scrollTo({ y: i * ITEM_H, animated: true })}
                style={styles.item}
              >
                <Text style={[styles.itemText, on && styles.itemTextOn]} numberOfLines={1}>{o.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

/** Side-by-side wheels, like a phone's own date or time picker. */
export function WheelSelect({ columns }: { columns: WheelColumnSpec[] }) {
  return (
    <View style={styles.row}>
      {columns.map(({ key, ...c }) => <WheelColumn key={key} {...c} />)}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  row: { flexDirection: "row", gap: 10 },
  column: { minWidth: 0 },
  columnLabel: { fontSize: 13, fontWeight: "800", color: schemeColor("#000000", "fg"), textAlign: "center", marginBottom: 6 },
  wheel: { height: ITEM_H * VISIBLE, borderRadius: 18, overflow: "hidden", backgroundColor: schemeColor("#fff", "bg"), borderWidth: 1.5, borderColor: schemeColor("rgba(20,20,18,.12)", "border") },
  band: { position: "absolute", left: 0, right: 0, top: PAD, height: ITEM_H, backgroundColor: schemeColor("#DCEBD9", "bg") },
  item: { height: ITEM_H, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  itemText: { fontSize: 18, fontWeight: "600", color: schemeColor("#6F6B64", "fg") },
  itemTextOn: { fontSize: 20, fontWeight: "900", color: schemeColor("#1A2138", "fg") },
}));
