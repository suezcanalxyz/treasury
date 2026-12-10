# Treasury Annotation Basic — Windows pilot v0.8.0

This is an isolated research workspace, with no MT5, broker, wallet or order execution requirements. It does not replace the existing setup or pairings.

## Install and open
1. Install Python 3.12 x64 per user (or reuse the existing Treasury Connect Python environment). Install Ollama using the existing guided setup or its official installer.
2. Wajdi (8 GB): close memory-heavy applications; run `ollama pull qwen3:0.6b` first; optionally try `ollama pull qwen3:1.7b` with at least 3 GB free RAM. Matteo (32 GB): `ollama pull qwen3:4b`. Start Ollama locally (127.0.0.1:11434).
3. Obtain the **Windows CI artifact for this branch**, verify its SHA-256, then run `TreasuryLauncher.exe --annotation` from PowerShell. After normal launcher registration using v0.8.0, `treasury://annotation` also works. The pinned production Setup Center stays unchanged in the pilot. This pilot is unsigned. Do not bypass organizational policies.
4. Open the browser, select candles or draw zones, lines and arrows. Use text immediately. To enable microphone recording, click **Prepare offline voice**, approve the separate environment and model download (faster-whisper 1.1.1, multilingual Tiny CPU INT8). Record up to 20 seconds; review transcription before sending it to AI. AI responses are text by default; optional local OS speech is not open-source TTS.
5. Export JSON before closing the tab. Session state is in memory, not auto-saved. Close the annotation console window to stop the local service.

## Data and limits
XAUUSD historical Treasury archive, M1/M15/H1. Import the existing authenticated history API JSON or a separately provided local snapshot. Replay reveals only closed candles; the initial view contains up to 50 candles, then Next candle or Play reveals subsequent observations. Broker-time data is labelled as such and not silently calibrated. Gaps are preserved. No live feed in this pilot. Voice and AI inference run locally; only explicitly opened archive links and optional dependency/model downloads use the network. No annotations are uploaded. The local token and Origin/Host checks protect the loopback API. The installer downloads dependencies transitively; review/freeze them before broad deployment.

Annotation time and price coordinates are saved with feed timestamps, selected candle and observation snapshot. Transcript is tied to context at recording start; review text before AI submission. This is a turn-based research prototype, not full duplex, not a collaborative session and not a strategy validation engine. There is no server dataset storage or automatic trade execution. Actual performance on 8 GB and 32 GB PCs, microphone support, Coinbase connectivity and Windows installation must be verified. The production launcher manifest remains unchanged until release validation.

## Smoke test
Run `python launcher/annotation_basic.py --self-test`; CI also compiles the launcher and checks embedded JavaScript syntax. Verify on both machines: launch, import a historical XAUUSD JSON, advance replay, verify future candles are absent from AI context, draw/select, record/transcribe, local model response, export, close. Test 8 GB with 0.6B first. Monitor RAM and latency; do not run a live broker workload during the pilot.
