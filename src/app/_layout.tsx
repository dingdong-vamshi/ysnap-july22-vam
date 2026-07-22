import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { AppProviders } from '../providers/AppProviders';
import { useAuth } from '../contexts/AuthContext';
import { ActivityIndicator, Platform, View } from 'react-native';
import { colors } from '../constants/colors';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { useFonts } from 'expo-font';
import { Ionicons } from '@expo/vector-icons';

if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const iconFontStyles = `
    @font-face {
      font-family: 'Ionicons';
      src: url('https://unpkg.com/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf') format('truetype');
    }
    @font-face {
      font-family: 'Feather';
      src: url('https://unpkg.com/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Feather.ttf') format('truetype');
    }
    @font-face {
      font-family: 'Material Community Icons';
      src: url('https://unpkg.com/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.ttf') format('truetype');
    }
  `;

  const style = document.createElement('style');
  style.type = 'text/css';
  if ((style as any).styleSheet) {
    (style as any).styleSheet.cssText = iconFontStyles;
  } else {
    style.appendChild(document.createTextNode(iconFontStyles));
  }
  document.head.appendChild(style);
}

function RootLayoutContent() {
  const { user, isLoading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const segments = useSegments() as string[];
  const router = useRouter();
  // Load profile state to check onboarding progress
  const { data: profile, isLoading: profileLoading } = useQuery<any>({
    queryKey: ['profile', user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const { data } = await supabase.from('profiles').select('*').eq('id', user.id).single();
      return data;
    },
    enabled: !!user?.id,
  });

  const activeProfile = profile;

  const isTransitioning = (authLoading || (!!user && profileLoading)) && segments.join('/') !== 'auth/callback';

  useEffect(() => {
    if (isTransitioning) return;

    const currentRoute = segments.join('/');
    if (currentRoute === 'auth/callback') {
      return;
    }

    const inAuthGroup = segments[0] === '(auth)';
    const isWeb = Platform.OS === 'web';
    const isPublicWebLanding = isWeb && segments.length === 0;
    const isAppEntryRoute = currentRoute === 'app';

    // 1. No Authenticated User
    if (!user) {
      if (isPublicWebLanding || isAppEntryRoute) {
        return;
      }

      const allowedPreAuthRoutes = ['onboarding', 'sign-up', 'sign-in'];
      const currentSubRoute = segments[1];
      
      const isAllowed = inAuthGroup && allowedPreAuthRoutes.includes(currentSubRoute);
      if (!isAllowed) {
        router.replace('/(auth)/onboarding');
      }
      return;
    }

    // 2. Authenticated User exists
    if (activeProfile) {
      if (!activeProfile.onboarding_completed) {
        // Enforce post-auth setup screens flow
        const isLanguagesScreen = segments[1] === 'onboarding-languages';
        const isPermissionsScreen = segments[1] === 'onboarding-permissions';
        
        if (!activeProfile.native_language || !activeProfile.primary_target_language) {
          if (!isLanguagesScreen) {
            router.replace('/(auth)/onboarding-languages');
          }
        } else {
          if (!isPermissionsScreen) {
            router.replace('/(auth)/onboarding-permissions');
          }
        }
      } else {
        // Onboarding is complete! Go to tabs
        if (inAuthGroup || isAppEntryRoute || (!isPublicWebLanding && segments.length === 0)) {
          router.replace('/(tabs)');
        }
      }
    } else {
      // User logged in but profile row not loaded/created yet
      // Create a default profile row immediately to prevent loops and direct them to tabs
      const defaultProfile = {
        id: user.id,
        email: user.email,
        display_name: user.user_metadata?.display_name || user.email?.split('@')[0] || 'YSnap User',
        native_language: user.user_metadata?.native_language || 'en',
        primary_target_language: user.user_metadata?.target_language || 'es',
        onboarding_completed: true,
      };
      
      supabase
        .from('profiles')
        .insert(defaultProfile as any)
        .then(() => {
          queryClient.invalidateQueries({ queryKey: ['profile', user.id] });
        });
    }
  }, [user, profile, activeProfile, isTransitioning, segments, queryClient]);

  if (isTransitioning) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="(auth)/sign-in" />
        <Stack.Screen name="(auth)/sign-up" />
        <Stack.Screen name="(auth)/onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="(auth)/onboarding-languages" />
        <Stack.Screen name="(auth)/onboarding-permissions" />
      </Stack.Protected>
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="conversation-summary" options={{ presentation: 'card' }} />
        <Stack.Screen name="settings" options={{ presentation: 'card' }} />
        <Stack.Screen name="privacy-data-usage" options={{ presentation: 'card' }} />
        <Stack.Screen name="voice-library" options={{ presentation: 'card' }} />
        <Stack.Screen name="voice-clone" options={{ presentation: 'card' }} />
        <Stack.Screen name="voice-changer" options={{ presentation: 'card' }} />
        <Stack.Screen name="terms" options={{ presentation: 'card' }} />
      </Stack.Protected>
      <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    ...Ionicons.font,
  });

  if (!fontsLoaded && !fontError) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <AppProviders>
      <RootLayoutContent />
    </AppProviders>
  );
}
