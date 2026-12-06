/**
 * controls.js — Controle 360° híbrido:
 * - Giroscópio via DeviceOrientation + Quatérnios (sem gimbal lock) + permissão iOS 13+
 * - Arrastar mouse/toque com inércia suave
 * - Teclado (setas / WASD)
 */

import {
  DEG2RAD,
  clamp,
  quatIdentity,
  quatMultiply,
  quatFromAxisAngle,
  quatSlerp,
  deviceOrientationToQuat,
  cameraBasisFromQuat,
} from './math.js';

export class CameraController {
  constructor(canvas, { onTap, onGyroStatusChange } = {}) {
    this.canvas = canvas;
    this.onTap = onTap || (() => {});
    this.onGyroStatusChange = onGyroStatusChange || (() => {});

    // Estado de arraste (em radianos)
    this.dragYaw = 0;
    this.dragPitch = 0;
    this.velYaw = 0;
    this.velPitch = 0;

    // Estado de ponteiro
    this.isDragging = false;
    this.pointerId = null;
    this.downX = 0;
    this.downY = 0;
    this.lastX = 0;
    this.lastY = 0;
    this.movedDist = 0;

    // Posição do cursor (para lupa em desktop)
    this.pointerX = null;
    this.pointerY = null;
    this.pointerType = 'mouse';

    // Estado do giroscópio
    this.gyroSupported = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
    this.needsIOSPermission =
      this.gyroSupported && typeof DeviceOrientationEvent.requestPermission === 'function';
    this.gyroEnabled = false;
    this.gyroHasData = false;
    this.gyroTargetQuat = quatIdentity();
    this.gyroSmoothQuat = quatIdentity();
    this.gyroYawOffset = 0;

    // Teclado
    this.keys = new Set();

    // Quatérnio final da câmera
    this.quaternion = quatIdentity();

    this._onDeviceOrientation = this._onDeviceOrientation.bind(this);
    this._bindEvents();
  }

