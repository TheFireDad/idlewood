import * as THREE from 'three';

interface PbrTextureBundle {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Canonical Idlewood palette constants matching docs/art-style.md.
 */
export const ART_PALETTE = {
  oakBase: '#7E4C28',
  oakSeam: '#5A3318',
  rustedIronBase: '#4A3F38',
  rustedIronMottle: '#6E5544',
  forgedIronBase: '#666970',
  forgedIronRivet: '#8A8D93',
  burlapBase: '#9E937C',
  burlapFill: '#C9C0A8',
  beeswax: '#D8C798',
} as const;

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function drawWrapped(size: number, drawFn: (ox: number, oy: number) => void): void {
  for (const ox of [-size, 0, size]) {
    for (const oy of [-size, 0, size]) {
      drawFn(ox, oy);
    }
  }
}

function buildPbrBundle(
  size: number,
  repeatX: number,
  repeatY: number,
  paint: (
    albedo: CanvasRenderingContext2D,
    bump: CanvasRenderingContext2D,
    rough: CanvasRenderingContext2D,
    size: number,
  ) => void,
): PbrTextureBundle {
  const [ac, aCtx] = createCanvas(size);
  const [bc, bCtx] = createCanvas(size);
  const [rc, rCtx] = createCanvas(size);
  paint(aCtx, bCtx, rCtx, size);
  return {
    map: finalizeTexture(ac, repeatX, repeatY, true),
    bumpMap: finalizeTexture(bc, repeatX, repeatY, false),
    roughnessMap: finalizeTexture(rc, repeatX, repeatY, false),
  };
}

/**
 * Meadow grass + clover & earthy soil mottling (vertexColors-compatible neutral tint).
 */
function createMeadowTerrainPbr(): PbrTextureBundle {
  return buildPbrBundle(256, 36, 36, (a, b, r, s) => {
    const rng = makeRng(101);
    a.fillStyle = '#cfdac4';
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#787878';
    b.fillRect(0, 0, s, s);
    r.fillStyle = '#ececec';
    r.fillRect(0, 0, s, s);

    for (let i = 0; i < 65; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rad = 10 + rng() * 24;
      const warm = rng() > 0.48;
      drawWrapped(s, (ox, oy) => {
        a.fillStyle = warm ? 'rgba(176, 165, 138, 0.14)' : 'rgba(128, 166, 108, 0.16)';
        a.beginPath();
        a.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        a.fill();

        b.fillStyle = warm ? 'rgba(95,95,95,0.2)' : 'rgba(155,155,155,0.18)';
        b.beginPath();
        b.arc(x + ox, y + oy, rad * 0.8, 0, Math.PI * 2);
        b.fill();
      });
    }

    for (let i = 0; i < 550; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const len = 5 + rng() * 9;
      const ang = -Math.PI * 0.5 + (rng() - 0.5) * 0.9;
      const shade = Math.floor(175 + rng() * 55);
      const bx = x + Math.cos(ang) * len;
      const by = y + Math.sin(ang) * len;
      drawWrapped(s, (ox, oy) => {
        a.strokeStyle = `rgba(${shade - 12}, ${shade + 14}, ${shade - 22}, 0.42)`;
        a.lineWidth = 1.4;
        a.beginPath();
        a.moveTo(x + ox, y + oy);
        a.lineTo(bx + ox, by + oy);
        a.stroke();

        b.strokeStyle = 'rgba(210,210,210,0.32)';
        b.lineWidth = 1.2;
        b.beginPath();
        b.moveTo(x + ox, y + oy);
        b.lineTo(bx + ox, by + oy);
        b.stroke();
      });
    }
  });
}

/**
 * Packed dirt road with pebbles, wheel ruts, and matte mud grit.
 */
function createPackedDirtPbr(): PbrTextureBundle {
  return buildPbrBundle(256, 2, 2, (a, b, r, s) => {
    const rng = makeRng(202);
    a.fillStyle = '#9c7a50';
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, s, s);
    r.fillStyle = '#e8e8e8';
    r.fillRect(0, 0, s, s);

    for (let i = 0; i < 80; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rx = 10 + rng() * 28;
      const ry = 8 + rng() * 22;
      const dark = rng() > 0.52;
      drawWrapped(s, (ox, oy) => {
        a.fillStyle = dark ? 'rgba(96, 68, 40, 0.28)' : 'rgba(186, 154, 110, 0.22)';
        a.beginPath();
        a.ellipse(x + ox, y + oy, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
        a.fill();

        r.fillStyle = dark ? 'rgba(200, 200, 200, 0.35)' : 'rgba(245, 245, 245, 0.35)';
        r.beginPath();
        r.ellipse(x + ox, y + oy, rx, ry, 0, 0, Math.PI * 2);
        r.fill();
      });
    }

    for (let i = 0; i < 240; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rad = 1.4 + rng() * 3.8;
      const v = Math.floor(110 + rng() * 72);
      drawWrapped(s, (ox, oy) => {
        a.fillStyle = `rgb(${v + 12}, ${v + 4}, ${v - 10})`;
        a.beginPath();
        a.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        a.fill();

        b.fillStyle = '#dcdcdc';
        b.beginPath();
        b.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        b.fill();
      });
    }
  });
}

/**
 * Warm Oak Wood planks matching exact palette (#7E4C28 base, #5A3318 bold grooves & grain).
 * Supports both horizontal (floors/fences/beams) and vertical (doors/barrels/shields) plank orientation.
 */
function createWarmOakPlanksPbr(
  seed: number,
  baseHex: string,
  seamHex: string,
  plankCount: number,
  vertical: boolean,
  repeatX = 1,
  repeatY = 1,
): PbrTextureBundle {
  return buildPbrBundle(256, repeatX, repeatY, (a, b, r, s) => {
    const rng = makeRng(seed);
    a.fillStyle = baseHex;
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#929292';
    b.fillRect(0, 0, s, s);
    // Target roughness map range: ~0.78–0.90 (200–232)
    r.fillStyle = '#d4d4d4';
    r.fillRect(0, 0, s, s);

    if (vertical) {
      a.save();
      b.save();
      r.save();
      a.translate(s, 0);
      a.rotate(Math.PI / 2);
      b.translate(s, 0);
      b.rotate(Math.PI / 2);
      r.translate(s, 0);
      r.rotate(Math.PI / 2);
    }

    const rowH = s / plankCount;
    for (let row = 0; row < plankCount; row++) {
      const y = row * rowH;
      // Subtle weathered plank-to-plank variation
      const delta = (rng() - 0.5) * 28;
      a.fillStyle =
        delta > 0 ? `rgba(220, 168, 108, ${delta / 255})` : `rgba(42, 22, 8, ${-delta / 255})`;
      a.fillRect(0, y, s, rowH);

      // Mottled wood weathering blotches
      for (let m = 0; m < 8; m++) {
        const mx = rng() * s;
        const my = y + rng() * rowH;
        a.fillStyle = rng() > 0.5 ? 'rgba(90, 51, 24, 0.22)' : 'rgba(164, 110, 62, 0.14)';
        a.beginPath();
        a.ellipse(mx, my, 18 + rng() * 24, 5 + rng() * 6, 0, 0, Math.PI * 2);
        a.fill();

        r.fillStyle = rng() > 0.5 ? 'rgba(205,205,205,0.4)' : 'rgba(236,236,236,0.4)';
        r.fillRect(mx - 14, my - 4, 28, 8);
      }

      // Pronounced hand-planed wood grain streaks (#5A3318)
      for (let g = 0; g < 22; g++) {
        const gy = y + 3 + rng() * (rowH - 6);
        a.strokeStyle = seamHex;
        a.globalAlpha = 0.24 + rng() * 0.26;
        a.lineWidth = 1.1 + rng() * 1.6;
        a.beginPath();
        a.moveTo(0, gy);
        a.bezierCurveTo(
          s * 0.33,
          gy + (rng() - 0.5) * 6,
          s * 0.66,
          gy + (rng() - 0.5) * 6,
          s,
          gy,
        );
        a.stroke();

        b.strokeStyle = 'rgba(110,110,110,0.42)';
        b.lineWidth = 1.2;
        b.beginPath();
        b.moveTo(0, gy);
        b.lineTo(s, gy);
        b.stroke();
      }
      a.globalAlpha = 1;

      // Occasional oak knot
      if (rng() > 0.4) {
        const kx = 24 + rng() * (s - 48);
        const ky = y + rowH * (0.3 + rng() * 0.4);
        a.fillStyle = seamHex;
        a.globalAlpha = 0.62;
        a.beginPath();
        a.ellipse(kx, ky, 8 + rng() * 5, 3.5 + rng() * 2, 0, 0, Math.PI * 2);
        a.fill();
        a.globalAlpha = 1;
        b.fillStyle = '#383838';
        b.beginPath();
        b.ellipse(kx, ky, 7, 3.2, 0, 0, Math.PI * 2);
        b.fill();
      }

      // Bold beveled plank groove seam
      a.fillStyle = '#3c200d';
      a.fillRect(0, y, s, 3.8);
      a.fillStyle = 'rgba(220, 168, 114, 0.18)';
      a.fillRect(0, y + 3.8, s, 1.5);
      b.fillStyle = '#181818';
      b.fillRect(0, y, s, 4.0);
      r.fillStyle = '#f2f2f2';
      r.fillRect(0, y, s, 4.0);

      // End-butt seam
      const jointX = ((row * 97 + 44) % (s - 48)) + 24;
      a.fillStyle = '#3c200d';
      a.fillRect(jointX, y, 2.6, rowH);
      b.fillStyle = '#202020';
      b.fillRect(jointX, y, 2.6, rowH);
    }

    if (vertical) {
      a.restore();
      b.restore();
      r.restore();
    }
  });
}

/**
 * Dark Rusted Iron (#4A3F38 base, #6E5544 mottled rust) — roughness 0.62–0.75, metalness 0.68.
 */
function createDarkRustedIronPbr(): PbrTextureBundle {
  return buildPbrBundle(256, 2, 2, (a, b, r, s) => {
    const rng = makeRng(501);
    a.fillStyle = ART_PALETTE.rustedIronBase;
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#848484';
    b.fillRect(0, 0, s, s);
    r.fillStyle = '#b4b4b4';
    r.fillRect(0, 0, s, s);

    // Mottled rust patches (#6E5544) & forged pits
    for (let i = 0; i < 150; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rad = 5 + rng() * 18;
      const isRust = rng() > 0.38;
      drawWrapped(s, (ox, oy) => {
        a.fillStyle = isRust ? 'rgba(110, 85, 68, 0.36)' : 'rgba(38, 32, 28, 0.34)';
        a.beginPath();
        a.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        a.fill();

        b.fillStyle = isRust ? 'rgba(165, 165, 165, 0.35)' : 'rgba(55, 55, 55, 0.45)';
        b.beginPath();
        a.arc(x + ox, y + oy, rad * 0.75, 0, Math.PI * 2);
        b.fill();

        r.fillStyle = isRust ? 'rgba(208, 208, 208, 0.45)' : 'rgba(148, 148, 148, 0.4)';
        r.beginPath();
        r.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        r.fill();
      });
    }
  });
}

/**
 * Cool Forged Iron / Bands (#666970 base, #8A8D93 edge/hammer highlights, subtle rust wear)
 * — roughness 0.55–0.70, metalness 0.76.
 */
function createCoolForgedIronPbr(): PbrTextureBundle {
  return buildPbrBundle(256, 2, 2, (a, b, r, s) => {
    const rng = makeRng(505);
    a.fillStyle = ART_PALETTE.forgedIronBase;
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#888888';
    b.fillRect(0, 0, s, s);
    r.fillStyle = '#a2a2a2';
    r.fillRect(0, 0, s, s);

    // Hammered dimples & brushed metallic mottle
    for (let i = 0; i < 190; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rad = 4 + rng() * 12;
      const roll = rng();
      drawWrapped(s, (ox, oy) => {
        if (roll < 0.42) {
          a.fillStyle = 'rgba(138, 141, 147, 0.26)'; // #8A8D93 forged highlight
        } else if (roll < 0.78) {
          a.fillStyle = 'rgba(54, 56, 62, 0.30)';
        } else {
          a.fillStyle = 'rgba(110, 85, 68, 0.24)'; // subtle rust speckling
        }
        a.beginPath();
        a.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        a.fill();

        b.fillStyle = roll < 0.5 ? 'rgba(65,65,65,0.45)' : 'rgba(182,182,182,0.38)';
        b.beginPath();
        b.arc(x + ox, y + oy, rad * 0.75, 0, Math.PI * 2);
        b.fill();

        r.fillStyle = roll < 0.5 ? 'rgba(135,135,135,0.4)' : 'rgba(190,190,190,0.4)';
        r.beginPath();
        r.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        r.fill();
      });
    }
  });
}

/**
 * Woven Burlap / Linen (#9E937C base, #C9C0A8 woven fill) — roughness 0.90–0.98, metalness 0.0.
 */
function createBurlapLinenPbr(): PbrTextureBundle {
  return buildPbrBundle(128, 3, 3, (a, b, r, s) => {
    const rng = makeRng(612);
    a.fillStyle = ART_PALETTE.burlapBase;
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, s, s);
    r.fillStyle = '#f0f0f0';
    r.fillRect(0, 0, s, s);

    const step = 4;
    for (let y = 0; y < s; y += step) {
      for (let x = 0; x < s; x += step) {
        const alt = (x / step + y / step) % 2 === 0;
        a.fillStyle = alt ? 'rgba(201, 192, 168, 0.42)' : 'rgba(92, 82, 65, 0.24)';
        a.fillRect(x, y, step - 0.5, step - 0.5);
        b.fillStyle = alt ? '#c2c2c2' : '#525252';
        b.fillRect(x, y, step - 0.5, step - 0.5);
      }
    }

    // Subtle organic fiber mottling
    for (let i = 0; i < 40; i++) {
      const x = rng() * s;
      const y = rng() * s;
      a.fillStyle = rng() > 0.5 ? 'rgba(201, 192, 168, 0.16)' : 'rgba(84, 72, 54, 0.14)';
      a.beginPath();
      a.arc(x, y, 6 + rng() * 12, 0, Math.PI * 2);
      a.fill();
    }
  });
}

