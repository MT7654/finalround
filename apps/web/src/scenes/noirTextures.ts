import * as THREE from 'three';

let cachedParquet: { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null = null;
let cachedWainscoting: THREE.CanvasTexture | null = null;
let cachedFrostedGlass: THREE.CanvasTexture | null = null;
let cachedMahogany: THREE.CanvasTexture | null = null;
const cachedSignboards = new Map<string, THREE.CanvasTexture>();

function createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/**
 * Rich L.A. Noire checkerboard parquet / terrazzo tile floor + matching roughness map.
 */
export function getParquetFloorTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  if (cachedParquet) return cachedParquet;

  const size = 512;
  const tiles = 4;
  const tileSize = size / tiles;

  const [albedoCanvas, ctx] = createCanvas(size, size);
  const [roughCanvas, rCtx] = createCanvas(size, size);

  // Dark grout base
  ctx.fillStyle = '#19130f';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d8d8d8';
  rCtx.fillRect(0, 0, size, size);

  for (let row = 0; row < tiles; row++) {
    for (let col = 0; col < tiles; col++) {
      const isWarm = (row + col) % 2 === 0;
      const x = col * tileSize;
      const y = row * tileSize;
      const pad = 3;

      // Base chestnut/walnut vs dark espresso/terrazzo tile
      const grad = ctx.createLinearGradient(x, y, x + tileSize, y + tileSize);
      if (isWarm) {
        grad.addColorStop(0, '#5a3b26');
        grad.addColorStop(0.5, '#4b2f1d');
        grad.addColorStop(1, '#3d2415');
      } else {
        grad.addColorStop(0, '#2a201a');
        grad.addColorStop(0.5, '#221914');
        grad.addColorStop(1, '#1c1511');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(x + pad, y + pad, tileSize - pad * 2, tileSize - pad * 2);

      // Subtle parquet plank grain lines (alternating horizontal / vertical)
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + pad, y + pad, tileSize - pad * 2, tileSize - pad * 2);
      ctx.clip();

      const horiz = (row + col) % 2 === 0;
      for (let i = 0; i < 18; i++) {
        ctx.strokeStyle =
          i % 3 === 0 ? 'rgba(255, 214, 165, 0.055)' : 'rgba(10, 6, 4, 0.14)';
        ctx.lineWidth = 1 + (i % 2);
        ctx.beginPath();
        if (horiz) {
          const ly = y + pad + (i / 18) * (tileSize - pad * 2);
          ctx.moveTo(x + pad, ly);
          ctx.lineTo(x + tileSize - pad, ly + ((i % 3) - 1) * 2);
        } else {
          const lx = x + pad + (i / 18) * (tileSize - pad * 2);
          ctx.moveTo(lx, y + pad);
          ctx.lineTo(lx + ((i % 3) - 1) * 2, y + tileSize - pad);
        }
        ctx.stroke();
      }
      ctx.restore();

      // Subtle bevel sheen highlight on top-left edge
      ctx.strokeStyle = 'rgba(255, 224, 180, 0.12)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + pad + 1, y + pad + 1, tileSize - pad * 2 - 2, tileSize - pad * 2 - 2);

      // Roughness map: polished wood/terrazzo is glossy (~0.24-0.34), grout is rough (~0.85)
      rCtx.fillStyle = isWarm ? '#464646' : '#3a3a3a';
      rCtx.fillRect(x + pad, y + pad, tileSize - pad * 2, tileSize - pad * 2);
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 8;

  cachedParquet = { map, roughnessMap };
  return cachedParquet;
}

/**
 * Classic L.A. Noire upper warm plaster wall + dark mahogany wainscoting panels & crown molding.
 */
export function getWainscotingWallTexture(): THREE.CanvasTexture {
  if (cachedWainscoting) return cachedWainscoting;

  const width = 512;
  const height = 512;
  const [canvas, ctx] = createCanvas(width, height);

  // Upper wall: warm aged cream/taupe plaster with moody chiaroscuro vertical gradient
  const plasterGrad = ctx.createLinearGradient(0, 0, 0, height * 0.6);
  plasterGrad.addColorStop(0, '#5a5044');
  plasterGrad.addColorStop(0.22, '#8b7d6a');
  plasterGrad.addColorStop(0.75, '#7c6e5c');
  plasterGrad.addColorStop(1, '#5d5144');
  ctx.fillStyle = plasterGrad;
  ctx.fillRect(0, 0, width, height * 0.6);

  // Subtle plaster speckle texture
  for (let i = 0; i < 600; i++) {
    const px = (i * 73) % width;
    const py = (i * 41) % Math.floor(height * 0.58);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,245,225,0.035)' : 'rgba(20,16,12,0.05)';
    ctx.fillRect(px, py, 3, 3);
  }

  // Crown molding at top
  ctx.fillStyle = '#2c1910';
  ctx.fillRect(0, 0, width, 24);
  ctx.fillStyle = '#a37b42';
  ctx.fillRect(0, 24, width, 4);

  // Chair rail divider (at ~58% down from top)
  const railY = Math.floor(height * 0.58);
  ctx.fillStyle = '#24130b';
  ctx.fillRect(0, railY - 8, width, 16);
  ctx.fillStyle = '#8b6332';
  ctx.fillRect(0, railY - 8, width, 3);
  ctx.fillStyle = '#120905';
  ctx.fillRect(0, railY + 8, width, 4);

  // Lower mahogany wainscoting base
  const woodGrad = ctx.createLinearGradient(0, railY + 12, 0, height);
  woodGrad.addColorStop(0, '#3e2114');
  woodGrad.addColorStop(0.5, '#32190e');
  woodGrad.addColorStop(1, '#211009');
  ctx.fillStyle = woodGrad;
  ctx.fillRect(0, railY + 12, width, height - railY - 12);

  // Recessed wainscoting wood panels (2 panels per tile)
  const panelCount = 2;
  const panelW = width / panelCount;
  for (let i = 0; i < panelCount; i++) {
    const px = i * panelW + 22;
    const py = railY + 28;
    const pw = panelW - 44;
    const ph = height - railY - 64;

    ctx.fillStyle = '#2a140b';
    ctx.fillRect(px, py, pw, ph);

    ctx.strokeStyle = '#5c341f';
    ctx.lineWidth = 3;
    ctx.strokeRect(px, py, pw, ph);

    ctx.strokeStyle = '#160a05';
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 6, py + 6, pw - 12, ph - 12);
  }

  // Dark baseboard plinth
  ctx.fillStyle = '#170b06';
  ctx.fillRect(0, height - 24, width, 24);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  cachedWainscoting = tex;
  return tex;
}

