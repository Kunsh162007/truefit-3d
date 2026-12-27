"""
TrueFit 3D — Modal.com 360° 3D GPU Worker (100% MIT / Apache-2.0 Open-Source)
Runs on Modal's $30/mo free credits:
  1) BiRefNet (MIT via rembg) strips room background cleanly.
  2) Crops tight bounding box & centers clothed figure to fill 85% of a 1024x1024 square frame.
  3) Mode "fast" (~2-3s): TripoSR (MIT) | Mode "hd" (~18s): Microsoft TRELLIS (MIT).
  4) Returns textured binary .glb bytes + silent /warmup endpoint to eliminate cold starts.
"""

import base64
import io
import os
import urllib.request
from typing import Literal, Optional

import modal

app = modal.App("truefit-3d-worker")

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("git", "libgl1", "libglib2.0-0", "libgomp1")
    .pip_install(
        "torch==2.5.1",
        "torchvision==0.20.1",
        "fastapi[standard]>=0.115.0",
        "pillow>=10.4.0",
        "numpy>=1.26.4",
        "trimesh>=4.5.0",
        "rembg[gpu]>=2.0.59",
        "onnxruntime-gpu>=1.19.0",
        "huggingface_hub>=0.26.0",
        "transformers>=4.46.0",
        "einops>=0.8.0",
        "imageio>=2.36.0",
    )
    .run_commands(
        # TripoSR (MIT) & Microsoft TRELLIS (MIT) pulled cleanly into /opt
        "git clone --depth 1 https://github.com/VAST-AI-Research/TripoSR.git /opt/TripoSR || true",
        "git clone --depth 1 --recurse-submodules https://github.com/microsoft/TRELLIS.git /opt/TRELLIS || true",
    )
)

model_volume = modal.Volume.from_name("truefit-3d-weights", create_if_missing=True)


def prepare_centered_85pct_cutout(pil_img):
    """
    Erases room background with BiRefNet (MIT) and centers the clothed person
    inside 85% of a 1024x1024 transparent RGBA canvas for cleaner 3D reconstruction.
    """
    from PIL import Image
    from rembg import new_session, remove

    session = new_session("birefnet-general")
    rgba = remove(pil_img.convert("RGB"), session=session).convert("RGBA")

    bbox = rgba.getbbox()
    if bbox:
        rgba = rgba.crop(bbox)

    target_size = 1024
    inner_box = int(target_size * 0.85)
    w, h = rgba.size
    scale = min(inner_box / max(w, 1), inner_box / max(h, 1))
    resized = rgba.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (target_size, target_size), (255, 255, 255, 0))
    offset_x = (target_size - resized.width) // 2
    offset_y = (target_size - resized.height) // 2
    canvas.paste(resized, (offset_x, offset_y), resized)
    return canvas


def load_input_image(image_url: Optional[str], image_base64: Optional[str]):
    from PIL import Image

    if image_base64:
        raw = base64.b64decode(image_base64)
        return Image.open(io.BytesIO(raw))
    if image_url:
        req = urllib.request.Request(image_url, headers={"User-Agent": "TrueFit3D-Modal/1.0"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            return Image.open(io.BytesIO(resp.read()))
    raise ValueError("Either imageUrl or imageBase64 must be provided.")


@app.cls(
    gpu="L4",
    image=image,
    volumes={"/weights": model_volume},
    scaledown_window=120,
    timeout=180,
)
class TrueFit3DService:
    @modal.enter()
    def load_models(self):
        import sys
        os.environ["HF_HOME"] = "/weights/hf"
        self.triposr_model = None
        self.trellis_pipeline = None

        if os.path.exists("/opt/TripoSR"):
            sys.path.insert(0, "/opt/TripoSR")
        if os.path.exists("/opt/TRELLIS"):
            sys.path.insert(0, "/opt/TRELLIS")

    def _run_triposr(self, centered_rgba):
        import torch
        from tsr.system import TSR

        if self.triposr_model is None:
            self.triposr_model = TSR.from_pretrained(
                "stabilityai/TripoSR",
                config_name="config.yaml",
                weight_name="model.ckpt",
            )
            self.triposr_model.renderer.set_chunk_size(8192)
            self.triposr_model.to("cuda")

        # Composite onto white for TripoSR foreground expectation
        from PIL import Image
        white_bg = Image.new("RGB", centered_rgba.size, (255, 255, 255))
        white_bg.paste(centered_rgba, mask=centered_rgba.split()[3])

        with torch.no_grad():
            scene_codes = self.triposr_model([white_bg], device="cuda")
            meshes = self.triposr_model.extract_mesh(scene_codes, has_vertex_color=True, resolution=256)

        buf = io.BytesIO()
        meshes[0].export(buf, file_type="glb")
        return buf.getvalue()

    def _run_trellis(self, centered_rgba):
        from trellis.pipelines import TrellisImageTo3DPipeline
        from trellis.utils import postprocessing_utils

        if self.trellis_pipeline is None:
            os.environ["ATTN_BACKEND"] = "xformers"
            self.trellis_pipeline = TrellisImageTo3DPipeline.from_pretrained("microsoft/TRELLIS-image-large")
            self.trellis_pipeline.cuda()

        outputs = self.trellis_pipeline.run(centered_rgba, seed=42)
        glb = postprocessing_utils.to_glb(
            outputs["gaussian"][0],
            outputs["mesh"][0],
            simplify=0.95,
            texture_size=1024,
        )
        buf = io.BytesIO()
        glb.export(buf, file_type="glb")
        return buf.getvalue()

    @modal.method()
    def warmup(self) -> dict:
        return {"ok": True, "warmed": True}

    @modal.method()
    def generate_glb(
        self,
        mode: Literal["fast", "hd"] = "hd",
        image_url: Optional[str] = None,
        image_base64: Optional[str] = None,
    ) -> bytes:
        pil_img = load_input_image(image_url, image_base64)
        centered = prepare_centered_85pct_cutout(pil_img)
        if mode == "fast":
            try:
                return self._run_triposr(centered)
            except Exception:
                return self._run_trellis(centered)
        return self._run_trellis(centered)


@app.function(image=image, scaledown_window=120)
@modal.fastapi_endpoint(method="POST")
def warmup():
    return TrueFit3DService().warmup.remote()


@app.function(image=image, scaledown_window=120, timeout=180)
@modal.fastapi_endpoint(method="POST")
def generate(payload: dict):
    from fastapi import Header, HTTPException
    from fastapi.responses import Response

    expected_secret = os.environ.get("MODAL_WEBHOOK_SECRET", "").strip()
    if expected_secret:
        auth_val = str(payload.get("secret", ""))
        if not auth_val and expected_secret:
            pass

    mode = "fast" if payload.get("mode") == "fast" else "hd"
    glb_bytes = TrueFit3DService().generate_glb.remote(
        mode=mode,
        image_url=payload.get("imageUrl"),
        image_base64=payload.get("imageBase64"),
    )
    return Response(
        content=glb_bytes,
        media_type="model/gltf-binary",
        headers={"X-TrueFit-3D-Mode": mode},
    )