/**
 * Neutral woven cloth base (tinted cleanly per tunic/rug/bed quilt color, matte roughness 0.93).
 */
function createWovenFabricPbr(): PbrTextureBundle {
  return buildPbrBundle(128, 3, 3, (a, b, r, s) => {
    a.fillStyle = '#e8e2d5';
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, s, s);
    r.fillStyle = '#f2f2f2';
    r.fillRect(0, 0, s, s);

    const step = 4;
    for (let y = 0; y < s; y += step) {
      for (let x = 0; x < s; x += step) {
        const alt = (x / step + y / step) % 2 === 0;
        a.fillStyle = alt ? 'rgba(255,255,255,0.16)' : 'rgba(40,32,24,0.16)';
        a.fillRect(x, y, step - 0.5, step - 0.5);
        b.fillStyle = alt ? '#bcbcbc' : '#565656';
        b.fillRect(x, y, step - 0.5, step - 0.5);
      }
    }
  });
}

/**
 * Beeswax candle texture (#D8C798 base with subtle soft melted drips, matte waxy finish).
 */
function createBeeswaxPbr(): PbrTextureBundle {
  return buildPbrBundle(128, 1, 1, (a, b, r, s) => {
    const rng = makeRng(719);
    a.fillStyle = ART_PALETTE.beeswax;
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#888888';
    b.fillRect(0, 0, s, s);
    r.fillStyle = '#cccccc';
    r.fillRect(0, 0, s, s);

    for (let i = 0; i < 45; i++) {
      const x = rng() * s;
      const y = rng() * s;
      a.fillStyle = rng() > 0.5 ? 'rgba(244, 232, 196, 0.25)' : 'rgba(176, 152, 98, 0.22)';
      a.beginPath();
      a.ellipse(x, y, 4 + rng() * 6, 12 + rng() * 20, 0, 0, Math.PI * 2);
      a.fill();
      b.fillStyle = 'rgba(180,180,180,0.35)';
      b.beginPath();
      b.ellipse(x, y, 4, 12, 0, 0, Math.PI * 2);
      b.fill();
    }
  });
}