  _bindEvents() {
    const el = this.canvas;

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.isDragging = true;
      this.pointerId = e.pointerId;
      this.pointerType = e.pointerType;
      this.downX = this.lastX = e.clientX;
      this.downY = this.lastY = e.clientY;
      this.movedDist = 0;
      this.velYaw = 0;
      this.velPitch = 0;
      el.setPointerCapture?.(e.pointerId);
    });

    el.addEventListener('pointermove', (e) => {
      const rect = el.getBoundingClientRect();
      this.pointerX = e.clientX - rect.left;
      this.pointerY = e.clientY - rect.top;
      this.pointerType = e.pointerType;

      if (!this.isDragging || e.pointerId !== this.pointerId) return;

      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.movedDist += Math.hypot(dx, dy);

      const sensitivity = 0.0042;
      if (this.gyroEnabled && this.gyroHasData) {
        // Permite ajuste horizontal extra mesmo com giroscópio ligado
        this.gyroYawOffset += dx * sensitivity;
      } else {
        const dYaw = dx * sensitivity;
        const dPitch = dy * sensitivity;
        this.dragYaw += dYaw;
        this.dragPitch = clamp(this.dragPitch + dPitch, -82 * DEG2RAD, 82 * DEG2RAD);
        this.velYaw = dYaw * 0.65;
        this.velPitch = dPitch * 0.65;
      }
    });

    const endDrag = (e) => {
      if (!this.isDragging || e.pointerId !== this.pointerId) return;
      this.isDragging = false;
      this.pointerId = null;

      // Se quase não arrastou, considera toque/clique de seleção no mundo 360°
      if (this.movedDist < 10) {
        const rect = el.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        this.onTap(x, y, e.pointerType);
      }
    };

    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);

    el.addEventListener('pointerleave', () => {
      if (this.pointerType === 'mouse') {
        this.pointerX = null;
        this.pointerY = null;
      }
    });

    window.addEventListener('keydown', (e) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
        this.keys.add(e.code);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  _getScreenOrientationDeg() {
    if (window.screen?.orientation && typeof window.screen.orientation.angle === 'number') {
      return window.screen.orientation.angle;
    }
    if (typeof window.orientation === 'number') {
      return window.orientation;
    }
    return 0;
  }

  _onDeviceOrientation(e) {
    if (e.alpha === null && e.beta === null && e.gamma === null) return;
    const screenOrient = this._getScreenOrientationDeg();
    const q = deviceOrientationToQuat(e.alpha, e.beta, e.gamma, screenOrient);

    if (!this.gyroHasData) {
      this.gyroHasData = true;
      this.gyroSmoothQuat = q;
      this.onGyroStatusChange('active', 'Giroscópio ativo');
    }
    this.gyroTargetQuat = q;
  }

  /**
   * Solicita permissão (obrigatório no iOS 13+ dentro de gesto do usuário) e ativa o giroscópio.
   */
  async enableGyro() {
    if (!this.gyroSupported) {
      this.onGyroStatusChange('unsupported', 'Giroscópio indisponível — arraste para olhar');
      return false;
    }

    try {
      if (this.needsIOSPermission) {
        const response = await DeviceOrientationEvent.requestPermission();
        if (response !== 'granted') {
          this.gyroEnabled = false;
          this.onGyroStatusChange('denied', 'Permissão negada — use arrastar');
          return false;
        }
      }

      this.gyroEnabled = true;
      this.gyroHasData = false;
      window.addEventListener('deviceorientation', this._onDeviceOrientation, true);
      this.onGyroStatusChange('waiting', 'Aguardando sensor...');

      // Se após 1.6s nenhum evento chegar (ex.: desktop sem IMU), avisa suavemente mas mantém arraste ativo
      setTimeout(() => {
        if (this.gyroEnabled && !this.gyroHasData) {
          this.onGyroStatusChange('nodata', 'Sem sensor detectado — arraste para olhar');
        }
      }, 1600);

      return true;
    } catch (err) {
      this.gyroEnabled = false;
      this.onGyroStatusChange('error', 'Erro no giroscópio — use arrastar');
      return false;
    }
  }

  disableGyro() {
    this.gyroEnabled = false;
    this.gyroHasData = false;
    window.removeEventListener('deviceorientation', this._onDeviceOrientation, true);
    this.onGyroStatusChange('off', 'Modo toque / mouse');
  }

  async toggleGyro() {
    if (this.gyroEnabled) {
      this.disableGyro();
      return false;
    }
    return this.enableGyro();
  }

  /**
   * Recentraliza a visão para o Norte (0°, horizonte).
   */
  recenter() {
    if (this.gyroEnabled && this.gyroHasData) {
      const basis = cameraBasisFromQuat(this.gyroSmoothQuat);
      const currentYaw = Math.atan2(basis.forward.x, -basis.forward.z);
      this.gyroYawOffset = currentYaw;
    } else {
      this.dragYaw = 0;
      this.dragPitch = 0;
      this.velYaw = 0;
      this.velPitch = 0;
    }
  }

  /**
   * Define um ângulo inicial (útil ao entrar em um mundo).
   */
  setLookAngles(yawDeg, pitchDeg = 0) {
    this.dragYaw = -yawDeg * DEG2RAD;
    this.dragPitch = clamp(pitchDeg * DEG2RAD, -82 * DEG2RAD, 82 * DEG2RAD);
    this.velYaw = 0;
    this.velPitch = 0;
  }

  /**
   * Atualiza física de inércia, teclado e quatérnio final da câmera.
   */
  update(dt) {
    const step = Math.min(dt, 0.05);

    // Controle por teclado (setas ou WASD)
    const keySpeed = 1.65 * step;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) {
      if (this.gyroEnabled && this.gyroHasData) this.gyroYawOffset += keySpeed;
      else this.dragYaw += keySpeed;
    }
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) {
      if (this.gyroEnabled && this.gyroHasData) this.gyroYawOffset -= keySpeed;
      else this.dragYaw -= keySpeed;
    }
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) {
      this.dragPitch = clamp(this.dragPitch + keySpeed, -82 * DEG2RAD, 82 * DEG2RAD);
    }
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) {
      this.dragPitch = clamp(this.dragPitch - keySpeed, -82 * DEG2RAD, 82 * DEG2RAD);
    }

    if (this.gyroEnabled && this.gyroHasData) {
      // Suavização SLERP para eliminar tremor de mão no giroscópio
      const smoothFactor = 1 - Math.exp(-16 * step);
      this.gyroSmoothQuat = quatSlerp(this.gyroSmoothQuat, this.gyroTargetQuat, smoothFactor);
      const qOffset = quatFromAxisAngle(0, 1, 0, this.gyroYawOffset);
      this.quaternion = quatMultiply(qOffset, this.gyroSmoothQuat);
    } else {
      // Inércia suave do arraste
      if (!this.isDragging) {
        this.dragYaw += this.velYaw;
        this.dragPitch = clamp(this.dragPitch + this.velPitch, -82 * DEG2RAD, 82 * DEG2RAD);
        const damping = Math.pow(0.88, step * 60);
        this.velYaw *= damping;
        this.velPitch *= damping;
        if (Math.abs(this.velYaw) < 0.00005) this.velYaw = 0;
        if (Math.abs(this.velPitch) < 0.00005) this.velPitch = 0;
      }

      const qYaw = quatFromAxisAngle(0, 1, 0, this.dragYaw);
      const qPitch = quatFromAxisAngle(1, 0, 0, this.dragPitch);
      this.quaternion = quatMultiply(qYaw, qPitch);
    }

    return cameraBasisFromQuat(this.quaternion);
  }
}