/**
 * Reeded / frosted office door glass with warm tungsten backlight diffusion.
 */
export function getFrostedGlassTexture(): THREE.CanvasTexture {
  if (cachedFrostedGlass) return cachedFrostedGlass;

  const width = 256;
  const height = 512;
  const [canvas, ctx] = createCanvas(width, height);

  // Warm backlit gradient
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    18,
    width * 0.5,
    height * 0.5,
    height * 0.62
  );
  grad.addColorStop(0, '#f7e1b5');
  grad.addColorStop(0.45, '#c7a97a');
  grad.addColorStop(1, '#5d4f3d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Vertical reeded glass flutes
  for (let x = 0; x < width; x += 8) {
    ctx.fillStyle = 'rgba(255, 245, 220, 0.14)';
    ctx.fillRect(x, 0, 3, height);
    ctx.fillStyle = 'rgba(20, 15, 10, 0.14)';
    ctx.fillRect(x + 4, 0, 2, height);
  }

  // Subtle frosted grain
  for (let i = 0; i < 400; i++) {
    const gx = (i * 53) % width;
    const gy = (i * 97) % height;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(gx, gy, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedFrostedGlass = tex;
  return tex;
}

/**
 * Rich mahogany woodgrain texture for pedestals, witness rails, and trim.
 */
export function getMahoganyWoodTexture(): THREE.CanvasTexture {
  if (cachedMahogany) return cachedMahogany;

  const [canvas, ctx] = createCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, '#3e1f12');
  grad.addColorStop(0.5, '#4f2818');
  grad.addColorStop(1, '#34190e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 42; i++) {
    const y = (i / 42) * 256;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(20, 8, 4, 0.25)' : 'rgba(180, 110, 65, 0.1)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + ((i % 3) - 1) * 4, 170, y - ((i % 3) - 1) * 4, 256, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedMahogany = tex;
  return tex;
}

/**
 * L.A. Noire style dark-enamel & brass-bordered directional corridor signboard.
 */
export function getSignboardTexture(lines: string[]): THREE.CanvasTexture {
  const key = lines.join('|');
  const existing = cachedSignboards.get(key);
  if (existing) return existing;

  const width = 640;
  const height = 280;
  const [canvas, ctx] = createCanvas(width, height);

  // Dark enameled obsidian-charcoal plate
  ctx.fillStyle = '#141210';
  ctx.fillRect(0, 0, width, height);

  // Double brass border
  ctx.strokeStyle = '#c89b4b';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  ctx.strokeStyle = '#7c5d26';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, width - 40, height - 40);

  // Header bar
  ctx.fillStyle = '#241b14';
  ctx.fillRect(24, 24, width - 48, 46);
  ctx.fillStyle = '#e5be73';
  ctx.font = 'bold 21px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('APEX DYNAMICS · FLOOR DIRECTORY', width / 2, 48);

  // Subtle divider line
  ctx.fillStyle = '#a37b35';
  ctx.fillRect(36, 74, width - 72, 2);

  // Directional rows
  ctx.textAlign = 'left';
  ctx.font = '600 22px "Trebuchet MS", sans-serif';
  const startY = 112;
  const rowStep = 52;
  lines.slice(0, 3).forEach((line, idx) => {
    const y = startY + idx * rowStep;
    ctx.fillStyle = '#f5e7c8';
    ctx.fillText(line, 46, y);

    if (idx < lines.length - 1) {
      ctx.fillStyle = 'rgba(200, 155, 75, 0.25)';
      ctx.fillRect(42, y + 25, width - 84, 1);
    }
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cachedSignboards.set(key, tex);
  return tex;
}