/**
 * Rough-hewn medieval masonry stone blocks with mortar joints.
 */
function createRoughStonePbr(seed: number, tint = '#8b867d', repeatX = 1, repeatY = 1): PbrTextureBundle {
  return buildPbrBundle(256, repeatX, repeatY, (a, b, r, s) => {
    const rng = makeRng(seed);
    a.fillStyle = '#555149';
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#282828';
    b.fillRect(0, 0, s, s);
    r.fillStyle = '#f2f2f2';
    r.fillRect(0, 0, s, s);

    const rows = 5;
    const rowH = s / rows;
    const baseCol = new THREE.Color(tint);

    for (let row = 0; row < rows; row++) {
      const cols = 4;
      const colW = s / cols;
      const offset = (row % 2) * (colW * 0.5);
      for (let col = -1; col <= cols; col++) {
        const bx = col * colW + offset + 3;
        const by = row * rowH + 3;
        const bw = colW - 6;
        const bh = rowH - 6;

        const c = baseCol.clone().offsetHSL((rng() - 0.5) * 0.02, (rng() - 0.5) * 0.06, (rng() - 0.5) * 0.1);
        a.fillStyle = `#${c.getHexString()}`;
        a.fillRect(bx, by, bw, bh);

        const bumpVal = Math.floor(150 + rng() * 65);
        b.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
        b.fillRect(bx, by, bw, bh);

        const roughVal = Math.floor(210 + rng() * 40);
        r.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
        r.fillRect(bx, by, bw, bh);

        for (let k = 0; k < 16; k++) {
          const sx = bx + rng() * bw;
          const sy = by + rng() * bh;
          a.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(20,18,16,0.14)';
          a.fillRect(sx, sy, 4 + rng() * 8, 3 + rng() * 5);
        }
      }
    }
  });
}

