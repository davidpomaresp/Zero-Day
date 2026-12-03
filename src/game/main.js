// @ts-check
import Phaser from 'phaser';
import { ZoneScene, VIEW_W, VIEW_H } from './ZoneScene.js';

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: VIEW_W,
  height: VIEW_H,
  backgroundColor: '#05060c',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [ZoneScene],
});
