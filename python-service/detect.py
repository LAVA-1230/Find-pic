import io
import requests
import numpy as np
from PIL import Image
import insightface
from insightface.app import FaceAnalysis

# Loaded once at startup — heavyweight, keep in memory
_app = None


def _get_app():
    global _app
    if _app is None:
        _app = FaceAnalysis(name="buffalo_l", providers=["CPUExecutionProvider"])
        _app.prepare(ctx_id=0, det_size=(640, 640))
    return _app


def detect_and_embed(image_url: str) -> list[dict]:
    """
    Download image from Cloudinary URL, run RetinaFace detection
    and AdaFace embedding via insightface buffalo_l model.

    Returns list of:
      { bbox: [x, y, w, h], embedding: [512 floats] }
    """
    response = requests.get(image_url, timeout=15)
    response.raise_for_status()

    img = Image.open(io.BytesIO(response.content)).convert("RGB")
    img_np = np.array(img)

    face_app = _get_app()
    faces = face_app.get(img_np)

    results = []
    for face in faces:
        x1, y1, x2, y2 = face.bbox.astype(int).tolist()
        bbox = [x1, y1, x2 - x1, y2 - y1]  # [x, y, w, h]
        embedding = face.embedding.tolist()   # 512-dim float list
        results.append({"bbox": bbox, "embedding": embedding})

    return results
