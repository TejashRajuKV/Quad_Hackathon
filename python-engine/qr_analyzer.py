"""Decode QR data from a bounded image on standard input. No network access."""
import io
import json
import sys

import cv2
import numpy as np
from PIL import Image, ImageOps

MAX_INPUT = 10 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 16_000_000


def decode(raw: bytes) -> str | None:
    with Image.open(io.BytesIO(raw), formats=("PNG", "JPEG", "WEBP")) as image:
        if image.width * image.height > Image.MAX_IMAGE_PIXELS:
            raise ValueError("image dimensions exceed limit")
        image = ImageOps.exif_transpose(image)
        image.thumbnail((2400, 2400))
        gray = np.asarray(image.convert("L"))
    data, _, _ = cv2.QRCodeDetector().detectAndDecode(gray)
    return data if 0 < len(data) <= 4096 else None


if __name__ == "__main__":
    try:
        raw = sys.stdin.buffer.read(MAX_INPUT + 1)
        if len(raw) > MAX_INPUT:
            raise ValueError("image exceeds limit")
        print(json.dumps({"payload": decode(raw)}))
    except (OSError, ValueError, cv2.error, Image.DecompressionBombError):
        print(json.dumps({"unavailable": True}))
        sys.exit(1)
