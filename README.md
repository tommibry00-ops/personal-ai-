# CART3R AI — offline iPhone build

CART3R AI is a React Native / Expo app that runs a language model locally on the iPhone. It does **not** use ChatGPT, Gemini, API keys, cloud inference, subscriptions or token billing.

## What this build includes

- Original black/crimson CART3R AI interface
- Local chat history and editable assistant instructions
- On-device inference using `llama.rn` (llama.cpp with iOS Metal acceleration)
- One-time in-app model download, with progress and cancel controls
- After the model is downloaded, chat works without Wi-Fi or mobile data
- Model deletion control to reclaim storage

## Model and storage

The app downloads **Qwen3-1.7B Q4_K_M GGUF** on first launch. The quantized file is approximately 1.28 GB. Allow around 2–3 GB of free iPhone storage for the model and temporary download/build overhead. The first download needs Wi-Fi. The model is stored in the app's private documents folder and is not bundled inside the IPA, keeping the IPA much smaller.

Model source: `second-state/Qwen3-1.7B-GGUF` on Hugging Face. Qwen3 model family is released under Apache 2.0; check the model repository for the exact redistributed GGUF file and notices. The app uses `llama.rn`, which is MIT-licensed.

A 1.7B model is intentionally small enough for an iPhone, but it is not as capable as a large cloud model. Response speed and quality depend on the phone's available memory, temperature and background activity. This build is text-only; it does not include live web search, cloud tools or image understanding.

## Build from Windows using GitHub Actions

You need a Windows PC, a GitHub account, and Sideloadly on Windows. A Mac is not required because GitHub Actions builds the iOS app on a hosted macOS runner.

1. Extract this ZIP on your Windows PC.
2. Create a **private** GitHub repository.
3. Upload the contents of the `CART3R_AI_Native` folder to the repository root. Make sure `App.js`, `package.json`, `app.json`, and `.github/workflows/build-ios.yml` are at the repository root.
4. Open the repository's **Actions** tab and allow workflows if GitHub asks.
5. Select **Build unsigned iOS IPA**, then choose **Run workflow**.
6. Wait for the workflow to finish. Open the completed run and download the `CART3R-AI-unsigned-IPA` artifact.
7. Extract the downloaded artifact ZIP. It contains `CART3R_AI.ipa`.
8. Connect the iPhone to your Windows PC, open Sideloadly, select `CART3R_AI.ipa`, and sign/install it with your own Apple account.
9. Open CART3R AI while connected to Wi-Fi. Tap **Download offline AI** and leave the app open until the model finishes downloading and loads.
10. Once it says **OFFLINE AI READY**, turn off Wi-Fi/mobile data and try a message to verify offline use.

The IPA is unsigned by design; Sideloadly signs it for your device. Free Apple accounts have signing limitations and the app may need to be re-signed periodically.

## Development notes

- Requires Expo SDK 54 / React Native New Architecture.
- `llama.rn` is a native module. This app must be built as a custom native iOS app; it will not run in Expo Go.
- The GitHub workflow installs npm dependencies, runs Expo prebuild, compiles with Xcode, and uploads an unsigned IPA.
- The model is downloaded at runtime from Hugging Face; the GitHub build does not download or package the 1.28 GB model.
- If the first model download is interrupted, reopen Settings and retry. If a partial file remains, delete the model from Settings if the delete option is available, or reinstall the app to clear its app data.

## Privacy and limitations

Chat prompts and replies are processed by the local model on the iPhone. Chat history is stored in local app storage. The initial model download contacts Hugging Face; after the model is installed, inference itself does not require an internet connection. Do not treat model responses as guaranteed accurate.