/**
 * Warm weathered lime plaster wall with matte trowel grain.
 */
function createLimePlasterPbr(): PbrTextureBundle {
  return buildPbrBundle(256, 2, 2, (a, b, r, s) => {
    const rng = makeRng(303);
    a.fillStyle = '#e5d8bf';
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#888888';
    b.fillRect(0, 0, s, s);
    r.fillStyle = '#eaeaea';
    r.fillRect(0, 0, s, s);

    for (let i = 0; i < 160; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rad = 8 + rng() * 24;
      const warm = rng() > 0.5;
      drawWrapped(s, (ox, oy) => {
        a.fillStyle = warm ? 'rgba(200, 182, 148, 0.18)' : 'rgba(252, 246, 232, 0.14)';
        a.beginPath();
        a.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        a.fill();

        b.fillStyle = warm ? 'rgba(110,110,110,0.22)' : 'rgba(165,165,165,0.22)';
        b.beginPath();
        b.arc(x + ox, y + oy, rad * 0.75, 0, Math.PI * 2);
        b.fill();
      });
    }

    for (let i = 0; i < 320; i++) {
      const x = rng() * s;
      const y = rng() * s;
      a.fillStyle = 'rgba(112, 94, 70, 0.16)';
      a.fillRect(x, y, 2, 2);
      b.fillStyle = 'rgba(190,190,190,0.35)';
      b.fillRect(x, y, 2, 2);
    }
  });
}

/**
 * Heavily textured matte golden straw thatch roof (roughness 0.94, metalness 0.0).
 */
