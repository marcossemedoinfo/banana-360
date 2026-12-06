/**
 * renderer.js — Motor de renderização 360° esférica em Canvas 2D puro
 * Inclui projeção gnomônica perspectiva, horizonte 3D com roll real do giroscópio,
 * desenho vetorial dos 5 mundos, banana escondida, efeitos de clique e Lupa óptica 2x!
 */

import { DEG2RAD, clamp, dot3, sphericalToVec3, normAngleDeg } from './math.js';

const WORLD_UP = { x: 0, y: 1, z: 0 };

export class PanoramaRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.baseFovDeg = 68;

    // Feedback visual de cliques (anéis e partículas)
    this.ripples = [];
    this.confetti = [];
    this.hintPulse = 0;

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, rect.width || window.innerWidth);
    this.height = Math.max(1, rect.height || window.innerHeight);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  getFocalLength(zoom = 1) {
    const f = (this.height * 0.5) / Math.tan((this.baseFovDeg * 0.5) * DEG2RAD);
    return f * zoom;
  }

  addRipple(x, y, color = '#ffffff') {
    this.ripples.push({ x, y, color, age: 0, maxAge: 0.55 });
  }

  triggerHint() {
    this.hintPulse = 1.0;
  }

  spawnConfetti(x, y) {
    const colors = ['#facc15', '#fb923c', '#22c55e', '#38bdf8', '#f43f5e', '#ffffff'];
    for (let i = 0; i < 42; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 120 + Math.random() * 340;
      this.confetti.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 140,
        size: 5 + Math.random() * 7,
        rot: Math.random() * 6.28,
        vrot: (Math.random() - 0.5) * 12,
        color: colors[i % colors.length],
        life: 1.0,
      });
    }
  }

  /**
   * Projeta um vetor unitário 3D na tela dada a base da câmera e a distância focal.
   */
  project(dir, basis, cxCenter, cyCenter, focal) {
    const cz = dot3(dir, basis.forward);
    if (cz <= 0.08) return null;
    const cx = dot3(dir, basis.right);
    const cy = dot3(dir, basis.up);
    const sx = cxCenter + (cx / cz) * focal;
    const sy = cyCenter - (cy / cz) * focal;
    const scale = focal / cz;
    return { sx, sy, scale, cz };
  }

  /**
   * Atualiza animações de props do mundo (aves, peixes, nuvens, bolhas, etc.).
   */
  updateScene(scene, timeSec, dt) {
    for (const p of scene.props) {
      if (p.driftLon || p.bobAmp) {
        const lon = normAngleDeg(p.baseLon + (p.driftLon || 0) * timeSec);
        const lat = clamp(
          p.baseLat + (p.bobAmp ? Math.sin(timeSec * (p.bobFreq || 1) + (p.phase || 0)) * p.bobAmp : 0),
          -85,
          85
        );
        p.lon = lon;
        p.lat = lat;
        p.dir = sphericalToVec3(lon, lat);
      }
    }

    if (scene.banana.found && scene.banana.foundAnim < 1) {
      scene.banana.foundAnim = Math.min(1, scene.banana.foundAnim + dt * 2.5);
    }

    if (this.hintPulse > 0) {
      this.hintPulse = Math.max(0, this.hintPulse - dt * 0.45);
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].age += dt;
      if (this.ripples[i].age >= this.ripples[i].maxAge) {
        this.ripples.splice(i, 1);
      }
    }

    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 520 * dt;
      c.rot += c.vrot * dt;
      c.life -= dt * 0.72;
      if (c.life <= 0) this.confetti.splice(i, 1);
    }
  }

  /**
   * Retorna as coordenadas e raio da Lupa 2x na tela.
   */
  getMagnifierGeometry(pointerX, pointerY, pointerType) {
    const r = clamp(Math.min(this.width, this.height) * 0.22, 74, 138);
    // No desktop com mouse sobre o canvas, a lupa segue o cursor; no celular/toque fica centralizada
    const usePointer = pointerType === 'mouse' && pointerX !== null && pointerY !== null;
    const mx = usePointer ? clamp(pointerX, r + 14, this.width - r - 14) : this.width * 0.5;
    const my = usePointer ? clamp(pointerY, r + 14, this.height - r - 14) : this.height * 0.5;
    return { x: mx, y: my, r };
  }

  /**
   * Testa se o toque/clique em (tapX, tapY) acertou a banana ou alguma isca.
   * Leva em conta automaticamente a ampliação óptica 2x se o toque ocorreu dentro da Lupa!
   */
  hitTest(tapX, tapY, scene, basis, magnifierOn, pointerX, pointerY, pointerType) {
    let focal = this.getFocalLength(1);
    let centerX = this.width * 0.5;
    let centerY = this.height * 0.5;

    if (magnifierOn) {
      const mag = this.getMagnifierGeometry(pointerX, pointerY, pointerType);
      const distToMag = Math.hypot(tapX - mag.x, tapY - mag.y);
      if (distToMag <= mag.r) {
        // Mapeia o clique dentro da lupa para a projeção 2x centrada no mesmo ponto óptico
        const baseF = this.getFocalLength(1);
        const zoomF = baseF * 2.0;
        // Calcula deslocamento equivalente em torno do centro óptico da lupa
        const dx = tapX - mag.x;
        const dy = tapY - mag.y;
        // Converte para coordenadas de tela 1x correspondentes ao raio sob a lupa
        tapX = mag.x + dx / 2.0;
        tapY = mag.y + dy / 2.0;
        focal = baseF;
      }
    }

    // 1. Verifica a banana primeiro (com margem amigável ao toque)
    const bProj = this.project(scene.banana.dir, basis, centerX, centerY, focal);
    if (bProj) {
      const hitRadius = Math.max(30, scene.banana.size * bProj.scale * 1.15);
      const d = Math.hypot(tapX - bProj.sx, tapY - bProj.sy);
      if (d <= hitRadius) {
        return { hit: 'banana', sx: bProj.sx, sy: bProj.sy };
      }
    }

    // 2. Verifica iscas (decoys)
    for (const p of scene.props) {
      if (!p.isDecoy) continue;
      const proj = this.project(p.dir, basis, centerX, centerY, focal);
      if (!proj) continue;
      const hitRadius = Math.max(24, p.size * proj.scale * 0.95);
      if (Math.hypot(tapX - proj.sx, tapY - proj.sy) <= hitRadius) {
        return { hit: 'decoy', label: p.decoyLabel, sx: proj.sx, sy: proj.sy };
      }
    }

    return { hit: 'empty', sx: tapX, sy: tapY };
  }

  /**
   * Renderiza o quadro completo: panorama 360° + Lupa 2x (se ativa) + efeitos.
   */
  render(scene, basis, timeSec, { magnifierOn, pointerX, pointerY, pointerType, heat }) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    const baseFocal = this.getFocalLength(1);
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;

    // 1. Renderiza cena principal 1x
    this._renderWorldPass(ctx, scene, basis, cx, cy, baseFocal, timeSec, heat, false);

    // 2. Se a Lupa 2x estiver ligada, renderiza ampliação óptica real 2x dentro da lente circular
    if (magnifierOn) {
      const mag = this.getMagnifierGeometry(pointerX, pointerY, pointerType);
      this._renderMagnifier(ctx, scene, basis, mag, baseFocal, timeSec, heat);
    }

    // 3. Efeitos de toque (ripples)
    for (const r of this.ripples) {
      const t = r.age / r.maxAge;
      ctx.save();
      ctx.beginPath();
      ctx.arc(r.x, r.y, 10 + t * 44, 0, Math.PI * 2);
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.lineWidth = 3 * (1 - t) + 1;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Confete de vitória
    for (const c of this.confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.globalAlpha = clamp(c.life, 0, 1);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.size * 0.5, -c.size * 0.3, c.size, c.size * 0.6);
      ctx.restore();
    }

    ctx.restore();
  }

  _renderMagnifier(ctx, scene, basis, mag, baseFocal, timeSec, heat) {
    const { x: mx, y: my, r } = mag;
    const zoom = 2.0;

    // Calcula o centro de projeção deslocado para que o ponto sob (mx, my)
    // permaneça exatamente alinhado sob o centro da lente em 2x!
    const offsetX = mx - this.width * 0.5;
    const offsetY = my - this.height * 0.5;
    const zoomedCenterX = mx - offsetX * zoom;
    const zoomedCenterY = my - offsetY * zoom;
    const zoomedFocal = baseFocal * zoom;

    ctx.save();
    // Sombra externa da lupa
    ctx.beginPath();
    ctx.arc(mx, my, r + 4, 0, Math.PI * 2);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 24;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fill();
    ctx.shadowBlur = 0;

    // Recorte circular da lente óptica
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.clip();

    // Renderiza a cena vetorial em 2x nítido (zero pixelização!)
    this._renderWorldPass(ctx, scene, basis, zoomedCenterX, zoomedCenterY, zoomedFocal, timeSec, heat, true);

    // Vinheta sutil de lente de vidro + reflexo especular
    const glassGrad = ctx.createRadialGradient(mx - r * 0.28, my - r * 0.28, r * 0.1, mx, my, r);
    glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    glassGrad.addColorStop(0.65, 'rgba(255, 255, 255, 0.0)');
    glassGrad.addColorStop(1, 'rgba(15, 23, 42, 0.28)');
    ctx.fillStyle = glassGrad;
    ctx.fillRect(mx - r, my - r, r * 2, r * 2);

    // Mira fina central dentro da lupa
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(mx - 12, my);
    ctx.lineTo(mx - 4, my);
    ctx.moveTo(mx + 4, my);
    ctx.lineTo(mx + 12, my);
    ctx.moveTo(mx, my - 12);
    ctx.lineTo(mx, my - 4);
    ctx.moveTo(mx, my + 4);
    ctx.lineTo(mx, my + 12);
    ctx.stroke();

    ctx.restore();

    // Aro metálico da lupa + badge "2x"
    ctx.save();
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(mx, my, r + 3, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.stroke();

    // Badge 2.0x no topo da lente
    const badgeW = 46;
    const badgeH = 20;
    const bx = mx - badgeW * 0.5;
    const by = my + r - 12;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    this._roundRect(ctx, bx, by, badgeW, badgeH, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.font = '700 11px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('2.0×', mx, by + badgeH * 0.5 + 0.5);
    ctx.restore();
  }

  _renderWorldPass(ctx, scene, basis, cxCenter, cyCenter, focal, timeSec, heat, isMagnifier) {
    const { world, props, banana } = scene;

    // 1. Céu + chão esférico alinhado com roll & pitch reais do quatérnio
    this._renderSkyAndHorizon(ctx, world, basis, cxCenter, cyCenter, focal, timeSec);

    // 2. Astro principal (sol / lua / planeta / cáusticas)
    if (world.celestial) {
      const cDir = sphericalToVec3(world.celestial.lon, world.celestial.lat);
      const cp = this.project(cDir, basis, cxCenter, cyCenter, focal);
      if (cp) {
        this._drawCelestial(ctx, world.celestial, cp.sx, cp.sy, world.celestial.size * cp.scale, timeSec);
      }
    }

    // 3. Coleta itens visíveis (props + banana) e ordena por camada (layer)
    const drawList = [];
    const margin = 160;

    for (const p of props) {
      const proj = this.project(p.dir, basis, cxCenter, cyCenter, focal);
      if (!proj) continue;
      if (
        proj.sx < -margin ||
        proj.sx > this.width + margin ||
        proj.sy < -margin ||
        proj.sy > this.height + margin
      ) {
        continue;
      }
      drawList.push({ item: p, proj, order: p.layer * 10 - proj.cz * 0.1 });
    }

    const bProj = this.project(banana.dir, basis, cxCenter, cyCenter, focal);
    if (bProj) {
      drawList.push({ item: banana, proj: bProj, order: banana.layer * 10 + 0.25 });
    }

    drawList.sort((a, b) => a.order - b.order);

    // 4. Desenha todos os elementos ordenados
    for (const entry of drawList) {
      const { item, proj } = entry;
      const r = item.size * proj.scale;
      if (item.kind === 'banana') {
        this._drawBanana(ctx, proj.sx, proj.sy, r, item, timeSec, heat, isMagnifier);
      } else {
        this._drawProp(ctx, item, proj.sx, proj.sy, r, timeSec);
      }
    }
  }

  _renderSkyAndHorizon(ctx, world, basis, cxCenter, cyCenter, focal, timeSec) {
    // Calcula roll e pitch do horizonte a partir de WORLD_UP no espaço da câmera
    const ux = dot3(WORLD_UP, basis.right);
    const uy = dot3(WORLD_UP, basis.up);
    const uz = dot3(WORLD_UP, basis.forward);

    const roll = Math.atan2(ux, uy);
    const pitchRad = Math.asin(clamp(uz, -0.999, 0.999));
    const horizonOffsetY = Math.tan(pitchRad) * focal;
    const diag = Math.hypot(this.width, this.height) * 1.5;

    ctx.save();
    ctx.translate(cxCenter, cyCenter);
    ctx.rotate(roll);

    // Gradiente contínuo do zênite (-diag) ao nadir (+diag), centrado no horizonte
    const gradSpan = focal * 1.65;
    const grad = ctx.createLinearGradient(0, horizonOffsetY - gradSpan, 0, horizonOffsetY + gradSpan);
    for (const [stop, color] of world.skyStops) {
      grad.addColorStop(stop, color);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(-diag, -diag, diag * 2, diag * 2);

    // Raios subaquáticos (cáusticas) no mundo Fundo do Mar
    if (world.id === 'mar') {
      ctx.save();
      for (let i = -5; i <= 5; i++) {
        const sway = Math.sin(timeSec * 0.7 + i * 1.1) * 32;
        const rx = i * 130 + sway;
        const rayGrad = ctx.createLinearGradient(rx, horizonOffsetY - gradSpan, rx, horizonOffsetY + 260);
        rayGrad.addColorStop(0, 'rgba(186, 230, 253, 0.22)');
        rayGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(rx - 18, horizonOffsetY - gradSpan);
        ctx.lineTo(rx + 18, horizonOffsetY - gradSpan);
        ctx.lineTo(rx + 75, horizonOffsetY + 260);
        ctx.lineTo(rx - 45, horizonOffsetY + 260);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Silhueta 360° contínua no horizonte (montanhas, prédios, ilhas, corais)
    const headingRad = Math.atan2(basis.forward.x, -basis.forward.z);
    for (const layer of world.horizonLayers) {
      ctx.beginPath();
      const samples = 48;
      const halfSpan = diag * 0.72;
      for (let i = 0; i <= samples; i++) {
        const x = -halfSpan + (i / samples) * halfSpan * 2;
        const angle = headingRad + Math.atan2(x, focal);
        let h = 0;
        if (layer.type === 'skyline') {
          const stepA = Math.floor(((angle + Math.PI * 4) / (Math.PI * 2)) * 36);
          h = ((Math.sin(stepA * 12.9898) * 43758.5453) % 1 + 1) % 1;
          h = h * layer.amp;
        } else {
          h =
            (Math.sin(angle * layer.freq1) * 0.55 +
              Math.cos(angle * layer.freq2 + 1.3) * 0.45 +
              0.5) *
            layer.amp;
        }
        const y = horizonOffsetY - (layer.base + h) * focal;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.lineTo(halfSpan, horizonOffsetY + diag);
      ctx.lineTo(-halfSpan, horizonOffsetY + diag);
      ctx.closePath();
      ctx.fillStyle = layer.color;
      ctx.fill();
    }

    ctx.restore();
  }

  _drawCelestial(ctx, c, x, y, r, timeSec) {
    ctx.save();
    if (c.type === 'sun' || c.type === 'caustics') {
      const glow = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 2.8);
      glow.addColorStop(0, c.color);
      glow.addColorStop(0.4, c.glow);
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, r * 2.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
      ctx.fill();
    } else if (c.type === 'moon') {
      const glow = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * 2.4);
      glow.addColorStop(0, c.glow);
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, r * 2.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(100,116,139,0.28)';
      ctx.beginPath();
      ctx.arc(x - r * 0.28, y - r * 0.15, r * 0.24, 0, Math.PI * 2);
      ctx.arc(x + r * 0.3, y + r * 0.22, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
    } else if (c.type === 'planet') {
      // Planeta com anéis cósmicos
      ctx.translate(x, y);
      ctx.rotate(-0.32);

      // Metade traseira do anel
      ctx.strokeStyle = 'rgba(253, 186, 116, 0.55)';
      ctx.lineWidth = Math.max(2, r * 0.18);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.95, r * 0.45, 0, Math.PI, Math.PI * 2);
      ctx.stroke();

      // Corpo do planeta
      const pg = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
      pg.addColorStop(0, '#fed7aa');
      pg.addColorStop(0.5, '#fb923c');
      pg.addColorStop(1, '#7c2d12');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Metade frontal do anel
      ctx.strokeStyle = 'rgba(254, 215, 170, 0.78)';
      ctx.lineWidth = Math.max(2, r * 0.16);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.95, r * 0.45, 0, 0, Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawProp(ctx, p, x, y, r, timeSec) {
    ctx.save();
    ctx.translate(x, y);

    switch (p.kind) {
      case 'cloud': {
        ctx.fillStyle = `rgba(255, 255, 255, ${p.alpha || 0.82})`;
        ctx.beginPath();
        ctx.arc(-r * 0.45, 0, r * 0.36, 0, Math.PI * 2);
        ctx.arc(0, -r * 0.14, r * 0.48, 0, Math.PI * 2);
        ctx.arc(r * 0.48, 0.04 * r, r * 0.34, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'palm': {
        const flip = p.flip || 1;
        ctx.scale(flip, 1);
        // Tronco curvo
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = Math.max(3, r * 0.11);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, r * 0.9);
        ctx.quadraticCurveTo(-r * 0.22, r * 0.1, r * 0.12, -r * 0.55);
        ctx.stroke();
        // Folhas da palmeira
        const fronds = [-2.4, -1.8, -1.1, -0.4, 0.2, 0.8];
        ctx.fillStyle = '#16a34a';
        for (const a of fronds) {
          ctx.save();
          ctx.translate(r * 0.12, -r * 0.55);
          ctx.rotate(a + Math.sin(timeSec * 1.4 + p.baseLon) * 0.05);
          ctx.beginPath();
          ctx.ellipse(r * 0.34, 0, r * 0.38, r * 0.1, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        break;
      }
      case 'jungleTree': {
        ctx.fillStyle = '#5c3317';
        ctx.fillRect(-r * 0.08, -r * 0.1, r * 0.16, r * 1.0);
        ctx.fillStyle = `hsl(${p.hue || 135}, 56%, 26%)`;
        ctx.beginPath();
        ctx.arc(0, -r * 0.35, r * 0.52, 0, Math.PI * 2);
        ctx.arc(-r * 0.35, -r * 0.15, r * 0.38, 0, Math.PI * 2);
        ctx.arc(r * 0.35, -r * 0.15, r * 0.38, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'vine': {
        const sway = Math.sin(timeSec * 1.3 + p.phase) * r * 0.12;
        ctx.strokeStyle = '#15803d';
        ctx.lineWidth = Math.max(2, r * 0.05);
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.9);
        ctx.quadraticCurveTo(sway, 0, sway * 1.4, r * 0.7);
        ctx.stroke();
        ctx.fillStyle = '#22c55e';
        for (let k = -2; k <= 2; k++) {
          ctx.beginPath();
          ctx.ellipse(sway * (k + 2) * 0.25 + (k % 2 === 0 ? 6 : -6), k * r * 0.25, r * 0.11, r * 0.05, k * 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'flower': {
        ctx.fillStyle = p.color;
        for (let i = 0; i < 5; i++) {
          const a = (i * Math.PI * 2) / 5;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r * 0.32, Math.sin(a) * r * 0.32, r * 0.24, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'toucan': {
        const dir = p.driftLon >= 0 ? 1 : -1;
        ctx.scale(dir, 1);
        const flap = Math.sin(timeSec * 9 + p.phase) * r * 0.25;
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.45, r * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();
        // Asa
        ctx.beginPath();
        ctx.moveTo(-r * 0.1, 0);
        ctx.lineTo(-r * 0.35, -r * 0.4 + flap);
        ctx.lineTo(r * 0.18, -r * 0.05);
        ctx.fill();
        // Bico colorido
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.moveTo(r * 0.32, -r * 0.12);
        ctx.quadraticCurveTo(r * 0.85, -r * 0.1, r * 0.78, r * 0.1);
        ctx.lineTo(r * 0.32, r * 0.1);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'sailboat': {
        // Casco
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(-r * 0.6, r * 0.2);
        ctx.lineTo(r * 0.6, r * 0.2);
        ctx.lineTo(r * 0.4, r * 0.45);
        ctx.lineTo(-r * 0.42, r * 0.45);
        ctx.closePath();
        ctx.fill();
        // Vela
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.7);
        ctx.lineTo(r * 0.46, r * 0.15);
        ctx.lineTo(0, r * 0.15);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'umbrella': {
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = Math.max(2, r * 0.06);
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.2);
        ctx.lineTo(0, r * 0.65);
        ctx.stroke();
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, -r * 0.15, r * 0.58, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, -r * 0.15, r * 0.22, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'seagull': {
        const wing = Math.sin(timeSec * 7 + p.phase) * r * 0.28;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(2, r * 0.1);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.6, -wing);
        ctx.quadraticCurveTo(-r * 0.25, -r * 0.35 + wing * 0.4, 0, 0);
        ctx.quadraticCurveTo(r * 0.25, -r * 0.35 + wing * 0.4, r * 0.6, -wing);
        ctx.stroke();
        break;
      }
      case 'skyscraper': {
        const w = r * 0.52;
        const h = r * 1.45;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
        // Janelas brilhantes
        ctx.fillStyle = p.accent;
        ctx.globalAlpha = 0.65;
        for (let row = 0; row < 5; row++) {
          for (let col = 0; col < 3; col++) {
            if ((row + col) % 2 === 0) {
              ctx.fillRect(
                -w * 0.36 + col * w * 0.28,
                -h * 0.4 + row * h * 0.16,
                w * 0.16,
                h * 0.08
              );
            }
          }
        }
        break;
      }
      case 'neonSign': {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(2, r * 0.08);
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 12;
        if (p.shape === 0) {
          ctx.strokeRect(-r * 0.55, -r * 0.3, r * 1.1, r * 0.6);
        } else if (p.shape === 1) {
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.45);
          ctx.lineTo(r * 0.45, r * 0.35);
          ctx.lineTo(-r * 0.45, r * 0.35);
          ctx.closePath();
          ctx.stroke();
        }
        break;
      }
      case 'drone': {
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.5, r * 0.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(p.driftLon >= 0 ? r * 0.32 : -r * 0.32, 0, r * 0.12, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'kelp': {
        const sway = Math.sin(timeSec * 1.6 + p.phase) * r * 0.14;
        ctx.strokeStyle = '#15803d';
        ctx.lineWidth = Math.max(3, r * 0.11);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, r * 0.9);
        ctx.bezierCurveTo(-r * 0.2 + sway, r * 0.3, r * 0.2 - sway, -r * 0.2, sway, -r * 0.85);
        ctx.stroke();
        break;
      }
      case 'coral': {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(3, r * 0.15);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, r * 0.5);
        ctx.lineTo(0, -r * 0.45);
        ctx.moveTo(0, r * 0.1);
        ctx.lineTo(-r * 0.38, -r * 0.3);
        ctx.moveTo(0, -r * 0.05);
        ctx.lineTo(r * 0.38, -r * 0.38);
        ctx.stroke();
        break;
      }
      case 'jellyfish': {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.arc(0, -r * 0.1, r * 0.45, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, r * 0.06);
        for (let i = -2; i <= 2; i++) {
          const w = Math.sin(timeSec * 3 + i + p.phase) * r * 0.08;
          ctx.beginPath();
          ctx.moveTo(i * r * 0.15, -r * 0.1);
          ctx.quadraticCurveTo(i * r * 0.15 + w, r * 0.3, i * r * 0.15 - w, r * 0.65);
          ctx.stroke();
        }
        break;
      }
      case 'fish':
      case 'decoyYellowFish': {
        const dir = p.driftLon >= 0 ? 1 : -1;
        ctx.scale(dir, 1);
        ctx.fillStyle = p.kind === 'decoyYellowFish' ? '#facc15' : p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.52, r * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();
        // Cauda
        ctx.beginPath();
        ctx.moveTo(-r * 0.42, 0);
        ctx.lineTo(-r * 0.78, -r * 0.28);
        ctx.lineTo(-r * 0.78, r * 0.28);
        ctx.closePath();
        ctx.fill();
        // Olho
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(r * 0.24, -r * 0.06, Math.max(1.5, r * 0.07), 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'bubble': {
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.75)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2, r * 0.5), 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.beginPath();
        ctx.arc(-r * 0.16, -r * 0.16, Math.max(1, r * 0.14), 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'star': {
        const twinkle = 0.55 + 0.45 * Math.sin(timeSec * 2.8 + p.phase);
        ctx.fillStyle = `rgba(255, 255, 255, ${twinkle})`;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1.2, r * 0.5), 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'nebula': {
        const g = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
        g.addColorStop(0, p.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'asteroid': {
        ctx.rotate(p.rot + timeSec * 0.15);
        ctx.fillStyle = '#64748b';
        ctx.beginPath();
        ctx.moveTo(-r * 0.5, -r * 0.2);
        ctx.lineTo(-r * 0.15, -r * 0.52);
        ctx.lineTo(r * 0.42, -r * 0.35);
        ctx.lineTo(r * 0.52, r * 0.15);
        ctx.lineTo(r * 0.12, r * 0.48);
        ctx.lineTo(-r * 0.4, r * 0.32);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(-r * 0.12, -r * 0.08, r * 0.14, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'satellite': {
        ctx.rotate(p.rot);
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(-r * 0.95, -r * 0.2, r * 0.65, r * 0.4);
        ctx.fillRect(r * 0.3, -r * 0.2, r * 0.65, r * 0.4);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(-r * 0.24, -r * 0.26, r * 0.48, r * 0.52);
        break;
      }
      case 'astronaut': {
        ctx.rotate(Math.sin(timeSec * 0.9) * 0.16);
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(0, -r * 0.32, r * 0.26, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(r * 0.05, -r * 0.32, r * 0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e2e8f0';
        this._roundRect(ctx, -r * 0.24, -r * 0.06, r * 0.48, r * 0.56, r * 0.14);
        ctx.fill();
        break;
      }
      case 'sparkle': {
        const a = 0.35 + 0.65 * Math.sin(timeSec * 3.5 + p.phase);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1.5, r * 0.45), 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      // -------- ISCAS AMARELAS (DECOYS) --------
      case 'decoyMango': {
        ctx.rotate(p.rot || 0);
        const mg = ctx.createLinearGradient(-r * 0.4, -r * 0.4, r * 0.4, r * 0.4);
        mg.addColorStop(0, '#fde047');
        mg.addColorStop(0.65, '#f59e0b');
        mg.addColorStop(1, '#ea580c');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.42, r * 0.55, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#15803d';
        ctx.beginPath();
        ctx.ellipse(r * 0.15, -r * 0.52, r * 0.18, r * 0.09, -0.5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'decoyStarfish': {
        ctx.rotate(p.rot || 0);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const rad = i % 2 === 0 ? r * 0.58 : r * 0.24;
          const a = (i * Math.PI) / 5;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'decoyNeonArc':
      case 'decoyCrescent': {
        ctx.rotate(p.rot || 0);
        ctx.fillStyle = '#facc15';
        if (p.kind === 'decoyNeonArc') {
          ctx.shadowColor = '#facc15';
          ctx.shadowBlur = 10;
        }
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.52, 0.3, Math.PI * 1.7);
        ctx.arc(r * 0.22, 0, r * 0.42, Math.PI * 1.65, 0.35, true);
        ctx.closePath();
        ctx.fill();
        break;
      }
    }

    ctx.restore();
  }

  /**
   * Desenha a Banana 360° vetorial com sombreamento realista, caule, ponta
   * e brilho sutil quando o jogador usa dica ou está muito próximo.
   */
  _drawBanana(ctx, x, y, r, banana, timeSec, heat, isMagnifier) {
    ctx.save();
    ctx.translate(x, y);

    const scaleBoost = banana.found ? 1 + Math.sin(banana.foundAnim * Math.PI) * 0.65 : 1;
    ctx.scale(scaleBoost, scaleBoost);
    ctx.rotate(banana.rot + (banana.found ? banana.foundAnim * Math.PI * 2 : 0));

    // Pulso de dica (quando o jogador pede dica) ou brilho de vitória
    if (this.hintPulse > 0 || banana.found) {
      const pulse = banana.found ? 0.85 : this.hintPulse;
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r * (1.2 + (1 - pulse) * 1.4), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(250, 204, 21, ${pulse * 0.9})`;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }

    // Sombra sutil para destacar levemente sob a lupa 2x
    if (isMagnifier || heat > 0.85) {
      ctx.shadowColor = 'rgba(250, 204, 21, 0.45)';
      ctx.shadowBlur = isMagnifier ? 14 : 8;
    }

    // Corpo curvo da banana
    const grad = ctx.createLinearGradient(-r * 0.6, -r * 0.6, r * 0.7, r * 0.6);
    grad.addColorStop(0, '#fef08a');
    grad.addColorStop(0.45, '#facc15');
    grad.addColorStop(1, '#ca8a04');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-r * 0.58, -r * 0.42);
    ctx.bezierCurveTo(-r * 0.1, -r * 0.12, r * 0.35, -r * 0.05, r * 0.68, -r * 0.38);
    ctx.bezierCurveTo(r * 0.62, r * 0.42, -r * 0.25, r * 0.68, -r * 0.62, -r * 0.22);
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 0;

    // Contorno suave
    ctx.strokeStyle = '#854d0e';
    ctx.lineWidth = Math.max(1.2, r * 0.055);
    ctx.stroke();

    // Brilho especular na casca
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = Math.max(1, r * 0.07);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.32, r * 0.06);
    ctx.quadraticCurveTo(r * 0.06, r * 0.24, r * 0.42, -r * 0.06);
    ctx.stroke();

    // Caule marrom (topo esquerdo)
    ctx.fillStyle = '#713f12';
    ctx.beginPath();
    ctx.moveTo(-r * 0.58, -r * 0.42);
    ctx.lineTo(-r * 0.74, -r * 0.56);
    ctx.lineTo(-r * 0.64, -r * 0.64);
    ctx.lineTo(-r * 0.48, -r * 0.42);
    ctx.closePath();
    ctx.fill();

    // Ponta escura (direita)
    ctx.fillStyle = '#422006';
    ctx.beginPath();
    ctx.arc(r * 0.68, -r * 0.38, Math.max(1.5, r * 0.07), 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _roundRect(ctx, x, y, w, h, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
}
