import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BlurView } from 'expo-blur'
import { Dimensions, Modal, Pressable, StatusBar, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'

import { useKeyboardHeight } from './KeyboardAware'
import { colors, themed, schemeColor } from '@loyalty-loop/design-tokens'

const AnimatedBlurView = Animated.createAnimatedComponent(BlurView)
const BACKDROP_INTENSITY = 40

/** Gesture-driven bottom sheet: drag-to-dismiss with 1:1 finger tracking, spring
 * settle, velocity-based dismissal and rubber-banding past the open position.
 * Replaces the bare `<Modal animationType="slide">` pattern app-wide.
 *
 * The parent keeps `visible` true/false rather than conditionally mounting —
 * that's what lets the exit drag/animation finish before `onClose` unmounts it. */

const SPRING = { duration: 300, dampingRatio: 0.8 }
const CLOSE_TIMING = { duration: 220, easing: Easing.in(Easing.cubic) }
const DISMISS_VELOCITY = 800 // px/s downward flick — enough alone to dismiss
const DISMISS_DISTANCE_RATIO = 0.3 // or dragged past 30% of the sheet's height
const KEYBOARD_TOP_GAP = 56 // room left above a sheet sitting on the keyboard (status bar + a little)
const RUBBER_BAND = 0.25 // resistance when dragged upward past the open position
const MID_HEIGHT_RATIO = 0.6 // expandable sheets open at most this tall (their middle stop)
const MIN_EXPAND_ROOM = 48 // px of extra height needed before a sheet is worth expanding
const FLICK_VELOCITY = 500 // px/s upward flick that jumps straight to full height
const TOP_GAP = 8 // breathing room under the status bar when full height

export function Sheet({
  visible,
  onClose,
  children,
  sheetStyle,
  backdrop = true,
  dragArea = 'handle',
  dragAreaHeight = 44,
  expandable = false,
}: {
  visible: boolean
  onClose: () => void
  children: ReactNode
  /** Panel styling. Leave it out and the sheet gets a default panel (theme background, 28px top
   *  corners, grab handle, bottom safe-area padding, capped at 90% of the screen) so it can never
   *  render see-through. Pass it to fully style the panel yourself. */
  sheetStyle?: StyleProp<ViewStyle>
  /** Show a dimmed, drag-progress-linked backdrop behind the sheet. */
  backdrop?: boolean
  /** 'handle': only the top strip (matching the visual grab handle) is draggable,
   *  so a ScrollView inside the sheet keeps its own scroll gesture.
   *  'full': the whole sheet is draggable — use when there's no scrolling content. */
  dragArea?: 'handle' | 'full'
  dragAreaHeight?: number
  /** Dynamic height for tall, scrolling sheets (needs dragArea="handle"). The sheet opens at its
   *  natural height, capped at ~60% of the screen. Dragging the handle up grows it with the finger
   *  and it stays at whatever height it is let go, up to full height (below the status bar); a fast
   *  flick up goes to full. A fast flick down, or dragging down past the dismiss distance, closes
   *  it. A sheet whose content already fits under the cap only opens and dismisses. */
  expandable?: boolean
}) {
  const reducedMotion = useReducedMotion()
  const keyboardHeight = useKeyboardHeight()
  const [mounted, setMounted] = useState(visible)
  const screenHeight = Dimensions.get('window').height
  const travel = useSharedValue(screenHeight)
  const translateY = useSharedValue(screenHeight)
  const dragStartY = useSharedValue(0)
  const insets = useSafeAreaInsets()
  const canExpand = expandable && dragArea === 'handle'
  // Extra height above the sheet's natural (middle) height, in px. 0 = middle stop.
  const expand = useSharedValue(0)
  const startExpand = useSharedValue(0)
  const midHeight = useSharedValue(0) // measured height at the middle stop
  const midCap = useSharedValue(0) // tallest the middle stop may be
  const fullHeight = useSharedValue(0) // tallest the sheet may be (below the status bar)
  const expandedRef = useRef(false) // JS mirror: is the sheet away from the middle stop?

  const topGap = Math.max(insets.top, StatusBar.currentHeight ?? 0) + TOP_GAP
  const available = keyboardHeight > 0 ? screenHeight - keyboardHeight - KEYBOARD_TOP_GAP : screenHeight - topGap
  fullHeight.set(available)
  midCap.set(Math.min(available, screenHeight * MID_HEIGHT_RATIO))

  function markExpanded(value: boolean) {
    expandedRef.current = value
  }

  function finishClose() {
    setMounted(false)
    onClose()
  }

  function animateClosed() {
    'worklet'
    translateY.set(
      withTiming(travel.get(), reducedMotion ? { duration: 150 } : CLOSE_TIMING, (finished) => {
        if (finished) scheduleOnRN(finishClose)
      }),
    )
  }

  useEffect(() => {
    if (visible) {
      setMounted(true)
      expand.set(0)
      midHeight.set(0)
      expandedRef.current = false
      translateY.set(reducedMotion ? withTiming(0, { duration: 150 }) : withSpring(0, SPRING))
    } else if (mounted) {
      animateClosed()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  function handleLayout(height: number) {
    if (height > 0) travel.set(height)
    // Only the settled middle stop defines the sheet's natural height.
    if (height > 0 && !expandedRef.current) midHeight.set(height)
  }

  function snapTo(target: number, velocity: number) {
    'worklet'
    const settle = (finished?: boolean) => {
      'worklet'
      if (finished && target === 0) scheduleOnRN(markExpanded, false)
    }
    expand.set(
      reducedMotion
        ? withTiming(target, { duration: 150 }, settle)
        : withSpring(target, { ...SPRING, velocity: -velocity }, settle),
    )
    translateY.set(reducedMotion ? withTiming(0, { duration: 150 }) : withSpring(0, { ...SPRING, velocity }))
  }

  const pan = Gesture.Pan()
    .onStart(() => {
      dragStartY.set(translateY.get())
      startExpand.set(expand.get())
      // Snap points apply only when the content was taller than the middle cap and there is room to grow.
      const room = fullHeight.get() - midHeight.get()
      if (canExpand && midHeight.get() >= midCap.get() - 1 && room >= MIN_EXPAND_ROOM) scheduleOnRN(markExpanded, true)
    })
    .onUpdate((e) => {
      const maxExpand = fullHeight.get() - midHeight.get()
      if (canExpand && midHeight.get() >= midCap.get() - 1 && maxExpand >= MIN_EXPAND_ROOM) {
        const raw = startExpand.get() - e.translationY
        if (raw >= 0) {
          translateY.set(0)
          expand.set(raw > maxExpand ? maxExpand + (raw - maxExpand) * RUBBER_BAND : raw)
        } else {
          expand.set(0)
          translateY.set(-raw)
        }
        return
      }
      const next = dragStartY.get() + e.translationY
      translateY.set(next < 0 ? next * RUBBER_BAND : next)
    })
    .onEnd((e) => {
      const maxExpand = fullHeight.get() - midHeight.get()
      if (canExpand && midHeight.get() >= midCap.get() - 1 && maxExpand >= MIN_EXPAND_ROOM) {
        const lift = expand.get() // px above the natural height
        const down = translateY.get() // px below the natural height
        // Fast flick down, or dragged down far enough: close (existing distance / velocity rules).
        if (e.velocityY > DISMISS_VELOCITY || (down > 0 && down > travel.get() * DISMISS_DISTANCE_RATIO)) {
          translateY.set(
            withTiming(travel.get(), CLOSE_TIMING, (finished) => {
              if (finished) scheduleOnRN(finishClose)
            }),
          )
          return
        }
        // Fast flick up goes to full height; otherwise the sheet stays wherever it was let go.
        const target = e.velocityY < -FLICK_VELOCITY ? maxExpand : Math.min(Math.max(lift, 0), maxExpand)
        snapTo(target, e.velocityY)
        return
      }
      const current = translateY.get()
      const shouldDismiss = current > 0 && (current > travel.get() * DISMISS_DISTANCE_RATIO || e.velocityY > DISMISS_VELOCITY)
      if (shouldDismiss) {
        translateY.set(
          withTiming(travel.get(), CLOSE_TIMING, (finished) => {
            if (finished) scheduleOnRN(finishClose)
          }),
        )
      } else {
        translateY.set(withSpring(0, { ...SPRING, velocity: e.velocityY }))
      }
    })

  const sheetAnimStyle = useAnimatedStyle(() => {
    const move = { transform: [{ translateY: translateY.get() }] }
    if (!canExpand) return move
    const mid = midHeight.get()
    const lift = expand.get()
    // Expanded: pin the height to follow the finger. At the middle stop: only cap it, so the
    // sheet keeps sizing itself to its content (e.g. when settings switches pages).
    if (mid > 0 && lift > 0) return { ...move, minHeight: mid + lift, maxHeight: mid + lift }
    return { ...move, minHeight: 0, maxHeight: midCap.get() }
  })
  const backdropProgress = useAnimatedStyle(() => ({
    opacity: interpolate(translateY.get(), [0, travel.get()], [1, 0], Extrapolation.CLAMP),
  }))
  const backdropAnimProps = useAnimatedProps(() => ({
    intensity: interpolate(translateY.get(), [0, travel.get()], [BACKDROP_INTENSITY, 0], Extrapolation.CLAMP),
  }))

  if (!mounted) return null

  // A caller's sheetStyle that sets no background would render see-through, so put the default
  // panel colour and corners underneath it. Skipped when backdrop is false: that is the full-screen
  // camera sheet (flex: 1), which draws its own content edge to edge.
  const needsPanelBase = sheetStyle != null && backdrop && StyleSheet.flatten(sheetStyle)?.backgroundColor == null

  const sheetContent = (
    <Animated.View
      style={[
        sheetStyle == null ? [styles.panel, { paddingBottom: insets.bottom }] : [needsPanelBase ? styles.panelBase : null, sheetStyle],
        // With the keyboard up, the sheet sits on top of it; never let it grow
        // past the top of the screen (its own scroll area takes up the slack).
        !canExpand && keyboardHeight > 0 ? { maxHeight: screenHeight - keyboardHeight - KEYBOARD_TOP_GAP } : null,
        sheetAnimStyle,
      ]}
      onLayout={(e) => handleLayout(e.nativeEvent.layout.height)}
    >
      {children}
      {sheetStyle == null && <View pointerEvents="none" style={styles.grabHandle} />}
      {dragArea === 'handle' && (
        <GestureDetector gesture={pan}>
          <Animated.View pointerEvents="box-only" style={[StyleSheet.absoluteFillObject, { height: dragAreaHeight }]} />
        </GestureDetector>
      )}
    </Animated.View>
  )

  return (
    <Modal
      transparent
      visible={mounted}
      animationType="none"
      onRequestClose={animateClosed}
      statusBarTranslucent
      navigationBarTranslucent
    >
      {/* Android draws a Modal in its own native window, outside the app's root GestureHandlerRootView,
          so gestures inside it only fire if the Modal carries its own root view. */}
      <GestureHandlerRootView style={styles.root}>
      <View style={[styles.host, keyboardHeight > 0 && { paddingBottom: keyboardHeight }]}>
        {backdrop && (
          <AnimatedBlurView
            tint="dark"
            animatedProps={backdropAnimProps}
            style={[StyleSheet.absoluteFill, backdropProgress, styles.backdropTint]}
          >
            <Pressable style={StyleSheet.absoluteFill} onPress={animateClosed} />
          </AnimatedBlurView>
        )}
        {dragArea === 'full' ? <GestureDetector gesture={pan}>{sheetContent}</GestureDetector> : sheetContent}
      </View>
      </GestureHandlerRootView>
    </Modal>
  )
}

const styles = themed(() => StyleSheet.create({
  root: { flex: 1 },
  host: { flex: 1, justifyContent: 'flex-end' },
  panel: {
    backgroundColor: colors.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '90%',
    overflow: 'hidden',
  },
  panelBase: {
    backgroundColor: colors.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  grabHandle: {
    position: 'absolute',
    top: 8,
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: schemeColor('rgba(0,0,0,0.18)', 'bg'),
  },
  backdropTint: { backgroundColor: schemeColor('rgba(0,0,0,0.42)', 'bg') },
}))
