import { Platform } from 'react-native';

type RouterLike = {
  back: () => void;
  canGoBack: () => boolean;
  replace: (href: any) => void;
};

export function safeBack(router: RouterLike, fallback: Parameters<RouterLike['replace']>[0] = '/(tabs)') {
  if (Platform.OS === 'web') {
    router.replace(fallback);
    return;
  }

  if (router.canGoBack()) {
    router.back();
    return;
  }

  router.replace(fallback);
}