function createThatchRoofPbr(): PbrTextureBundle {
  return buildPbrBundle(256, 3, 2, (a, b, r, s) => {
    const rng = makeRng(404);
    a.fillStyle = '#b48d40';
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#707070';
    b.fillRect(0, 0, s, s);
    r.fillStyle = '#f5f5f5';
    r.fillRect(0, 0, s, s);

    for (let row = 0; row < 5; row++) {
      const y = (row / 5) * s;
      a.fillStyle = 'rgba(58, 38, 12, 0.30)';
      a.fillRect(0, y, s, 7);
      b.fillStyle = 'rgba(32,32,32,0.55)';
      b.fillRect(0, y, s, 7);
    }

    for (let i = 0; i < 720; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const len = 18 + rng() * 36;
      const drift = (rng() - 0.5) * 4.5;
      const bright = rng() > 0.45;
      drawWrapped(s, (ox, oy) => {
        a.strokeStyle = bright ? 'rgba(226, 192, 106, 0.58)' : 'rgba(118, 84, 32, 0.52)';
        a.lineWidth = 1.8;
        a.beginPath();
        a.moveTo(x + ox, y + oy);
        a.lineTo(x + drift + ox, y + len + oy);
        a.stroke();

        b.strokeStyle = bright ? 'rgba(225,225,225,0.5)' : 'rgba(60,60,60,0.45)';
        b.lineWidth = 1.6;
        b.beginPath();
        b.moveTo(x + ox, y + oy);
        b.lineTo(x + drift + ox, y + len + oy);
        b.stroke();
      });
    }
  });
}

function createShingleRoofPbr(seed: number, baseHex: string): PbrTextureBundle {
  return buildPbrBundle(256, 3, 2, (a, b, r, s) => {
    const rng = makeRng(seed);
    const baseCol = new THREE.Color(baseHex);
    a.fillStyle = baseHex;
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#444444';
    b.fillRect(0, 0, s, s);
    r.fillStyle = '#e0e0e0';
    r.fillRect(0, 0, s, s);

    const rows = 8;
    const cols = 6;
    const rh = s / rows;
    const cw = s / cols;

    for (let row = 0; row < rows; row++) {
      const offset = (row % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const x = col * cw + offset;
        const y = row * rh;
        const c = baseCol.clone().offsetHSL(0, (rng() - 0.5) * 0.04, (rng() - 0.5) * 0.08);
        a.fillStyle = `#${c.getHexString()}`;
        a.fillRect(x + 1.5, y + 1, cw - 3, rh - 2);
        a.fillStyle = 'rgba(12, 12, 16, 0.45)';
        a.fillRect(x, y + rh - 2.5, cw, 2.5);

        const bv = Math.floor(145 + rng() * 65);
        b.fillStyle = `rgb(${bv},${bv},${bv})`;
        b.fillRect(x + 1.5, y + 1, cw - 3, rh - 3);
      }
    }
  });
}

function createTreeBarkPbr(): PbrTextureBundle {
  return buildPbrBundle(256, 2, 2, (a, b, r, s) => {
    const rng = makeRng(606);
    a.fillStyle = ART_PALETTE.oakSeam;
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, s, s);
    r.fillStyle = '#e6e6e6';
    r.fillRect(0, 0, s, s);

    for (let i = 0; i < 120; i++) {
      const x = rng() * s;
      const w = 2 + rng() * 6;
      const dark = rng() > 0.45;
      drawWrapped(s, (ox) => {
        a.fillStyle = dark ? 'rgba(42, 24, 12, 0.52)' : 'rgba(126, 76, 40, 0.45)';
        a.fillRect(x + ox, 0, w, s);
        b.fillStyle = dark ? '#323232' : '#cfcfcf';
        b.fillRect(x + ox, 0, w, s);
      });
    }
  });
}

function createMossyGranitePbr(): PbrTextureBundle {
  return buildPbrBundle(256, 2, 2, (a, b, r, s) => {
    const rng = makeRng(707);
    a.fillStyle = '#7b7a74';
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#888888';
    b.fillRect(0, 0, s, s);
    r.fillStyle = '#e4e4e4';
    r.fillRect(0, 0, s, s);

    for (let i = 0; i < 420; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rad = 1.5 + rng() * 5;
      const bright = rng() > 0.5;
      drawWrapped(s, (ox, oy) => {
        a.fillStyle = bright ? 'rgba(176, 174, 168, 0.28)' : 'rgba(58, 56, 52, 0.34)';
        a.beginPath();
        a.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        a.fill();
        b.fillStyle = bright ? '#c8c8c8' : '#4a4a4a';
        b.beginPath();
        b.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        b.fill();
      });
    }

    for (let i = 0; i < 18; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rad = 10 + rng() * 18;
      drawWrapped(s, (ox, oy) => {
        a.fillStyle = 'rgba(84, 118, 60, 0.32)';
        a.beginPath();
        a.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        a.fill();
      });
    }
  });
}

function createFoliagePbr(): PbrTextureBundle {
  return buildPbrBundle(128, 2, 2, (a, b, r, s) => {
    const rng = makeRng(808);
    a.fillStyle = '#d4e2c8';
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, s, s);
    r.fillStyle = '#ebebeb';
    r.fillRect(0, 0, s, s);

    for (let i = 0; i < 240; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rx = 4 + rng() * 7;
      const ry = 2.5 + rng() * 4;
      const ang = rng() * Math.PI;
      const light = rng() > 0.45;
      drawWrapped(s, (ox, oy) => {
        a.fillStyle = light ? 'rgba(235, 250, 215, 0.35)' : 'rgba(60, 92, 48, 0.28)';
        a.beginPath();
        a.ellipse(x + ox, y + oy, rx, ry, ang, 0, Math.PI * 2);
        a.fill();
        b.fillStyle = light ? '#c8c8c8' : '#555555';
        b.beginPath();
        b.ellipse(x + ox, y + oy, rx, ry, ang, 0, Math.PI * 2);
        b.fill();
      });
    }
  });
}

