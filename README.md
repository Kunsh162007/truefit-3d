# TrueFit 3D

**1-Credit AI Virtual Try-On, Real-Body Fit X-Ray & 360° 3D Spin** — built for HackTheFashion Global '26.

## Highlights

- **0-Credit Standing Photo Gatekeeper (`@mediapipe/tasks-vision`)**: Blocks close-up selfies before spending any API credit, checks lighting and body tilt, auto-crops shoulders/hips, and scales torso, shoulder, chest, waist, and arm measurements in centimeters from 1 photo + your height.
- **Monocular Depth Refinement (`@huggingface/transformers` / `Depth-Anything-V2-Small`)**: Runs client-side ONNX depth estimation (`q8`) to refine torso depth proportions with a strict geometric fallback.
- **1-Credit Smart Fit Engine + Cut & Fabric Math**: Recommends Slim / Regular / Relaxed size choices across unbranded real garments (`corridornyc.com`), skips size-ups when a garment is already oversized, and checks live `S / M / L / XL` stock before calling the try-on API.
- **0-Credit Color Swatch Recoloring**: Re-colors upper garments directly in the browser using MediaPipe class-4 clothing segmentation in under 50ms.
- **5-Stage Speed Optimization**: In-browser JPEG compression & WASM pre-warm, 24h Clothsy `person_image_id` reuse, singleflight deduplication, L1/KV + browser RAM result caching, and Server-Sent Events (`/api/tryon/[id]/stream`).
- **360° 3D Spin Optimizer (`@gltf-transform/core` + `functions`)**: Deduplicates, welds, quantizes, and prunes `.glb` meshes with optional Modal H100/L4 3D worker hooks (`modal_worker/`).
- **Judge Sandbox (`.jpg` / URL)**: Upload any external garment image or HTTPS URL with an SSRF guard and optional garment measurement card.
- **Practice Mode (`MOCK_MODE=true`)**: Safely test every user flow at zero Clothsy credit cost while checking live key balance at `/api/diagnostics`.

## Quick Start

```bash
npm install
npm run typecheck
npm test
npm run dev
```

Open `http://localhost:3000` and inspect `Store Owner View` -> **Live Tools & System Diagnostics** or `GET /api/diagnostics`.

## Environment Variables

Copy `.env.example` to `.env.local` and configure:

- `MOCK_MODE=true` (set to `false` only when ready to spend live Clothsy credits)
- `CLOTHSY_API_KEY=...`
- `AUTH_SECRET=...` (strong random secret for HMAC session signing)
- Optional scale upgrades: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `R2_*`, `MODAL_3D_ENDPOINT_URL`, `NEXT_PUBLIC_POSTHOG_KEY`

## AWS Amplify Deployment

1. Push repository to GitHub (`amplify.yml` included).
2. Run `aws login` (or open AWS Amplify Hosting Console) -> **Deploy an app** -> select GitHub repo `Kunsh162007/truefit-3d` (`main`).
3. Add environment variables (`MOCK_MODE`, `CLOTHSY_API_KEY`, `AUTH_SECRET`) in **Amplify Hosting -> Environment variables** or run `npm run deploy:amplify` once authenticated.

## License

MIT (`LICENSE`)
