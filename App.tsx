import React, { useEffect } from 'react';
import { AppState, StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { IncomingCallModal } from './src/components/IncomingCallModal';
import { PermissionSheet } from './src/components/PermissionSheet';
import { CallSummaryScreen } from './src/screens/CallSummaryScreen';
import { ClientConnectScreen } from './src/screens/ClientConnectScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { HostLobbyScreen } from './src/screens/HostLobbyScreen';
import { PreCallScreen } from './src/screens/PreCallScreen';
import { VideoCallScreen } from './src/screens/VideoCallScreen';
import { useCallStore } from './src/store/useCallStore';
import { Colors } from './src/theme/tokens';

function AppRoot() {
  const screen = useCallStore(s => s.screen);
  const attachNativeListeners = useCallStore(s => s.attachNativeListeners);
  const hydrateFromNative = useCallStore(s => s.hydrateFromNative);
  const refreshNetwork = useCallStore(s => s.refreshNetwork);

  useEffect(() => {
    const detach = attachNativeListeners();
    hydrateFromNative();

    const appStateSub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        refreshNetwork().catch(() => undefined);
      }
    });

    return () => {
      appStateSub.remove();
      detach();
    };
  }, [attachNativeListeners, hydrateFromNative, refreshNetwork]);

  const renderScreen = () => {
    switch (screen) {
      case 'HOST_LOBBY':
        return <HostLobbyScreen />;
      case 'CLIENT_CONNECT':
        return <ClientConnectScreen />;
      case 'PRE_CALL':
        return <PreCallScreen />;
      case 'VIDEO_CALL':
        return <VideoCallScreen />;
      case 'CALL_SUMMARY':
        return <CallSummaryScreen />;
      case 'HOME':
      default:
        return <HomeScreen />;
    }
  };

  return (
    <View style={styles.root}>
      {renderScreen()}
      <IncomingCallModal />
      <PermissionSheet />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <AppRoot />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
});
