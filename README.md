# CART3R AI — offline iPhone build

CART3R AI is a React Native / Expo app that runs a language model locally on the iPhone. It does **not** use ChatGPT, Gemini, API keys, cloud inference, subscriptions or token billing.

## What this build includes

- Black/crimson CART3R AI interface
- Local chat history and editable assistant instructions
- On-device inference using `llama.rn` (llama.cpp with iOS Metal acceleration)
- Qwen3 4B Q4_K_M as the main model
- Keeps an existing Qwen3 1.7B model as a fallback while the 4B model downloads
- Downloads to a temporary file and checks it before installing, so an interrupted download does not replace the previous model
- Local chat history and up to the latest 20 messages supplied as conversation context
- After the model is downloaded, chat works without Wi-Fi or mobile data

## Model and storage

The app downloads **Qwen3-4B Q4_K_M GGUF** from the official Qwen Hugging Face repository. The file is approximately 2.5 GB. The model is stored in the app's private documents folder and is not bundled inside the IPA, keeping the IPA much smaller.

If an earlier CART3R build already downloaded `qwen3-1.7b-q4_k_m.gguf`, this version detects and loads it. You can continue using it while you decide whether to upgrade. The new 4B model downloads separately; the old model file is not removed by the upgrade. Allow around **5 GB free during the upgrade** for the new download and existing model backup. The first download needs Wi-Fi. Once installed, model inference works offline.

Qwen3 model repository: https://huggingface.co/Qwen/Qwen3-4B-GGUF (Apache 2.0). `llama.rn` is MIT-licensed. Check the upstream repositories for current notices and terms.

A 4B model should provide a noticeable capability improvement over a 1.7B model, but it is still a compact on-device model and will not match the strongest cloud models. Actual speed and memory use depend on available iPhone memory, temperature and background activity. The app is text-only and does not include live web search or image understanding.

## Build from Windows using GitHub Actions

You do **not** need to run `npm build`, install Node, or install Xcode on your Windows PC. GitHub Actions installs the dependencies and builds the unsigned iOS IPA on a hosted macOS runner.

1. Extract this ZIP on your Windows PC.
2. Upload the **contents** of the `CART3R_AI_Native` folder to the root of your existing private GitHub repository, replacing the old project files. Keep the `.github` folder.
3. Open the repository's **Actions** tab and allow workflows if GitHub asks.
4. Select **Build unsigned iOS IPA**, then choose **Run workflow**.
5. Wait for the workflow to finish. Open the completed run and download the `CART3R-AI-unsigned-ipa` artifact.
6. Extract the downloaded artifact ZIP. It contains `CART3R_AI.ipa`.
7. Connect the iPhone to your Windows PC, open Sideloadly, select `CART3R_AI.ipa`, and sign/install it with your own Apple account. Install over the existing app rather than deleting it first if you want to preserve its local chat history and model files.
8. Open CART3R AI. If the 1.7B model is already installed, it should load automatically. Open Settings and choose **Upgrade to Qwen3 4B** when ready. Keep the app open on Wi-Fi until the download and model loading finish.
9. Once it says **OFFLINE AI READY**, turn off Wi-Fi/mobile data and try a message to verify offline use.

The IPA is unsigned by design; Sideloadly signs it for your device. Free Apple accounts have signing limitations and the app may need to be re-signed periodically.

## Development notes

- Expo SDK 54 / React Native New Architecture.
- `llama.rn` is a native module. This app must be built as a custom native iOS app; it will not run in Expo Go.
- The GitHub workflow runs `npm install`, Expo prebuild, Xcode compilation, and IPA packaging automatically.
- The model is downloaded at runtime from Hugging Face; the GitHub build does not download or package the 2.5 GB model.
- The previous 1.7B model remains stored separately as a fallback until you use the in-app delete control.

## Privacy and limitations

Chat prompts and replies are processed by the local model on the iPhone. Chat history is stored in local app storage. The initial model download contacts Hugging Face; after the model is installed, inference itself does not require an internet connection. Do not treat model responses as guaranteed accurate.
