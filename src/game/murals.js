// @ts-check
import * as THREE from 'three';
import { hash } from './textures.js';

export const MURALS = ['koi', 'sunset', 'robot', 'tags', 'shapes', 'wave'];

/**
 * Street murals, painted on a canvas: big flat colour on walls that were blank, so the
 * streets read by day and under the street lights at night.
 * @param {string} kind @param {number} seed
 */
export function muralTexture(kind, seed) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const r = (/** @type {number} */ k) => hash(seed * 31 + 7, k);
  if (kind === 'koi') {
    g.fillStyle = '#0f5a66';
    g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 14; i++) {
      g.strokeStyle = `rgba(140,240,255,${0.2 + r(i) * 0.3})`;
      g.lineWidth = 6;
      g.beginPath();
      for (let x = 0; x <= 512; x += 16) g.lineTo(x, 20 + i * 18 + Math.sin(x / 40 + i) * 8);
      g.stroke();
    }
    for (let i = 0; i < 4; i++) {
      const x = 80 + i * 110, y = 70 + r(20 + i) * 120;
      g.fillStyle = i % 2 ? '#ff7a2a' : '#ffffff';
      g.beginPath();
      g.ellipse(x, y, 46, 18, -0.3 + r(30 + i) * 0.6, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ff3a2a';
      g.beginPath();
      g.ellipse(x - 10, y - 4, 16, 8, 0, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(x + 40, y);
      g.lineTo(x + 72, y - 18);
      g.lineTo(x + 72, y + 18);
      g.fill();
    }
  } else if (kind === 'sunset') {
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#2a0f4a');
    grad.addColorStop(0.55, '#ff4f8a');
    grad.addColorStop(1, '#ffb547');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#ffe27a';
    g.beginPath();
    g.arc(256, 170, 80, Math.PI, 0);
    g.fill();
    g.fillStyle = '#2a0f4a';
    for (let i = 0; i < 6; i++) g.fillRect(0, 120 + i * 18, 512, 3 + i * 1.5);
    g.fillStyle = '#12061f';
    g.beginPath();
    g.moveTo(0, 256);
    for (let x = 0; x <= 512; x += 32) g.lineTo(x, 200 - r(x) * 50);
    g.lineTo(512, 256);
    g.fill();
  } else if (kind === 'robot') {
    g.fillStyle = '#1a1a2a';
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#ff2e88';
    g.fillRect(150, 40, 212, 176);
    g.fillStyle = '#111';
    g.fillRect(180, 80, 60, 40);
    g.fillRect(272, 80, 60, 40);
    g.fillStyle = '#3ef0ff';
    g.fillRect(195, 90, 30, 20);
    g.fillRect(287, 90, 30, 20);
    g.fillStyle = '#111';
    for (let i = 0; i < 5; i++) g.fillRect(200 + i * 24, 160, 14, 26);
    g.fillStyle = '#ffb547';
    g.font = 'bold 40px sans-serif';
    g.fillText('BEEP', 30, 60);
    g.fillText('BOOP', 400, 220);
  } else if (kind === 'tags') {
    g.fillStyle = '#3a3c44';
    g.fillRect(0, 0, 512, 256);
    const colors = ['#ff2e88', '#3ef0ff', '#ffb547', '#8affc1', '#7a5cff', '#ffffff'];
    const words = ['ZERO', 'DAY', 'GHOST', 'RUN', 'NO AXIOM', '404', 'FREE'];
    for (let i = 0; i < 9; i++) {
      g.save();
      g.translate(30 + r(i) * 420, 50 + r(i + 9) * 180);
      g.rotate((r(i + 18) - 0.5) * 0.5);
      g.font = `bold ${36 + r(i + 27) * 40}px sans-serif`;
      g.lineWidth = 8;
      g.strokeStyle = '#111';
      const w = words[Math.floor(r(i + 36) * words.length)];
      g.strokeText(w, 0, 0);
      g.fillStyle = colors[Math.floor(r(i + 45) * colors.length)];
      g.fillText(w, 0, 0);
      g.restore();
    }
  } else if (kind === 'shapes') {
    const colors = ['#ffb547', '#ff2e88', '#3ef0ff', '#7a5cff', '#8affc1', '#ff6a5a', '#f2e85a'];
    for (let y = 0; y < 256; y += 64) for (let x = 0; x < 512; x += 64) {
      g.fillStyle = colors[Math.floor(r(x + y * 7) * colors.length)];
      g.fillRect(x, y, 64, 64);
      g.fillStyle = colors[Math.floor(r(x * 3 + y) * colors.length)];
      g.beginPath();
      if (r(x + y) < 0.5) g.arc(x + 32, y + 32, 26, 0, Math.PI * 2);
      else {
        g.moveTo(x, y + 64);
        g.lineTo(x + 64, y + 64);
        g.lineTo(x + 32, y);
      }
      g.fill();
    }
  } else {
    // A great wave, big and simple.
    g.fillStyle = '#f0e6cf';
    g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 5; i++) {
      g.fillStyle = ['#1a3a6a', '#2a5a9a', '#4a8ac0', '#9fd0e8', '#ffffff'][i];
      g.beginPath();
      g.moveTo(0, 256);
      for (let x = 0; x <= 512; x += 8) g.lineTo(x, 120 + i * 22 + Math.sin(x / 60 + i * 0.7) * 30 - Math.max(0, 80 - Math.abs(x - 300)) * (1 - i / 5));
      g.lineTo(512, 256);
      g.fill();
    }
    g.fillStyle = '#ff3a2a';
    g.beginPath();
    g.arc(420, 60, 30, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
