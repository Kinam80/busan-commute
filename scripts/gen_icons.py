#!/usr/bin/env python3
"""busan-commute PWA 아이콘(192/512/maskable/apple-touch)과 og:image(1200x630)를 생성한다.

파이썬 Pillow 로만 그린다. 실행: python3 scripts/gen_icons.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "public" / "icons"
ICONS.mkdir(parents=True, exist_ok=True)

FONT_BOLD = "/workspace/.fonts/NotoSansKR.ttf"
FONT_FALLBACK = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"


def font(size: int):
    for path in (FONT_BOLD, FONT_FALLBACK):
        try:
            return ImageFont.truetype(path, size)
        except Exception:
            continue
    return ImageFont.load_default()


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def draw_icon(size: int, maskable: bool = False) -> Image.Image:
    """다크 네이비 둥근 사각형 위에 하늘색 그라디언트 버스+레일 아이콘."""
    scale = 4  # 안티에일리어싱용 4배 슈퍼샘플링
    S = size * scale
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # 배경
    if maskable:
        d.rectangle([0, 0, S, S], fill=(11, 18, 32, 255))
    else:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=(11, 18, 32, 255))

    # 배경 장식(은은한 글로우)
    d.ellipse([-S * 0.2, -S * 0.25, S * 0.9, S * 0.55], fill=(18, 40, 74, 120))
    d.ellipse([S * 0.35, S * 0.5, S * 1.25, S * 1.35], fill=(14, 70, 120, 90))

    # 버스 본체 (마스커블은 안전영역 80% 안에)
    pad = S * (0.20 if maskable else 0.17)
    w = S - 2 * pad
    bx0, by0 = pad, pad + w * 0.02
    bx1, by1 = pad + w, pad + w * 0.96

    # 그라디언트 사각형
    grad = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grad)
    for y in range(int(by0), int(by1) + 1):
        t = (y - by0) / max(1, (by1 - by0))
        col = lerp((56, 189, 248), (37, 99, 235), t)
        gd.line([(bx0, y), (bx1, y)], fill=col + (255,))
    # 둥근 마스크
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([bx0, by0, bx1, by1], radius=w * 0.22, fill=255)
    img.paste(grad, (0, 0), mask)
    d = ImageDraw.Draw(img)

    # 앞유리
    gx0, gy0 = bx0 + w * 0.13, by0 + w * 0.14
    gx1, gy1 = bx1 - w * 0.13, by0 + w * 0.40
    d.rounded_rectangle([gx0, gy0, gx1, gy1], radius=w * 0.07, fill=(224, 242, 254, 255))
    # 유리 반사광
    d.rounded_rectangle([gx0 + w * 0.04, gy0 + w * 0.04, gx0 + w * 0.28, gy1 - w * 0.04], radius=w * 0.03, fill=(255, 255, 255, 190))

    # 헤드라이트 / 바퀴
    cy = by0 + w * 0.66
    r = w * 0.075
    d.ellipse([bx0 + w * 0.12, cy - r, bx0 + w * 0.12 + 2 * r, cy + r], fill=(11, 18, 32, 255))
    d.ellipse([bx1 - w * 0.12 - 2 * r, cy - r, bx1 - w * 0.12, cy + r], fill=(11, 18, 32, 255))
    # 전면선
    d.rounded_rectangle([bx0 + w * 0.16, cy + w * 0.10, bx1 - w * 0.16, cy + w * 0.145], radius=w * 0.025, fill=(224, 242, 254, 220))

    # 아래 레일(지하철 환승 모티프)
    ry = by1 + w * 0.085
    d.rounded_rectangle([bx0 + w * 0.06, ry, bx1 - w * 0.06, ry + w * 0.05], radius=w * 0.025, fill=(56, 189, 248, 255))
    d.rounded_rectangle([bx0 + w * 0.30, ry + w * 0.09, bx1 - w * 0.30, ry + w * 0.125], radius=w * 0.02, fill=(96, 165, 250, 190))

    return img.resize((size, size), Image.LANCZOS)


def draw_og() -> Image.Image:
    W, H = 1200, 630
    img = Image.new("RGB", (W, H), (11, 18, 32))
    d = ImageDraw.Draw(img)
    # 배경 그라디언트
    for y in range(H):
        t = y / H
        col = lerp((13, 25, 48), (7, 12, 24), t)
        d.line([(0, y), (W, y)], fill=col)
    # 글로우
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([650, -200, 1400, 420], fill=(14, 165, 233, 70))
    gd.ellipse([-200, 330, 500, 900], fill=(37, 99, 235, 60))
    img = Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")
    d = ImageDraw.Draw(img)

    d.text((72, 64), "부산 출퇴근", font=font(34), fill=(125, 211, 252))
    d.text((72, 128), "지금 나가면,", font=font(84), fill=(248, 250, 252))
    d.text((72, 232), "몇 시에 양산에 도착할까?", font=font(66), fill=(248, 250, 252))
    d.text((72, 344), "영도구청 88-1  →  중앙동 도보 3분  →  중앙역  →  양산", font=font(34), fill=(148, 163, 184))

    # 카드 미리보기
    d.rounded_rectangle([72, 428, 1128, 566], radius=28, fill=(17, 27, 46), outline=(38, 60, 96), width=2)
    d.text((108, 452), "88-1번 버스", font=font(26), fill=(148, 163, 184))
    d.text((108, 490), "3분 후 · 4정거장", font=font(46), fill=(56, 189, 248))
    d.text((640, 452), "1호선 중앙역 · 양산/노포 방면", font=font(26), fill=(148, 163, 184))
    d.text((640, 490), "08:42 도착 예정", font=font(46), fill=(248, 250, 252))

    # 아이콘
    icon = draw_icon(96)
    img.paste(icon, (1030, 48), icon)
    return img


def main():
    draw_icon(192).save(ICONS / "icon-192.png")
    draw_icon(512).save(ICONS / "icon-512.png")
    draw_icon(512, maskable=True).save(ICONS / "icon-maskable-512.png")
    draw_icon(180).save(ICONS / "apple-touch-icon.png")
    draw_og().save(ROOT / "public" / "og-image.png", optimize=True)
    print("icons + og-image generated")


if __name__ == "__main__":
    main()