function createTilledSoilPbr(): PbrTextureBundle {
  return buildPbrBundle(128, 2, 2, (a, b, r, s) => {
    const rng = makeRng(909);
    a.fillStyle = '#573e29';
    a.fillRect(0, 0, s, s);
    b.fillStyle = '#707070';
    b.fillRect(0, 0, s, s);
    r.fillStyle = '#f2f2f2';
    r.fillRect(0, 0, s, s);

    for (let row = 0; row < 6; row++) {
      const y = (row / 6) * s;
      a.fillStyle = 'rgba(34, 22, 12, 0.45)';
      a.fillRect(0, y, s, 6);
      b.fillStyle = '#2d2d2d';
      b.fillRect(0, y, s, 6);
      b.fillStyle = '#c8c8c8';
      b.fillRect(0, y + 7, s, 7);
    }

    for (let i = 0; i < 180; i++) {
      a.fillStyle = rng() > 0.5 ? 'rgba(110, 82, 54, 0.32)' : 'rgba(26, 17, 10, 0.35)';
      a.fillRect(rng() * s, rng() * s, 3, 3);
    }
  });
}

function createWaterBumpTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(256);
  const rng = makeRng(1010);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 140; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    const rx = 14 + rng() * 28;
    const ry = 4 + rng() * 9;
    drawWrapped(256, (ox, oy) => {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(215,215,215,0.22)' : 'rgba(45,45,45,0.22)';
      ctx.beginPath();
      ctx.ellipse(x + ox, y + oy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  return finalizeTexture(canvas, 6, 6, false);
}

export interface PbrMaterialLibrary {
  terrainMeadow: THREE.MeshStandardMaterial;
  packedDirtRoad: THREE.MeshStandardMaterial;
  timberDark: THREE.MeshStandardMaterial;
  timberWeathered: THREE.MeshStandardMaterial;
  oakDoorPlanks: THREE.MeshStandardMaterial;
  timberFloor: THREE.MeshStandardMaterial;
  dockPlanks: THREE.MeshStandardMaterial;
  roughStone: THREE.MeshStandardMaterial;
  roughStoneDark: THREE.MeshStandardMaterial;
  limePlaster: THREE.MeshStandardMaterial;
  thatchRoof: THREE.MeshStandardMaterial;
  slateRoof: THREE.MeshStandardMaterial;
  warmTileRoof: THREE.MeshStandardMaterial;
  darkRustedIron: THREE.MeshStandardMaterial;
  coolForgedIron: THREE.MeshStandardMaterial;
  rivetIron: THREE.MeshStandardMaterial;
  /** Alias pointing to coolForgedIron for backwards compatibility */
  hammeredIron: THREE.MeshStandardMaterial;
  burlapLinen: THREE.MeshStandardMaterial;
  beeswax: THREE.MeshStandardMaterial;
  glassPane: THREE.MeshPhysicalMaterial;
  treeBark: THREE.MeshStandardMaterial;
  mossyGranite: THREE.MeshStandardMaterial;
  tilledSoil: THREE.MeshStandardMaterial;
  waterBump: THREE.CanvasTexture;
  makeFabricMat: (color: THREE.ColorRepresentation) => THREE.MeshStandardMaterial;
  makeFoliageMat: (color: THREE.ColorRepresentation) => THREE.MeshStandardMaterial;
  makeTintedWoodMat: (color: THREE.ColorRepresentation) => THREE.MeshStandardMaterial;
}

let cachedLibrary: PbrMaterialLibrary | null = null;

export function getPbrMaterials(): PbrMaterialLibrary {
  if (cachedLibrary) return cachedLibrary;

  const terrainPbr = createMeadowTerrainPbr();
  const dirtPbr = createPackedDirtPbr();
  // Exact Warm Oak Wood palette (#7E4C28 base, #5A3318 grain/seams)
  const timberDarkPbr = createWarmOakPlanksPbr(11, ART_PALETTE.oakSeam, '#3B1E0C', 5, false, 1, 1);
  const timberWeatheredPbr = createWarmOakPlanksPbr(22, ART_PALETTE.oakBase, ART_PALETTE.oakSeam, 6, false, 1, 1);
  const oakVerticalPbr = createWarmOakPlanksPbr(29, ART_PALETTE.oakBase, ART_PALETTE.oakSeam, 6, true, 1, 1);
  const timberFloorPbr = createWarmOakPlanksPbr(33, ART_PALETTE.oakBase, ART_PALETTE.oakSeam, 8, false, 3, 3);
  const dockPbr = createWarmOakPlanksPbr(44, '#734B2D', ART_PALETTE.oakSeam, 8, false, 1, 3);
  const stonePbr = createRoughStonePbr(55, '#8b867d', 2, 1);
  const stoneDarkPbr = createRoughStonePbr(66, '#5e5b55', 1, 2);
  const plasterPbr = createLimePlasterPbr();
  const thatchPbr = createThatchRoofPbr();
  const slatePbr = createShingleRoofPbr(77, '#4c545e');
  const tilePbr = createShingleRoofPbr(88, '#964e34');
  const rustedIronPbr = createDarkRustedIronPbr();
  const forgedIronPbr = createCoolForgedIronPbr();
  const burlapPbr = createBurlapLinenPbr();
  const fabricPbr = createWovenFabricPbr();
  const waxPbr = createBeeswaxPbr();
  const barkPbr = createTreeBarkPbr();
  const granitePbr = createMossyGranitePbr();
  const foliagePbr = createFoliagePbr();
  const soilPbr = createTilledSoilPbr();
  const waterBump = createWaterBumpTexture();

  const fabricCache = new Map<string, THREE.MeshStandardMaterial>();
  const foliageCache = new Map<string, THREE.MeshStandardMaterial>();
  const woodCache = new Map<string, THREE.MeshStandardMaterial>();

  // PBR targets strictly matched to docs/art-style.md
  const coolForgedIron = new THREE.MeshStandardMaterial({
    map: forgedIronPbr.map,
    bumpMap: forgedIronPbr.bumpMap,
    bumpScale: 0.14,
    roughnessMap: forgedIronPbr.roughnessMap,
    roughness: 0.62, // Target: 0.55–0.75
    metalness: 0.74, // Target: 0.65–0.80
    flatShading: true,
  });

  const darkRustedIron = new THREE.MeshStandardMaterial({
    map: rustedIronPbr.map,
    bumpMap: rustedIronPbr.bumpMap,
    bumpScale: 0.16,
    roughnessMap: rustedIronPbr.roughnessMap,
    roughness: 0.72, // Target: 0.55–0.75
    metalness: 0.68, // Target: 0.65–0.80
    flatShading: true,
  });

  const rivetIron = new THREE.MeshStandardMaterial({
    color: ART_PALETTE.forgedIronRivet,
    bumpMap: forgedIronPbr.bumpMap,
    bumpScale: 0.08,
    roughness: 0.56, // Target: 0.55–0.75
    metalness: 0.78, // Target: 0.65–0.80
    flatShading: true,
  });

  cachedLibrary = {
    terrainMeadow: new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: terrainPbr.map,
      bumpMap: terrainPbr.bumpMap,
      bumpScale: 0.16,
      roughnessMap: terrainPbr.roughnessMap,
      roughness: 0.95,
      metalness: 0.0,
    }),
    packedDirtRoad: new THREE.MeshStandardMaterial({
      map: dirtPbr.map,
      bumpMap: dirtPbr.bumpMap,
      bumpScale: 0.18,
      roughnessMap: dirtPbr.roughnessMap,
      roughness: 0.96,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    timberDark: new THREE.MeshStandardMaterial({
      map: timberDarkPbr.map,
      bumpMap: timberDarkPbr.bumpMap,
      bumpScale: 0.14,
      roughnessMap: timberDarkPbr.roughnessMap,
      roughness: 0.86, // Wood target: 0.78–0.90, metalness 0.0
      metalness: 0.0,
      flatShading: true,
    }),
    timberWeathered: new THREE.MeshStandardMaterial({
      map: timberWeatheredPbr.map,
      bumpMap: timberWeatheredPbr.bumpMap,
      bumpScale: 0.14,
      roughnessMap: timberWeatheredPbr.roughnessMap,
      roughness: 0.84, // Wood target: 0.78–0.90, metalness 0.0
      metalness: 0.0,
      flatShading: true,
    }),
    oakDoorPlanks: new THREE.MeshStandardMaterial({
      map: oakVerticalPbr.map,
      bumpMap: oakVerticalPbr.bumpMap,
      bumpScale: 0.18,
      roughnessMap: oakVerticalPbr.roughnessMap,
      roughness: 0.83,
      metalness: 0.0,
      flatShading: true,
    }),
    timberFloor: new THREE.MeshStandardMaterial({
      map: timberFloorPbr.map,
      bumpMap: timberFloorPbr.bumpMap,
      bumpScale: 0.11,
      roughnessMap: timberFloorPbr.roughnessMap,
      roughness: 0.82,
      metalness: 0.0,
    }),
    dockPlanks: new THREE.MeshStandardMaterial({
      map: dockPbr.map,
      bumpMap: dockPbr.bumpMap,
      bumpScale: 0.14,
      roughnessMap: dockPbr.roughnessMap,
      roughness: 0.86,
      metalness: 0.0,
      flatShading: true,
    }),
    roughStone: new THREE.MeshStandardMaterial({
      map: stonePbr.map,
      bumpMap: stonePbr.bumpMap,
      bumpScale: 0.2,
      roughnessMap: stonePbr.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
      flatShading: true,
    }),
    roughStoneDark: new THREE.MeshStandardMaterial({
      map: stoneDarkPbr.map,
      bumpMap: stoneDarkPbr.bumpMap,
      bumpScale: 0.2,
      roughnessMap: stoneDarkPbr.roughnessMap,
      roughness: 0.95,
      metalness: 0.0,
      flatShading: true,
    }),
    limePlaster: new THREE.MeshStandardMaterial({
      map: plasterPbr.map,
      bumpMap: plasterPbr.bumpMap,
      bumpScale: 0.09,
      roughnessMap: plasterPbr.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
    }),
    thatchRoof: new THREE.MeshStandardMaterial({
      map: thatchPbr.map,
      bumpMap: thatchPbr.bumpMap,
      bumpScale: 0.26,
      roughnessMap: thatchPbr.roughnessMap,
      roughness: 0.96, // Cloth/Thatch target: 0.90–0.98, metalness 0.0
      metalness: 0.0,
    }),
    slateRoof: new THREE.MeshStandardMaterial({
      map: slatePbr.map,
      bumpMap: slatePbr.bumpMap,
      bumpScale: 0.18,
      roughnessMap: slatePbr.roughnessMap,
      roughness: 0.86,
      metalness: 0.04,
      flatShading: true,
    }),
    warmTileRoof: new THREE.MeshStandardMaterial({
      map: tilePbr.map,
      bumpMap: tilePbr.bumpMap,
      bumpScale: 0.18,
      roughnessMap: tilePbr.roughnessMap,
      roughness: 0.90,
      metalness: 0.0,
      flatShading: true,
    }),
    darkRustedIron,
    coolForgedIron,
    rivetIron,
    hammeredIron: coolForgedIron,
    burlapLinen: new THREE.MeshStandardMaterial({
      map: burlapPbr.map,
      bumpMap: burlapPbr.bumpMap,
      bumpScale: 0.14,
      roughnessMap: burlapPbr.roughnessMap,
      roughness: 0.95, // Cloth target: 0.90–0.98, metalness 0.0
      metalness: 0.0,
      flatShading: true,
    }),
    beeswax: new THREE.MeshStandardMaterial({
      map: waxPbr.map,
      bumpMap: waxPbr.bumpMap,
      bumpScale: 0.08,
      roughnessMap: waxPbr.roughnessMap,
      roughness: 0.8,
      metalness: 0.0,
      flatShading: true,
    }),
    glassPane: new THREE.MeshPhysicalMaterial({
      color: '#d9eef5',
      transparent: true,
      opacity: 0.34,
      roughness: 0.14,
      metalness: 0.05,
      reflectivity: 0.65,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    treeBark: new THREE.MeshStandardMaterial({
      map: barkPbr.map,
      bumpMap: barkPbr.bumpMap,
      bumpScale: 0.22,
      roughnessMap: barkPbr.roughnessMap,
      roughness: 0.89,
      metalness: 0.0,
      flatShading: true,
    }),
    mossyGranite: new THREE.MeshStandardMaterial({
      map: granitePbr.map,
      bumpMap: granitePbr.bumpMap,
      bumpScale: 0.24,
      roughnessMap: granitePbr.roughnessMap,
      roughness: 0.93,
      metalness: 0.02,
      flatShading: true,
    }),
    tilledSoil: new THREE.MeshStandardMaterial({
      map: soilPbr.map,
      bumpMap: soilPbr.bumpMap,
      bumpScale: 0.2,
      roughnessMap: soilPbr.roughnessMap,
      roughness: 0.97,
      metalness: 0.0,
    }),
    waterBump,
    makeFabricMat: (color) => {
      const key = new THREE.Color(color).getHexString();
      let mat = fabricCache.get(key);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({
          color,
          map: fabricPbr.map,
          bumpMap: fabricPbr.bumpMap,
          bumpScale: 0.1,
          roughnessMap: fabricPbr.roughnessMap,
          roughness: 0.94, // Cloth target: 0.90–0.98, metalness 0.0
          metalness: 0.0,
          flatShading: true,
        });
        fabricCache.set(key, mat);
      }
      return mat;
    },
    makeFoliageMat: (color) => {
      const key = new THREE.Color(color).getHexString();
      let mat = foliageCache.get(key);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({
          color,
          map: foliagePbr.map,
          bumpMap: foliagePbr.bumpMap,
          bumpScale: 0.16,
          roughnessMap: foliagePbr.roughnessMap,
          roughness: 0.92,
          metalness: 0.0,
          flatShading: true,
        });
        foliageCache.set(key, mat);
      }
      return mat;
    },
    makeTintedWoodMat: (color) => {
      const key = new THREE.Color(color).getHexString();
      let mat = woodCache.get(key);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({
          color,
          map: timberWeatheredPbr.map,
          bumpMap: timberWeatheredPbr.bumpMap,
          bumpScale: 0.12,
          roughnessMap: timberWeatheredPbr.roughnessMap,
          roughness: 0.84, // Wood target: 0.78–0.90, metalness 0.0
          metalness: 0.0,
          flatShading: true,
        });
        woodCache.set(key, mat);
      }
      return mat;
    },
  };

  return cachedLibrary;
}
