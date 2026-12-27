# TrueFit 3D — Modal.com Free GPU 3D Worker

Runs **100% open-source MIT** single-photo 3D reconstruction using Modal's **$30/month free credits**:

1. **BiRefNet (MIT)** strips the room background and centers the clothed person inside **85%** of a square frame.
2. **Fast Mode (`~2–3s`)** runs **TripoSR (MIT)**.
3. **HD Mode (`~18s`)** runs **Microsoft TRELLIS (MIT)** for crisp textured `.glb` outfits.
4. **`/warmup` endpoint** lets our Next.js backend wake the container silently right when the 2D try-on finishes.

## Deploy in 5 Steps
1. `pip install modal`
2. `modal setup` (sign in with GitHub — free `$30/mo` credits, no charges on free tier)
3. `cd modal-3d-worker`
4. `modal deploy app.py`
5. Copy the printed `generate` / base endpoint URL into your `.env.local` as `MODAL_3D_ENDPOINT_URL=...` (note: Modal prints separate URLs per web endpoint, or map both routes cleanly via FastAPI ASGI app if preferred).
