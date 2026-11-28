# CART3R AI — Online providers + local Qwen

## Providers

- **Auto:** tries every configured online provider in order (Gemini, Groq, OpenRouter). If one fails, it tries the next. If all fail, it uses the downloaded local Qwen model.
- **Gemini:** Google Gemini `generateContent` API. Default model: `gemini-3.8-flash`. Existing saved `gemini-2.5-flash` settings are migrated because Google announced the 2.5 API shutdown for 1 December 2026.
- **Groq:** OpenAI-compatible chat completions API. Default model: `openai/gpt-oss-120b`. The previous default, `llama-3.3-70b-versatile`, was retired by Groq in August 2026; existing saved settings are migrated automatically.
- **OpenRouter:** OpenAI-compatible chat completions API. Default model: `openrouter/free`, OpenRouter's free-model router.
- **Offline:** Qwen3 0.6B Q4_K_M runs locally after its one-time download. No API key or internet is needed for local inference.

The ChatGPT/OpenAI provider has been removed. Its previously saved API key and model preference are cleared on first launch of this version. Gemini, Groq and OpenRouter keys remain stored in iOS Keychain using `expo-secure-store`. No API keys are included in the source project.

## Reliability changes

- Auto no longer relies on the operating system's network-reachability flag as a gate. It tests real API requests instead.
- Auto attempts each configured provider with a 9-second per-provider timeout, then falls back to Qwen if available.
- API providers use a dedicated online system prompt; the offline-only prompt is only sent to local Qwen.
- OpenRouter includes its optional app-identification headers and uses the official `openrouter/free` model route by default.
- API responses and error bodies are checked before displaying a result.
- The Groq default model is migrated away from its retired model ID.

## Notes about internet access and cost

Online API providers need internet access and their own API keys. An API connection does not automatically provide live web browsing; CART3R does not currently include a web-search tool. OpenRouter's `openrouter/free` route is listed as free by OpenRouter, but provider limits and availability can change. Other providers may have usage limits or charges, so check the account's provider dashboard. Never put API keys in GitHub or share them in chat.

## Existing data and offline model

The iOS bundle identifier remains `com.cart3r.ai`, and the app keeps the same AsyncStorage history keys and SecureStore keys for Gemini, Groq and OpenRouter. Install the new IPA over the existing app; do not delete the old app first. This is intended to preserve chat history, API keys and downloaded model files.

The compact Qwen3 0.6B model is downloaded separately (about 484 MB). Existing 4B and 1.7B models remain recognised as fallbacks. The larger old model files are removed only after the compact model has successfully loaded.

## Build from Windows using GitHub Actions

1. Extract this ZIP on Windows.
2. Open the existing GitHub repository.
3. Upload the **contents** of `CART3R_AI_Native` to the repository root, replacing the old files. Keep the `.github` folder.
4. Commit the changes.
5. Open **Actions** → **Build unsigned iOS IPA** → **Run workflow**.
6. Download the `CART3R-AI-unsigned-ipa` artifact.
7. Install `CART3R_AI.ipa` over the existing app using Sideloadly.

No local `npm build` is required. GitHub Actions performs the iOS build on its hosted macOS runner.
