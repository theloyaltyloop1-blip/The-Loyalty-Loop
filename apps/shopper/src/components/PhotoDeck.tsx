import { useLayoutEffect, useState } from 'react'
import { Image, Text, View, useWindowDimensions, type ImageStyle, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

// A stack of shop photos. Swipe the top one left or right to send it to the
// back; the deck loops so there is always a photo on top.

type Photo = { id: string; url: string }

type DeckStyles = {
  card: StyleProp<ViewStyle>
  image: StyleProp<ImageStyle>
  overlay: StyleProp<ViewStyle>
  index: StyleProp<TextStyle>
  name: StyleProp<TextStyle>
}

const SHOWN = 3
const STEP_Y = 12
const STEP_SCALE = 0.05
const SWIPE_VELOCITY = 800
const SPRING = { damping: 18, stiffness: 180 }

export function PhotoDeck({ photos, shopName, styles }: { photos: Photo[]; shopName: string; styles: DeckStyles }) {
  const { width } = useWindowDimensions()
  const [top, setTop] = useState(0)
  const x = useSharedValue(0)
  const count = photos.length
  const canSwipe = count > 1

  // The card that just flew off is now at the back: bring the drag back to rest
  // before the new top card paints.
  useLayoutEffect(() => {
    x.set(0)
  }, [top, x])

  const advance = () => setTop((t) => (t + 1) % count)

  const pan = Gesture.Pan()
    .enabled(canSwipe)
    .activeOffsetX([-12, 12])
    .failOffsetY([-14, 14])
    .onUpdate((e) => {
      x.set(e.translationX)
    })
    .onEnd((e) => {
      const gone = Math.abs(x.get()) > width * 0.3 || Math.abs(e.velocityX) > SWIPE_VELOCITY
      if (gone) {
        const dir = (x.get() || e.velocityX) > 0 ? 1 : -1
        x.set(withTiming(dir * width * 1.3, { duration: 220 }, (done) => { if (done) scheduleOnRN(advance) }))
      } else {
        x.set(withSpring(0, { ...SPRING, velocity: e.velocityX }))
      }
    })

  const topStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() },
      { rotate: `${interpolate(x.get(), [-width, width], [-12, 12], Extrapolation.CLAMP)}deg` },
    ],
  }))
  // Cards behind move up a step as the top card is dragged away.
  const lift = useAnimatedStyle(() => ({
    transform: [{ translateY: -interpolate(Math.abs(x.get()), [0, width * 0.4], [0, STEP_Y], Extrapolation.CLAMP) }],
  }))

  if (!count) return null
  const shown = Math.min(SHOWN, count)
  const cards = Array.from({ length: shown }, (_, depth) => ({ depth, at: (top + depth) % count }))

  return (
    <View style={{ marginTop: 12, paddingBottom: STEP_Y * (shown - 1) }}>
      {cards.reverse().map(({ depth, at }) => {
        const photo = photos[at]
        const card = (
          <View style={[styles.card, { width: '100%' }]}>
            <Image source={{ uri: photo.url }} style={styles.image} resizeMode="cover" />
            <View style={styles.overlay}>
              <Text style={styles.index}>{String(at + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}{canSwipe && depth === 0 ? '   ·   Swipe for more' : ''}</Text>
              <Text style={styles.name}>{shopName}</Text>
            </View>
          </View>
        )
        const placed = depth === 0 ? undefined : {
          position: 'absolute' as const, left: 0, right: 0, top: 0,
          transform: [{ translateY: STEP_Y * depth }, { scale: 1 - STEP_SCALE * depth }],
        }
        if (depth === 0) {
          return (
            <GestureDetector key={photo.id} gesture={pan}>
              <Animated.View style={topStyle} accessibilityRole="adjustable" accessibilityLabel={`Photo ${at + 1} of ${count} from ${shopName}`} accessibilityActions={canSwipe ? [{ name: 'increment' }] : undefined} onAccessibilityAction={canSwipe ? advance : undefined}>
                {card}
              </Animated.View>
            </GestureDetector>
          )
        }
        return (
          <View key={photo.id} style={placed} pointerEvents="none">
            <Animated.View style={depth === 1 ? lift : undefined}>{card}</Animated.View>
          </View>
        )
      })}
    </View>
  )
}
