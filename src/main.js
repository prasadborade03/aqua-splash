import './styles/main.css';
import Experience from './experience/Experience.js';
import OverlayUI from './ui/OverlayUI.js';

const canvas = document.querySelector('canvas.webgl');
if (canvas) {
  const experience = new Experience(canvas);
  experience.overlayUI = new OverlayUI(experience);
}
