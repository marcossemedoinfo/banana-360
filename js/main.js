/**
 * main.js — Orquestrador do jogo Ache a Banana 360°
 * Conecta câmera 360°, renderizador, radar quente/frio, bússola, lupa 2x, áudio e progresso.
 */

import { angularDistanceDeg, headingDegFromForward, clamp } from './math.js';
import { SoundEngine } from './audio.js';
import { CameraController } from './controls.js';
import { WORLDS, buildWorldScene } from './worlds.js';
import { PanoramaRenderer } from './renderer.js';

const STORAGE_KEY = 'ache_a_banana_360_v1';

const CARDINALS = [
  { deg: 0, label: 'N' },
  { deg: 45, label: 'NE' },
  { deg: 90, label: 'L' },
  { deg: 135, label: 'SE' },
  { deg: 180, label: 'S' },
  { deg: 225, label: 'SO' },
  { deg: 270, label: 'O' },
  { deg: 315, label: 'NO' },
];

class Banana360Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.sound = new SoundEngine();
    this.renderer = new PanoramaRenderer(this.canvas);
    this.progress = this._loadProgress();

    this.currentWorldIndex = 0;
    this.scene = buildWorldScene(WORLDS[0].id);
    this.isPlaying = false;
    this.magnifierOn = false;
    this.attempts = 0;
    this.hintsUsed = 0;
    this.elapsedSec = 0;
    this.lastFrameTime = performance.now();
    this.currentBasis = null;
    this.currentHeat = 0;
    this.toastTimer = null;

    this.camera = new CameraController(this.canvas, {
      onTap: (x, y, pointerType) => this._handleTap(x, y, pointerType),
      onGyroStatusChange: (status, msg) => this._updateGyroUI(status, msg),
    });

    this._cacheDOM();
    this._buildCompassStrip();
    this._renderWorldCards();
    this._bindUI();
    this._updateSoundUI();
    this._updateGyroUI('off', 'Modo toque / mouse');

    requestAnimationFrame((t) => this._loop(t));
  }

  _cacheDOM() {
    this.el = {
      startScreen: document.getElementById('start-screen'),
      victoryModal: document.getElementById('victory-modal'),
      hud: document.getElementById('hud'),
      worldGrid: document.getElementById('world-grid'),
      worldBadgeIcon: document.getElementById('hud-world-icon'),
      worldBadgeName: document.getElementById('hud-world-name'),
      timer: document.getElementById('hud-timer'),
      compassStrip: document.getElementById('compass-strip'),
      compassDeg: document.getElementById('compass-deg'),
      compassCard: document.getElementById('compass-cardinal'),
      radarWidget: document.getElementById('radar-widget'),
      radarLabel: document.getElementById('radar-label'),
      radarBarFill: document.getElementById('radar-bar-fill'),
      radarPercent: document.getElementById('radar-percent'),
      radarPulse: document.getElementById('radar-pulse'),
      btnLupa: document.getElementById('btn-lupa'),
      btnGyro: document.getElementById('btn-gyro'),
      btnRecenter: document.getElementById('btn-recenter'),
      btnHint: document.getElementById('btn-hint'),
      btnSound: document.getElementById('btn-sound'),
      btnWorlds: document.getElementById('btn-worlds'),
      btnStartPlay: document.getElementById('btn-start-play'),
      btnStartGyro: document.getElementById('btn-start-gyro'),
      btnNextWorld: document.getElementById('btn-next-world'),
      btnReplay: document.getElementById('btn-replay'),
      btnVictoryWorlds: document.getElementById('btn-victory-worlds'),
      victoryStars: document.getElementById('victory-stars'),
      victoryTitle: document.getElementById('victory-title'),
      victoryTime: document.getElementById('victory-time'),
      victoryAttempts: document.getElementById('victory-attempts'),
      victoryBest: document.getElementById('victory-best'),
      toast: document.getElementById('toast'),
      gyroStatusText: document.getElementById('gyro-status-text'),
    };
  }

  _loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  _saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.progress));
    } catch {
      // ignora se storage bloqueado
    }
  }

  _buildCompassStrip() {
    // Cria uma fita repetida (-360°..720°) para rolagem contínua sem salto visual
    const strip = this.el.compassStrip;
    strip.innerHTML = '';
    for (let deg = -180; deg <= 540; deg += 15) {
      const norm = ((deg % 360) + 360) % 360;
      const card = CARDINALS.find((c) => c.deg === norm);
      const tick = document.createElement('div');
      tick.className = card ? 'compass-tick major' : 'compass-tick';
      tick.dataset.deg = String(deg);
      tick.innerHTML = card
        ? `<span class="tick-label ${norm === 0 ? 'north' : ''}">${card.label}</span><span class="tick-bar"></span>`
        : `<span class="tick-bar minor"></span>`;
      strip.appendChild(tick);
    }
  }

  _renderWorldCards() {
    const grid = this.el.worldGrid;
    grid.innerHTML = '';
    WORLDS.forEach((w, idx) => {
      const saved = this.progress[w.id];
      const stars = saved?.stars || 0;
      const bestText = saved?.bestTime ? `${saved.bestTime.toFixed(1)}s` : 'Novo';

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `world-card ${idx === this.currentWorldIndex ? 'selected' : ''}`;
      card.dataset.index = String(idx);
      card.innerHTML = `
        <div class="world-card-top">
          <span class="world-icon">${w.icon}</span>
          <span class="world-diff diff-${w.difficulty.toLowerCase()}">${w.difficulty}</span>
        </div>
        <div class="world-card-name">${w.name}</div>
        <div class="world-card-sub">${w.subtitle}</div>
        <div class="world-card-footer">
          <span class="world-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>
          <span class="world-best">${bestText}</span>
        </div>
      `;
      card.addEventListener('click', () => {
        this.sound.init();
        this.sound.playClick();
        this.currentWorldIndex = idx;
        this._renderWorldCards();
        this.startWorld(idx);
      });
      grid.appendChild(card);
    });
  }

  _bindUI() {
    this.el.btnStartPlay.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      this.startWorld(this.currentWorldIndex);
    });

    this.el.btnStartGyro.addEventListener('click', async () => {
      this.sound.init();
      this.sound.playClick();
      const ok = await this.camera.enableGyro();
      if (ok) {
        this.startWorld(this.currentWorldIndex);
      }
    });

    this.el.btnWorlds.addEventListener('click', () => {
      this.sound.playClick();
      this.isPlaying = false;
      this._renderWorldCards();
      this.el.startScreen.classList.remove('hidden');
      this.el.victoryModal.classList.add('hidden');
    });

    this.el.btnLupa.addEventListener('click', () => this.toggleMagnifier());

    this.el.btnGyro.addEventListener('click', async () => {
      this.sound.init();
      this.sound.playClick();
      await this.camera.toggleGyro();
    });

    this.el.btnRecenter.addEventListener('click', () => {
      this.sound.playClick();
      this.camera.recenter();
      this.showToast('Visão recentralizada para o Norte 🧭');
    });

    this.el.btnHint.addEventListener('click', () => this._giveHint());

    this.el.btnSound.addEventListener('click', () => {
      this.sound.toggle();
      this._updateSoundUI();
    });

    this.el.btnNextWorld.addEventListener('click', () => {
      this.sound.playClick();
      const nextIdx = (this.currentWorldIndex + 1) % WORLDS.length;
      this.startWorld(nextIdx);
    });

    this.el.btnReplay.addEventListener('click', () => {
      this.sound.playClick();
      this.startWorld(this.currentWorldIndex);
    });

    this.el.btnVictoryWorlds.addEventListener('click', () => {
      this.sound.playClick();
      this.el.victoryModal.classList.add('hidden');
      this._renderWorldCards();
      this.el.startScreen.classList.remove('hidden');
    });

    // Atalhos de teclado úteis no desktop
    window.addEventListener('keydown', (e) => {
      if (!this.isPlaying) return;
      if (e.code === 'KeyZ' || e.code === 'Space') {
        e.preventDefault();
        this.toggleMagnifier();
      } else if (e.code === 'KeyH') {
        this._giveHint();
      } else if (e.code === 'KeyR') {
        this.camera.recenter();
        this.showToast('Visão recentralizada 🧭');
      } else if (e.code === 'KeyM') {
        this.sound.toggle();
        this._updateSoundUI();
      }
    });
  }

  startWorld(index) {
    this.currentWorldIndex = index;
    const world = WORLDS[index];
    this.scene = buildWorldScene(world.id);
    this.attempts = 0;
    this.hintsUsed = 0;
    this.elapsedSec = 0;
    this.isPlaying = true;
    this.magnifierOn = false;
    this._updateMagnifierUI();

    this.camera.setLookAngles(0, 0);
    this.el.worldBadgeIcon.textContent = world.icon;
    this.el.worldBadgeName.textContent = world.name;
    this.el.startScreen.classList.add('hidden');
    this.el.victoryModal.classList.add('hidden');
    this.el.hud.classList.remove('hidden');

    this.showToast(`${world.icon} ${world.name}: gire 360° e ache a banana!`);
  }

  toggleMagnifier() {
    this.magnifierOn = !this.magnifierOn;
    this.sound.playMagnifier(this.magnifierOn);
    this._updateMagnifierUI();
  }

  _updateMagnifierUI() {
    this.el.btnLupa.classList.toggle('active', this.magnifierOn);
    this.el.btnLupa.setAttribute('aria-pressed', String(this.magnifierOn));
  }

  _updateSoundUI() {
    this.el.btnSound.classList.toggle('active', this.sound.enabled);
    this.el.btnSound.querySelector('.dock-icon').textContent = this.sound.enabled ? '🔊' : '🔇';
    this.el.btnSound.querySelector('.dock-label').textContent = this.sound.enabled ? 'Som' : 'Mudo';
  }

  _updateGyroUI(status, msg) {
    const active = status === 'active' || status === 'waiting';
    this.el.btnGyro.classList.toggle('active', active);
    if (this.el.gyroStatusText) {
      this.el.gyroStatusText.textContent = msg;
    }
    if (status === 'active' || status === 'denied' || status === 'nodata' || status === 'unsupported') {
      this.showToast(msg);
    }
  }

  _giveHint() {
    if (!this.isPlaying || this.scene.banana.found) return;
    this.hintsUsed++;
    this.sound.playHint();
    this.renderer.triggerHint();

    const b = this.scene.banana;
    const card = this._cardinalName(b.lon);
    const vert = b.lat > 12 ? 'olhando para cima' : b.lat < -12 ? 'olhando para baixo' : 'na linha do horizonte';
    this.showToast(`💡 Dica: procure para o ${card} (${Math.round(b.lon)}°), ${vert}!`, 3600);
  }

  _cardinalName(deg) {
    const names = ['Norte', 'Nordeste', 'Leste', 'Sudeste', 'Sul', 'Sudoeste', 'Oeste', 'Noroeste'];
    const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
    return names[idx];
  }

  _cardinalShort(deg) {
    const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
    return CARDINALS[idx].label;
  }

  showToast(text, durationMs = 2400) {
    const el = this.el.toast;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      el.classList.remove('show');
    }, durationMs);
  }

  _handleTap(x, y, pointerType) {
    if (!this.isPlaying || this.scene.banana.found || !this.currentBasis) return;
    this.sound.init();
    this.attempts++;

    const res = this.renderer.hitTest(
      x,
      y,
      this.scene,
      this.currentBasis,
      this.magnifierOn,
      this.camera.pointerX,
      this.camera.pointerY,
      pointerType
    );

    if (res.hit === 'banana') {
      this._onBananaFound(x, y);
    } else if (res.hit === 'decoy') {
      this.renderer.addRipple(x, y, '#facc15');
      this.sound.playMiss(true);
      this.showToast(res.label || 'Ops! Isso não é uma banana!');
    } else {
      this.renderer.addRipple(x, y, 'rgba(255,255,255,0.75)');
      this.sound.playMiss(false);
    }
  }

  _onBananaFound(tapX, tapY) {
    this.scene.banana.found = true;
    this.isPlaying = false;
    this.renderer.addRipple(tapX, tapY, '#facc15');
    this.renderer.spawnConfetti(tapX, tapY);

    const world = this.scene.world;
    const [t3, t2] = world.starsTarget;
    let stars = 1;
    if (this.elapsedSec <= t3 && this.hintsUsed === 0) stars = 3;
    else if (this.elapsedSec <= t2) stars = 2;

    const prev = this.progress[world.id];
    const bestTime = prev?.bestTime ? Math.min(prev.bestTime, this.elapsedSec) : this.elapsedSec;
    const bestStars = Math.max(prev?.stars || 0, stars);
    this.progress[world.id] = { bestTime, stars: bestStars };
    this._saveProgress();

    const allDone = WORLDS.every((w) => (this.progress[w.id]?.stars || 0) > 0);
    this.sound.playFoundBanana(allDone);

    setTimeout(() => {
      this.el.victoryStars.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
      this.el.victoryTitle.textContent = allDone
        ? '🏆 Todos os 5 Mundos Concluídos!'
        : `🍌 Banana encontrada em ${world.name}!`;
      this.el.victoryTime.textContent = `${this.elapsedSec.toFixed(1)}s`;
      this.el.victoryAttempts.textContent = `${this.attempts} ${this.attempts === 1 ? 'toque' : 'toques'}`;
      this.el.victoryBest.textContent = `${bestTime.toFixed(1)}s`;
      const isLast = this.currentWorldIndex === WORLDS.length - 1;
      this.el.btnNextWorld.textContent = isLast ? 'Voltar ao Mundo 1 🌴' : `Próximo: ${WORLDS[this.currentWorldIndex + 1].name} →`;
      this.el.victoryModal.classList.remove('hidden');
    }, 650);
  }

  _updateCompass(headingDeg) {
    const pxPerDeg = 3.2;
    // Centraliza o grau atual no meio da fita (cada tick está a 15° * pxPerDeg)
    const offset = (headingDeg + 180) * pxPerDeg;
    this.el.compassStrip.style.transform = `translateX(${-offset}px)`;
    this.el.compassDeg.textContent = `${Math.round(headingDeg)}°`;
    this.el.compassCard.textContent = this._cardinalShort(headingDeg);
  }

  _updateRadar(angleDeg) {
    // 0° = 100% quente, 165°+ = 0% congelando
    const heat = clamp(1 - angleDeg / 160, 0, 1);
    this.currentHeat = heat;

    let label = 'Congelando';
    let color = '#38bdf8';
    let zone = 'freezing';

    if (angleDeg < 18) {
      label = 'Pegando Fogo!';
      color = '#ef4444';
      zone = 'blazing';
    } else if (angleDeg < 42) {
      label = 'Quente';
      color = '#fb923c';
      zone = 'hot';
    } else if (angleDeg < 80) {
      label = 'Morno';
      color = '#facc15';
      zone = 'warm';
    } else if (angleDeg < 120) {
      label = 'Frio';
      color = '#22d3ee';
      zone = 'cold';
    }

    this.el.radarLabel.textContent = label;
    this.el.radarPercent.textContent = `${Math.round(heat * 100)}%`;
    this.el.radarBarFill.style.width = `${Math.max(6, Math.round(heat * 100))}%`;
    this.el.radarBarFill.style.background = color;
    this.el.radarWidget.dataset.zone = zone;
    this.el.radarWidget.style.setProperty('--radar-color', color);
    this.el.radarPulse.style.animationDuration = `${(1.8 - heat * 1.35).toFixed(2)}s`;
  }

  _formatTimer(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  _loop(nowMs) {
    const dt = Math.min((nowMs - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = nowMs;
    const timeSec = nowMs * 0.001;

    if (this.isPlaying) {
      this.elapsedSec += dt;
      this.el.timer.textContent = this._formatTimer(this.elapsedSec);
    }

    const basis = this.camera.update(dt);
    this.currentBasis = basis;

    // Atualiza animações do mundo
    this.renderer.updateScene(this.scene, timeSec, dt);

    // Atualiza Bússola & Radar Quente/Frio
    const heading = headingDegFromForward(basis.forward);
    this._updateCompass(heading);

    const angleToBanana = angularDistanceDeg(basis.forward, this.scene.banana.dir);
    this._updateRadar(angleToBanana);
    this.sound.updateRadar(nowMs, this.currentHeat, this.isPlaying && !this.scene.banana.found);

    // Renderiza quadro 360° + Lupa 2x
    this.renderer.render(this.scene, basis, timeSec, {
      magnifierOn: this.magnifierOn,
      pointerX: this.camera.pointerX,
      pointerY: this.camera.pointerY,
      pointerType: this.camera.pointerType,
      heat: this.currentHeat,
    });

    requestAnimationFrame((t) => this._loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new Banana360Game();
});
