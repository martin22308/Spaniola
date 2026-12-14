import React, { useRef } from "react";
import { Platform, SafeAreaView, StyleSheet } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Speech from "expo-speech";
import { WebView } from "react-native-webview";

const APP_URL = "https://spaniola.vercel.app/app";

const BRIDGE_JS = `
  (function() {
    window.__MARTINTO_EXPO__ = true;
    window.__expoSpeak = function(text, lang, rate) {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'speak', text: text, lang: lang || 'es-AR', rate: rate || 0.92 }));
      }
    };
  })();
  true;
`;

export default function App() {
  const webRef = useRef(null);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="auto" />
      <WebView
        ref={webRef}
        source={{ uri: APP_URL }}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        injectedJavaScript={BRIDGE_JS}
        onMessage={(event) => {
          try {
            const msg = JSON.parse(event.nativeEvent.data);
            if (msg.type === "speak" && msg.text) {
              Speech.stop();
              Speech.speak(String(msg.text), {
                language: msg.lang || "es-ES",
                rate: typeof msg.rate === "number" ? msg.rate : 0.92,
              });
            }
          } catch {
            // Ignore malformed messages
          }
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Platform.OS === "ios" ? "#f6f5fb" : "#0f0d1b",
  },
  webview: {
    flex: 1,
  },
});
