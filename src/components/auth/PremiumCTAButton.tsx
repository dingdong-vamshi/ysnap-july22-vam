import React, { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, typography } from '../../constants';

interface PremiumCTAButtonProps {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  compact?: boolean;
  style?: ViewStyle;
}

export function PremiumCTAButton({
  title,
  onPress,
  loading = false,
  disabled = false,
  compact = false,
  style,
}: PremiumCTAButtonProps) {
  const [pressed, setPressed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={() => {
        if (!isDisabled) onPress();
      }}
      onPressIn={() => !isDisabled && setPressed(true)}
      onPressOut={() => setPressed(false)}
      onHoverIn={() => !isDisabled && setHovered(true)}
      onHoverOut={() => setHovered(false)}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={[
        styles.outer,
        compact && styles.compactOuter,
        hovered && styles.hovered,
        pressed && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
    >
      <LinearGradient
        colors={isDisabled ? ['#D8D8DD', '#BFC0C6'] : ['#242329', '#111114', '#08080A']}
        locations={[0, 0.54, 1]}
        style={[styles.face, compact && styles.compactFace]}
      >
        <View style={styles.topHighlight} />
        <View style={[styles.content, compact && styles.compactContent]}>
          {loading ? (
            <ActivityIndicator color={colors.textInverse} />
          ) : (
            <>
              <Text style={[styles.label, compact && styles.compactLabel]}>{title}</Text>
              <View style={[styles.arrowBubble, compact && styles.compactArrowBubble, pressed && styles.arrowBubblePressed]}>
                <Ionicons name="arrow-forward" size={compact ? 20 : 22} color={colors.textInverse} />
              </View>
            </>
          )}
        </View>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outer: {
    width: '100%',
    minHeight: 56,
    borderRadius: 28,
    shadowColor: '#050506',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.18,
    shadowRadius: 22,
    elevation: 8,
    ...Platform.select({
      web: {
        cursor: 'pointer',
        transition: 'transform 120ms ease, opacity 120ms ease, box-shadow 120ms ease',
      } as any,
    }),
  },
  compactOuter: {
    minHeight: 50,
    maxWidth: 350,
    borderRadius: 25,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 18,
    elevation: 6,
  },
  face: {
    minHeight: 56,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: '#34343A',
    overflow: 'hidden',
    justifyContent: 'center',
  },
  compactFace: {
    minHeight: 50,
    borderRadius: 25,
  },
  topHighlight: {
    position: 'absolute',
    top: 1,
    left: 18,
    right: 18,
    height: 1,
    borderRadius: 1,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  content: {
    minHeight: 56,
    paddingLeft: spacing.xl,
    paddingRight: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  compactContent: {
    minHeight: 50,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    gap: spacing.sm,
  },
  label: {
    color: colors.textInverse,
    fontFamily: typography.button.fontFamily,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '650' as any,
    letterSpacing: -0.15,
  },
  compactLabel: {
    fontSize: 16,
    lineHeight: 20,
  },
  arrowBubble: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  compactArrowBubble: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  arrowBubblePressed: {
    transform: [{ translateX: 2 }],
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  hovered: {
    transform: [{ translateY: -1 }],
  },
  pressed: {
    transform: [{ translateY: 2 }, { scale: 0.99 }],
    shadowOpacity: 0.1,
  },
  disabled: {
    opacity: 0.62,
    shadowOpacity: 0.06,
  },
});
