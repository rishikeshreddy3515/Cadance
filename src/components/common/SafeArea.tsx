import React from 'react';
import {
  Dimensions,
  Platform,
  StatusBar,
  StyleSheet,
  UIManager,
  View,
  type ViewProps,
} from 'react-native';
import {
  SafeAreaInsetsContext,
  SafeAreaProvider as NativeSafeAreaProvider,
  SafeAreaView as NativeSafeAreaView,
  initialWindowMetrics,
  type Edge,
  type EdgeInsets,
  type Metrics,
} from 'react-native-safe-area-context';

const hasNativeSafeAreaSupport =
  Platform.OS === 'web' ||
  (typeof UIManager.getViewManagerConfig === 'function' &&
    UIManager.getViewManagerConfig('RNCSafeAreaProvider') != null &&
    UIManager.getViewManagerConfig('RNCSafeAreaView') != null);

function getFallbackWindowMetrics(): Metrics {
  const win = Dimensions.get('window');
  return {
    frame: {
      x: 0,
      y: 0,
      width: win.width || 360,
      height: win.height || 800,
    },
    insets: {
      top: Platform.OS === 'android' ? StatusBar.currentHeight || 28 : 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
  };
}

export const SafeAreaProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (!hasNativeSafeAreaSupport) {
    return <View style={{ flex: 1 }}>{children}</View>;
  }
  return (
    <NativeSafeAreaProvider
      style={{ flex: 1 }}
      initialMetrics={initialWindowMetrics ?? getFallbackWindowMetrics()}
    >
      {children}
    </NativeSafeAreaProvider>
  );
};

export interface SafeAreaViewProps extends ViewProps {
  edges?: readonly Edge[];
}

/**
 * Drop-in replacement for React Native's deprecated SafeAreaView.
 * Uses react-native-safe-area-context when compiled into the native binary,
 * avoids double top padding on Android screens that already apply StatusBar insets,
 * and falls back safely to View if tested on an older dev-client APK before rebuild.
 */
export const SafeAreaView: React.FC<SafeAreaViewProps> = ({
  edges,
  style,
  children,
  ...rest
}) => {
  if (!hasNativeSafeAreaSupport) {
    return (
      <View style={style} {...rest}>
        {children}
      </View>
    );
  }

  let resolvedEdges = edges;
  if (!resolvedEdges && Platform.OS === 'android') {
    const flattened = StyleSheet.flatten(style);
    if (typeof flattened?.paddingTop === 'number' && flattened.paddingTop >= 24) {
      resolvedEdges = ['left', 'right'];
    }
  }

  return (
    <NativeSafeAreaView edges={resolvedEdges} style={style} {...rest}>
      {children}
    </NativeSafeAreaView>
  );
};

const ZERO_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

export function useSafeInsets(): EdgeInsets {
  const ctx = React.useContext(SafeAreaInsetsContext);
  return ctx ?? ZERO_INSETS;
}

export const TAB_BAR_HEIGHT = 76;

export function useTabBarBottomPadding(extra = 16): number {
  const insets = useSafeInsets();
  return TAB_BAR_HEIGHT + Math.max(insets.bottom, 12) + extra;
}

const ModalInsetContent: React.FC<{
  backgroundColor: string;
  bottomExtra?: number;
  children: React.ReactNode;
}> = ({ backgroundColor, bottomExtra = 0, children }) => {
  const insets = useSafeInsets();
  const topPad =
    Platform.OS === 'android'
      ? Math.max(insets.top, StatusBar.currentHeight || 28) + 8
      : insets.top;
  const bottomPad = Math.max(insets.bottom, 12) + bottomExtra;
  return (
    <View style={{ flex: 1, backgroundColor, paddingTop: topPad, paddingBottom: bottomPad }}>
      {children}
    </View>
  );
};

export const ModalSafeContainer: React.FC<{
  backgroundColor: string;
  bottomExtra?: number;
  children: React.ReactNode;
}> = ({ backgroundColor, bottomExtra = 0, children }) => (
  <SafeAreaProvider>
    <ModalInsetContent backgroundColor={backgroundColor} bottomExtra={bottomExtra}>
      {children}
    </ModalInsetContent>
  </SafeAreaProvider>
);
