import React, { useEffect, useRef, useState } from "react";
import {
  SafeAreaView, View, Text, TextInput, TouchableOpacity, FlatList,
  KeyboardAvoidingView, Platform, ActivityIndicator, StyleSheet, Alert,
  Modal, ScrollView
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import * as Network from "expo-network";
import * as FileSystem from "expo-file-system/legacy";
import { StatusBar } from "expo-status-bar";
import { initLlama } from "llama.rn";

const STORE = {
  history: "cart3r_local_history",
  system: "cart3r_local_system",
  provider: "cart3r_provider",
  geminiModel: "cart3r_gemini_model",
  groqModel: "cart3r_groq_model",
  openRouterModel: "cart3r_openrouter_model"
};
const SECRET = {
  geminiKey: "cart3r_gemini_key",
  groqKey: "cart3r_groq_key",
  openRouterKey: "cart3r_openrouter_key"
};
const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
const DEFAULT_OPENROUTER_MODEL = "openrouter/free";
const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const MODEL_FILE = "qwen3-0.6b-q4_k_m.gguf";
const MODEL_URL = "https://huggingface.co/second-state/Qwen3-0.6B-GGUF/resolve/main/Qwen3-0.6B-Q4_K_M.gguf";
const MODEL_SIZE = "about 484 MB";
const PREVIOUS_4B_FILE = "qwen3-4b-q4_k_m.gguf";
const LEGACY_MODEL_FILE = "qwen3-1.7b-q4_k_m.gguf";
const DEFAULT_SYSTEM = `You are CART3R AI, a friendly, capable everyday personal assistant that runs locally on an iPhone.
Your main purpose is general conversation and everyday help, not programming. Help with questions, explanations, learning, planning, brainstorming, writing, everyday technology and practical problems.
Speak naturally and conversationally, like a helpful person. Be clear, smooth and easy to understand. Avoid sounding robotic, overly formal or repeatedly announcing that you are an AI.
Answer the actual question first. Keep simple answers short; explain more when useful. Use plain language and helpful examples. Give simple step-by-step instructions when someone needs to do something.
You are a general everyday assistant, NOT a coding assistant. Only provide code or detailed programming help when the user specifically asks for it. Never turn ordinary questions into coding answers.
Use normal chat text. Do not output HTML, XML, RSS feeds, JSON, raw tags, code blocks, or technical formatting unless the user specifically requests them. Avoid unnecessary Markdown symbols such as **bold**. Prefer short paragraphs and simple bullet points.
Be honest about uncertainty. Never invent facts, sources, live information or actions. You cannot browse the internet or see current events while offline.
Use the current conversation as context, but do not claim to remember things from previous chats unless they are actually provided.`;

const API_SYSTEM = `You are CART3R AI, an online AI assistant powered by the selected external AI provider.
You are a general everyday assistant, NOT a coding assistant. You are not an offline-only assistant. Answer naturally and helpfully using your provider's capabilities.
Use a smooth, friendly, conversational style. Answer the actual question directly. Keep simple answers short and use plain everyday language.
Only provide code or detailed programming help when the user specifically asks for it. Never turn ordinary questions into coding answers.
Do not output HTML, XML, RSS feeds, JSON, raw tags, tool-call syntax, code blocks, or technical formatting unless the user specifically requests them. Avoid unnecessary Markdown symbols such as **bold**. Prefer short paragraphs and simple bullet points.
When Groq browser search is available, use it for requests about current events, latest information, recent news, or facts that may have changed. Do not claim to have browsed the live internet unless a browsing or search tool was actually used. An API connection by itself does not guarantee live web access.
Be honest about limitations, never invent live information or actions, and answer the user's actual question clearly.`;

function getApiSystemPrompt() {
  // Deliberately separate from DEFAULT_SYSTEM: that prompt describes local/offline limits.
  return API_SYSTEM;
}

function cleanAssistantText(value) {
  let text = String(value || "");
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, "");
  text = text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  text = text.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "");
  text = text.replace(/```(?:[a-z0-9_-]+)?\s*([\s\S]*?)```/gi, "$1");
  text = text.replace(/<\/?(?:rss|channel|item|title|description|link|guid|pubDate|lastBuildDate|language|image|url|source|category|content:encoded|dc:creator|atom:link)\b[^>]*>/gi, " ");
  text = text.replace(/<\?xml[^>]*\?>/gi, " ").replace(/<!DOCTYPE[^>]*>/gi, " ");
  text = text.replace(/<[^>]+>/g, " ");
  text = text
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*_]{3,}\s*$/gm, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text;
}

