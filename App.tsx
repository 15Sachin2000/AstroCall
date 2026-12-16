import React, { useEffect } from 'react';
import { Alert, AppState, BackHandler, Linking, StatusBar, StyleSheet, View } from 'react-native';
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
  const refreshPermissions = useCallStore(s => s.refreshPermissions);
  const hidePermissionSheet = useCallStore(s => s.hidePermissionSheet);
  const handleIncomingDeepLink = useCallStore(s => s.handleIncomingDeepLink);
  const resumePendingInviteIfReady = useCallStore(s => s.resumePendingInviteIfReady);

  useEffect(() => {
    const detach = attachNativeListeners();
    hydrateFromNative()
      .then(() => Linking.getInitialURL())
      .then(initialUrl => {
        if (initialUrl) {
          return handleIncomingDeepLink(initialUrl);
        }
        return undefined;
      })
      .catch(() => undefined);

    const linkSub = Linking.addEventListener('url', ({ url }) => {
      if (url) {
        handleIncomingDeepLink(url).catch(() => undefined);
      }
    });

    const appStateSub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        refreshNetwork().catch(() => undefined);
        refreshPermissions()
          .then(updated => {
            if (updated.allCoreGranted) {
              return resumePendingInviteIfReady()
                .catch(() => undefined)
                .finally(() => hidePermissionSheet());
            }
            return undefined;
          })
          .catch(() => undefined);
      }
    });

    return () => {
      linkSub.remove();
      appStateSub.remove();
      detach();
    };
  }, [
    attachNativeListeners,
    handleIncomingDeepLink,
    hidePermissionSheet,
    hydrateFromNative,
    refreshNetwork,
    refreshPermissions,
    resumePendingInviteIfReady,
  ]);

  useEffect(() => {
    const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
      const state = useCallStore.getState();

      if (state.permissionSheetVisible) {
        state.hidePermissionSheet();
        return true;
      }

      if (state.incomingCall) {
        state.rejectIncomingCall();
        return true;
      }

      switch (state.screen) {
        case 'VIDEO_CALL':
          if (state.call.state === 'OUTGOING_RINGING') {
            state.cancelOutgoingCall();
          } else {
            Alert.alert('End Video Call?', 'Do you want to end the current call?', [
              { text: 'Stay', style: 'cancel' },
              {
                text: 'End Call',
                style: 'destructive',
                onPress: () => state.endActiveCall(),
              },
            ]);
          }
          return true;

        case 'PRE_CALL':
          state.disconnectClient();
          return true;

        case 'CLIENT_CONNECT':
          state.disconnectClient();
          return true;

        case 'HOST_LOBBY':
          if (
            state.server.status === 'LISTENING' ||
            state.connection.status === 'ROOM_JOINED'
          ) {
            Alert.alert(
              'Close This Room?',
              'Leaving will close your room and disconnect the other phone.',
              [
                { text: 'Stay', style: 'cancel' },
                {
                  text: 'Close & Leave',
                  style: 'destructive',
                  onPress: () => state.leaveHostMode(),
                },
              ],
            );
          } else {
            state.leaveHostMode();
          }
          return true;

        case 'CALL_SUMMARY':
          state.dismissCallSummary();
          return true;

        case 'HOME':
        default:
          return false;
      }
    });

    return () => backSub.remove();
  }, []);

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
