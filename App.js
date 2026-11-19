import React, { useEffect, useRef, useState } from "react";
import {
  SafeAreaView, View, Text, TextInput, TouchableOpacity, FlatList,
  KeyboardAvoidingView, Platform, ActivityIndicator, StyleSheet, Alert,
  Modal, ScrollView
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { StatusBar } from "expo-status-bar";
import { initLlama } from "llama.rn";

const STORE = { history: "cart3r_local_history", system: "cart3r_local_system" };
const MODEL_FILE = "qwen3-1.7b-q4_k_m.gguf";
const MODEL_URL = "https://huggingface.co/second-state/Qwen3-1.7B-GGUF/resolve/main/Qwen3-1.7B-Q4_K_M.gguf";
const MODEL_SIZE = "about 1.3 GB";
const DEFAULT_SYSTEM = "You are CART3R AI, a helpful, clear, friendly personal assistant. Give useful answers, explain things simply when asked, and be honest when you are unsure. Keep responses concise unless more detail is requested.";

let sharedContext = null;

export default function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [systemPrompt, setSystemPrompt] = useState(DEFAULT_SYSTEM);
  const [modelReady, setModelReady] = useState(false);
  const [modelStatus, setModelStatus] = useState("AI model not installed");
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [loadingModel, setLoadingModel] = useState(false);
  const downloadRef = useRef(null);

  const modelPath = `${FileSystem.documentDirectory}${MODEL_FILE}`;

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [history, savedSystem, info] = await Promise.all([
          AsyncStorage.getItem(STORE.history),
          AsyncStorage.getItem(STORE.system),
          FileSystem.getInfoAsync(modelPath)
        ]);
        if (!alive) return;
        if (history) setMessages(JSON.parse(history));
        if (savedSystem) setSystemPrompt(savedSystem);
        if (info.exists && info.size > 100000000) {
          setModelStatus("Model found · loading into memory…");
          await loadModel(modelPath);
        } else {
          setModelStatus("AI model not installed · download once to use offline");
        }
      } catch (error) {
        if (alive) setModelStatus(`Couldn't check model: ${error.message}`);
      }
    })();
    return () => { alive = false; };
  }, []);

  async function persist(next) {
    setMessages(next);
    try { await AsyncStorage.setItem(STORE.history, JSON.stringify(next)); } catch {}
  }

  async function loadModel(path = modelPath) {
    if (sharedContext) { setModelReady(true); setModelStatus("Offline AI ready"); return; }
    setLoadingModel(true);
    setModelStatus("Loading AI model… this can take a little while");
    try {
      sharedContext = await initLlama({
        model: path,
        n_ctx: 4096,
        n_batch: 512,
        n_gpu_layers: 99,
        use_mlock: true
      });
      setModelReady(true);
      setModelStatus("Offline AI ready · no API or internet required");
    } catch (error) {
      sharedContext = null;
      setModelReady(false);
      setModelStatus(`Model couldn't start: ${error.message}`);
      Alert.alert("Couldn't start CART3R AI", `${error.message}\n\nTry closing other apps and reopening CART3R AI. If it keeps happening, delete and download the model again in Settings.`);
    } finally {
      setLoadingModel(false);
    }
  }

  async function downloadModel() {
    if (downloading || loadingModel) return;
    setDownloading(true);
    setDownloadProgress(0);
    setModelStatus("Downloading AI model… keep the app open");
    try {
      const existing = await FileSystem.getInfoAsync(modelPath);
      if (existing.exists) await FileSystem.deleteAsync(modelPath, { idempotent: true });
      const task = FileSystem.createDownloadResumable(
        MODEL_URL,
        modelPath,
        { headers: { "User-Agent": "CART3R-AI-iOS" } },
        (progress) => {
          if (progress.totalBytesExpectedToWrite > 0) {
            setDownloadProgress(Math.min(100, Math.round(progress.totalBytesWritten / progress.totalBytesExpectedToWrite * 100)));
          }
        }
      );
      downloadRef.current = task;
      const result = await task.downloadAsync();
      downloadRef.current = null;
      if (!result?.uri) throw new Error("The model download did not finish.");
      const info = await FileSystem.getInfoAsync(result.uri);
      if (!info.exists || info.size < 500000000) throw new Error("The downloaded model file looks incomplete. Please try again.");
      setDownloadProgress(100);
      setModelStatus("Download complete · preparing offline AI…");
      await loadModel(result.uri);
    } catch (error) {
      downloadRef.current = null;
      setModelStatus(`Download failed: ${error.message}`);
      Alert.alert("Model download failed", `${error.message}\n\nCheck your Wi-Fi and available iPhone storage, then try again.`);
    } finally {
      setDownloading(false);
    }
  }

  async function cancelDownload() {
    try { if (downloadRef.current) await downloadRef.current.cancelAsync(); } catch {}
    downloadRef.current = null;
    setDownloading(false);
    setModelStatus("Download cancelled");
  }

  async function saveSettings() {
    try {
      await AsyncStorage.setItem(STORE.system, systemPrompt.trim() || DEFAULT_SYSTEM);
      setSettingsOpen(false);
      Alert.alert("Saved", "Your CART3R AI instructions were saved on this device.");
    } catch {
      Alert.alert("Couldn't save", "Please try again.");
    }
  }

  async function deleteModel() {
    Alert.alert("Delete offline model?", "This removes the downloaded AI model (about 1.3 GB). You can download it again later.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete model", style: "destructive", onPress: async () => {
        try {
          if (sharedContext?.release) await sharedContext.release();
          sharedContext = null;
          await FileSystem.deleteAsync(modelPath, { idempotent: true });
          setModelReady(false);
          setModelStatus("AI model deleted · download it again whenever you want");
        } catch (error) { Alert.alert("Couldn't delete model", error.message); }
      }}
    ]);
  }

  async function sendMessage() {
    const content = input.trim();
    if (!content || busy) return;
    if (!sharedContext) {
      Alert.alert("Offline AI isn't ready", "Download the AI model in Settings first. The first download needs Wi-Fi; after that, chats work offline.");
      return;
    }
    const next = [...messages, { role: "user", content }];
    setInput("");
    await persist(next);
    setBusy(true);
    try {
      const promptMessages = [
        { role: "system", content: systemPrompt.trim() || DEFAULT_SYSTEM },
        ...next.slice(-16).map(({ role, content: text }) => ({ role, content: text }))
      ];
      const result = await sharedContext.completion({
        messages: promptMessages,
        n_predict: 384,
        temperature: 0.7,
        top_p: 0.9,
        top_k: 40
      });
      const answer = (result?.text || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
      if (!answer) throw new Error("The local model returned an empty answer. Try asking again.");
      await persist([...next, { role: "assistant", content: answer }]);
    } catch (error) {
      await persist([...next, { role: "assistant", content: `I hit a local model error: ${error.message}` }]);
    } finally {
      setBusy(false);
    }
  }

  async function newChat() { await persist([]); }

  function renderMessage({ item }) {
    const mine = item.role === "user";
    return (
      <View style={[styles.bubble, mine ? styles.userBubble : styles.aiBubble]}>
        {!mine && <Text style={styles.role}>CART3R AI</Text>}
        <Text style={styles.messageText}>{item.content}</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <View style={styles.logo}><Text style={styles.logoText}>C</Text></View>
          <View>
            <Text style={styles.brand}>CART3R AI</Text>
            <Text style={styles.subtitle}>PRIVATE · ON-DEVICE AI</Text>
          </View>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.headerButton} onPress={newChat}><Text style={styles.headerButtonText}>＋</Text></TouchableOpacity>
          <TouchableOpacity style={styles.headerButton} onPress={() => setSettingsOpen(true)}><Text style={styles.headerButtonText}>⚙</Text></TouchableOpacity>
        </View>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={8}>
        {messages.length === 0 ? (
          <ScrollView contentContainerStyle={styles.welcome}>
            <View style={styles.bigLogo}><Text style={styles.bigLogoText}>C</Text></View>
            <Text style={styles.welcomeTitle}>Your AI. On your iPhone.</Text>
            <Text style={styles.welcomeCopy}>CART3R AI runs its language model directly on this device. No API keys, subscriptions or internet connection once the model is downloaded.</Text>
            <View style={styles.statusCard}>
              <Text style={styles.statusTitle}>{modelReady ? "●  OFFLINE AI READY" : "○  MODEL NOT INSTALLED"}</Text>
              <Text style={styles.statusCopy}>{modelStatus}</Text>
              {(downloading || downloadProgress > 0) && <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${downloadProgress}%` }]} /></View>}
              {downloading && <Text style={styles.progressText}>{downloadProgress}% downloaded</Text>}
            </View>
            {!modelReady && <TouchableOpacity style={styles.primaryButton} onPress={downloadModel} disabled={downloading || loadingModel}>
              {(downloading || loadingModel) ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryText}>Download offline AI · {MODEL_SIZE}</Text>}
            </TouchableOpacity>}
            {modelReady && <Text style={styles.readyNote}>You're ready. Try asking CART3R something below.</Text>}
            <Text style={styles.modelNote}>First setup requires Wi-Fi and around 2–3 GB of free storage. After setup, the model runs offline.</Text>
            {[
              "Explain a difficult topic simply",
              "Help me plan a Roblox game",
              "Write a Python script",
              "Give me ideas for a new project"
            ].map((s) => (
              <TouchableOpacity key={s} style={styles.suggestion} onPress={() => setInput(s)}>
                <Text style={styles.suggestionText}>{s}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : (
          <FlatList style={styles.chat} contentContainerStyle={styles.chatContent} data={messages} keyExtractor={(_, i) => String(i)} renderItem={renderMessage} />
        )}
        {(busy || loadingModel) && <View style={styles.thinking}><ActivityIndicator color="#FF334F" /><Text style={styles.thinkingText}>{loadingModel ? "Loading local model…" : "CART3R AI is thinking…"}</Text></View>}
        <View style={styles.composer}>
          <TextInput value={input} onChangeText={setInput} placeholder="Message CART3R AI…" placeholderTextColor="#858592" multiline style={styles.input} editable={!busy && modelReady} onSubmitEditing={sendMessage} />
          <TouchableOpacity style={[styles.sendButton, (!input.trim() || busy || !modelReady) && styles.disabled]} onPress={sendMessage} disabled={!input.trim() || busy || !modelReady}>
            <Text style={styles.sendText}>↑</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <Modal visible={settingsOpen} animationType="slide" transparent onRequestClose={() => setSettingsOpen(false)}>
        <View style={styles.modalBackdrop}>
          <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.sheetTitle}>CART3R AI settings</Text>
            <Text style={styles.sheetCopy}>This build uses a local Qwen3 language model through llama.cpp. The model runs on your iPhone; no Gemini, ChatGPT, API key or paid service is connected.</Text>
            <View style={styles.statusCard}>
              <Text style={styles.statusTitle}>{modelReady ? "●  OFFLINE AI READY" : "○  MODEL STATUS"}</Text>
              <Text style={styles.statusCopy}>{modelStatus}</Text>
              {downloading && <Text style={styles.progressText}>{downloadProgress}% downloaded</Text>}
            </View>
            {!modelReady && <TouchableOpacity style={styles.primaryButton} onPress={downloadModel} disabled={downloading || loadingModel}>
              {(downloading || loadingModel) ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryText}>Download / install model · {MODEL_SIZE}</Text>}
            </TouchableOpacity>}
            {downloading && <TouchableOpacity style={styles.secondaryButton} onPress={cancelDownload}><Text style={styles.secondaryText}>Cancel download</Text></TouchableOpacity>}
            {modelReady && <TouchableOpacity style={styles.secondaryButton} onPress={deleteModel}><Text style={styles.dangerText}>Delete downloaded model</Text></TouchableOpacity>}
            <Field label="CART3R AI personality / instructions" value={systemPrompt} onChangeText={setSystemPrompt} />
            <TouchableOpacity style={styles.primaryButton} onPress={saveSettings}><Text style={styles.primaryText}>Save instructions</Text></TouchableOpacity>
            <TouchableOpacity style={styles.closeButton} onPress={() => setSettingsOpen(false)}><Text style={styles.secondaryText}>Close</Text></TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>
      <Text style={styles.footer}>CART3R AI · Runs locally on this device</Text>
    </SafeAreaView>
  );
}

function Field({ label, value, onChangeText }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} multiline autoCapitalize="sentences" autoCorrect style={[styles.fieldInput, { minHeight: 90, textAlignVertical: "top" }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#09090D" }, flex: { flex: 1 },
  header: { minHeight: 68, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: "#30303D", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 }, logo: { width: 40, height: 40, borderRadius: 13, backgroundColor: "#B51632", alignItems: "center", justifyContent: "center" },
  logoText: { color: "#FFF", fontSize: 24, fontWeight: "900" }, brand: { color: "#FFF", fontWeight: "900", letterSpacing: 2, fontSize: 16 }, subtitle: { color: "#A5A5B3", fontSize: 9, letterSpacing: 1.2, marginTop: 3 },
  headerActions: { flexDirection: "row", gap: 8 }, headerButton: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: "#30303D", backgroundColor: "#171720", alignItems: "center", justifyContent: "center" }, headerButtonText: { color: "#FFF", fontSize: 21 },
  welcome: { flexGrow: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 22, paddingVertical: 24 }, bigLogo: { width: 68, height: 68, borderRadius: 22, backgroundColor: "#B51632", alignItems: "center", justifyContent: "center", marginBottom: 18 }, bigLogoText: { color: "#FFF", fontSize: 40, fontWeight: "900" },
  welcomeTitle: { color: "#FFF", fontSize: 25, fontWeight: "800", textAlign: "center" }, welcomeCopy: { color: "#A5A5B3", textAlign: "center", lineHeight: 21, marginTop: 8, marginBottom: 16 },
  statusCard: { width: "100%", padding: 13, borderWidth: 1, borderColor: "#49303A", backgroundColor: "#17121A", borderRadius: 13, marginBottom: 10 }, statusTitle: { color: "#FF8292", fontSize: 11, fontWeight: "900", letterSpacing: 1 }, statusCopy: { color: "#C5C5CF", fontSize: 12, lineHeight: 18, marginTop: 5 }, progressTrack: { height: 6, backgroundColor: "#39313A", borderRadius: 5, overflow: "hidden", marginTop: 10 }, progressFill: { height: 6, backgroundColor: "#FF334F" }, progressText: { color: "#FF9AA7", fontSize: 11, marginTop: 7 },
  primaryButton: { width: "100%", backgroundColor: "#FF334F", borderRadius: 12, padding: 14, alignItems: "center", justifyContent: "center", marginTop: 8, minHeight: 48 }, primaryText: { color: "#FFF", fontWeight: "800", textAlign: "center" }, readyNote: { color: "#FF9AA7", marginVertical: 10, fontSize: 12 }, modelNote: { color: "#858592", fontSize: 11, textAlign: "center", lineHeight: 16, marginVertical: 8 },
  suggestion: { width: "100%", padding: 13, borderWidth: 1, borderColor: "#30303D", backgroundColor: "#15151E", borderRadius: 13, marginTop: 8 }, suggestionText: { color: "#EAEAF0", fontSize: 14 },
  chat: { flex: 1 }, chatContent: { padding: 15, gap: 12 }, bubble: { maxWidth: "88%", padding: 13, borderRadius: 17 }, userBubble: { alignSelf: "flex-end", backgroundColor: "#85152B", borderBottomRightRadius: 5 }, aiBubble: { alignSelf: "flex-start", backgroundColor: "#1A1A24", borderColor: "#30303D", borderWidth: 1, borderBottomLeftRadius: 5 }, role: { color: "#FF8292", fontSize: 10, fontWeight: "800", letterSpacing: 1.2, marginBottom: 5 }, messageText: { color: "#F4F4F7", lineHeight: 21, fontSize: 15 },
  thinking: { flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 17, paddingBottom: 8 }, thinkingText: { color: "#A5A5B3", fontSize: 12 }, composer: { marginHorizontal: 12, marginVertical: 8, padding: 8, borderRadius: 18, borderWidth: 1, borderColor: "#45404B", backgroundColor: "#171720", flexDirection: "row", alignItems: "flex-end" },
  input: { flex: 1, minHeight: 42, maxHeight: 120, color: "#FFF", paddingHorizontal: 8, paddingTop: 10, paddingBottom: 8 }, sendButton: { width: 42, height: 42, borderRadius: 13, backgroundColor: "#FF334F", alignItems: "center", justifyContent: "center" }, disabled: { opacity: 0.45 }, sendText: { color: "#FFF", fontSize: 25, fontWeight: "800", marginTop: -3 },
  footer: { textAlign: "center", color: "#777784", fontSize: 10, paddingBottom: 7 }, modalBackdrop: { flex: 1, backgroundColor: "#000B", justifyContent: "flex-end" }, sheet: { maxHeight: "92%", backgroundColor: "#171720", borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: "#39313A" }, sheetContent: { padding: 20, paddingBottom: 34 },
  sheetTitle: { color: "#FFF", fontSize: 22, fontWeight: "800", marginBottom: 8 }, sheetCopy: { color: "#B7B7C2", lineHeight: 19, marginBottom: 10 }, field: { marginTop: 12 }, fieldLabel: { color: "#B7B7C2", fontSize: 12, marginBottom: 6 }, fieldInput: { color: "#FFF", backgroundColor: "#0D0D13", borderWidth: 1, borderColor: "#393946", borderRadius: 11, padding: 12 },
  secondaryButton: { padding: 13, alignItems: "center", marginTop: 5 }, closeButton: { padding: 12, alignItems: "center" }, secondaryText: { color: "#C5C5CF" }, dangerText: { color: "#FF8292", fontWeight: "700" }
});