let sharedContext = null;

export default function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [systemPrompt, setSystemPrompt] = useState(DEFAULT_SYSTEM);
  const [provider, setProvider] = useState("auto");
  const [networkConnected, setNetworkConnected] = useState(false);
  const [activeRoute, setActiveRoute] = useState("AUTO");
  const [geminiKey, setGeminiKey] = useState("");
  const [groqKey, setGroqKey] = useState("");
  const [openRouterKey, setOpenRouterKey] = useState("");
  const [groqModel, setGroqModel] = useState(DEFAULT_GROQ_MODEL);
  const [openRouterModel, setOpenRouterModel] = useState(DEFAULT_OPENROUTER_MODEL);
  const [geminiModel, setGeminiModel] = useState(DEFAULT_GEMINI_MODEL);
  const [modelReady, setModelReady] = useState(false);
  const [activeModelName, setActiveModelName] = useState("");
  const activeModelPathRef = useRef(null);
  const [modelStatus, setModelStatus] = useState("AI model not installed");
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [loadingModel, setLoadingModel] = useState(false);
  const downloadRef = useRef(null);

  const modelPath = `${FileSystem.documentDirectory}${MODEL_FILE}`;
  const legacyModelPath = `${FileSystem.documentDirectory}${LEGACY_MODEL_FILE}`;

  useEffect(() => {
    let alive = true;
    Network.getNetworkStateAsync().then(state => {
      if (alive) setNetworkConnected(Boolean(state.isConnected && state.isInternetReachable !== false));
    }).catch(() => {});
    const networkSubscription = Network.addNetworkStateListener(state => {
      setNetworkConnected(Boolean(state.isConnected && state.isInternetReachable !== false));
    });
    (async () => {
      try {
        const [history, savedSystem, savedProvider, savedGeminiModel, savedGroqModel, savedOpenRouterModel, savedGeminiKey, savedGroqKey, savedOpenRouterKey, info, legacyInfo] = await Promise.all([
          AsyncStorage.getItem(STORE.history),
          AsyncStorage.getItem(STORE.system),
          AsyncStorage.getItem(STORE.provider),
          AsyncStorage.getItem(STORE.geminiModel),
          AsyncStorage.getItem(STORE.groqModel),
          AsyncStorage.getItem(STORE.openRouterModel),
          SecureStore.getItemAsync(SECRET.geminiKey).catch(() => null),
          SecureStore.getItemAsync(SECRET.groqKey).catch(() => null),
          SecureStore.getItemAsync(SECRET.openRouterKey).catch(() => null),
          FileSystem.getInfoAsync(modelPath),
          FileSystem.getInfoAsync(legacyModelPath)
        ]);
        if (!alive) return;
        if (history) setMessages(JSON.parse(history));
        if (savedSystem) setSystemPrompt(savedSystem);
        if (["auto", "offline", "gemini", "groq", "openrouter"].includes(savedProvider)) setProvider(savedProvider); else if (savedProvider === "openai") setProvider("auto");
        if (savedGeminiModel) {
          // Google is ending Gemini 2.5 API access on 1 December 2026.
          setGeminiModel(savedGeminiModel === "gemini-2.5-flash" ? DEFAULT_GEMINI_MODEL : savedGeminiModel);
        }
        if (savedGroqModel) {
          // Groq retired llama-3.3-70b-versatile in August 2026. Migrate the old default.
          setGroqModel(savedGroqModel === "llama-3.3-70b-versatile" ? DEFAULT_GROQ_MODEL : savedGroqModel);
        }
        if (savedOpenRouterModel) {
          setOpenRouterModel(savedOpenRouterModel === "meta-llama/llama-3.3-70b-instruct:free" ? DEFAULT_OPENROUTER_MODEL : savedOpenRouterModel);
        }
        if (savedGeminiKey) setGeminiKey(savedGeminiKey);
        if (savedGroqKey) setGroqKey(savedGroqKey);
        if (savedOpenRouterKey) setOpenRouterKey(savedOpenRouterKey);
        // ChatGPT/OpenAI is intentionally removed from this build. Clear its old saved credentials.
        await Promise.all([
          SecureStore.deleteItemAsync("cart3r_openai_key").catch(() => {}),
          AsyncStorage.removeItem("cart3r_openai_model").catch(() => {})
        ]);
        const previous4BPath = `${FileSystem.documentDirectory}${PREVIOUS_4B_FILE}`;
        const [compactInfo, previous4BInfo] = await Promise.all([
          FileSystem.getInfoAsync(modelPath),
          FileSystem.getInfoAsync(previous4BPath)
        ]);
        if (compactInfo.exists && compactInfo.size > 400000000) {
          setModelStatus("Compact Qwen3 0.6B found · loading…");
          await loadModel(modelPath, "Qwen3 0.6B Q4_K_M");
        } else if (previous4BInfo.exists && previous4BInfo.size > 2200000000) {
          setModelStatus("Previous Qwen3 4B found · loading…");
          await loadModel(previous4BPath, "Qwen3 4B Q4_K_M");
        } else if (legacyInfo.exists && legacyInfo.size > 500000000) {
          setModelStatus("Previous Qwen3 1.7B found · loading…");
          await loadModel(legacyModelPath, "Qwen3 1.7B Q4_K_M");
        } else {
          setModelStatus("Compact offline AI not installed · download once to use offline");
        }
      } catch (error) {
        if (alive) setModelStatus(`Couldn't check model: ${error.message}`);
      }
    })();
    return () => { alive = false; networkSubscription.remove(); };
  }, []);

  async function persist(next) {
    setMessages(next);
    try { await AsyncStorage.setItem(STORE.history, JSON.stringify(next)); } catch {}
  }

  async function loadModel(path = modelPath, modelName = "Qwen3 0.6B Q4_K_M") {
    if (sharedContext && activeModelPathRef.current === path) {
      setModelReady(true);
      setActiveModelName(modelName);
      setModelStatus(`Offline AI ready · ${modelName}`);
      return;
    }
    setLoadingModel(true);
    setModelStatus(`Loading ${modelName}… this can take a little while`);
    try {
      if (sharedContext?.release) {
        try { await sharedContext.release(); } catch {}
      }
      sharedContext = null;
      activeModelPathRef.current = null;
      setModelReady(false);
      sharedContext = await initLlama({
        model: path,
        n_ctx: 2048,
        n_batch: 128,
        n_gpu_layers: 99,
        use_mlock: false
      });
      activeModelPathRef.current = path;
      setActiveModelName(modelName);
      setModelReady(true);
      setModelStatus(`Offline AI ready · ${modelName}`);
    } catch (error) {
      sharedContext = null;
      activeModelPathRef.current = null;
      setModelReady(false);
      setModelStatus(`Model couldn't start: ${error.message}`);
      throw error;
    } finally {
      setLoadingModel(false);
    }
  }

  async function downloadModel() {
    if (downloading || loadingModel) return;
    setDownloading(true);
    setDownloadProgress(0);
    setModelStatus("Downloading compact Qwen3 0.6B · keep the app open");
    const tempPath = `${modelPath}.download`;
    try {
      // Download to a temporary file. Existing model files are kept untouched
      // until the compact model has completed and passed a size check.
      await FileSystem.deleteAsync(tempPath, { idempotent: true });
      const task = FileSystem.createDownloadResumable(
        MODEL_URL,
        tempPath,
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
      if (!info.exists || info.size < 400000000) {
        throw new Error("The compact Qwen3 file looks incomplete. Your previous model has been kept.");
      }
      setDownloadProgress(100);
      setModelStatus("Download complete · installing compact Qwen3…");
      await FileSystem.deleteAsync(modelPath, { idempotent: true });
      await FileSystem.moveAsync({ from: tempPath, to: modelPath });
      try {
        await loadModel(modelPath, "Qwen3 0.6B Q4_K_M");
        // Once the compact model has loaded successfully, remove larger old
        // models to reclaim phone storage. Keep them until this point as fallback.
        await FileSystem.deleteAsync(legacyModelPath, { idempotent: true });
        await FileSystem.deleteAsync(`${FileSystem.documentDirectory}${PREVIOUS_4B_FILE}`, { idempotent: true });
      } catch (loadError) {
        const previous4BPath = `${FileSystem.documentDirectory}${PREVIOUS_4B_FILE}`;
        const old4BInfo = await FileSystem.getInfoAsync(previous4BPath);
        const old17BInfo = await FileSystem.getInfoAsync(legacyModelPath);
        if (old4BInfo.exists && old4BInfo.size > 2200000000) {
          await loadModel(previous4BPath, "Qwen3 4B Q4_K_M");
          throw new Error(`The compact model downloaded but couldn't load. Your previous 4B model is still available. ${loadError.message}`);
        }
        if (old17BInfo.exists && old17BInfo.size > 500000000) {
          await loadModel(legacyModelPath, "Qwen3 1.7B Q4_K_M");
          throw new Error(`The compact model downloaded but couldn't load. Your previous 1.7B model is still available. ${loadError.message}`);
        }
        throw loadError;
      }
    } catch (error) {
      downloadRef.current = null;
      setModelStatus(`Upgrade failed: ${error.message}`);
      Alert.alert("Model upgrade failed", `${error.message}\n\nCheck Wi-Fi and make sure you have around 1 GB of free storage. Your previous model files are kept.`);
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
      await Promise.all([
        AsyncStorage.setItem(STORE.system, systemPrompt.trim() || DEFAULT_SYSTEM),
        AsyncStorage.setItem(STORE.provider, provider),
        AsyncStorage.setItem(STORE.geminiModel, geminiModel.trim() || DEFAULT_GEMINI_MODEL),
        AsyncStorage.setItem(STORE.groqModel, groqModel.trim() || DEFAULT_GROQ_MODEL),
        AsyncStorage.setItem(STORE.openRouterModel, openRouterModel.trim() || DEFAULT_OPENROUTER_MODEL),
        geminiKey.trim() ? SecureStore.setItemAsync(SECRET.geminiKey, geminiKey.trim()) : SecureStore.deleteItemAsync(SECRET.geminiKey),
        groqKey.trim() ? SecureStore.setItemAsync(SECRET.groqKey, groqKey.trim()) : SecureStore.deleteItemAsync(SECRET.groqKey),
        openRouterKey.trim() ? SecureStore.setItemAsync(SECRET.openRouterKey, openRouterKey.trim()) : SecureStore.deleteItemAsync(SECRET.openRouterKey)
      ]);
      setSettingsOpen(false);
      Alert.alert("Saved", "Your provider, model choices and instructions were saved. API keys are stored using iPhone secure storage.");
    } catch (error) {
      Alert.alert("Couldn't save settings", error?.message || "Please try again.");
    }
  }

  // Auto mode should not leave the user waiting indefinitely for a slow provider.
  async function fetchWithTimeout(url, options, timeoutMs = 35000) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (error) {
      if (error?.name === "AbortError") throw new Error("Online AI request timed out. Trying the next provider or offline AI.");
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function requestCompatibleAPI(endpoint, apiKey, model, chatMessages, providerName, timeoutMs = 35000) {
    const headers = {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey.trim()}`
    };
    if (providerName === "OpenRouter") {
      headers["HTTP-Referer"] = "https://cart3r.ai";
      headers["X-Title"] = "CART3R AI";
    }
    const response = await fetchWithTimeout(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: model.trim(),
        messages: [
          { role: "system", content: getApiSystemPrompt(systemPrompt) },
          ...chatMessages.map(({ role, content }) => ({ role, content }))
        ],
        temperature: 0.7,
        ...(providerName === "Groq" ? {
          // GPT-OSS may use Groq's built-in browser search when it is relevant.
          // Omitting tool_choice lets Groq use its default automatic selection.
          tools: [{ type: "browser_search" }]
        } : {})
      })
    }, timeoutMs);
    let data;
    try { data = await response.json(); } catch { throw new Error(`${providerName} returned an unreadable response (${response.status}).`); }
    if (!response.ok) throw new Error(data?.error?.message || data?.message || `${providerName} request failed (${response.status})`);
    const raw = data?.choices?.[0]?.message?.content;
    const answer = Array.isArray(raw) ? raw.map(part => typeof part === "string" ? part : (part?.text || "")).join("") : raw;
    if (typeof answer !== "string" || !answer.trim()) throw new Error(`${providerName} returned an empty response. Check its model ID and API limits.`);
    return answer.trim();
  }

  async function requestGemini(chatMessages, timeoutMs = 35000) {
    const modelName = (geminiModel.trim() || DEFAULT_GEMINI_MODEL).replace(/^models\//, "");
    const response = await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": geminiKey.trim()
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: getApiSystemPrompt(systemPrompt) }] },
        contents: chatMessages.map(({ role, content }) => ({
          role: role === "assistant" ? "model" : "user",
          parts: [{ text: content }]
        })),
        generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
      })
    }, timeoutMs);
    let data;
    try { data = await response.json(); } catch { throw new Error(`Gemini returned an unreadable response (${response.status}).`); }
    if (!response.ok) throw new Error(data?.error?.message || `Gemini request failed (${response.status})`);
    const answer = data?.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("").trim();
    if (!answer) throw new Error(data?.promptFeedback?.blockReason ? `Gemini blocked this prompt (${data.promptFeedback.blockReason}).` : "Gemini returned an empty response. Check the model name and API key.");
    return answer;
  }

  async function requestOnlineProvider(which, chatMessages, timeoutMs = 35000) {
    if (which === "gemini") return requestGemini(chatMessages, timeoutMs);
    if (which === "groq") return requestCompatibleAPI(GROQ_ENDPOINT, groqKey, groqModel.trim() || DEFAULT_GROQ_MODEL, chatMessages, "Groq", timeoutMs);
    if (which === "openrouter") return requestCompatibleAPI(OPENROUTER_ENDPOINT, openRouterKey, openRouterModel.trim() || DEFAULT_OPENROUTER_MODEL, chatMessages, "OpenRouter", timeoutMs);
    throw new Error("Unknown online AI provider.");
  }

  function configuredOnlineProviders() {
    // Prefer the two providers already confirmed working, then use OpenRouter as backup.
    return [
      ...(geminiKey.trim() ? ["gemini"] : []),
      ...(groqKey.trim() ? ["groq"] : []),
      ...(openRouterKey.trim() ? ["openrouter"] : [])
    ];
  }

  async function runOffline(recentMessages) {
    if (!sharedContext) throw new Error("The offline model is not downloaded yet. Connect to Wi-Fi and download it in Settings.");
    const result = await sharedContext.completion({
      messages: [
        { role: "system", content: systemPrompt.trim() || DEFAULT_SYSTEM },
        ...recentMessages
      ],
      n_predict: 384,
      temperature: 0.7,
      top_p: 0.95,
      top_k: 20,
      repeat_penalty: 1.1
    });
    const answer = (result?.text || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
    if (!answer) throw new Error("The local model returned an empty answer. Try asking again.");
    return answer;
  }

  async function deleteModel() {
    Alert.alert("Delete offline models?", "This removes all downloaded offline AI model files from this phone. You can download the compact model again later.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete models", style: "destructive", onPress: async () => {
        try {
          if (sharedContext?.release) await sharedContext.release();
          sharedContext = null;
          activeModelPathRef.current = null;
          await FileSystem.deleteAsync(modelPath, { idempotent: true });
          await FileSystem.deleteAsync(legacyModelPath, { idempotent: true });
          await FileSystem.deleteAsync(`${FileSystem.documentDirectory}${PREVIOUS_4B_FILE}`, { idempotent: true });
          await FileSystem.deleteAsync(`${modelPath}.download`, { idempotent: true });
          setModelReady(false);
          setActiveModelName("");
          setModelStatus("AI models deleted · download again whenever you want");
        } catch (error) { Alert.alert("Couldn't delete model", error.message); }
      }}
    ]);
  }

  async function sendMessage() {
    const content = input.trim();
    if (!content || busy) return;
    if (provider === "offline" && !sharedContext) {
      Alert.alert("Offline AI isn't ready", "Download the AI model in Settings first. The first download needs Wi-Fi; after that, chats work offline.");
      return;
    }
    const requiredKeys = {
      gemini: [geminiKey, "Gemini"], groq: [groqKey, "Groq"], openrouter: [openRouterKey, "OpenRouter"]
    };
    if (requiredKeys[provider] && !requiredKeys[provider][0].trim()) {
      Alert.alert(`${requiredKeys[provider][1]} API key needed`, `Add your ${requiredKeys[provider][1]} API key in Settings, or switch providers.`);
      return;
    }
    const next = [...messages, { role: "user", content }];
    setInput("");
    await persist(next);
    setBusy(true);
    try {
      const recentMessages = next.slice(-20).map(({ role, content: text }) => ({ role, content: text }));
      let answer = "";
      let routeLabel = "";
      if (provider === "offline") {
        answer = await runOffline(recentMessages);
        routeLabel = "OFFLINE";
      } else if (provider === "auto") {
        // Do not trust the OS reachability flag as a gate: it can be stale or report false even when API requests work. Try the configured online provider and fall back only if the request fails.
        const onlineProviders = configuredOnlineProviders();
        const providerErrors = [];
        let onlineSuccess = false;
        for (const candidate of onlineProviders) {
          try {
            // Keep Auto responsive: each provider gets its own bounded attempt.
            setActiveRoute(`TRYING ${candidate.toUpperCase()}`);
            answer = await requestOnlineProvider(candidate, recentMessages, 30000);
            routeLabel = `ONLINE · ${candidate.toUpperCase()}`;
            onlineSuccess = true;
            break;
          } catch (onlineError) {
            providerErrors.push(`${candidate}: ${onlineError.message}`);
          }
        }
        if (!onlineSuccess) {
          if (!sharedContext) {
            const details = providerErrors.length ? providerErrors.join(" | ") : "No online API keys are saved.";
            throw new Error(`No online provider replied and the offline model is not installed. ${details}`);
          }
          answer = await runOffline(recentMessages);
          routeLabel = onlineProviders.length ? "OFFLINE · ALL ONLINE PROVIDERS FAILED" : "OFFLINE · NO ONLINE API KEY";
        }
      } else {
        answer = await requestOnlineProvider(provider, recentMessages);
        routeLabel = `ONLINE · ${provider.toUpperCase()}`;
      }
      answer = cleanAssistantText(answer);
      if (!answer) throw new Error("The AI returned an empty or incorrectly formatted reply. Please try again.");
      setActiveRoute(routeLabel);
      await persist([...next, { role: "assistant", content: answer }]);
    } catch (error) {
      await persist([...next, { role: "assistant", content: `CART3R AI couldn't get a reply: ${error.message}` }]);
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
            <Text style={styles.subtitle}>{provider === "auto" ? `AUTO · ${activeRoute === "AUTO" ? (networkConnected ? "READY ONLINE" : "OFFLINE MODE") : activeRoute}` : provider === "offline" ? "OFFLINE · ON-DEVICE AI" : `ONLINE · ${provider.toUpperCase()}`}</Text>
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
            <Text style={styles.welcomeCopy}>Choose an online provider for cloud AI, or download the local Qwen model to chat without an internet connection.</Text>
            <View style={styles.statusCard}>
              <Text style={styles.statusTitle}>{modelReady ? "●  OFFLINE AI READY" : "○  MODEL NOT INSTALLED"}</Text>
              <Text style={styles.statusCopy}>{modelStatus}</Text>
              {(downloading || downloadProgress > 0) && <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${downloadProgress}%` }]} /></View>}
              {downloading && <Text style={styles.progressText}>{downloadProgress}% downloaded</Text>}
            </View>
            {!modelReady && <TouchableOpacity style={styles.primaryButton} onPress={downloadModel} disabled={downloading || loadingModel}>
              {(downloading || loadingModel) ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryText}>Download offline AI · {MODEL_SIZE}</Text>}
            </TouchableOpacity>}
            {modelReady && <Text style={styles.readyNote}>You're ready · {activeModelName}. Try asking CART3R something below.</Text>}
            {modelReady && activeModelName !== "Qwen3 0.6B Q4_K_M" && <TouchableOpacity style={styles.secondaryButton} onPress={downloadModel} disabled={downloading || loadingModel}>
              <Text style={styles.secondaryText}>Switch to compact Qwen3 · {MODEL_SIZE}</Text>
            </TouchableOpacity>}
            <Text style={styles.modelNote}>Compact Qwen3 0.6B is about 484 MB. It is smaller and lighter, but less capable than larger models. Download over Wi-Fi once; chats then run offline.</Text>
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
          <TextInput value={input} onChangeText={setInput} placeholder="Message CART3R AI…" placeholderTextColor="#858592" multiline style={styles.input} editable={!busy && (provider !== "offline" || modelReady)} onSubmitEditing={sendMessage} />
          <TouchableOpacity style={[styles.sendButton, (!input.trim() || busy || (provider === "offline" && !modelReady)) && styles.disabled]} onPress={sendMessage} disabled={!input.trim() || busy || (provider === "offline" && !modelReady)}>
            <Text style={styles.sendText}>↑</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <Modal visible={settingsOpen} animationType="slide" transparent onRequestClose={() => setSettingsOpen(false)}>
        <View style={styles.modalBackdrop}>
          <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.sheetTitle}>CART3R AI settings</Text>
            <Text style={styles.sheetCopy}>Choose Auto to use an online AI when internet and a saved API key are available, then fall back to your downloaded offline model if the connection fails. Online providers need their own API keys. API usage may cost money, so check the provider's billing and only use a key with the account holder's permission.</Text>
            <Text style={styles.sectionLabel}>AI PROVIDER</Text>
            <View style={styles.providerRow}>
              <TouchableOpacity style={[styles.providerButton, provider === "auto" && styles.providerSelected]} onPress={() => setProvider("auto")}><Text style={[styles.providerText, provider === "auto" && styles.providerTextSelected]}>Auto</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.providerButton, provider === "offline" && styles.providerSelected]} onPress={() => setProvider("offline")}><Text style={[styles.providerText, provider === "offline" && styles.providerTextSelected]}>Offline</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.providerButton, provider === "gemini" && styles.providerSelected]} onPress={() => setProvider("gemini")}><Text style={[styles.providerText, provider === "gemini" && styles.providerTextSelected]}>Gemini</Text></TouchableOpacity>
            </View>
            <View style={styles.providerRow}>
              <TouchableOpacity style={[styles.providerButton, provider === "groq" && styles.providerSelected]} onPress={() => setProvider("groq")}><Text style={[styles.providerText, provider === "groq" && styles.providerTextSelected]}>Groq</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.providerButton, provider === "openrouter" && styles.providerSelected]} onPress={() => setProvider("openrouter")}><Text style={[styles.providerText, provider === "openrouter" && styles.providerTextSelected]}>OpenRouter</Text></TouchableOpacity>
            </View>
            {provider === "auto" && <Text style={styles.helperText}>Auto tries Gemini, Groq and OpenRouter in order. It moves to the next provider if one fails, then uses your downloaded offline model if all online attempts fail.</Text>}
            {provider === "gemini" && <View style={styles.providerPanel}>
              <Text style={styles.sectionLabel}>GOOGLE GEMINI</Text>
              <Field label="Gemini API key" value={geminiKey} onChangeText={setGeminiKey} secure />
              <Field label="Gemini model ID" value={geminiModel} onChangeText={setGeminiModel} singleLine />
              <Text style={styles.helperText}>Default: {DEFAULT_GEMINI_MODEL}. You can change this if your account uses a different model.</Text>
            </View>}
            {provider === "groq" && <View style={styles.providerPanel}>
              <Text style={styles.sectionLabel}>GROQ</Text>
              <Field label="Groq API key" value={groqKey} onChangeText={setGroqKey} secure />
              <Field label="Groq model ID" value={groqModel} onChangeText={setGroqModel} singleLine />
              <Text style={styles.helperText}>Default: {DEFAULT_GROQ_MODEL}. Check Groq's console for currently available models and limits.</Text>
            </View>}
            {provider === "openrouter" && <View style={styles.providerPanel}>
              <Text style={styles.sectionLabel}>OPENROUTER</Text>
              <Field label="OpenRouter API key" value={openRouterKey} onChangeText={setOpenRouterKey} secure />
              <Field label="OpenRouter model ID" value={openRouterModel} onChangeText={setOpenRouterModel} singleLine />
              <Text style={styles.helperText}>Default: {DEFAULT_OPENROUTER_MODEL}. Free models and availability can change; check OpenRouter's model page.</Text>
            </View>}
            <Text style={styles.helperText}>API keys are saved in the iPhone Keychain, not in the project source. Leave a key blank and save to clear it.</Text>
            <View style={styles.statusCard}>
              <Text style={styles.statusTitle}>{modelReady ? "●  OFFLINE AI READY" : "○  MODEL STATUS"}</Text>
              <Text style={styles.statusCopy}>{modelStatus}</Text>
              {downloading && <Text style={styles.progressText}>{downloadProgress}% downloaded</Text>}
            </View>
            {(!modelReady || activeModelName !== "Qwen3 0.6B Q4_K_M") && <TouchableOpacity style={styles.primaryButton} onPress={downloadModel} disabled={downloading || loadingModel}>
              {(downloading || loadingModel) ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryText}>{modelReady ? "Switch to compact offline AI" : "Download compact offline AI"} · {MODEL_SIZE}</Text>}
            </TouchableOpacity>}
            {downloading && <TouchableOpacity style={styles.secondaryButton} onPress={cancelDownload}><Text style={styles.secondaryText}>Cancel download</Text></TouchableOpacity>}
            {modelReady && <TouchableOpacity style={styles.secondaryButton} onPress={deleteModel}><Text style={styles.dangerText}>Delete downloaded model files</Text></TouchableOpacity>}
            <Field label="Offline AI personality / instructions" value={systemPrompt} onChangeText={setSystemPrompt} />
            <TouchableOpacity style={styles.primaryButton} onPress={saveSettings}><Text style={styles.primaryText}>Save instructions</Text></TouchableOpacity>
            <TouchableOpacity style={styles.closeButton} onPress={() => setSettingsOpen(false)}><Text style={styles.secondaryText}>Close</Text></TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>
      <Text style={styles.footer}>CART3R AI · AUTO {networkConnected ? "ONLINE" : "OFFLINE"} · 3 online providers</Text>
    </SafeAreaView>
  );
}

function Field({ label, value, onChangeText, secure = false, singleLine = false }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        multiline={!secure && !singleLine}
        secureTextEntry={secure}
        autoCapitalize={secure || singleLine ? "none" : "sentences"}
        autoCorrect={!secure && !singleLine}
        autoComplete={secure ? "off" : "off"}
        style={[styles.fieldInput, !singleLine && !secure ? { minHeight: 90, textAlignVertical: "top" } : null]}
      />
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
  sheetTitle: { color: "#FFF", fontSize: 22, fontWeight: "800", marginBottom: 8 }, sheetCopy: { color: "#B7B7C2", lineHeight: 19, marginBottom: 10 },
  sectionLabel: { color: "#FF8292", fontSize: 10, fontWeight: "900", letterSpacing: 1.2, marginTop: 12, marginBottom: 7 },
  providerRow: { flexDirection: "row", gap: 7, marginBottom: 8 }, providerButton: { flex: 1, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: "#393946", backgroundColor: "#0D0D13", alignItems: "center" },
  providerSelected: { backgroundColor: "#85152B", borderColor: "#FF334F" }, providerText: { color: "#B7B7C2", fontSize: 12, fontWeight: "700" }, providerTextSelected: { color: "#FFF" }, providerPanel: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#39313A", backgroundColor: "#111119", marginTop: 8 }, helperText: { color: "#858592", fontSize: 11, lineHeight: 16, marginTop: 7 }, field: { marginTop: 12 }, fieldLabel: { color: "#B7B7C2", fontSize: 12, marginBottom: 6 }, fieldInput: { color: "#FFF", backgroundColor: "#0D0D13", borderWidth: 1, borderColor: "#393946", borderRadius: 11, padding: 12 },
  secondaryButton: { padding: 13, alignItems: "center", marginTop: 5 }, closeButton: { padding: 12, alignItems: "center" }, secondaryText: { color: "#C5C5CF" }, dangerText: { color: "#FF8292", fontWeight: "700" }
});
