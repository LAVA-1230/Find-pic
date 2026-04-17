from fastapi import FastAPI, HTTPException, Header
from pydantic import BaseModel
from dotenv import load_dotenv
import os

from detect import detect_and_embed

load_dotenv()

app = FastAPI(title="FindPic Inference Service")

INTERNAL_API_KEY = os.getenv("INTERNAL_API_KEY")


def verify_key(x_api_key: str = Header(...)):
    if x_api_key != INTERNAL_API_KEY:
        raise HTTPException(status_code=403, detail="Forbidden")


class DetectRequest(BaseModel):
    image_url: str


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/detect")
def detect(payload: DetectRequest, x_api_key: str = Header(...)):
    verify_key(x_api_key)
    try:
        faces = detect_and_embed(payload.image_url)
        return {"faces": faces}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
