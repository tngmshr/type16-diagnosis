# 一覧用の小さい絵（320px 角）を img/types/*.webp から作る。元の絵を差し替えたら実行する: python work/make_small.py
import os
from PIL import Image
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'img', 'types')
os.makedirs(os.path.join(root, 's'), exist_ok=True)
for f in sorted(os.listdir(root)):
    if f.endswith('.webp'):
        Image.open(os.path.join(root, f)).convert('RGB').resize((320, 320), Image.LANCZOS).save(
            os.path.join(root, 's', f), quality=82, method=6)
