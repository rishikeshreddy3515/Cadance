import React from 'react';
import { Platform, StatusBar, StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { FONTS } from '../../theme/typography';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.error('[ErrorBoundary] Uncaught UI error:', error, info.componentStack);
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <View style={styles.card}>
            <Text style={styles.badge}>CADENCE RECOVERY</Text>
            <Text style={styles.title}>Something went wrong</Text>
            <Text style={styles.message}>
              A screen encountered an unexpected error. Your local tasks and routine remain safe.
            </Text>
            {typeof __DEV__ !== 'undefined' && __DEV__ && this.state.errorMessage ? (
              <Text style={styles.devDetail} numberOfLines={4}>
                {this.state.errorMessage}
              </Text>
            ) : null}
            <TouchableOpacity style={styles.button} onPress={this.handleReset} activeOpacity={0.85}>
              <Text style={styles.buttonText}>Reload App View</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#161C14',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight || 28 : 0,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#1D241A',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#2E3829',
    padding: 24,
  },
  badge: {
    fontSize: 11,
    letterSpacing: 1.4,
    color: '#B7D36A',
    fontFamily: FONTS.urbanistBold,
    marginBottom: 8,
  },
  title: {
    fontSize: 22,
    color: '#F5F5F5',
    fontFamily: FONTS.urbanistBold,
    marginBottom: 8,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    color: '#A0A0A8',
    fontFamily: FONTS.urbanistRegular,
    marginBottom: 16,
  },
  devDetail: {
    fontSize: 12,
    color: '#FCA5A5',
    backgroundColor: 'rgba(127, 29, 29, 0.4)',
    borderRadius: 10,
    padding: 10,
    marginBottom: 16,
  },
  button: {
    height: 48,
    borderRadius: 24,
    backgroundColor: '#B7D36A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 15,
    color: '#0A0B0D',
    fontFamily: FONTS.urbanistBold,
  },
});
