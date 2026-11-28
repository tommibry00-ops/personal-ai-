# CART3R AI — Offline + ChatGPT + Gemini + Groq + OpenRouter iPhone build

This version keeps the existing on-device Qwen3 models and adds optional ChatGPT/OpenAI, Google Gemini, Groq and OpenRouter API connections.

## Included

- Black/crimson CART3R AI interface
- **Offline mode:** uses `llama.rn` with a compact Qwen3 0.6B Q4_K_M model (about 484 MB)
- **ChatGPT mode:** calls the OpenAI Chat Completions API using a model ID and API key you provide
- **Gemini mode:** calls Google's Gemini `generateContent` API using a model ID and API key you provide
- **Groq mode:** calls Groq's OpenAI-compatible chat completions API
- **OpenRouter mode:** calls OpenRouter's OpenAI-compatible chat completions API, including free models when available
- Provider selection in Settings; the selected provider is saved on the device
- API keys stored using `expo-secure-store` (iOS Keychain), not in source files or AsyncStorage
- Existing local chat history and assistant instructions retained
- Existing 4B and 1.7B model files are detected as fallbacks; after the compact model loads successfully, older larger model files are removed to save storage
- No API keys are bundled in the project

## Important about online API modes

ChatGPT, Gemini, Groq and OpenRouter API calls require an internet connection and a separate API key from the relevant provider. API use may incur charges and is separate from a ChatGPT/Gemini consumer subscription. Check current provider pricing and model availability before using a key. Only use an API key with the account holder's permission. Never share your key or commit it to GitHub.

Default model IDs are editable in the app settings:
- OpenAI: `gpt-4o-mini`
- Gemini: `gemini-2.5-flash`
- Groq: `llama-3.3-70b-versatile`
- OpenRouter: `meta-llama/llama-3.3-70b-instruct:free`

If a provider retires or changes a model ID, enter a currently supported model ID in Settings. The app uses the official OpenAI Chat Completions endpoint, Google's Gemini `generateContent` endpoint, and the OpenAI-compatible endpoints published by Groq and OpenRouter.

## Offline mode and existing data

Offline mode uses `llama.rn` and a Qwen3 0.6B Q4_K_M GGUF model (about 484 MB) stored in the app's private documents folder. The model is downloaded separately from the IPA, so the IPA itself stays small. The first model download should be done over Wi-Fi; local inference works without internet after download. Existing Qwen3 4B or 1.7B model files are recognised during the update and are only removed after the smaller model has downloaded and loaded successfully. The compact model uses less storage and memory, but is less capable than larger models.

The app keeps the same iOS bundle identifier (`com.cart3r.ai`) so install the new IPA **over the existing app** rather than deleting the old app first. This is intended to preserve the app's local model files and chat history. SecureStore uses the iOS Keychain for API keys.

## Build from Windows with GitHub Actions

1. Extract this ZIP on Windows.
2. Open your existing private GitHub repository.
3. Upload the **contents** of the `CART3R_AI_Native` folder to the repository root, replacing the previous project files. Keep the `.github` folder.
4. Commit the changes to the same branch used by your existing workflow.
5. Open **Actions** → **Build unsigned iOS IPA** → **Run workflow**.
6. Download the `CART3R-AI-unsigned-ipa` artifact from the completed run and extract it.
7. Use Sideloadly to install `CART3R_AI.ipa` over the existing app.
8. Open CART3R AI → Settings → choose Offline, ChatGPT, Gemini, Groq or OpenRouter → enter the relevant key/model → Save settings.

You do not need to run `npm build` locally. GitHub Actions installs dependencies and compiles the iOS app on its hosted macOS runner.

## Notes

- All four API modes are online services; offline mode remains local.
- Chat history is shared between provider modes in this version. Switching providers does not clear it.
- The API key fields are stored in iOS Keychain via `expo-secure-store`. This is safer than storing keys in plain AsyncStorage, but it does not make an app-distributed personal API key suitable for public release. For a public app, use a private backend.
- The app is for personal use. Verify important AI responses independently.


## Hybrid Auto mode (v1.3.0)
Choose **Auto** in Settings. CART3R checks network connectivity, uses the first configured online provider (Gemini, Groq, OpenRouter, then OpenAI), and falls back to the downloaded local Qwen model if the network is unavailable or the online request fails. The offline model must be downloaded before it can act as the fallback.
